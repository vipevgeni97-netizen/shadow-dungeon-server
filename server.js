const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {};

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    socket.on('set_char_id', (charId) => { socket.data.charId = charId; });
    
    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === data.charId);
            if (member) {
                member.socketId = socket.id;
                member.offline = false;
                party.members.forEach(m => {
                    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                    if (s) io.to(s.id).emit('party_updated', party);
                });
                break;
            }
        }
    });

    socket.on('create_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        parties[partyId] = {
            id: partyId, leaderId: data.charId, leaderName: data.name,
            members: [{ id: data.charId, socketId: socket.id, name: data.name, hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, cls: data.cls, race: data.race, offline: false }],
            status: 'waiting', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze'
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
    });

    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    socket.on('join_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const party = parties[data.partyId];
        if (party && party.status === 'waiting' && party.members.length < 5) {
            if (party.members.some(m => m.id === data.charId)) return socket.emit('error_msg', 'Вы уже в этой группе!');
            party.members.push({ id: data.charId, socketId: socket.id, name: data.name, hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, cls: data.cls, race: data.race, offline: false });
            socket.join(data.partyId);
            party.members.forEach(m => {
                const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                if (s) io.to(s.id).emit('party_updated', party);
            });
            socket.emit('join_success', party);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // ⚡ СТАРТ БОЯ
    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (!party || party.leaderId !== socket.data.charId || party.status === 'in_progress') return;

        party.status = 'in_progress';
        
        party.enemies = [
            { id: 0, name: 'Монстр 1', hp: 150, maxHp: 150, atk: 20, def: 5, icon: '👹', lvl: 1, dead: false },
            { id: 1, name: 'Монстр 2', hp: 150, maxHp: 150, atk: 20, def: 5, icon: '👹', lvl: 1, dead: false },
            { id: 2, name: 'Монстр 3', hp: 150, maxHp: 150, atk: 20, def: 5, icon: '👹', lvl: 1, dead: false }
        ];

        // Восстанавливаем хп игроков для боя
        party.members.forEach(m => { m.hp = m.maxHp; m.dead = false; });

        party.members.forEach(m => {
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
            if (s) io.to(s.id).emit('dungeon_started', { dungeonId: party.dungeonId, battleState: { foes: party.enemies, partyMembers: party.members } });
        });

        startEnemyTurnLoop(partyId);
    });

    // ⚡ АТАКА ИГРОКА (С АВТО-ВЫБОРОМ ЖИВОЙ ЦЕЛИ)
    socket.on('player_attack', (data) => {
        const party = parties[data.partyId];
        if (!party || party.status !== 'in_progress') return;

        const attacker = party.members.find(m => m.id === socket.data.charId);
        let enemy = party.enemies.find(e => e.id === data.enemyId);

        // ⚡ ФИКС: Если монстр мертв или его нет, ищем первого живого
        if (!enemy || enemy.hp <= 0) {
            enemy = party.enemies.find(e => e.hp > 0);
        }

        // Если живых монстров нет — выходим
        if (!attacker || !enemy) return;

        let dmg = Math.max(1, Math.round((data.playerAtk || 10) * (0.85 + Math.random() * 0.3) - enemy.def * 0.5));
        
        const isCrit = Math.random() < 0.1;
        if (isCrit) dmg = Math.floor(dmg * 1.5);

        enemy.hp = Math.max(0, enemy.hp - dmg);
        if (enemy.hp === 0) enemy.dead = true;

        // Рассылаем всем игрокам в группе
        party.members.forEach(m => {
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
            if (s) {
                io.to(s.id).emit('enemy_hit', { 
                    enemyId: enemy.id, 
                    newHp: enemy.hp, 
                    isDead: enemy.dead, 
                    attackerName: attacker.name, 
                    dmg: dmg, 
                    isCrit: isCrit 
                });
            }
        });

        // Проверка на победу
        if (party.enemies.every(e => e.hp <= 0)) {
            party.status = 'finished';
            party.members.forEach(m => {
                const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                if (s) io.to(s.id).emit('dungeon_finished');
            });
        }
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) { socket.emit('left_success'); return; }
        party.members = party.members.filter(m => m.id !== socket.data.charId);
        socket.leave(partyId);
        if (party.members.length === 0) { delete parties[partyId]; }
        else {
            if (party.leaderId === socket.data.charId) { party.leaderId = party.members[0].id; party.leaderName = party.members[0].name; }
            party.members.forEach(m => {
                const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                if (s) io.to(s.id).emit('party_updated', party);
            });
        }
        socket.emit('left_success');
    });

    socket.on('disconnect', () => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.data.charId);
            if (!me) continue;
            me.offline = true;
            party.members.forEach(m => {
                const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                if (s) io.to(s.id).emit('party_updated', party);
            });
        }
    });
});

// ⚡ ХОД ВРАГОВ (Сервер сам бьет игроков)
function startEnemyTurnLoop(partyId) {
    const party = parties[partyId];
    if (!party) return;

    const interval = setInterval(() => {
        if (party.status !== 'in_progress') { clearInterval(interval); return; }

        const aliveEnemies = party.enemies.filter(e => e.hp > 0);
        const alivePlayers = party.members.filter(m => !m.dead && m.hp > 0);

        if (aliveEnemies.length === 0 || alivePlayers.length === 0) {
            clearInterval(interval);
            return;
        }

        // Выбираем случайного врага и случайного игрока
        const enemy = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
        const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];

        let dmg = Math.max(1, Math.round(enemy.atk * (0.8 + Math.random() * 0.4)));
        target.hp = Math.max(0, target.hp - dmg);
        const isDead = target.hp === 0;
        if (isDead) target.dead = true;

        // Рассылаем игрокам
        party.members.forEach(m => {
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
            if (s) io.to(s.id).emit('player_hit', { targetId: target.id, newHp: target.hp, isDead: isDead, attackerName: enemy.name, dmg: dmg });
        });

        // Если все умерли
        if (alivePlayers.every(p => p.dead)) {
            party.status = 'finished';
            party.members.forEach(m => {
                const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                if (s) io.to(s.id).emit('party_failed');
            });
            clearInterval(interval);
        }
    }, 4000); // Каждые 4 секунды
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
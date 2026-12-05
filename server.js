const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {};
const enemyTimers = {}; 

io.on('connection', (socket) => {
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
                socket.join(partyId); 
                io.to(partyId).emit('party_updated', party);
                break;
            }
        }
    });

    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    socket.on('create_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        
        parties[partyId] = {
            id: partyId, 
            leaderId: data.charId,
            leaderName: data.name,
            members: [{ 
                id: data.charId, socketId: socket.id, name: data.name, 
                hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, 
                cls: data.cls, race: data.race, offline: false,
                atk: data.atk, def: data.def, crit: data.crit
            }],
            status: 'waiting', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze'
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
    });

    socket.on('join_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const party = parties[data.partyId];
        
        if (party && party.status === 'waiting' && party.members.length < 5) {
            if (party.members.some(m => m.id === data.charId)) return socket.emit('error_msg', 'Вы уже в группе!');
            
            party.members.push({ 
                id: data.charId, socketId: socket.id, name: data.name, 
                hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, 
                cls: data.cls, race: data.race, offline: false,
                atk: data.atk, def: data.def, crit: data.crit
            });
            socket.join(data.partyId);
            
            io.to(data.partyId).emit('party_updated', party);
            socket.emit('join_success', party);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (!party || party.leaderId !== socket.data.charId || party.status === 'in_progress') return;

        party.status = 'in_progress';
        
        party.enemies = [
            { id: 'e1', name: 'Монстр 1', icon: '👹', hp: 150, maxHp: 150, atk: 20, def: 5, lvl: 1 },
            { id: 'e2', name: 'Монстр 2', icon: '👹', hp: 150, maxHp: 150, atk: 20, def: 5, lvl: 1 },
            { id: 'e3', name: 'Монстр 3', icon: '👹', hp: 150, maxHp: 150, atk: 20, def: 5, lvl: 1 }
        ];
        
        // ⚡ СБРАСЫВАЕМ ХП ПЕРЕД БОЕМ
        party.members.forEach(m => { m.hp = m.maxHp; m.dead = false; });

        const battleState = {
            dungeonId: party.dungeonId,
            foes: party.enemies,
            partyMembers: party.members
        };
        
        io.to(partyId).emit('dungeon_started', { battleState });
        startEnemyTurns(partyId);
    });

    socket.on('player_attack', (data) => {
        const party = parties[data.partyId];
        if (!party || party.status !== 'in_progress') return;

        const enemy = party.enemies.find(e => e.id === data.enemyId);
        const player = party.members.find(m => m.id === socket.data.charId);

        if (enemy && enemy.hp > 0 && player) {
            let dmg = Math.max(1, Math.round(player.atk * (0.85 + Math.random() * 0.3) - enemy.def * 0.6));
            let isCrit = Math.random() < (player.crit || 0.1);
            if (isCrit) dmg = Math.round(dmg * 1.7);

            enemy.hp -= dmg;
            if (enemy.hp < 0) enemy.hp = 0;

            // Рассылаем всем в комнате
            io.to(data.partyId).emit('enemy_hit', {
                enemyId: enemy.id, dmg: dmg, isCrit: isCrit, newHp: enemy.hp,
                isDead: enemy.hp <= 0, attackerName: player.name
            });
        }
    });

    socket.on('leave_party', (partyId) => {
        if (parties[partyId]) {
            parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.data.charId);
            socket.leave(partyId);
            
            if (parties[partyId].members.length === 0) {
                delete parties[partyId]; 
                if(enemyTimers[partyId]) clearInterval(enemyTimers[partyId]);
            } else {
                if (parties[partyId].leaderId === socket.data.charId) {
                    parties[partyId].leaderId = parties[partyId].members[0].id;
                    parties[partyId].leaderName = parties[partyId].members[0].name;
                }
                io.to(partyId).emit('party_updated', parties[partyId]);
            }
        }
        socket.emit('left_success');
    });

    socket.on('disconnect', () => {
        for (let partyId in parties) {
            if (parties[partyId].members.some(m => m.id === socket.data.charId)) {
                parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.data.charId);
                if (parties[partyId].members.length === 0) {
                    delete parties[partyId];
                    if(enemyTimers[partyId]) clearInterval(enemyTimers[partyId]);
                } else {
                    if (parties[partyId].leaderId === socket.data.charId) {
                        parties[partyId].leaderId = parties[partyId].members[0].id;
                        parties[partyId].leaderName = parties[partyId].members[0].name;
                    }
                    io.to(partyId).emit('party_updated', parties[partyId]);
                }
            }
        }
    });
});

function startEnemyTurns(partyId) {
    if (enemyTimers[partyId]) clearInterval(enemyTimers[partyId]);
    enemyTimers[partyId] = setInterval(() => {
        const party = parties[partyId];
        if (!party || party.status !== 'in_progress') { clearInterval(enemyTimers[partyId]); return; }

        const aliveEnemies = party.enemies.filter(e => e.hp > 0);
        const alivePlayers = party.members.filter(m => m.hp > 0);

        if (aliveEnemies.length === 0) { io.to(partyId).emit('battle_won'); clearInterval(enemyTimers[partyId]); return; }
        if (alivePlayers.length === 0) { io.to(partyId).emit('battle_lost'); clearInterval(enemyTimers[partyId]); return; }

        const enemy = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
        const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];

        let dmg = Math.max(1, Math.round(enemy.atk * (0.85 + Math.random() * 0.3) - target.def * 0.55));
        target.hp -= dmg;
        if (target.hp < 0) target.hp = 0;

        io.to(partyId).emit('player_hit', {
            targetId: target.id, dmg: dmg, newHp: target.hp,
            isDead: target.hp <= 0, attackerName: enemy.name
        });
    }, 4000); 
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; 
// Хранилище таймеров ходов врагов для каждой группы
const enemyTimers = {}; 

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    socket.on('create_party', (data) => {
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        parties[partyId] = {
            id: partyId,
            leaderId: socket.id,
            leaderName: data.name,
            members: [{ 
                id: socket.id, name: data.name, hp: data.hp, maxHp: data.maxHp,
                lvl: data.lvl, cls: data.cls, race: data.race,
                atk: data.atk, def: data.def, crit: data.crit // ⚡ Теперь сервер знает статы
            }],
            status: 'waiting',
            dungeonId: data.dungeonId,
            difficulty: data.difficulty || 'bronze'
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
    });

    socket.on('join_party', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'waiting' && party.members.length < 5) {
            if (party.members.some(m => m.id === socket.id)) return socket.emit('error_msg', 'Вы уже в группе!');
            
            party.members.push({ 
                id: socket.id, name: data.name, hp: data.hp, maxHp: data.maxHp,
                lvl: data.lvl, cls: data.cls, race: data.race,
                atk: data.atk, def: data.def, crit: data.crit
            });
            socket.join(data.partyId);
            
            io.to(data.partyId).emit('party_updated', party);
            socket.emit('join_success', party);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // ⚡ НАЧАЛО БОЯ (Генерация врагов на сервере)
    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (party && party.leaderId === socket.id) {
            party.status = 'in_progress';
            
            // Генерируем 3-х монстров (для теста)
            party.enemies = [
                { id: 'e1', name: 'Монстр 1', icon: '👹', hp: 150, maxHp: 150, atk: 20, def: 5, lvl: 1 },
                { id: 'e2', name: 'Монстр 2', icon: '👹', hp: 150, maxHp: 150, atk: 20, def: 5, lvl: 1 },
                { id: 'e3', name: 'Монстр 3', icon: '👹', hp: 150, maxHp: 150, atk: 20, def: 5, lvl: 1 }
            ];
            
            const battleState = {
                dungeonId: party.dungeonId,
                foes: party.enemies,
                partyMembers: party.members
            };
            
            io.to(partyId).emit('dungeon_started', { battleState });
            
            // Запускаем серверный цикл ходов врагов (раз в 4 секунды)
            startEnemyTurns(partyId);
        }
    });

    // ⚡ АТАКА ИГРОКА (Сервер сам считает урон)
    socket.on('player_attack', (data) => {
        const party = parties[data.partyId];
        if (!party || party.status !== 'in_progress') return;

        const enemy = party.enemies.find(e => e.id === data.enemyId);
        const player = party.members.find(m => m.id === socket.id);

        if (enemy && enemy.hp > 0 && player) {
            // Формула урона (как в твоем combat.js)
            let dmg = Math.max(1, Math.round(player.atk * (0.85 + Math.random() * 0.3) - enemy.def * 0.6));
            let isCrit = Math.random() < (player.crit || 0.1);
            if (isCrit) dmg = Math.round(dmg * 1.7);

            enemy.hp -= dmg;
            if (enemy.hp < 0) enemy.hp = 0;

            io.to(data.partyId).emit('enemy_hit', {
                enemyId: enemy.id,
                dmg: dmg,
                isCrit: isCrit,
                newHp: enemy.hp,
                isDead: enemy.hp <= 0,
                attackerName: player.name
            });
        }
    });

    socket.on('leave_party', (partyId) => {
        if (parties[partyId]) {
            parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.id);
            socket.leave(partyId);
            
            if (parties[partyId].members.length === 0) {
                delete parties[partyId]; 
                if(enemyTimers[partyId]) clearInterval(enemyTimers[partyId]);
            } else {
                if (parties[partyId].leaderId === socket.id) {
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
            if (parties[partyId].members.some(m => m.id === socket.id)) {
                parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.id);
                if (parties[partyId].members.length === 0) {
                    delete parties[partyId];
                    if(enemyTimers[partyId]) clearInterval(enemyTimers[partyId]);
                } else {
                    if (parties[partyId].leaderId === socket.id) {
                        parties[partyId].leaderId = parties[partyId].members[0].id;
                        parties[partyId].leaderName = parties[partyId].members[0].name;
                    }
                    io.to(partyId).emit('party_updated', parties[partyId]);
                }
            }
        }
    });
});

// ⚡ ЦИКЛ АТАК ВРАГОВ (Выполняется на сервере)
function startEnemyTurns(partyId) {
    if (enemyTimers[partyId]) clearInterval(enemyTimers[partyId]);
    
    enemyTimers[partyId] = setInterval(() => {
        const party = parties[partyId];
        if (!party || party.status !== 'in_progress') {
            clearInterval(enemyTimers[partyId]);
            return;
        }

        const aliveEnemies = party.enemies.filter(e => e.hp > 0);
        const alivePlayers = party.members.filter(m => m.hp > 0);

        if (aliveEnemies.length === 0) {
            // Победа! (Тут можно добавить логику завершения)
            io.to(partyId).emit('battle_won');
            clearInterval(enemyTimers[partyId]);
            return;
        }
        if (alivePlayers.length === 0) {
            io.to(partyId).emit('battle_lost');
            clearInterval(enemyTimers[partyId]);
            return;
        }

        // Случайный враг бьет случайного игрока
        const enemy = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
        const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];

        let dmg = Math.max(1, Math.round(enemy.atk * (0.85 + Math.random() * 0.3) - target.def * 0.55));
        target.hp -= dmg;
        if (target.hp < 0) target.hp = 0;

        // Рассылаем ВСЕМ игрокам результат атаки
        io.to(partyId).emit('player_hit', {
            targetId: target.id,
            dmg: dmg,
            newHp: target.hp,
            isDead: target.hp <= 0,
            attackerName: enemy.name
        });
    }, 4000); // 4 секунды между ходами врагов
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; // Хранилище групп

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    socket.on('set_char_id', (charId) => {
        socket.data.charId = charId;
    });

    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;

        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === data.charId);
            if (member) {
                member.socketId = socket.id;
                member.offline = false;
                socket.emit('party_updated', party);
                break;
            }
        }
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
                id: data.charId, 
                socketId: socket.id, 
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,
                cls: data.cls,
                race: data.race,
                offline: false
            }],
            status: 'waiting',
            dungeonId: data.dungeonId,
            difficulty: data.difficulty || 'bronze'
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
            if (party.members.some(m => m.id === data.charId)) {
                return socket.emit('error_msg', 'Вы уже в этой группе!');
            }
            
            party.members.push({ 
                id: data.charId, 
                socketId: socket.id, 
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,   
                cls: data.cls,   
                race: data.race,
                offline: false
            });
            socket.join(data.partyId);
            
            party.members.forEach(member => {
                const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                if (targetSocket) {
                    io.to(targetSocket.id).emit('party_updated', party);
                }
            });

            socket.emit('join_success', party);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (!party) return;

        party.status = 'in_progress';
        
        // ⚡ Генерируем монстров с ЗАЩИТОЙ (def), чтобы урон не был NaN
        const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
        const hpMax = Math.floor(500 * diffMult);
        
        party.enemies = [
            { id: 0, name: 'Зомби', icon: '🧟', hp: hpMax, maxHp: hpMax, atk: 50, def: 10, lvl: 1 },
            { id: 1, name: 'Скелет', icon: '💀', hp: hpMax, maxHp: hpMax, atk: 40, def: 5, lvl: 1 }
        ];
        
        io.to(partyId).emit('dungeon_started', { 
            enemies: party.enemies, 
            dungeonId: party.dungeonId 
        });
    });

    socket.on('player_attack', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'in_progress') {
            const enemy = party.enemies[data.targetIdx];
            if (enemy && enemy.hp > 0) {
                enemy.hp -= data.dmg; 
                if (enemy.hp < 0) enemy.hp = 0;
                
                // Рассылаем урон всем игрокам в группе
                io.to(data.partyId).emit('enemy_damaged', { 
                    enemyId: data.targetIdx, 
                    newHp: enemy.hp, 
                    attacker: data.attacker, 
                    dmg: data.dmg 
                });
            }
        }
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) {
            socket.emit('left_success');
            return;
        }

        const me = party.members.find(m => m.id === socket.data.charId);
        const wasLeader = me && party.leaderId === me.id;

        party.members = party.members.filter(m => m.id !== socket.data.charId);
        socket.leave(partyId);

        if (party.members.length === 0) {
            delete parties[partyId];
        } else {
            if (wasLeader) {
                party.leaderId = party.members[0].id;
                party.leaderName = party.members[0].name;
            }
            party.members.forEach(member => {
                const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                if (targetSocket) {
                    io.to(targetSocket.id).emit('party_updated', party);
                }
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
            
            party.members.forEach(member => {
                const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                if (targetSocket) {
                    io.to(targetSocket.id).emit('party_updated', party);
                }
            });
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
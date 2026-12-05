const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
// Разрешаем CORS для подключения с любых устройств (для теста)
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; // Хранилище групп в памяти

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    // 1. Привязка charId к сокету (чтобы сервер знал, кто есть кто)
    socket.on('set_char_id', (charId) => {
        socket.data.charId = charId;
        console.log(`[Сокет] Игроку ${socket.id} присвоен charId: ${charId}`);
    });

    // 2. Восстановление сессии при переподключении (если вылетел интернет)
    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        console.log(`[Реконнект] Игрок ${data.name} (${data.charId}) привязан к сокету ${socket.id}`);

        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === data.charId);
            if (member) {
                member.socketId = socket.id;
                member.offline = false;
                console.log(`[Реконнект] Игрок ${data.name} найден в группе ${partyId}.`);
                
                // Отправляем обновление всем в группе
                party.members.forEach(m => {
                    const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === m.id);
                    if (targetSocket) {
                        io.to(targetSocket.id).emit('party_updated', party);
                    }
                });
                break;
            }
        }
    });

    // 3. Создание группы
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
        console.log(`[Создание] ${partyId} создана игроком ${data.name}`);
    });

    // 4. Получение списка групп
    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    // 5. Вход в группу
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
            
            console.log(`[Вход] Игрок ${data.name} вошел в ${data.partyId}. Участников: ${party.members.length}`);

            // Рассылаем обновление всем участникам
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

    // 6. НАЧАЛО БОЯ (САМОЕ ВАЖНОЕ)
    socket.on('start_dungeon', (partyId) => {
        console.log(`[Бой] Запрос на старт для группы ${partyId}`);
        const party = parties[partyId];
        if (!party) return;
        
        // Защита от повторного запуска (чтобы не было бесконечного цикла)
        if (party.status === 'in_progress') {
            console.log(`[Бой] Группа ${partyId} уже в бою.`);
            return;
        }

        party.status = 'in_progress';
        
        // Генерируем врагов на сервере
        party.enemies = [
            { id: 0, name: 'Монстр 1', hp: 150, maxHp: 150, atk: 20, icon: '👹', lvl: 1 },
            { id: 1, name: 'Монстр 2', hp: 150, maxHp: 150, atk: 20, icon: '👹', lvl: 1 },
            { id: 2, name: 'Монстр 3', hp: 150, maxHp: 150, atk: 20, icon: '👹', lvl: 1 }
        ];
        
        // Отправляем данные КАЖДОМУ участнику группы
        party.members.forEach(member => {
            const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
            if (targetSocket) {
                console.log(`[Бой] Отправляем данные боя игроку ${member.name}`);
                io.to(targetSocket.id).emit('dungeon_started', { 
                    dungeonId: party.dungeonId,
                    // Передаем врагов и состав группы, чтобы клиент мог отрисовать бой
                    battleState: {
                        foes: party.enemies,
                        partyMembers: party.members
                    }
                });
            }
        });
    });

    // 7. АТАКА ВРАГА
    socket.on('attack', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'in_progress') {
            const enemy = party.enemies.find(e => e.id === data.enemyId);
            if (enemy && enemy.hp > 0) {
                enemy.hp -= data.dmg; 
                if (enemy.hp < 0) enemy.hp = 0;
                const isDead = enemy.hp === 0;
                
                // Рассылаем всем участникам
                party.members.forEach(member => {
                    const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                    if (targetSocket) {
                        io.to(targetSocket.id).emit('enemy_damaged', { 
                            enemyId: data.enemyId, 
                            newHp: enemy.hp, 
                            isDead: isDead,
                            attacker: data.name, 
                            dmg: data.dmg 
                        });
                    }
                });

                // Если все враги мертвы
                if (party.enemies.every(e => e.hp === 0)) {
                    party.status = 'finished';
                    party.members.forEach(member => {
                        const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                        if (targetSocket) {
                            io.to(targetSocket.id).emit('dungeon_finished');
                        }
                    });
                }
            }
        }
    });

    // 8. Выход из группы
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
            console.log(`[Выход] Группа ${partyId} удалена`);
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

    // 9. Отключение (потеря связи)
    socket.on('disconnect', () => {
        console.log('Игрок отключился:', socket.id);
        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.data.charId);
            if (!me) continue;

            me.offline = true;
            console.log(`[Отключение] ${me.name} отключился, но остался в группе.`);
            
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
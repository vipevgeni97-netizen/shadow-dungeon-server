const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; // Хранилище групп

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    // ⚡ 0. Восстановление сессии по charId (при переподключении)
    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        console.log(`[Реконнект] Игрок ${data.name} (${data.charId}) привязан к сокету ${socket.id}`);

        // Ищем, в какой группе состоит этот игрок
        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === data.charId);
            if (member) {
                member.socketId = socket.id; // Обновляем сокет
                console.log(`[Реконнект] Игрок ${data.name} найден в группе ${partyId}. Сокет обновлен.`);
                
                // Отправляем ему актуальное состояние группы
                socket.emit('party_updated', party);
                
                // И уведомляем остальных (вдруг лидер переподключился)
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

    // 1. Создание группы
    socket.on('create_party', (data) => {
        socket.data.charId = data.charId; // Запоминаем ID на сокете
        socket.data.name = data.name;

        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        parties[partyId] = {
            id: partyId,
            leaderId: data.charId, // ⚡ Лидер теперь по charId
            leaderName: data.name,
            members: [{ 
                id: data.charId, // ⚡ Уникальный ID персонажа
                socketId: socket.id, // Текущий сокет
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,
                cls: data.cls,
                race: data.race
            }],
            status: 'waiting',
            dungeonId: data.dungeonId,
            difficulty: data.difficulty || 'bronze'
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
        console.log(`[Создание] ${partyId} создана игроком ${data.name} (charId: ${data.charId})`);
    });

    // 2. Получение списка групп
    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    // 3. Вход в группу
    socket.on('join_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;

        const party = parties[data.partyId];
        if (party && party.status === 'waiting' && party.members.length < 5) {
            // Проверка на дубликат по charId
            if (party.members.some(m => m.id === data.charId)) {
                return socket.emit('error_msg', 'Вы уже в этой группе!');
            }
            
            party.members.push({ 
                id: data.charId, // ⚡ charId
                socketId: socket.id, // ⚡ актуальный сокет
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,   
                cls: data.cls,   
                race: data.race  
            });
            socket.join(data.partyId);
            
            console.log(`[Вход] Игрок ${data.name} вошел в ${data.partyId}. Теперь участников: ${party.members.length}`);

            // ⚡ РАССЫЛКА ВСЕМ УЧАСТНИКАМ ПО ИХ АКТУАЛЬНЫМ СОКЕТАМ
            party.members.forEach(member => {
                // Ищем актуальный сокет для каждого участника (по charId)
                const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                if (targetSocket) {
                    console.log(`[Вход] Отправляем party_updated игроку ${member.name} (${member.id})`);
                    io.to(targetSocket.id).emit('party_updated', party);
                } else {
                    console.log(`[Вход] ВНИМАНИЕ: Сокет для ${member.name} (${member.id}) не найден!`);
                }
            });

            socket.emit('join_success', party);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // 4. Начало боя
socket.on('start_dungeon', (partyId) => {
    console.log(`[Бой] Запрос на старт для группы ${partyId}`);
    const party = parties[partyId];
    if (!party) {
        console.log(`[Бой] ОШИБКА: Группа ${partyId} не найдена!`);
        return;
    }

    party.status = 'in_progress';
    party.enemies = [
        { id: 0, name: 'Зомби', hp: 1000, maxHp: 1000, atk: 50 }
    ];
    
    // ⚡ РАССЫЛАЕМ ВСЕМ ПО ИХ АКТУАЛЬНЫМ СОКЕТАМ, НАЙДЕННЫМ ПО charId
    party.members.forEach(member => {
        const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
        if (targetSocket) {
            console.log(`[Бой] Отправляем dungeon_started игроку ${member.name} (${member.id})`);
            io.to(targetSocket.id).emit('dungeon_started', { 
                enemies: party.enemies, 
                dungeonId: party.dungeonId 
            });
        } else {
            console.log(`[Бой] ВНИМАНИЕ: Сокет для ${member.name} (${member.id}) не найден!`);
        }
    });
});

    // 5. Атака
    socket.on('attack', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'in_progress') {
            const enemy = party.enemies[data.enemyId];
            if (enemy && enemy.hp > 0) {
                enemy.hp -= data.dmg; 
                if (enemy.hp < 0) enemy.hp = 0;
                // Рассылаем всем в группе
                party.members.forEach(member => {
                    const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                    if (targetSocket) {
                        io.to(targetSocket.id).emit('enemy_damaged', { 
                            enemyId: data.enemyId, 
                            newHp: enemy.hp, 
                            attacker: data.name, 
                            dmg: data.dmg 
                        });
                    }
                });
            }
        }
    });

    // 6. Выход из группы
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
            // Рассылаем оставшимся
            party.members.forEach(member => {
                const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                if (targetSocket) {
                    io.to(targetSocket.id).emit('party_updated', party);
                }
            });
        }
        socket.emit('left_success');
        console.log(`[Выход] Игрок ${me ? me.name : '?'} покинул ${partyId}`);
    });

    // 7. Отключение
    socket.on('disconnect', () => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.data.charId);
            if (!me) continue;

            const wasLeader = party.leaderId === me.id;
            party.members = party.members.filter(m => m.id !== socket.data.charId);

            if (party.members.length === 0) {
                delete parties[partyId];
                console.log(`[Выход] Группа ${partyId} удалена (пуста)`);
            } else {
                if (wasLeader) {
                    party.leaderId = party.members[0].id;
                    party.leaderName = party.members[0].name;
                }
                // Рассылаем оставшимся
                party.members.forEach(member => {
                    const targetSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === member.id);
                    if (targetSocket) {
                        io.to(targetSocket.id).emit('party_updated', party);
                    }
                });
                console.log(`[Выход] Игрок ${me.name} отключился, но группа ${partyId} осталась. Осталось: ${party.members.length}`);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
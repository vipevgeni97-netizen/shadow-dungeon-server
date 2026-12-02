const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; // Хранилище групп в памяти сервера

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    // 1. Создание группы
    socket.on('create_party', (data) => {
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        parties[partyId] = {
            leader: socket.id,
            members: [{ id: socket.id, name: data.name, lvl: data.lvl, cls: data.cls, hp: 1000, hpMax: 1000 }],
            status: 'waiting',
            dungeonId: data.dungeonId,
            difficulty: data.difficulty
        };
        socket.join(partyId);
        socket.emit('party_created', { partyId, party: parties[partyId] });
        console.log(`Группа ${partyId} создана игроком ${data.name}`);
    });

    // 2. Вход в группу
    socket.on('join_party', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'waiting' && party.members.length < 5) {
            party.members.push({ 
                id: socket.id, 
                name: data.name, 
                lvl: data.lvl, 
                cls: data.cls, 
                hp: 1000, 
                hpMax: 1000 
            });
            socket.join(data.partyId);
            io.to(data.partyId).emit('party_updated', party);
            socket.emit('join_success', { partyId: data.partyId, party });
            console.log(`Игрок ${data.name} вступил в группу ${data.partyId}`);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // 3. Поиск случайной группы
    socket.on('find_party', (data) => {
        let foundId = null;
        for (let id in parties) {
            if (parties[id].status === 'waiting' && parties[id].members.length < 5 && id !== data.myPartyId) {
                foundId = id;
                break;
            }
        }
        if (foundId) {
            socket.emit('party_found', { partyId: foundId });
        } else {
            socket.emit('error_msg', 'Свободных групп не найдено.');
        }
    });

    // 4. Начало боя (только для лидера)
    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (party && party.leader === socket.id) {
            party.status = 'in_progress';
            // Генерируем врагов на сервере
            party.enemies = [
                { id: 0, name: 'Зомби', hp: 1000, maxHp: 1000, atk: 50, icon: '🧟', lvl: 1 },
                { id: 1, name: 'Скелет', hp: 800, maxHp: 800, atk: 40, icon: '💀', lvl: 1 }
            ];
            io.to(partyId).emit('dungeon_started', { 
                enemies: party.enemies,
                partyMembers: party.members
            });
            console.log(`Группа ${partyId} начала подземелье`);
        }
    });

    // 5. Игрок атакует
    socket.on('attack', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'in_progress') {
            const enemy = party.enemies.find(e => e.id === data.enemyId);
            if (enemy && enemy.hp > 0) {
                // Сервер сам вычитает урон, защита от читов
                enemy.hp -= data.dmg; 
                if (enemy.hp < 0) enemy.hp = 0;
                
                // Если враг умер
                let isDead = enemy.hp === 0;

                // Рассылаем всем игрокам в группе новые данные
                io.to(data.partyId).emit('enemy_damaged', { 
                    enemyId: data.enemyId, 
                    newHp: enemy.hp, 
                    isDead: isDead,
                    attacker: data.name, 
                    dmg: data.dmg 
                });

                // Если все враги мертвы
                if (party.enemies.every(e => e.hp === 0)) {
                    party.status = 'finished';
                    io.to(data.partyId).emit('dungeon_finished');
                }
            }
        }
    });

    // 6. Чат группы
    socket.on('chat_message', (data) => {
        io.to(data.partyId).emit('new_chat_message', { sender: data.sender, text: data.text });
    });

    // 7. Выход из группы
    socket.on('leave_party', (partyId) => {
        if (parties[partyId]) {
            parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.id);
            socket.leave(partyId);
            if (parties[partyId].members.length === 0) {
                delete parties[partyId]; // Удаляем пустую группу
            } else {
                if (parties[partyId].leader === socket.id) {
                    // Если вышел лидер, передаем лидерство следующему
                    parties[partyId].leader = parties[partyId].members[0].id;
                }
                io.to(partyId).emit('party_updated', parties[partyId]);
            }
        }
    });

    // 8. Отключение игрока
    socket.on('disconnect', () => {
        console.log('Игрок отключился:', socket.id);
        for (let partyId in parties) {
            parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.id);
            if (parties[partyId].members.length === 0) {
                delete parties[partyId];
            } else {
                if (parties[partyId].leader === socket.id) {
                    parties[partyId].leader = parties[partyId].members[0].id;
                }
                io.to(partyId).emit('party_updated', parties[partyId]);
            }
        }
    });
});

// Render требует, чтобы сервер слушал порт из переменной окружения
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; // Хранилище групп в памяти сервера

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    // 1. Получить список открытых групп (для автоподбора)
    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    // 2. Создание группы
    socket.on('create_party', (data) => {
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        parties[partyId] = {
            id: partyId,
            leaderId: data.name,
            leaderName: data.name,
            members: [{ 
                id: socket.id, 
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,   // ⚡ Сохраняем уровень
                cls: data.cls,   // ⚡ Сохраняем класс
                race: data.race  // ⚡ Сохраняем расу
            }],
            status: 'waiting',
            dungeonId: data.dungeonId,
            difficulty: data.difficulty || 'bronze'
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
        console.log(`Группа ${partyId} создана игроком ${data.name}`);
    });

    // 3. Вход в группу по ID
    socket.on('join_party', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'waiting' && party.members.length < 5) {
            // Проверка на дубликат
            if (party.members.some(m => m.id === socket.id)) {
                return socket.emit('error_msg', 'Вы уже в этой группе!');
            }
            
            party.members.push({ 
                id: socket.id, 
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,   // ⚡ Сохраняем уровень
                cls: data.cls,   // ⚡ Сохраняем класс
                race: data.race  // ⚡ Сохраняем расу
            });
            socket.join(data.partyId);
            
            io.to(data.partyId).emit('party_updated', party); // Обновляем у всех
            socket.emit('join_success', party);
            console.log(`Игрок ${data.name} вошел в группу ${data.partyId}`);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // 4. Начало боя (только для лидера)
    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (party && party.leaderId === socket.id) {
            party.status = 'in_progress';
            party.enemies = [
                { id: 0, name: 'Зомби', hp: 1000, maxHp: 1000, atk: 50 }
            ]; // Тестовый моб
            io.to(partyId).emit('dungeon_started', { enemies: party.enemies, dungeonId: party.dungeonId });
            console.log(`Группа ${partyId} начала подземелье`);
        }
    });

    // 5. Атака по врагу (синхронизация урона)
    socket.on('attack', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'in_progress') {
            const enemy = party.enemies[data.enemyId];
            if (enemy && enemy.hp > 0) {
                enemy.hp -= data.dmg; 
                if (enemy.hp < 0) enemy.hp = 0;
                
                // Рассылаем всем игрокам в группе новые данные
                io.to(data.partyId).emit('enemy_damaged', { 
                    enemyId: data.enemyId, 
                    newHp: enemy.hp, 
                    attacker: data.name, 
                    dmg: data.dmg 
                });
            }
        }
    });

    // 6. Выход из группы
    socket.on('leave_party', (partyId) => {
        if (parties[partyId]) {
            parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.id);
            socket.leave(partyId);
            
            if (parties[partyId].members.length === 0) {
                delete parties[partyId]; // Удаляем пустую группу
            } else {
                if (parties[partyId].leaderId === socket.id) {
                    // Если вышел лидер, назначаем нового
                    parties[partyId].leaderId = parties[partyId].members[0].name;
                    parties[partyId].leaderName = parties[partyId].members[0].name;
                }
                io.to(partyId).emit('party_updated', parties[partyId]);
            }
        }
        socket.emit('left_success'); // Подтверждаем выход
    });

    // 7. Отключение (закрытие вкладки / потеря связи)
    socket.on('disconnect', () => {
        for (let partyId in parties) {
            if (parties[partyId].members.some(m => m.id === socket.id)) {
                parties[partyId].members = parties[partyId].members.filter(m => m.id !== socket.id);
                if (parties[partyId].members.length === 0) {
                    delete parties[partyId];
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
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
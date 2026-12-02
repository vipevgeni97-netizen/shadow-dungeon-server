const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; // Хранилище групп в памяти сервера

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    // 1. Получить список открытых групп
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
        console.log(`[Создание] Группа ${partyId} создана игроком ${data.name} (сокет: ${socket.id})`);
    });

    // 3. Вход в группу по ID (вручную)
    socket.on('join_party', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'waiting' && party.members.length < 5) {
            if (party.members.some(m => m.id === socket.id)) {
                return socket.emit('error_msg', 'Вы уже в этой группе!');
            }
            
            party.members.push({ 
                id: socket.id, 
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,   
                cls: data.cls,   
                race: data.race  
            });
            socket.join(data.partyId);
            
            io.to(data.partyId).emit('party_updated', party); 
            socket.emit('join_success', party);
            console.log(`[Вход по ID] Игрок ${data.name} вошел в ${data.partyId}. Теперь участников: ${party.members.length}`);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // 4. Автоматический поиск и вход
    socket.on('auto_join_party', (data) => {
        const availableParty = Object.values(parties).find(p => p.status === 'waiting' && p.members.length < 5);
        
        if (availableParty) {
            if (availableParty.members.some(m => m.id === socket.id)) {
                return socket.emit('error_msg', 'Вы уже в этой группе!');
            }

            availableParty.members.push({ 
                id: socket.id, 
                name: data.name, 
                hp: data.hp, 
                maxHp: data.maxHp,
                lvl: data.lvl,   
                cls: data.cls,   
                race: data.race  
            });
            
            socket.join(availableParty.id);

            io.to(availableParty.id).emit('party_updated', availableParty);
            socket.emit('join_success', availableParty);
            
            console.log(`[Авто-вход] Игрок ${data.name} вошел в ${availableParty.id}. Участников: ${availableParty.members.length}`);
        } else {
            // Если групп нет, создаем новую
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
                    lvl: data.lvl,
                    cls: data.cls,
                    race: data.race
                }],
                status: 'waiting',
                dungeonId: 1,
                difficulty: 'bronze'
            };
            socket.join(partyId);
            socket.emit('party_created', parties[partyId]);
            console.log(`[Авто-вход] Групп не было. Создана новая: ${partyId} игроком ${data.name}`);
        }
    });

    // 5. Начало боя
    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (!party) return;

        party.status = 'in_progress';
        party.enemies = [
            { id: 0, name: 'Зомби', hp: 1000, maxHp: 1000, atk: 50 }
        ];
        
        io.to(partyId).emit('dungeon_started', { enemies: party.enemies, dungeonId: party.dungeonId });
        console.log(`[Бой] Группа ${partyId} начала подземелье. Инициатор: ${socket.id}`);
    });

    // ⚡ ЗАПРОС АКТУАЛЬНОГО СОСТОЯНИЯ ГРУППЫ
    socket.on('get_party_state', (partyId) => {
        const party = parties[partyId];
        if (party) {
            socket.emit('party_updated', party);
        }
    });

    // 6. Атака
    socket.on('attack', (data) => {
        const party = parties[data.partyId];
        if (party && party.status === 'in_progress') {
            const enemy = party.enemies[data.enemyId];
            if (enemy && enemy.hp > 0) {
                enemy.hp -= data.dmg; 
                if (enemy.hp < 0) enemy.hp = 0;
                io.to(data.partyId).emit('enemy_damaged', { 
                    enemyId: data.enemyId, 
                    newHp: enemy.hp, 
                    attacker: data.name, 
                    dmg: data.dmg 
                });
            }
        }
    });

    // 7. Выход из группы (ИСПРАВЛЕНО)
    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) {
            socket.emit('left_success');
            return;
        }

        const me = party.members.find(m => m.id === socket.id);
        const wasLeader = me && party.leaderId === me.name;

        // Удаляем игрока
        party.members = party.members.filter(m => m.id !== socket.id);
        socket.leave(partyId);

        console.log(`[Выход] Игрок ${me ? me.name : 'Неизвестный'} покинул ${partyId}. Осталось: ${party.members.length}`);

        if (party.members.length === 0) {
            delete parties[partyId];
            console.log(`[Выход] Группа ${partyId} удалена (пустая)`);
        } else {
            if (wasLeader) {
                party.leaderId = party.members[0].name;
                party.leaderName = party.members[0].name;
                console.log(`[Выход] Новый лидер в ${partyId}: ${party.leaderId}`);
            }
            // Отправляем обновление оставшимся
            io.to(partyId).emit('party_updated', party);
        }
        
        // Подтверждаем выход тому, кто вышел
        socket.emit('left_success');
    });

    // 8. Отключение
    socket.on('disconnect', () => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.id);
            if (!me) continue;

            const wasLeader = party.leaderId === me.name;
            party.members = party.members.filter(m => m.id !== socket.id);

            if (party.members.length === 0) {
                delete parties[partyId];
            } else {
                if (wasLeader) {
                    party.leaderId = party.members[0].name;
                    party.leaderName = party.members[0].name;
                }
                io.to(partyId).emit('party_updated', party);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
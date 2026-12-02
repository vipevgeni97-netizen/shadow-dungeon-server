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
                lvl: data.lvl,   
                cls: data.cls,   
                race: data.race  
            });
            socket.join(data.partyId);
            
            io.to(data.partyId).emit('party_updated', party); 
            socket.emit('join_success', party);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // ⚡ НОВЫЙ ОБРАБОТЧИК: Автоматический вход в первую доступную группу
    socket.on('auto_join_party', (data) => {
        // Ищем первую группу, которая ждет игроков
        const availableParty = Object.values(parties).find(p => p.status === 'waiting' && p.members.length < 5);
        
        if (availableParty) {
            // Если нашли, заходим в неё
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

            // Отправляем обновление ВСЕМ (и лидеру, и новому игроку)
            io.to(availableParty.id).emit('party_updated', availableParty);
            socket.emit('join_success', availableParty);
            
            console.log(`[Авто-вход] Игрок ${data.name} вошел в группу ${availableParty.id}`);
        } else {
            // Если групп нет, создаем НОВУЮ для этого игрока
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
                dungeonId: 1, // Дефолтное подземелье, если создаем через поиск
                difficulty: 'bronze'
            };
            socket.join(partyId);
            socket.emit('party_created', parties[partyId]);
            console.log(`[Авто-вход] Групп не было, создана новая: ${partyId} игроком ${data.name}`);
        }
    });

    // 4. Начало боя (разрешаем нажать любому, сервер запускает бой)
socket.on('start_dungeon', (partyId) => {
    const party = parties[partyId];
    if (!party) return;

    // ⚡ УБРАЛИ ПРОВЕРКУ НА ЛИДЕРА. Теперь любой из группы может начать.
    party.status = 'in_progress';
    party.enemies = [
        { id: 0, name: 'Зомби', hp: 1000, maxHp: 1000, atk: 50 }
    ];
    
    // Отправляем сигнал всем игрокам в группе, что бой начался
    io.to(partyId).emit('dungeon_started', { enemies: party.enemies, dungeonId: party.dungeonId });
    console.log(`Группа ${partyId} начала подземелье (инициатор: ${socket.id})`);
});
// ⚡ Запрос актуального состояния группы (для принудительного обновления)
socket.on('get_party_state', (partyId) => {
    const party = parties[partyId];
    if (party) {
        socket.emit('party_updated', party);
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
        const party = parties[partyId];
        if (!party) return socket.emit('left_success');   // группы уже нет — молча выходим

        const me = party.members.find(m => m.id === socket.id);
        const wasLeader = me && party.leaderId === me.name;

        party.members = party.members.filter(m => m.id !== socket.id);
        socket.leave(partyId);

        if (party.members.length === 0) {
            delete parties[partyId];
        } else {
            if (wasLeader) {
                party.leaderId = party.members[0].name;
                party.leaderName = party.members[0].name;
            }
            io.to(partyId).emit('party_updated', party);
        }
        socket.emit('left_success');
    });

    // 7. Отключение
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

}); // ⚡ ВАЖНО: Эта скобка закрывает io.on('connection')

// ⚡ ВАЖНО: Запуск сервера
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {}; // Хранилище групп

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    // 1. Создание группы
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
        console.log(`[Создание] ${partyId} создана игроком ${data.name}`);
    });

    // 2. Получение списка групп
    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    // 3. Вход в группу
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
            
            // Отправляем обновление всем в комнате
            io.to(data.partyId).emit('party_updated', party); 
            
            // Жестко отправляем лидеру лично
            const leaderMember = party.members.find(m => m.name === party.leaderId);
            if (leaderMember) {
                io.to(leaderMember.id).emit('party_updated', party);
            }

            socket.emit('join_success', party);
            console.log(`[Вход] Игрок ${data.name} вошел в ${data.partyId}. Теперь участников: ${party.members.length}`);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // 4. Начало боя (БЕЗ ПРОВЕРКИ НА ЛИДЕРА)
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
        
        // Жесткая рассылка всем участникам по их ID
        party.members.forEach(member => {
            console.log(`[Бой] Отправляем dungeon_started игроку ${member.name} (${member.id})`);
            io.to(member.id).emit('dungeon_started', { 
                enemies: party.enemies, 
                dungeonId: party.dungeonId 
            });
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
        if (!party) {
            socket.emit('left_success');
            return;
        }

        const me = party.members.find(m => m.id === socket.id);
        const wasLeader = me && party.leaderId === me.name;

        party.members = party.members.filter(m => m.id !== socket.id);
        socket.leave(partyId);

        if (party.members.length === 0) {
            delete parties[partyId];
            console.log(`[Выход] Группа ${partyId} удалена`);
        } else {
            if (wasLeader) {
                party.leaderId = party.members[0].name;
                party.leaderName = party.members[0].name;
            }
            io.to(partyId).emit('party_updated', party);
            
            const leaderMember = party.members.find(m => m.name === party.leaderId);
            if (leaderMember) {
                io.to(leaderMember.id).emit('party_updated', party);
            }
        }
        socket.emit('left_success');
        console.log(`[Выход] Игрок ${me ? me.name : '?'} покинул ${partyId}`);
    });

    // 7. Отключение (с защитой от удаления группы)
    socket.on('disconnect', () => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.id);
            if (!me) continue;

            const wasLeader = party.leaderId === me.name;
            party.members = party.members.filter(m => m.id !== socket.id);

            // Если группа пустая — удаляем
            if (party.members.length === 0) {
                delete parties[partyId];
                console.log(`[Выход] Группа ${partyId} удалена (пуста)`);
            } else {
                // Если кто-то остался — не удаляем, просто назначаем нового лидера
                if (wasLeader) {
                    party.leaderId = party.members[0].name;
                    party.leaderName = party.members[0].name;
                }
                io.to(partyId).emit('party_updated', party);
                
                const leaderMember = party.members.find(m => m.name === party.leaderId);
                if (leaderMember) {
                    io.to(leaderMember.id).emit('party_updated', party);
                }
                console.log(`[Выход] Игрок ${me.name} отключился, но группа ${partyId} осталась. Осталось: ${party.members.length}`);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
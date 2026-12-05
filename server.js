const express = require('express');
const http = require('http');
const { Server } = require("socket.io");
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    },
    transports: ['websocket', 'polling']
});

// ================= ХРАНИЛИЩА ДАННЫХ =================
const parties = {}; // { partyId: { id, leaderId, leaderName, dungeonId, difficulty, members: [], status } }
const battles = {}; // { partyId: { foes: [], partyMembers: [] } }
const players = {}; // { socketId: { charId, name, partyId } }

// ================= ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ =================
function generateId() {
    return Math.random().toString(36).substring(2, 10);
}

// Генерация монстров для подземелья (серверная, чтобы все видели одинаковых)
function generateMonsters(dungeonId, difficulty) {
    const foes = [];
    const count = 3; // Для теста генерируем 3 монстра
    const mult = difficulty === 'bronze' ? 1 : (difficulty === 'silver' ? 2 : 4);

    for (let i = 0; i < count; i++) {
        const hpMax = Math.floor((100 + dungeonId * 50) * mult);
        foes.push({
            id: 'foe_' + i + '_' + Date.now(), // Уникальный ID монстра
            name: 'Монстр ' + (i + 1),
            icon: '🧟',
            hp: hpMax,
            hpMax: hpMax,
            atk: 10 * mult,
            def: 5 * mult,
            lvl: dungeonId,
            dead: false
        });
    }
    return foes;
}

// ================= SOCKET.IO ЛОГИКА =================
io.on('connection', (socket) => {
    console.log('🔌 Подключен игрок:', socket.id);

    // Сохранение ID персонажа
    socket.on('set_char_id', (charId) => {
        if (!players[socket.id]) players[socket.id] = {};
        players[socket.id].charId = charId;
    });

    socket.on('reconnect_player', (data) => {
        if (!players[socket.id]) players[socket.id] = {};
        players[socket.id].charId = data.charId;
        players[socket.id].name = data.name;
    });

    // --- УПРАВЛЕНИЕ ГРУППАМИ ---
    socket.on('create_party', (data) => {
        const partyId = generateId();
        const newParty = {
            id: partyId,
            leaderId: data.charId,
            leaderName: data.name,
            dungeonId: data.dungeonId,
            difficulty: data.difficulty,
            status: 'waiting',
            members: [{
                id: data.charId,
                socketId: socket.id,
                name: data.name,
                hp: data.hp,
                hpMax: data.maxHp,
                lvl: data.lvl,
                cls: data.cls,
                race: data.race,
                dead: false
            }]
        };

        parties[partyId] = newParty;
        players[socket.id] = { ...players[socket.id], partyId: partyId, charId: data.charId };
        socket.join(partyId);

        socket.emit('party_created', newParty);
        console.log(`👑 Создана группа ${partyId} (Лидер: ${data.name})`);
    });

    socket.on('get_parties', () => {
        // Отправляем только те группы, которые еще не начали бой
        const list = Object.values(parties).filter(p => p.status === 'waiting');
        socket.emit('parties_list', list);
    });

    socket.on('join_party', (data) => {
        const party = parties[data.partyId];
        if (!party) return socket.emit('error_msg', 'Группа не найдена!');
        if (party.members.length >= 5) return socket.emit('error_msg', 'Группа заполнена!');

        // Проверка, нет ли уже этого игрока в группе
        if (!party.members.find(m => m.id === data.charId)) {
            party.members.push({
                id: data.charId,
                socketId: socket.id,
                name: data.name,
                hp: data.hp,
                hpMax: data.maxHp,
                lvl: data.lvl,
                cls: data.cls,
                race: data.race,
                dead: false
            });
        }

        players[socket.id] = { ...players[socket.id], partyId: party.id, charId: data.charId };
        socket.join(party.id);

        socket.emit('join_success', party);
        io.to(party.id).emit('party_updated', party);
        console.log(`🤝 ${data.name} вступил в группу ${party.id}`);
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) return;

        const leavingMember = party.members.find(m => m.socketId === socket.id);
        if (!leavingMember) return;

        // Если уходит лидер — распускаем группу
        if (leavingMember.id === party.leaderId) {
            io.to(partyId).emit('error_msg', 'Лидер распустил группу.');
            party.members.forEach(m => {
                const s = io.sockets.sockets.get(m.socketId);
                if (s) s.leave(partyId);
            });
            delete parties[partyId];
            delete battles[partyId];
        } else {
            // Если уходит обычный участник
            party.members = party.members.filter(m => m.socketId !== socket.id);
            socket.leave(partyId);
            io.to(partyId).emit('party_updated', party);
        }

        socket.emit('left_success');
        if (players[socket.id]) delete players[socket.id].partyId;
    });

    // --- ЗАПУСК БОЯ ---
    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (!party) return;

        party.status = 'in_progress';

        // Генерируем врагов ОДИН РАЗ на сервере
        const foes = generateMonsters(party.dungeonId, party.difficulty);

        // Создаем стейт боя
        battles[partyId] = {
            foes: foes,
            partyMembers: party.members
        };

        // Отправляем всем в группе команду начать бой с ОДИНАКОВЫМИ монстрами
        io.to(partyId).emit('dungeon_started', {
            dungeonId: party.dungeonId,
            battleState: battles[partyId]
        });

        console.log(`⚔️ Бой начат в группе ${partyId}. Монстров: ${foes.length}`);
    });

    // --- АТАКА ИГРОКА ---
    socket.on('player_attack', (data) => {
        const { partyId, enemyId, dmg, attacker } = data;
        const battle = battles[partyId];
        if (!battle) return;

        const foe = battle.foes.find(f => f.id === enemyId);
        if (foe && !foe.dead) {
            foe.hp = Math.max(0, foe.hp - dmg);
            if (foe.hp <= 0) foe.dead = true;

            // Рассылаем всем в группе новый HP монстра
            io.to(partyId).emit('enemy_damaged', {
                enemyId: enemyId,
                newHp: foe.hp,
                dmg: dmg,
                attacker: attacker
            });
        }
    });

    // --- ОБНОВЛЕНИЕ HP ИГРОКА (когда его бьют) ---
    socket.on('update_player_hp', (data) => {
        const { partyId, charId, newHp } = data;
        const battle = battles[partyId];
        if (battle) {
            const player = battle.partyMembers.find(p => p.id === charId);
            if (player) {
                player.hp = newHp;
                // Рассылаем обновление всем
                io.to(partyId).emit('player_hp_updated', { charId, newHp });
            }
        }
    });

    // --- ОТКЛЮЧЕНИЕ ---
    socket.on('disconnect', () => {
        console.log('❌ Отключен:', socket.id);
        const p = players[socket.id];
        if (p && p.partyId) {
            const partyId = p.partyId;
            const party = parties[partyId];
            
            if (party) {
                // Если отключился лидер, удаляем группу
                if (party.leaderId === p.charId) {
                    io.to(partyId).emit('error_msg', 'Лидер отключился. Группа распущена.');
                    delete parties[partyId];
                    delete battles[partyId];
                } else {
                    // Если обычный игрок, просто убираем его
                    party.members = party.members.filter(m => m.socketId !== socket.id);
                    io.to(partyId).emit('party_updated', party);
                }
            }
        }
        delete players[socket.id];
    });
});

// Запуск сервера
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Сервер запущен на порту ${PORT}`);
});
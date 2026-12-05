const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    transports: ['websocket', 'polling']
});

// ================= ХРАНИЛИЩА ДАННЫХ =================
const parties = {}; // { partyId: { id, leaderId, leaderName, dungeonId, difficulty, members: [], status } }
const battles = {}; // { partyId: { foes: [], partyMembers: [] } }
const players = {}; // { socketId: { charId, name, partyId } }

function generateId() {
    return Math.random().toString(36).substring(2, 10);
}

// Генерация монстров на сервере (чтобы у всех были одинаковые)
function generateMonsters(dungeonId, difficulty) {
    const foes = [];
    const count = 3; // Для теста
    const mult = difficulty === 'bronze' ? 1 : difficulty === 'silver' ? 2 : 4;

    for (let i = 0; i < count; i++) {
        const hpMax = Math.floor((100 + dungeonId * 50) * mult);
        foes.push({
            id: 'foe_' + i + '_' + Date.now(),
            name: 'Монстр ' + (i + 1),
            icon: '👹',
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

io.on('connection', (socket) => {
    console.log('🔌 Подключен игрок:', socket.id);

    socket.on('set_char_id', (charId) => {
        if (!players[socket.id]) players[socket.id] = {};
        players[socket.id].charId = charId;
    });

    socket.on('reconnect_player', (data) => {
        if (!players[socket.id]) players[socket.id] = {};
        players[socket.id].charId = data.charId;
        players[socket.id].name = data.name;

        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === data.charId);
            if (member) {
                member.socketId = socket.id;
                players[socket.id].partyId = partyId;
                socket.join(partyId);
                socket.emit('join_success', party);
                io.to(partyId).emit('party_updated', party);
                break;
            }
        }
    });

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
                id: data.charId, socketId: socket.id, name: data.name,
                hp: data.hp, hpMax: data.maxHp, lvl: data.lvl, cls: data.cls, race: data.race, dead: false
            }]
        };
        parties[partyId] = newParty;
        players[socket.id] = { ...players[socket.id], partyId, charId: data.charId };
        socket.join(partyId);
        socket.emit('party_created', newParty);
    });

    socket.on('get_parties', () => {
        const list = Object.values(parties).filter(p => p.status === 'waiting');
        socket.emit('parties_list', list);
    });

    socket.on('join_party', (data) => {
        const party = parties[data.partyId];
        if (!party) return socket.emit('error_msg', 'Группа не найдена!');
        if (party.members.length >= 5) return socket.emit('error_msg', 'Группа заполнена!');

        if (!party.members.find(m => m.id === data.charId)) {
            party.members.push({
                id: data.charId, socketId: socket.id, name: data.name,
                hp: data.hp, hpMax: data.maxHp, lvl: data.lvl, cls: data.cls, race: data.race, dead: false
            });
        }

        players[socket.id] = { ...players[socket.id], partyId: party.id, charId: data.charId };
        socket.join(party.id);
        socket.emit('join_success', party);
        io.to(party.id).emit('party_updated', party);
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) return;

        const leavingMember = party.members.find(m => m.socketId === socket.id);
        if (!leavingMember) return;

        if (leavingMember.id === party.leaderId) {
            io.to(partyId).emit('error_msg', 'Лидер распустил группу.');
            delete parties[partyId];
            delete battles[partyId];
        } else {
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

        const player = players[socket.id];
        if (!player || player.charId !== party.leaderId) {
            return socket.emit('error_msg', 'Только лидер может начать бой!');
        }

        if (party.status === 'in_progress') return;
        party.status = 'in_progress';

        const foes = generateMonsters(party.dungeonId, party.difficulty);
        battles[partyId] = { foes, partyMembers: party.members };

        // 1. Отправляем dungeon_started (основное событие)
        io.to(partyId).emit('dungeon_started', {
            dungeonId: party.dungeonId,
            battleState: battles[partyId]
        });

        // 2. ⚡ ДУБЛИРУЮЩЕЕ СОБЫТИЕ (на случай если первое потеряется)
        io.to(partyId).emit('party_updated', party);
        
        console.log(`⚔️ Бой начат в группе ${partyId}`);
    });

    socket.on('player_attack', (data) => {
        const { partyId, enemyId, dmg, attacker } = data;
        const battle = battles[partyId];
        if (!battle) return;

        const foe = battle.foes.find(f => f.id === enemyId);
        if (foe && !foe.dead) {
            foe.hp = Math.max(0, foe.hp - dmg);
            if (foe.hp <= 0) foe.dead = true;
            io.to(partyId).emit('enemy_damaged', { enemyId, newHp: foe.hp, dmg, attacker });
        }
    });

    socket.on('disconnect', () => {
        console.log('❌ Отключен:', socket.id);
        const p = players[socket.id];
        if (p && p.partyId) {
            const partyId = p.partyId;
            const party = parties[partyId];
            if (party) {
                if (party.leaderId === p.charId) {
                    io.to(partyId).emit('error_msg', 'Лидер отключился. Группа распущена.');
                    delete parties[partyId];
                    delete battles[partyId];
                } else {
                    party.members = party.members.filter(m => m.socketId !== socket.id);
                    io.to(partyId).emit('party_updated', party);
                }
            }
        }
        delete players[socket.id];
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Сервер запущен на порту ${PORT}`);
});
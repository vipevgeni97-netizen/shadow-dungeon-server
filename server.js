const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { DUNGEONS, generateBossLoot } = require('./gameData.js');
const { createClient } = require('@supabase/supabase-js'); // ⚡ Подключаем Supabase

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// ⚡ Инициализация Supabase (берет ключи из настроек Render)
const supabaseUrl = process.env.SUPABASE_URL; 
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const parties = {};

// ⚡ ФУНКЦИЯ СОХРАНЕНИЯ В БАЗУ (с защитой)
async function saveToDB() {
    if (!supabase) return;
    try {
        const partiesArray = Object.values(parties);
        if (partiesArray.length === 0) return;
        
        for (const p of partiesArray) {
            // ⚡ Проверяем, что группа существует и у неё есть ID
            if (p && p.id) { 
                await supabase.from('active_parties').upsert({ id: p.id, data: p });
            }
        }
        console.log(`💾 Данные (${partiesArray.length} групп) сохранены в БД`);
    } catch (e) {
        console.error('❌ Ошибка сохранения в БД:', e.message);
    }
}

// ⚡ ФУНКЦИЯ ЗАГРУЗКИ ИЗ БАЗЫ ПРИ СТАРТЕ (с защитой)
async function loadFromDB() {
    if (!supabase) return;
    try {
        const { data, error } = await supabase.from('active_parties').select('*');
        if (error) throw error;
        
        let loadedCount = 0;
        data.forEach(row => {
            // ⚡ Проверяем, что data не пустая
            if (row.data && row.data.id) {
                parties[row.id] = row.data;
                loadedCount++;
            }
        });
        console.log(`📦 Загружено ${loadedCount} групп из БД при старте.`);
        
        // ⚡ Запускаем таймеры для тех боев, что были в процессе
        for (const pId in parties) {
            if (parties[pId] && parties[pId].status === 'in_progress') {
                startEnemyTurnLoop(pId);
                console.log(`🔄 Возобновлен бой в группе ${pId}`);
            }
        }
    } catch (e) {
        console.error('❌ Ошибка загрузки из БД:', e.message);
    }
}

// Запускаем загрузку при старте сервера
loadFromDB();

// Автосохранение каждые 10 секунд (на случай, если HP изменилось)
setInterval(saveToDB, 10000);


io.on('connection', (socket) => {
    console.log('🔌 Игрок подключился:', socket.id);

    socket.on('set_char_id', (charId) => { socket.data.charId = charId; });

    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        
        let party = null;
        for (const pId in parties) {
            if (parties[pId].members.some(m => m.id === data.charId)) {
                party = parties[pId];
                break;
            }
        }

        if (party) {
            const member = party.members.find(m => m.id === data.charId);
            member.socketId = socket.id;
            member.offline = false;
            socket.join(party.id);
            
            socket.emit('party_updated', party);
            if (party.status === 'in_progress') {
                socket.emit('sync_battle_state', {
                    foes: party.enemies,
                    partyMembers: party.members
                });
            }
        } else {
            socket.emit('left_success');
        }
    });

    socket.on('create_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();

        parties[partyId] = {
            id: partyId, leaderId: data.charId, leaderName: data.name,
            members: [{ 
                id: data.charId, socketId: socket.id, name: data.name, 
                hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, 
                cls: data.cls, race: data.race, 
                atk: data.atk, def: data.def, crit: data.crit, 
                offline: false, dead: false
            }],
            status: 'waiting', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze',
            currentStage: 0, wave: 0, enemies: [], bossPhase: false, bossTurn: 0
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
        saveToDB();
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
            if (party.members.some(m => m.id === data.charId)) return socket.emit('error_msg', 'Вы уже в этой группе!');
            party.members.push({ 
                id: data.charId, socketId: socket.id, name: data.name, 
                hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, 
                cls: data.cls, race: data.race, 
                atk: data.atk, def: data.def, crit: data.crit, 
                offline: false, dead: false 
            });
            socket.join(data.partyId);
            broadcastToParty(party, 'party_updated', party);
            socket.emit('join_success', party);
            saveToDB();
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (!party || party.leaderId !== socket.data.charId || party.status === 'in_progress') return;

        party.status = 'in_progress';
        party.currentStage = 0;
        party.wave = 0;
        party.bossPhase = false;
        party.bossTurn = 0;
        party.dungeonData = DUNGEONS.find(d => d.id === party.dungeonId) || DUNGEONS[0];

        party.members.forEach(m => { m.hp = m.maxHp; m.dead = false; });

        spawnWave(party);

        broadcastToParty(party, 'dungeon_started', { 
            dungeonId: party.dungeonId, 
            battleState: { 
                foes: party.enemies, 
                partyMembers: party.members,
                dungeonName: party.dungeonData.name,
                wave: 1
            } 
        });

        startEnemyTurnLoop(partyId);
        saveToDB();
    });

    socket.on('request_battle_state', () => {
        let party = null;
        for (const pId in parties) {
            if (parties[pId].members.some(m => m.id === socket.data.charId)) {
                party = parties[pId];
                break;
            }
        }

        if (!party || party.status !== 'in_progress') {
            socket.emit('party_lost'); 
            return;
        }
        
        socket.emit('sync_battle_state', {
            foes: party.enemies,
            partyMembers: party.members
        });
    });

    socket.on('player_attack', (data) => {
        let party = null;
        for (const pId in parties) {
            if (parties[pId].members.some(m => m.id === socket.data.charId)) {
                party = parties[pId];
                break;
            }
        }

        if (!party || party.status !== 'in_progress') {
            socket.emit('party_lost'); 
            return;
        }

        const attacker = party.members.find(m => m.id === socket.data.charId) || party.members[0];
        if (!attacker || attacker.dead) return;

        let enemy = party.enemies.find(e => e.id === data.enemyId && e.hp > 0);
        if (!enemy) enemy = party.enemies.find(e => e.hp > 0); 
        
        if (!enemy) return; 

        let dmg = Math.max(1, Math.round((data.playerAtk || 10) * (0.85 + Math.random() * 0.3) - enemy.def * 0.6));
        const isCrit = Math.random() < (attacker.crit || 0.05);
        if (isCrit) dmg = Math.floor(dmg * 1.7);

        enemy.hp = Math.max(0, enemy.hp - dmg);
        if (enemy.hp === 0) enemy.dead = true;

        broadcastToParty(party, 'enemy_hit', { 
            enemyId: enemy.id, newHp: enemy.hp, isDead: enemy.dead, 
            attackerName: attacker.name, dmg: dmg, isCrit: isCrit 
        });

        checkWaveCleared(party);
    });

    socket.on('use_skill', (data) => {
        let party = null;
        for (const pId in parties) {
            if (parties[pId].members.some(m => m.id === socket.data.charId)) {
                party = parties[pId];
                break;
            }
        }

        if (!party || party.status !== 'in_progress') {
            socket.emit('party_lost');
            return;
        }

        const attacker = party.members.find(m => m.id === socket.data.charId) || party.members[0];
        if (!attacker || attacker.dead) return;

        let enemy = party.enemies.find(e => e.id === data.targetId && e.hp > 0);
        if (!enemy) enemy = party.enemies.find(e => e.hp > 0);
        if (!enemy) return;

        let dmg = Math.max(1, Math.round((data.playerAtk || 10) * 2.0 - enemy.def * 0.5));
        enemy.hp = Math.max(0, enemy.hp - dmg);
        if (enemy.hp === 0) enemy.dead = true;

        broadcastToParty(party, 'enemy_hit', { 
            enemyId: enemy.id, newHp: enemy.hp, isDead: enemy.dead, 
            attackerName: `${data.casterName} (Скилл)`, dmg: dmg, isCrit: false 
        });

        checkWaveCleared(party);
    });

    socket.on('sync_hp', (data) => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === socket.data.charId);
            if (member) {
                member.hp = data.hp;
                member.maxHp = data.maxHp || member.maxHp;
                broadcastToParty(party, 'party_updated', party);
                break;
            }
        }
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) { socket.emit('left_success'); return; }
        party.members = party.members.filter(m => m.id !== socket.data.charId);
        socket.leave(partyId);
        if (party.members.length === 0) { 
            delete parties[partyId]; 
            // ⚡ Удаляем группу из БД
            supabase.from('active_parties').delete().eq('id', partyId).then(); 
        }
        else {
            if (party.leaderId === socket.data.charId) { party.leaderId = party.members[0].id; party.leaderName = party.members[0].name; }
            broadcastToParty(party, 'party_updated', party);
            saveToDB();
        }
        socket.emit('left_success');
    });

    socket.on('disconnect', () => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.data.charId);
            if (!me) continue;
            me.offline = true;
            broadcastToParty(party, 'party_updated', party);
        }
    });
});

// ================= ЛОГИКА =================

function spawnWave(party) {
    if (party.status !== 'in_progress') return;
    const d = party.dungeonData;
    const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
    const waveDef = d.waves[party.wave] || { count: 3, note: 'Финальная волна' };

    party.enemies = [];
    for (let i = 0; i < waveDef.count; i++) {
        const mobTemplate = d.mobs[Math.floor(Math.random() * d.mobs.length)];
        const mobIcon = d.micons[Math.floor(Math.random() * d.micons.length)];

        const hpMax = Math.floor((30 + 12 * d.mult) * 10 * diffMult);
        const atk = Math.floor((7 + 2.2 * d.mult) * 2 * diffMult);

        party.enemies.push({
            id: Date.now() + Math.random(), name: mobTemplate, icon: mobIcon,
            hp: hpMax, maxHp: hpMax, atk: atk, def: Math.floor(d.mult * 2 * diffMult),
            lvl: party.members[0] ? (party.members[0].lvl || 1) : 1, dead: false,
            gold: 10 + Math.floor(d.mult * 5), xp: 5 + Math.floor(d.mult * 2)
        });
    }
    broadcastToParty(party, 'wave_spawned', { wave: party.wave + 1, enemies: party.enemies, note: waveDef.note });
    saveToDB();
}

function checkWaveCleared(party) {
    if (party.status !== 'in_progress') return;
    
    const allDead = party.enemies.every(e => e.hp <= 0 || e.dead);
    if (party.enemies.length > 0 && allDead) {
        party.wave++;
        const d = party.dungeonData;

        if (party.wave >= (d.waves ? d.waves.length : 0)) {
            spawnBoss(party);
        } else {
            saveToDB();
            setTimeout(() => spawnWave(party), 3000);
        }
    }
}

function spawnBoss(party) {
    if (party.status !== 'in_progress') return;
    const d = party.dungeonData;
    const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
    const hpMax = Math.floor((150 + 70 * d.mult) * 2.3 * 10 * diffMult);

    party.enemies = [{
        id: Date.now() + Math.random(), name: d.boss, icon: d.bicon,
        hp: hpMax, maxHp: hpMax, atk: Math.floor((12 + 5.5 * d.mult) * 1.55 * 2 * diffMult),
        def: Math.floor((4 + 2.5 * d.mult) * 1.3 * diffMult), lvl: (party.members[0] ? (party.members[0].lvl || 1) : 1) + 3,
        dead: false, boss: true
    }];

    party.bossPhase = true; 
    party.bossTurn = 0;

    broadcastToParty(party, 'boss_spawned', { boss: party.enemies[0] });
    saveToDB();
}

function startEnemyTurnLoop(partyId) {
    const party = parties[partyId];
    if (!party) return;

    if (party.enemyInterval) clearInterval(party.enemyInterval);

    party.enemyInterval = setInterval(() => {
        if (party.status !== 'in_progress') { clearInterval(party.enemyInterval); return; }

        const aliveEnemies = party.enemies.filter(e => e.hp > 0);
        const alivePlayers = party.members.filter(m => !m.dead && m.hp > 0);

        if (aliveEnemies.length === 0 || alivePlayers.length === 0) return;

        const enemy = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
        const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];

        let dmg = Math.max(1, Math.round(enemy.atk * (0.8 + Math.random() * 0.4) - (target.def || 0) * 0.5));
        target.hp = Math.max(0, target.hp - dmg);
        if (target.hp === 0) target.dead = true;

        broadcastToParty(party, 'player_hit', { 
            targetId: target.id, newHp: target.hp, isDead: target.dead, attackerName: enemy.name, dmg: dmg 
        });

        if (party.members.every(p => p.dead)) {
            party.status = 'finished';
            broadcastToParty(party, 'party_failed');
            clearInterval(party.enemyInterval);
            
            // ⚡ Удаляем завершенный бой из БД
            supabase.from('active_parties').delete().eq('id', partyId).then();
        } else {
            checkWaveCleared(party); 
        }
    }, 4000);
}

function broadcastToParty(party, event, data) {
    io.to(party.id).emit(event, data);
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
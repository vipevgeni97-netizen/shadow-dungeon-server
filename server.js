const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { DUNGEONS, generateBossLoot } = require('./gameData.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const parties = {};

io.on('connection', (socket) => {
    console.log('🔌 Игрок подключился:', socket.id);

    socket.on('set_char_id', (charId) => { 
        socket.data.charId = charId; 
        console.log(`🆔 Установлен charId: ${charId} для сокета ${socket.id}`);
    });
    
    // ⚡ ВОССТАНОВЛЕНИЕ ПОСЛЕ РЕКОННЕКТА (Обновление страницы)
    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        console.log(`🔄 Реконнект игрока: ${data.name} (${data.charId}). Ищем группу: ${data.partyId || 'не указана'}`);
        
        let targetPartyId = data.partyId;
        
        if (!targetPartyId) {
            for (const pId in parties) {
                if (parties[pId].members.some(m => m.id === data.charId)) {
                    targetPartyId = pId;
                    break;
                }
            }
        }

        if (targetPartyId && parties[targetPartyId]) {
            const party = parties[targetPartyId];
            const member = party.members.find(m => m.id === data.charId);
            
            if (member) {
                member.socketId = socket.id;
                member.offline = false;
                socket.join(targetPartyId);
                broadcastToParty(party, 'party_updated', party);
                socket.emit('party_updated', party);
                
                // ⚡ ВОССТАНОВЛЕНИЕ БОЯ (Если он идет)
                if (party.status === 'in_progress') {
                    socket.emit('dungeon_resumed', {
                        battleState: {
                            foes: party.enemies,
                            partyMembers: party.members,
                            dungeonName: party.dungeonData ? party.dungeonData.name : 'Подземелье',
                            wave: party.wave + 1
                        }
                    });
                    console.log(`🔄 Игрок ${data.name} возвращен в бой.`);
                }
                
            } else {
                party.members.push({ 
                    id: data.charId, socketId: socket.id, name: data.name, 
                    hp: data.hp || 1000, maxHp: data.maxHp || 1000, lvl: data.lvl || 1, 
                    cls: data.cls || 'warrior', race: data.race || 'human', 
                    atk: data.atk || 10, def: data.def || 5, crit: data.crit || 0.05, 
                    equip: data.equip || {}, 
                    offline: false, dead: false 
                });
                socket.join(targetPartyId);
                broadcastToParty(party, 'party_updated', party);
                socket.emit('party_updated', party);
                console.log(`✅ Игрок ${data.name} добавлен в группу ${targetPartyId}`);
            }
        } else {
            socket.emit('left_success');
        }
    });

    // ⚡ СОЗДАНИЕ ГРУППЫ
    socket.on('create_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        
        parties[partyId] = {
            id: partyId, 
            leaderId: data.charId, 
            leaderName: data.name,
            members: [{ 
                id: data.charId, socketId: socket.id, name: data.name, 
                hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, 
                cls: data.cls, race: data.race, 
                atk: data.atk, def: data.def, crit: data.crit, 
                equip: data.equip || {},
                offline: false, dead: false
            }],
            status: 'waiting', 
            dungeonId: data.dungeonId, 
            difficulty: data.difficulty || 'bronze',
            currentStage: 0, wave: 0, enemies: [], bossPhase: false, bossTurn: 0
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
        console.log(`👑 Создана группа ${partyId} лидером ${data.name}`);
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
                equip: data.equip || {}, 
                offline: false, dead: false 
            });
            socket.join(data.partyId);
            broadcastToParty(party, 'party_updated', party);
            socket.emit('join_success', party);
            console.log(`🤝 Игрок ${data.name} вступил в группу ${data.partyId}`);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    // ⚡ СТАРТ ПОДЗЕМЕЛЬЯ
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
        console.log(`⚔️ Бой начат в группе ${partyId}`);
    });

    // ⚡ АТАКА (С защитой от падений)
    socket.on('player_attack', (data) => {
        try {
            if (!socket.data.charId && data.charId) {
                socket.data.charId = data.charId;
            }
            console.log('📥 Получена атака. Отправитель:', socket.data.charId);
            
            let party = null;
            for (const pId in parties) {
                if (parties[pId].members.some(m => m.id === socket.data.charId)) {
                    party = parties[pId];
                    break;
                }
            }
            
            if (!party) { 
                console.log('❌ Группа не найдена для', socket.data.charId); 
                socket.emit('party_lost');
                return; 
            }
            if (party.status !== 'in_progress') { 
                console.log('❌ Бой не идет'); 
                return; 
            }

            const attacker = party.members.find(m => m.id === socket.data.charId) || party.members[0];
            if (!attacker || attacker.dead) { 
                console.log('❌ Атакующий мертв'); 
                return; 
            }

            let enemy = party.enemies.find(e => e.id === data.enemyId && e.hp > 0);
            if (!enemy) enemy = party.enemies.find(e => e.hp > 0); 
            if (!enemy) { 
                console.log('❌ Нет живых врагов'); 
                return; 
            }

            const baseAtk = data.playerAtk || attacker.atk || 10;
            let dmg = Math.max(1, Math.round(baseAtk * (0.85 + Math.random() * 0.3) - enemy.def * 0.6));
            const isCrit = Math.random() < (attacker.crit || 0.05);
            if (isCrit) dmg = Math.floor(dmg * 1.7);

            enemy.hp = Math.max(0, enemy.hp - dmg);
            if (enemy.hp === 0) enemy.dead = true;

            console.log(`💥 ${attacker.name} наносит ${dmg} урона ${enemy.name}`);

            broadcastToParty(party, 'enemy_hit', { 
                enemyId: enemy.id, newHp: enemy.hp, isDead: enemy.dead, 
                attackerName: attacker.name, dmg: dmg, isCrit: isCrit 
            });
        } catch (err) {
            console.error('❌ Ошибка в player_attack:', err);
        }
    });

    // ⚡ СКИЛЛЫ (С защитой от падений)
    socket.on('use_skill', (data) => {
        try {
            if (!socket.data.charId && data.charId) {
                socket.data.charId = data.charId;
            }
            
            console.log('📥 Получен скилл:', data.skillId, 'от', socket.data.charId);
            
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

            const baseAtk = data.playerAtk || attacker.atk || 10;
            let dmg = Math.max(1, Math.round(baseAtk * 2.0 - enemy.def * 0.5));
            enemy.hp = Math.max(0, enemy.hp - dmg);
            if (enemy.hp === 0) enemy.dead = true;

            broadcastToParty(party, 'enemy_hit', { 
                enemyId: enemy.id, newHp: enemy.hp, isDead: enemy.dead, 
                attackerName: `${data.casterName} (Скилл)`, dmg: dmg, isCrit: false 
            });
        } catch (err) {
            console.error('❌ Ошибка в use_skill:', err);
        }
    });

    socket.on('sync_hp', (data) => {
        try {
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
        } catch (err) {
            console.error('❌ Ошибка в sync_hp:', err);
        }
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) { socket.emit('left_success'); return; }
        party.members = party.members.filter(m => m.id !== socket.data.charId);
        socket.leave(partyId);
        if (party.members.length === 0) { delete parties[partyId]; }
        else {
            if (party.leaderId === socket.data.charId) { party.leaderId = party.members[0].id; party.leaderName = party.members[0].name; }
            broadcastToParty(party, 'party_updated', party);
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

// ============================================================================
// ЛОГИКА ВОЛН И БОЯ
// ============================================================================

function spawnWave(party) {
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
            lvl: party.members[0].lvl || 1, dead: false
        });
    }

    broadcastToParty(party, 'wave_spawned', { wave: party.wave + 1, enemies: party.enemies, note: waveDef.note });
    console.log(`🌊 Заспавнена волна ${party.wave + 1} в группе ${party.id}`);
}

function spawnBoss(party) {
    const d = party.dungeonData;
    const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
    const hpMax = Math.floor((150 + 70 * d.mult) * 2.3 * 10 * diffMult);
    
    party.enemies = [{
        id: Date.now() + Math.random(), name: d.boss, icon: d.bicon,
        hp: hpMax, maxHp: hpMax, atk: Math.floor((12 + 5.5 * d.mult) * 1.55 * 2 * diffMult),
        def: Math.floor((4 + 2.5 * d.mult) * 1.3 * diffMult), lvl: (party.members[0].lvl || 1) + 3,
        dead: false, boss: true
    }];

    party.bossPhase = true; 
    party.bossTurn = 0;

    broadcastToParty(party, 'boss_spawned', { boss: party.enemies[0] });
    console.log(`👑 Заспавнен БОСС в группе ${party.id}`);
}

function startEnemyTurnLoop(partyId) {
    const party = parties[partyId];
    if (!party) return;

    if (party.enemyInterval) clearInterval(party.enemyInterval);

    party.enemyInterval = setInterval(() => {
        try {
            if (party.status !== 'in_progress') { clearInterval(party.enemyInterval); return; }

            // ⚡ 1. ПРИЗЫВ КРЫС
            if (party.bossPhase && party.enemies[0] && !party.enemies[0].dead && party.enemies[0].name.includes('Жироклык')) {
                party.bossTurn = (party.bossTurn || 0) + 1;
                if (party.bossTurn % 3 === 0) {
                    for (let i = 0; i < 2; i++) {
                        party.enemies.push({
                            id: Date.now() + Math.random(), name: 'Крыса', icon: '🐀',
                            hp: Math.floor(party.enemies[0].maxHp * 0.1), maxHp: Math.floor(party.enemies[0].maxHp * 0.1),
                            atk: Math.floor(party.enemies[0].atk * 0.8), def: 5, lvl: 1, dead: false, bossminion: true
                        });
                    }
                    broadcastToParty(party, 'wave_spawned', { wave: 'Босс', enemies: party.enemies, note: 'Жироклык призывает крыс!' });
                }
            }

            const aliveEnemies = party.enemies.filter(e => e.hp > 0);
            const alivePlayers = party.members.filter(m => !m.dead && m.hp > 0);

            // ⚡ 2. ПРОВЕРКА КОНЦА ВОЛНЫ ИЛИ БОЯ
            if (aliveEnemies.length === 0) {
                if (party.bossPhase) {
                    party.status = 'finished';
                    const loot = generateBossLoot(party.dungeonData, party.difficulty, party.currentStage || 0);
                    const skullRange = party.dungeonData.skullRange || [2, 15];
                    const skulls = Math.floor(Math.random() * (skullRange[1] - skullRange[0] + 1)) + skullRange[0];
                    
                    broadcastToParty(party, 'dungeon_finished', { loot: loot, skulls: skulls });
                    clearInterval(party.enemyInterval);
                    console.log(`🏆 Бой в группе ${party.id} завершен победой!`);
                } else {
                    party.wave++;
                    if (party.wave >= (party.dungeonData.waves ? party.dungeonData.waves.length : 0)) {
                        spawnBoss(party);
                    } else {
                        spawnWave(party);
                    }
                }
                return;
            }

            if (alivePlayers.length === 0) return;

            // ⚡ 3. АТАКА ВРАГА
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
                console.log(`💀 Бой в группе ${party.id} проигран.`);
            }
        } catch (err) {
            console.error('❌ Ошибка в enemy_turn:', err);
        }
    }, 4000);
}

function broadcastToParty(party, event, data) {
    party.members.forEach(m => {
        const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
        if (s) io.to(s.id).emit(event, data);
    });
}

// ⚡ Очистка неактивных групп
setInterval(() => {
    for (const partyId in parties) {
        const party = parties[partyId];
        const allOffline = party.members.every(m => m.offline);
        if (allOffline) {
            party.emptySince = party.emptySince || Date.now();
            if (Date.now() - party.emptySince > 5 * 60 * 1000) {
                console.log(`🗑️ Удалена неактивная группа ${partyId}`);
                delete parties[partyId];
            }
        } else {
            party.emptySince = null;
        }
    }
}, 60000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
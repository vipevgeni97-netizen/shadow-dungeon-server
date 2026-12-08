const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

// ⚡ Импортируем gameData целиком
const gameData = require('./gameData.js');
const { DUNGEONS, generateBossLoot, genItem, calcStats, getSetBonus, GATHERING_DATA, CRAFTING_DATA, ADJ_BY_DUNGEON, CLASSES } = gameData;

// ⚡ СПАСЕНИЕ ОТ ОШИБКИ "Cannot read properties of undefined (reading 'bronze')"
// Если в твоем gameData.js нет DIFFS, этот код создаст его принудительно
const DIFFS = gameData.DIFFS || {
  bronze: { name: 'Бронза', mult: 1, color: '#cd7f32' },
  silver: { name: 'Серебро', mult: 1.5, color: '#c0c0c0' },
  gold: { name: 'Золото', mult: 2, color: '#ffd700' }
};

const { createClient } = require('@supabase/supabase-js');
const registerIntents = require('./intents.js');
const { publicState } = require('./playerState.js');
const rateLimit = require('./rateLimit.js');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
let supabase = null;
if (supabaseUrl && supabaseKey) {
  supabase = createClient(supabaseUrl, supabaseKey);
}

const parties = {};
const players = {};
const activeCrafts = {};
const activeWorkshop = {};
const auctionLots = {};

// ⚡ ФУНКЦИЯ УТОМЛЕНИЯ ДЛЯ СЕРВЕРА
function applyFatigue(p) {
  const now = Date.now();
  if (!p.lastAttackTime) p.lastAttackTime = 0;
  const elapsed = now - p.lastAttackTime;
  const FATIGUE_MS = 4000;
  let currentAtk = calcStats(p).atk;
  if (elapsed < FATIGUE_MS) {
    const t = elapsed / FATIGUE_MS;
    currentAtk = Math.max(1, Math.round(1 + (currentAtk - 1) * t));
  }
  p.lastAttackTime = now;
  return currentAtk;
}

let worldBoss = { active: false, hp: 0, maxHp: 0, endTime: 0, damageStats: {}, playersInFight: [], name: "Древний Ужас", icon: "👁️", atk: 500, def: 20 };
let worldBossAttackInterval = null;

// ================= ⚡ ИСПРАВЛЕННАЯ ФУНКЦИЯ СОХРАНЕНИЯ =================
async function savePlayer(S) {
  if (!S || !S.charId) return;
  players[S.charId] = S;
  if (supabase) {
    try {
      const { error } = await supabase.from('players').upsert({ char_id: S.charId, data: S });
      if (error) { console.error('❌ ОШИБКА БАЗЫ ДАННЫХ:', error.message); }
      else { console.log('✅ Данные сохранены в базу для:', S.charId); }
    } catch(e) { console.error('❌ КРИТИЧЕСКАЯ ОШИБКА:', e.message); }
  }
  const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === S.charId);
  if (s) s.emit('player_state', publicState(S));
}

// ================= ЗАГРУЗКА ДАННЫХ =================
async function loadAllDataFromDB() {
  if (!supabase) return;
  try {
    const { data: partiesData } = await supabase.from('active_parties').select('*');
    partiesData?.forEach(row => {
      if (row.data && row.data.id) {
        parties[row.data.id] = row.data;
        if (row.data.status === 'in_progress') {
          startEnemyTurnLoop(row.data.id);
          startRegenLoop(row.data.id);
        }
      }
    });
    const { data: lotsData } = await supabase.from('auction_lots').select('*');
    lotsData?.forEach(row => { if (row.data) auctionLots[row.id] = row.data; });
  } catch (e) { console.error('❌ Ошибка загрузки из БД:', e.message); }
}
loadAllDataFromDB();

// Синхронизация с БД каждые 5 секунд
setInterval(async () => {
  if (!supabase) return;
  try {
    for (const pId in parties) {
      const party = parties[pId];
      if (party && party.id) {
        const cleanParty = { id: party.id, leaderId: party.leaderId, leaderName: party.leaderName, members: party.members, status: party.status, dungeonId: party.dungeonId, difficulty: party.difficulty, currentStage: party.currentStage, wave: party.wave, enemies: party.enemies, bossPhase: party.bossPhase, bossTurn: party.bossTurn, healBoss: party.healBoss };
        await supabase.from('active_parties').upsert({ id: party.id, data: cleanParty });
      }
    }
    for (const lotId in auctionLots) {
      await supabase.from('auction_lots').upsert({ id: lotId, data: auctionLots[lotId] });
    }
  } catch (e) {}
}, 5000);

// ================= МИРОВОЙ БОСС =================
function spawnWorldBoss() {
  if (worldBoss.active) return;
  worldBoss = { active: true, hp: 500000, maxHp: 500000, endTime: Date.now() + 20 * 60 * 1000, damageStats: {}, playersInFight: [], name: "Древний Ужас", icon: "👁️", atk: 500, def: 20 };
  io.emit('world_boss_spawned', worldBoss);
  console.log('👁️ МИРОВОЙ БОСС ПОЯВИЛСЯ!');
  if (worldBossAttackInterval) clearInterval(worldBossAttackInterval);
  worldBossAttackInterval = setInterval(() => {
    if (!worldBoss.active) { clearInterval(worldBossAttackInterval); return; }
    const alivePlayers = worldBoss.playersInFight.filter(id => players[id] && players[id].hp > 0);
    if (alivePlayers.length === 0) return;
    const targetId = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
    const target = players[targetId];
    const st = calcStats(target);
    let dmg = Math.max(1, Math.round(worldBoss.atk * (0.8 + Math.random() * 0.4) - st.def * 0.5));
    target.hp = Math.max(0, target.hp - dmg);
    const participants = worldBoss.playersInFight.map(id => {
      const pl = players[id];
      return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100, dead: pl ? pl.hp <= 0 : true };
    });
    io.emit('world_boss_player_hit', { targetId, name: target.name, dmg, newHp: target.hp, isDead: target.hp <= 0, participants });
  }, 4000);
  setTimeout(() => {
    if (worldBoss.active) {
      worldBoss.active = false;
      clearInterval(worldBossAttackInterval);
      io.emit('world_boss_failed');
    }
  }, 20 * 60 * 1000);
}
setTimeout(spawnWorldBoss, 10000);

// ================= ГЕНЕРАЦИЯ ЛУТА =================
function generateFinalLoot(party) {
  const d = party.dungeonData || {};
  const diffKey = party.difficulty || 'bronze';
  const dm = diffKey === 'gold' ? 4 : (diffKey === 'silver' ? 2 : 1);
  const leaderLvl = (party.members && party.members.length > 0 && party.members[0].lvl) ? party.members[0].lvl : 1;
  const gold = Math.floor((100 + (d.id || 1) * 80 + leaderLvl * 15) / 10 * dm);
  const xp = Math.floor((120 + (d.id || 1) * 100) * Math.max(1, dm * 0.7));
  let skullRange = d.skullRange;
  if (!skullRange || !Array.isArray(skullRange) || skullRange.length < 2) skullRange = [2, 15];
  const skulls = Math.floor(Math.random() * (skullRange[1] - skullRange[0] + 1)) + skullRange[0];
  let materials = { skull: skulls };
  let stones = [];
  if (d.id === 4) for(let i=0; i<3; i++) stones.push(Math.random() < 0.5 ? 'stone_dark' : 'stone_light');
  if (d.id === 5) {
    if (party.currentStage === 0) for(let i=0; i<3; i++) stones.push('stone_fire');
    if (party.currentStage === 1) for(let i=0; i<3; i++) stones.push('stone_ice');
    if (party.currentStage === 2) for(let i=0; i<3; i++) stones.push('stone_storm');
  }
  if (d.id === 7) for(let i=0; i<2; i++) stones.push('stone_blood');
  stones.forEach(s => { materials[s] = (materials[s] || 0) + 1; });
  let items = [];
  let adjList = ['Железный'];
  if (ADJ_BY_DUNGEON && ADJ_BY_DUNGEON[d.id] && ADJ_BY_DUNGEON[d.id][diffKey]) {
    adjList = ADJ_BY_DUNGEON[d.id][diffKey];
  }
  for (let i = 0; i < 2; i++) {
    let rarity = 'common';
    let rand = Math.random();
    if (diffKey === 'silver') rarity = rand < 0.60 ? 'common' : 'improved';
    else if (diffKey === 'gold') rarity = rand < 0.70 ? 'improved' : 'rare';
    const adj = adjList[Math.floor(Math.random() * adjList.length)];
    items.push(genItem(0, rarity, false, adj));
  }
  if (diffKey === 'bronze') {
    if (d.id === 8) { if (Math.random() < 0.10) items.push(genItem(0, 'improved', false, 'Благословенный')); }
    else { items.push(genItem(0, 'improved', false, adjList[0])); }
  } else if (diffKey === 'silver') {
    items.push(genItem(0, 'rare', false, adjList[0]));
  } else if (diffKey === 'gold') {
    items.push(genItem(0, 'rare', false, adjList[0]));
    if (d.id <= 3) {
      if (Math.random() < 0.80) items.push(genItem(0, 'rare', false, adjList[0]));
      else items.push(genItem(0, 'unique', false, adjList[0]));
    } else if (d.id === 4) {
      if (Math.random() < 0.60) items.push(genItem(0, 'rare', false, adjList[0]));
      else items.push(genItem(0, 'improved', false, adjList[0]));
    } else if (d.id === 7) {
      items.push(genItem(0, 'rare', false, adjList[0]));
    }
  }
  return { gold, xp, materials, items };
}

function distributeLootServer(party) {
  if (!party || !party.loot) return;
  if (party.lootTimer) clearTimeout(party.lootTimer);
  const participants = party.lootParticipants || [];
  const items = party.loot.items || [];
  let results = {};
  participants.forEach(id => results[id] = []);
  items.forEach(item => {
    if (participants.length === 0) return;
    const winnerId = participants[Math.floor(Math.random() * participants.length)];
    results[winnerId].push(item);
  });
  party.members.forEach(m => {
    const p = players[m.id];
    if (p) {
      const wonItems = results[m.id] || [];
      wonItems.forEach(it => { if (!p.inv) p.inv = []; p.inv.push(it); });
      if (supabase) supabase.from('players').upsert({ char_id: m.id, data: p }).then();
    }
    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
    if (s) s.emit('loot_distributed', { myItems: results[m.id] || [] });
  });
  delete parties[party.id];
  if (supabase) supabase.from('active_parties').delete().eq('id', party.id).then();
}

// ================= ФУНКЦИИ БОЯ =================
function broadcastToParty(party, event, data) {
  if (!party || !party.id) return;
  io.to(party.id).emit(event, data);
}

function partyWipe(party) {
  if (!party) return;
  party.status = 'finished';
  if (party.enemyInterval) clearInterval(party.enemyInterval);
  if (party.regenInterval) clearInterval(party.regenInterval);
  broadcastToParty(party, 'party_failed');
  delete parties[party.id];
  if (supabase) supabase.from('active_parties').delete().eq('id', party.id).then();
}

function startEnemyTurnLoop(partyId) {
  const party = parties[partyId];
  if (!party) return;
  if (party.enemyInterval) clearInterval(party.enemyInterval);
  party.enemyInterval = setInterval(() => {
    const p = parties[partyId];
    if (!p || p.status !== 'in_progress' || !p.enemies) return;
    const aliveEnemies = p.enemies.filter(e => e.hp > 0);
    if (aliveEnemies.length === 0) return;
    p.enemies.forEach(enemy => {
      if (enemy.hp <= 0 || enemy.dead) return;
      if (enemy.atk) {
        const aliveMembers = p.members.filter(m => !m.dead && m.hp > 0);
        if (aliveMembers.length > 0) {
          const target = aliveMembers[Math.floor(Math.random() * aliveMembers.length)];
          const st = calcStats(target);
          let dmg = Math.max(1, Math.round(enemy.atk * (0.8 + Math.random() * 0.4) - st.def * 0.5));
          if (enemy.isCrit && Math.random() < 0.2) dmg = Math.round(dmg * 1.5);
          target.hp = Math.max(0, target.hp - dmg);
          if (target.hp <= 0) target.dead = true;
          broadcastToParty(p, 'player_hit', { targetId: target.id, newHp: target.hp, dmg, isDead: target.dead, attackerName: enemy.name });
          if (p.members.every(m => m.dead)) partyWipe(p);
        }
      }
    });
    if (supabase) supabase.from('active_parties').upsert({ id: p.id, data: p }).then();
  }, 3500);
}

function startRegenLoop(partyId) {
  const party = parties[partyId];
  if (!party) return;
  if (party.regenInterval) clearInterval(party.regenInterval);
  party.regenInterval = setInterval(() => {
    const p = parties[partyId];
    if (!p || p.status !== 'in_progress') { clearInterval(p?.regenInterval); return; }
    p.members.forEach(m => {
      if (m.dead || m.hp <= 0) return;
      const st = calcStats(m);
      const hpRegen = Math.floor(st.hpMax * 0.03);
      const mpRegen = Math.floor(st.mpMax * 0.03);
      m.hp = Math.min(st.hpMax, m.hp + hpRegen);
      m.mp = Math.min(st.mpMax, m.mp + mpRegen);
      const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
      if (s) s.emit('player_state', publicState(players[m.id]));
    });
  }, 10000);
}

function checkWaveEnd(partyId) {
  const party = parties[partyId];
  if (!party) return;
  const aliveEnemies = party.enemies.filter(e => e.hp > 0);
  if (aliveEnemies.length > 0) return;

  party.wave++;
  if (party.wave > 3) {
    if (!party.bossPhase) {
      party.bossPhase = true;
      party.bossTurn = 0;
      const d = party.dungeonData;
      const diff = DIFFS[party.difficulty] || DIFFS.bronze;
      const lvl = d.reqLvl || 1;
      const bossHp = Math.floor((1000 + lvl * 200) * diff.mult);
      const bossAtk = Math.floor((30 + lvl * 10) * diff.mult);
      const bossDef = Math.floor((10 + lvl * 2) * diff.mult);
      const boss = { id: 'boss_' + Date.now(), name: d.boss || 'Босс', icon: '👑', hp: bossHp, maxHp: bossHp, atk: bossAtk, def: bossDef, lvl: lvl, dead: false, boss: true, isCrit: true };
      party.enemies = [boss];
      broadcastToParty(party, 'boss_spawned', { boss });
    } else {
      party.status = 'finished';
      clearInterval(party.enemyInterval);
      clearInterval(party.regenInterval);
      const loot = generateFinalLoot(party);
      party.loot = loot;
      party.lootParticipants = party.members.map(m => m.id);
      broadcastToParty(party, 'dungeon_finished', { loot });
      setTimeout(() => distributeLootServer(party), 3000);
    }
  } else {
    const d = party.dungeonData;
    const wave = d.waves[party.wave - 1] || { count: 2, note: 'Волна' };
    let newEnemies = [];
    const diff = DIFFS[party.difficulty] || DIFFS.bronze;
    const fallbackMobs = ['Гниющий паук', 'Скелет-разведчик', 'Пещерная жаба', 'Зомби', 'Гоблин'];
    const fallbackIcons = ['🕷️', '💀', '🐸', '🧟', '👺'];

    for (let i = 0; i < wave.count; i++) {
      const hasMonsters = d.monsters && d.monsters.length > 0;
      const mobName = hasMonsters ? d.monsters[Math.floor(Math.random() * d.monsters.length)] : fallbackMobs[Math.floor(Math.random() * fallbackMobs.length)];
      const mobIcon = hasMonsters ? '👹' : fallbackIcons[Math.floor(Math.random() * fallbackIcons.length)];
      
      const hp = Math.floor((100 + d.reqLvl * 20) * diff.mult);
      const atk = Math.floor((15 + d.reqLvl * 5) * diff.mult);
      const def = Math.floor((5 + d.reqLvl * 1) * diff.mult);
      
      newEnemies.push({ id: 'mob_' + Date.now() + '_' + i, name: mobName, icon: mobIcon, hp: hp, maxHp: hp, atk: atk, def: def, lvl: d.reqLvl, dead: false });
    }
    party.enemies = newEnemies;
    broadcastToParty(party, 'wave_spawned', { wave: party.wave, note: wave.note, enemies: newEnemies });
  }
  if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();
}

function spawnWave(party) {
  if (!party) return;
  const d = party.dungeonData;
  const wave = d.waves[0] || { count: 2, note: 'Волна 1' };
  let newEnemies = [];
  const diff = DIFFS[party.difficulty] || DIFFS.bronze;
  
  const fallbackMobs = ['Гниющий паук', 'Скелет-разведчик', 'Пещерная жаба', 'Зомби', 'Гоблин'];
  const fallbackIcons = ['🕷️', '💀', '🐸', '🧟', '👺'];

  for (let i = 0; i < wave.count; i++) {
    const hasMonsters = d.monsters && d.monsters.length > 0;
    const mobName = hasMonsters ? d.monsters[Math.floor(Math.random() * d.monsters.length)] : fallbackMobs[Math.floor(Math.random() * fallbackMobs.length)];
    const mobIcon = hasMonsters ? '👹' : fallbackIcons[Math.floor(Math.random() * fallbackIcons.length)];

    const hp = Math.floor((100 + d.reqLvl * 20) * diff.mult);
    const atk = Math.floor((15 + d.reqLvl * 5) * diff.mult);
    const def = Math.floor((5 + d.reqLvl * 1) * diff.mult);
    
    newEnemies.push({ id: 'mob_' + Date.now() + '_' + i, name: mobName, icon: mobIcon, hp: hp, maxHp: hp, atk: atk, def: def, lvl: d.reqLvl, dead: false });
  }
  party.enemies = newEnemies;
  party.wave = 1;
}

// ================= СОКЕТЫ =================
io.on('connection', (socket) => {
  socket.use((packet, next) => {
    const name = packet[0];
    if (name === 'set_char_id' || name === 'load_player') return next();
    const charId = socket.data.charId;
    if (charId && !rateLimit.allow(charId)) {
      return socket.emit('error_msg', 'rate_limited');
    }
    next();
  });

  registerIntents(io, socket, {
    players, savePlayer, supabase, parties, auctionLots, worldBoss, activeCrafts, activeWorkshop, battles: {}
  });

  socket.on('set_char_id', (charId) => {
    socket.data.charId = charId;
  });

  socket.on('load_player', async (charId) => {
    if (!supabase) return;
    try {
      const { data } = await supabase.from('players').select('*').eq('char_id', charId).single();
      if (data && data.data) {
        players[charId] = data.data;
        socket.emit('player_state', publicState(data.data));
      } else {
        socket.emit('player_state', null);
      }
      socket.emit('world_boss_status', worldBoss);
    } catch (e) {
      socket.emit('player_state', null);
    }
  });

  socket.on('save_player', (playerData) => {
    // ВРЕМЕННО: Клиент больше не может сохранять данные напрямую.
  });

  socket.on('get_world_boss_status', () => {
    socket.emit('world_boss_status', worldBoss);
  });

  socket.on('join_world_boss', async () => {
    if (!worldBoss.active) return socket.emit('craft_error', 'Босс уже мертв или ушел!');
    let p = players[socket.data.charId];
    if (!p && supabase) {
      try {
        const { data } = await supabase.from('players').select('*').eq('char_id', socket.data.charId).single();
        if (data && data.data) { p = data.data; players[socket.data.charId] = p; }
      } catch(e) {}
    }
    if (!p) return socket.emit('craft_error', 'Профиль не найден. Перезайдите в игру.');
    const stoneIdx = (p.inv || []).findIndex(x => x.name === 'Камень телепортации');
    if (stoneIdx === -1 && !p.hasTpStone) return socket.emit('craft_error', 'У вас нет Камня телепортации! Купите в лавке.');
    if (stoneIdx !== -1) {
      p.inv.splice(stoneIdx, 1);
      p.hasTpStone = false;
      socket.emit('player_state', publicState(p));
    }
    if (!worldBoss.playersInFight.includes(socket.data.charId)) {
      worldBoss.playersInFight.push(socket.data.charId);
    }
    const participants = worldBoss.playersInFight.map(id => {
      const pl = players[id];
      return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100, dead: pl ? pl.hp <= 0 : true };
    });
    socket.emit('world_boss_state', { ...worldBoss, participants });
  });

  socket.on('attack_world_boss', () => {
    if (!worldBoss.active) return;
    const charId = socket.data.charId;
    if (!worldBoss.playersInFight.includes(charId)) return;
    const p = players[charId];
    if (!p || p.hp <= 0) return;
    const st = calcStats(p);
    let dmg = Math.max(1, Math.round(st.atk * (0.85 + Math.random() * 0.3) - worldBoss.def * 0.5));
    const isCrit = Math.random() < st.crit;
    if (isCrit) dmg = Math.floor(dmg * 1.7);
    worldBoss.hp = Math.max(0, worldBoss.hp - dmg);
    if (!worldBoss.damageStats[charId]) worldBoss.damageStats[charId] = 0;
    worldBoss.damageStats[charId] += dmg;
    const participants = worldBoss.playersInFight.map(id => {
      const pl = players[id];
      return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100, dead: pl ? pl.hp <= 0 : true };
    });
    io.emit('world_boss_damage', { charId, name: p.name, dmg, isCrit, newHp: worldBoss.hp, participants });
    if (worldBoss.hp === 0) {
      worldBoss.active = false;
      clearInterval(worldBossAttackInterval);
      worldBoss.playersInFight.forEach(pid => {
        if (players[pid]) {
          const loot = [genItem(3, 'unique'), genItem(3, 'rare')];
          if (!players[pid].inv) players[pid].inv = [];
          loot.forEach(it => players[pid].inv.push(it));
          const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === pid);
          if (s) {
            s.emit('world_boss_defeated', { loot });
            s.emit('player_state', publicState(players[pid]));
          }
        }
      });
      io.emit('world_boss_failed');
    }
  });

  socket.on('leave_world_boss', () => {
    if (worldBoss.active) {
      worldBoss.playersInFight = worldBoss.playersInFight.filter(id => id !== socket.data.charId);
      const participants = worldBoss.playersInFight.map(id => {
        const pl = players[id];
        return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100, dead: pl ? pl.hp <= 0 : true };
      });
      io.emit('world_boss_damage', { charId: 'system', name: 'Система', dmg: 0, isCrit: false, newHp: worldBoss.hp, participants });
    }
  });

  // КУЗНИЦА
  socket.on('start_craft', (data) => {
    const charId = socket.data.charId;
    const p = players[charId];
    if (!p) return socket.emit('craft_error', 'Профиль не найден!');
    if (activeCrafts[charId]) return socket.emit('craft_error', 'Вы уже что-то крафтите!');
    const { prefix, type, name } = data;
    let cost = {};
    if(prefix === 'blood') cost = { platinum_ingot:100, iron_ingot:200, copper_ingot:200, skull:2000, scrap:1500, dust:1500, stone_blood:200 };
    else if(prefix === 'dark') cost = { copper_ingot:100, skull:800, scrap:400, stone_dark:200 };
    else if(prefix === 'light') cost = { copper_ingot:120, skull:900, dust:800, stone_light:200 };
    else if(prefix === 'fire') cost = { iron_ingot:100, copper_ingot:50, skull:1200, scrap:600, stone_fire:200 };
    else if(prefix === 'ice') cost = { iron_ingot:150, copper_ingot:100, skull:1300, scrap:700, stone_ice:200 };
    else if(prefix === 'storm') cost = { iron_ingot:200, copper_ingot:150, skull:1400, scrap:700, dust:500, stone_storm:200 };
    let missing = false;
    for (let mat in cost) { if ((p.materials[mat] || 0) < cost[mat]) missing = true; }
    if (missing) return socket.emit('craft_error', 'Не хватает ресурсов!');
    for (let mat in cost) { p.materials[mat] -= cost[mat]; }
    const CRAFT_TIME = 3600000;
    activeCrafts[charId] = { prefix, type, name, endTime: Date.now() + CRAFT_TIME };
    socket.emit('player_state', publicState(p));
    socket.emit('craft_started', { key: prefix + '_' + type, endTime: activeCrafts[charId].endTime });
    setTimeout(() => {
      if (!activeCrafts[charId]) return;
      const craft = activeCrafts[charId];
      let adjName = craft.prefix === 'blood' ? 'Кровавый' : craft.prefix === 'dark' ? 'Тёмный' : craft.prefix === 'light' ? 'Светлый' : craft.prefix === 'fire' ? 'Огненный' : craft.prefix === 'ice' ? 'Ледяной' : 'Грозовой';
      const it = genItem(0, 'unique', false, adjName, craft.type);
      it.name = craft.name + ' +0';
      it.img = `${craft.prefix}_${craft.type}.png`;
      if(craft.prefix === 'blood') {
        it.atk = Math.ceil((it.atk||0) * 1.5);
        it.def = Math.ceil((it.def||0) * 1.5);
        it.hp = Math.ceil((it.hp ||0) * 1.5);
        if(it.luck) it.luck = Math.ceil(it.luck * 1.5);
      }
      if (players[charId]) {
        if (!players[charId].inv) players[charId].inv = [];
        players[charId].inv.push(it);
        socket.emit('craft_finished', { item: it, key: craft.prefix + '_' + craft.type });
        socket.emit('player_state', publicState(players[charId]));
      }
      delete activeCrafts[charId];
    }, CRAFT_TIME);
  });

  // МАСТЕРСКАЯ
  socket.on('start_workshop', (data) => {
    const charId = socket.data.charId;
    const p = players[charId];
    if (!p) return socket.emit('craft_error', 'Профиль не найден!');
    if (activeWorkshop[charId]) return socket.emit('craft_error', 'Вы уже заняты в Мастерской!');
    const { prof, itemId, queueCount } = data;
    const isGathering = GATHERING_DATA[prof] !== undefined;
    const list = isGathering ? GATHERING_DATA[prof] : CRAFTING_DATA[prof];
    const item = list.find(i => i.id === itemId);
    if (!item) return;
    if (!isGathering) {
      let missing = false;
      for (let mat in item.mats) {
        const needed = item.mats[mat] * queueCount;
        let have = p.materials[mat] || 0;
        if (mat === 'potion_hp') have = p.pot.hp || 0;
        else if (mat === 'potion_mp') have = p.pot.mp || 0;
        else if (['eye','wing','horn'].includes(mat)) {
          const invItem = (p.inv||[]).find(x => x.name === (mat==='eye'?'Глаз монстра':mat==='wing'?'Крыло монстра':'Рог монстра'));
          have = invItem ? invItem.count : 0;
        }
        if (have < needed) missing = true;
      }
      if (missing) return socket.emit('craft_error', 'Не хватает ресурсов!');
      for (let mat in item.mats) {
        const needed = item.mats[mat] * queueCount;
        if (mat === 'potion_hp') p.pot.hp -= needed;
        else if (mat === 'potion_mp') p.pot.mp -= needed;
        else if (['eye','wing','horn'].includes(mat)) {
          const targetName = mat==='eye'?'Глаз монстра':mat==='wing'?'Крыло монстра':'Рог монстра';
          let rem = needed;
          for (let i = p.inv.length - 1; i >= 0; i--) {
            if (p.inv[i].name === targetName) {
              if (p.inv[i].count > rem) { p.inv[i].count -= rem; rem = 0; break; }
              else { rem -= p.inv[i].count; p.inv.splice(i, 1); }
            }
          }
        } else p.materials[mat] -= needed;
      }
    }
    activeWorkshop[charId] = { prof, itemId, queueCount, endTime: Date.now() + (item.timeSec * 1000), isGathering };
    socket.emit('player_state', publicState(p));
    socket.emit('workshop_started', { prof, itemId, endTime: activeWorkshop[charId].endTime, queueCount });
    setTimeout(() => {
      if (!activeWorkshop[charId]) return;
      const act = activeWorkshop[charId];
      if (act.isGathering) {
        const amount = Math.floor(Math.random() * (item.max - item.min + 1)) + item.min;
        if (!players[charId].pendingLoot) players[charId].pendingLoot = [];
        players[charId].pendingLoot.push({ type: 'mat', id: item.id, amount: amount, name: item.name });
      } else {
        if (!players[charId].pendingLoot) players[charId].pendingLoot = [];
        players[charId].pendingLoot.push({ type: 'mat', id: item.id, amount: 1, name: item.name });
      }
      socket.emit('workshop_finished', { prof, itemId });
      socket.emit('player_state', publicState(players[charId]));
      if (act.queueCount > 1) {
        act.queueCount--;
        act.endTime = Date.now() + (item.timeSec * 1000);
        socket.emit('workshop_started', { prof, itemId, endTime: act.endTime, queueCount: act.queueCount });
      } else { delete activeWorkshop[charId]; }
    }, item.timeSec * 1000);
  });

  socket.on('cancel_workshop', () => {
    const charId = socket.data.charId;
    if (!activeWorkshop[charId]) return;
    delete activeWorkshop[charId];
    socket.emit('workshop_canceled');
  });

  // АУКЦИОН
  socket.on('get_auction_lots', () => {
    socket.emit('auction_data', Object.values(auctionLots));
  });

  socket.on('buy_lot', (lotId) => {
    const charId = socket.data.charId;
    const p = players[charId];
    const lot = auctionLots[lotId];
    if (!lot) return socket.emit('craft_error', 'Лот не найден!');
    if (!p) return socket.emit('craft_error', 'Профиль не найден!');
    if (p.silver < lot.price) return socket.emit('craft_error', 'Не хватает серебра!');
    p.silver -= lot.price;
    if (lot.type === 'item') {
      if (!p.inv) p.inv = [];
      p.inv.push(lot.item);
    } else {
      if (!p.materials) p.materials = {};
      p.materials[lot.matKey] = (p.materials[lot.matKey] || 0) + lot.qty;
    }
    delete auctionLots[lotId];
    if (supabase) supabase.from('auction_lots').delete().eq('id', lotId).then();
    socket.emit('lot_bought', { lotId, item: lot.item, matKey: lot.matKey, qty: lot.qty, price: lot.price });
    socket.emit('player_state', publicState(p));
  });

  socket.on('create_lot', (data) => {
    const charId = socket.data.charId;
    const p = players[charId];
    if (!p) return;
    const { type, itemIndex, matKey, qty, price } = data;
    const lotId = 'lot_' + Date.now() + Math.floor(Math.random()*1000);
    let lot = { id: lotId, price, seller: p.name, type, expire: Date.now() + 86400000 };
    if (type === 'item') {
      const it = p.inv[itemIndex];
      if (!it) return;
      lot.item = it;
      p.inv.splice(itemIndex, 1);
    } else {
      if ((p.materials[matKey] || 0) < qty) return;
      lot.matKey = matKey;
      lot.qty = qty;
      p.materials[matKey] -= qty;
    }
    auctionLots[lotId] = lot;
    socket.emit('lot_created', lot);
    socket.emit('player_state', publicState(p));
  });

  // ================= ГРУППЫ И БОЙ =================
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
      if (member) {
        member.socketId = socket.id;
        member.offline = false;
        socket.join(party.id);
        socket.emit('party_updated', party);
        if (party.status === 'in_progress') {
          socket.emit('sync_battle_state', { foes: party.enemies, partyMembers: party.members });
          socket.emit('dungeon_started', { battleState: { foes: party.enemies, partyMembers: party.members, wave: party.wave } });
        }
      }
    }
  });

  socket.on('create_party', (data) => {
    socket.data.charId = data.charId;
    socket.data.name = data.name;
    const partyId = 'P_' + Date.now() + '_' + Math.floor(Math.random()*1000);
    parties[partyId] = { id: partyId, leaderId: data.charId, leaderName: data.name, members: [{ id: data.charId, socketId: socket.id, name: data.name, hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, cls: data.cls, race: data.race, stats: data.stats || {}, equip: data.equip || {}, offline: false, dead: false, shadowBuff: false, lightShield: false }], status: 'waiting', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze', currentStage: 0, wave: 0, enemies: [], bossPhase: false, bossTurn: 0, healBoss: false, lootParticipants: [] };
    socket.join(partyId);
    if (supabase) supabase.from('active_parties').upsert({ id: partyId, data: parties[partyId] }).then();
    socket.emit('party_created', parties[partyId]);
  });

  socket.on('get_parties', () => {
    socket.emit('parties_list', Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5));
  });

  socket.on('join_party', (data) => {
    socket.data.charId = data.charId;
    socket.data.name = data.name;
    const party = parties[data.partyId];
    if (party && party.status === 'waiting' && party.members.length < 5) {
      if (party.members.some(m => m.id === data.charId)) return socket.emit('error_msg', 'Вы уже в группе!');
      party.members.push({ id: data.charId, socketId: socket.id, name: data.name, hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, cls: data.cls, race: data.race, stats: data.stats || {}, equip: data.equip || {}, offline: false, dead: false, shadowBuff: false, lightShield: false });
      socket.join(data.partyId);
      broadcastToParty(party, 'party_updated', party);
      socket.emit('join_success', party);
      if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();
    } else {
      socket.emit('error_msg', 'Группа не найдена или уже началась.');
    }
  });

  // ⚡ СОЛО-ПОДЗЕМЕЛЬЕ
  socket.on('start_solo_dungeon', (data) => {
    socket.data.charId = data.charId;
    const p = players[data.charId];
    if (!p) return socket.emit('error_msg', 'Профиль не найден!');
    const st = calcStats(p);
    const partyId = 'P_' + Date.now() + '_' + Math.floor(Math.random()*1000);
    parties[partyId] = { id: partyId, leaderId: p.charId, leaderName: p.name, members: [{ id: p.charId, socketId: socket.id, name: p.name, hp: p.hp, maxHp: st.hpMax, lvl: p.lvl, cls: p.cls, race: p.race, stats: p.stats || {}, equip: p.equip || {}, offline: false, dead: false }], status: 'in_progress', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze', currentStage: 0, wave: 0, enemies: [], bossPhase: false, bossTurn: 0, healBoss: false, lootParticipants: [] };
    const party = parties[partyId];
    
    // ⚡ ИСПРАВЛЕНО: используем == вместо ===, чтобы не было ошибки с типами данных (строка/число)
    party.dungeonData = DUNGEONS.find(d => d.id == party.dungeonId) || DUNGEONS[0];
    
    socket.join(partyId);
    spawnWave(party);
    socket.emit('dungeon_started', { battleState: { foes: party.enemies, partyMembers: party.members, dungeonName: party.dungeonData.name, wave: 1 } });
    startEnemyTurnLoop(partyId);
    startRegenLoop(partyId);
  });

  socket.on('start_dungeon', (partyId) => {
    const party = parties[partyId];
    if (!party || party.leaderId !== socket.data.charId || party.status === 'in_progress') return;
    party.status = 'in_progress';
    party.currentStage = 0;
    party.wave = 0;
    party.bossPhase = false;
    party.bossTurn = 0;
    
    // ⚡ ИСПРАВЛЕНО: используем == вместо ===
    party.dungeonData = DUNGEONS.find(d => d.id == party.dungeonId) || DUNGEONS[0];
    
    party.healBoss = false;
    party.lootParticipants = [];
    party.members.forEach(m => {
      if (!m.hp || isNaN(m.hp) || m.hp <= 0) {
        const st = calcStats(m);
        m.hp = st.hpMax;
        m.maxHp = st.hpMax;
      }
      m.dead = false;
      m.shadowBuff = false;
      m.lightShield = false;
      m.iceGolem = null;
    });
    spawnWave(party);
    broadcastToParty(party, 'dungeon_started', { battleState: { foes: party.enemies, partyMembers: party.members, dungeonName: party.dungeonData.name, wave: 1 } });
    startEnemyTurnLoop(partyId);
    startRegenLoop(partyId);
    if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();
  });

  socket.on('request_battle_state', () => {
    let party = null;
    for (const pId in parties) {
      if (parties[pId].members.some(m => m.id === socket.data.charId)) {
        party = parties[pId];
        break;
      }
    }
    if (!party || party.status !== 'in_progress') return socket.emit('party_lost');
    socket.emit('sync_battle_state', { foes: party.enemies, partyMembers: party.members });
  });

  // --- АТАКА ИГРОКА ---
  socket.on('player_attack', (data) => {
    const charId = socket.data.charId || data.charId;
    const party = Object.values(parties).find(p => p.members.some(m => m.id === charId));
    if (!party || party.status !== 'in_progress') return socket.emit('party_lost');
    const attacker = party.members.find(m => m.id === charId);
    if (!attacker || attacker.dead) return;
    let enemy = party.enemies.find(e => e.id === data.enemyId && e.hp > 0);
    if (!enemy) enemy = party.enemies.find(e => e.hp > 0);
    if (!enemy) return;
    if (enemy.evasive && Math.random() < 0.25) {
      return broadcastToParty(party, 'enemy_hit', { enemyId: enemy.id, newHp: enemy.hp, isDead: false, attackerName: 'Промах!', dmg: 0, isCrit: false });
    }
    if (party.bossPhase && party.invuln && enemy.boss) return;
    
    const p = players[charId];
    if (!p) return;
    let atkValue = applyFatigue(p);
    let critValue = calcStats(p).crit;
    if (attacker.buffAtk) atkValue += attacker.buffAtk;
    let baseDmg = atkValue * (0.85 + Math.random() * 0.3);
    let enemyDef = enemy.def || 0;
    let dmg = Math.max(1, Math.round(baseDmg - enemyDef * 0.6));
    const isCrit = Math.random() < critValue;
    if (isCrit) dmg = Math.round(dmg * 1.7);
    
    enemy.hp = Math.max(0, enemy.hp - dmg);
    const isDead = enemy.hp <= 0;
    if (isDead) enemy.dead = true;
    
    broadcastToParty(party, 'enemy_hit', { enemyId: enemy.id, newHp: enemy.hp, dmg, isCrit, attackerName: p.name, isDead });
    
    if (party.enemies.every(e => e.hp <= 0)) {
      checkWaveEnd(party.id);
    }
    if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();
  });

  // ================= ⚡ ОБРАБОТЧИК УМЕНИЙ =================
  const handleSkillUse = async (data) => {
    const charId = socket.data.charId || data.charId;
    const S = players[charId];
    if (!S) return;

    const sk = CLASSES[S.cls].skills.find(s => s.id === data.skillId);
    if (!sk) return;

    const lv = S.skillLv[sk.id] || 1;
    if (lv < 1) return socket.emit('toast', 'Умение не открыто!');

    if (!S.skillCooldowns) S.skillCooldowns = {};
    if (S.skillCooldowns[sk.id] > Date.now()) {
      const left = Math.ceil((S.skillCooldowns[sk.id] - Date.now()) / 1000);
      return socket.emit('toast', `⏳ Перезарядка: ${left}с`);
    }
    if (S.mp < sk.cost) return socket.emit('toast', 'Не хватает маны!');

    S.mp -= sk.cost;
    if (sk.type === 'buff') { S.skillCooldowns[sk.id] = Date.now() + 80000; }
    else if (sk.cd) { S.skillCooldowns[sk.id] = Date.now() + (sk.cd * 1000); }

    const st = calcStats(S);
    const mult = (sk.mult || 1) * (1 + 0.15 * (lv - 1));
    const healPct = (sk.heal || 0) * (1 + 0.2 * (lv - 1));

    if (sk.heal) {
      let targetName = "себя";
      let healed = 0;
      if (data.partyId && data.targetAllyId && parties[data.partyId]) {
        const ally = parties[data.partyId].members.find(m => m.id === data.targetAllyId);
        if (ally) {
          healed = Math.min(ally.maxHp - ally.hp, Math.floor(ally.maxHp * healPct));
          ally.hp += healed;
          targetName = ally.name;
          socket.to(data.partyId).emit('player_hit', { targetId: ally.id, newHp: ally.hp, dmg: -healed, attackerName: S.name + ' (Хил)' });
        }
      } else {
        healed = Math.min(st.hpMax - S.hp, Math.floor(st.hpMax * healPct));
        S.hp += healed;
      }
      socket.emit('toast', `💚 Вы исцелили ${targetName} на ${healed} HP!`);
    }
    else if (sk.type === 'buff') {
      if (!S.buffs) S.buffs = {};
      const buffValues = [0, 30, 40, 50, 70, 100, 130, 170, 220, 270, 350];
      S.buffs[sk.buff] = buffValues[lv] || 30;
      S.buffs[sk.buff + 'Time'] = Date.now() + (10 + lv * 5) * 1000;
      socket.emit('toast', `✨ Вы применили ${sk.name}!`);
    }
    else if (sk.type === 'massheal') {
      const healed = Math.floor(st.hpMax * healPct);
      S.hp = Math.min(st.hpMax, S.hp + healed);
      socket.emit('toast', `✨ Массовое исцеление восстановило ${healed} HP!`);
    }
    else {
      const party = Object.values(parties).find(p => p.members.some(m => m.id === charId));
      let target = null;

      if (party && party.enemies) {
        target = party.enemies[data.targetIdx];
        if (!target || target.hp <= 0) {
          target = party.enemies.find(e => e.hp > 0);
        }
      }

      if (target) {
        if (sk.aoe) {
          let targets = party.enemies.filter(e => e.hp > 0);
          targets.forEach(t => {
            let dmg = Math.max(1, Math.round(st.atk * mult * (0.85 + Math.random() * 0.3) - t.def * 0.6));
            t.hp = Math.max(0, t.hp - dmg);
            io.to(party.id).emit('enemy_hit', { enemyId: t.id, newHp: t.hp, dmg, attackerName: S.name, isDead: t.hp <= 0, skillName: sk.name });
          });
          socket.emit('toast', `💫 ${sk.name} наносит урон всем врагам!`);
        } else {
          const hits = sk.hits || 1;
          let totalDmg = 0;
          let anyCrit = false;

          for (let i = 0; i < hits; i++) {
            let dmg = Math.max(1, Math.round(st.atk * mult * (0.85 + Math.random() * 0.3) - target.def * 0.6));
            const crit = Math.random() < st.crit;
            if (crit) { dmg = Math.round(dmg * 1.7); anyCrit = true; }
            totalDmg += dmg;
          }

          target.hp = Math.max(0, target.hp - totalDmg);
          io.to(party.id).emit('enemy_hit', { enemyId: target.id, newHp: target.hp, dmg: totalDmg, isCrit: anyCrit, attackerName: S.name, isDead: target.hp <= 0, skillName: sk.name });
          socket.emit('toast', `✨ ${sk.name} наносит ${totalDmg} урона!`);
        }
        
        if (party.enemies.every(e => e.hp <= 0)) {
            checkWaveEnd(party.id);
        }
      } else {
        socket.emit('toast', '❌ Противник не найден.');
      }
    }

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
  };

  socket.on('intent:use_skill', handleSkillUse);
  socket.on('use_skill', handleSkillUse);
  // =========================================================================

  socket.on('intent:leave_combat', async () => {
    const charId = socket.data.charId;
    
    for (const pId in parties) {
        const party = parties[pId];
        if (party.members && party.members.some(m => m.id === charId)) {
            if (party.status === 'in_progress') party.status = 'finished';
            party.members = party.members.filter(m => m.id !== charId);
            if (party.enemyInterval) clearInterval(party.enemyInterval);
            if (party.members.length === 0) delete parties[pId];
            
            if (supabase) {
                if (parties[pId]) {
                    supabase.from('active_parties').upsert({ id: pId, data: parties[pId] }).then();
                } else {
                    supabase.from('active_parties').delete().eq('id', pId).then();
                }
            }
        }
    }
    socket.emit('left_success'); 
  });

}); // Закрывающая скобка io.on('connection', ...)

server.listen(process.env.PORT || 3000, () => {
  console.log('Сервер запущен на порту ' + (process.env.PORT || 3000));
});
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { DUNGEONS, generateBossLoot, genItem, calcStats, getSetBonus, GATHERING_DATA, CRAFTING_DATA } = require('./gameData.js');
const { createClient } = require('@supabase/supabase-js'); 

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const supabaseUrl = process.env.SUPABASE_URL; 
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const parties = {};
const players = {}; 
const activeCrafts = {}; 
const activeWorkshop = {}; 
const auctionLots = {}; 

let worldBoss = {
    active: false, hp: 0, maxHp: 0, endTime: 0,
    damageStats: {}, playersInFight: [],
    name: "Древний Ужас", icon: "👁️", atk: 500, def: 20
};
let worldBossAttackInterval = null;

async function loadAllDataFromDB() {
    if (!supabase) return;
    try {
        const { data: partiesData } = await supabase.from('active_parties').select('*');
        partiesData?.forEach(row => { if (row.data && row.data.id) parties[row.id] = row.data; });
        
        const { data: lotsData } = await supabase.from('auction_lots').select('*');
        lotsData?.forEach(row => { if (row.data) auctionLots[row.id] = row.data; });
        
        for (const pId in parties) {
            if (parties[pId] && parties[pId].status === 'in_progress') startEnemyTurnLoop(pId);
        }
    } catch (e) { console.error('Ошибка загрузки из БД:', e.message); }
}
loadAllDataFromDB();

setInterval(async () => {
    if (!supabase) return;
    try {
        const pArray = Object.values(parties);
        for (const p of pArray) { if (p && p.id) await supabase.from('active_parties').upsert({ id: p.id, data: p }); }
        const lArray = Object.values(auctionLots);
        for (const l of lArray) { await supabase.from('auction_lots').upsert({ id: l.id, data: l }); }
    } catch (e) {}
}, 10000);

function spawnWorldBoss() {
    if (worldBoss.active) return; 
    worldBoss = {
        active: true, hp: 100000, maxHp: 100000, endTime: Date.now() + 20 * 60 * 1000,
        damageStats: {}, playersInFight: [],
        name: "Древний Ужас", icon: "👁️", atk: 500, def: 20
    };
    io.emit('world_boss_spawned', worldBoss);
    console.log('🚨 МИРОВОЙ БОСС ПОЯВИЛСЯ!');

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

        io.emit('world_boss_player_hit', { targetId, name: target.name, dmg, newHp: target.hp, isDead: target.hp <= 0 });
        
        if (target.hp <= 0) {
            worldBoss.playersInFight = worldBoss.playersInFight.filter(id => id !== targetId);
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === targetId);
            if(s) s.emit('world_boss_death');
        }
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

io.on('connection', (socket) => {
    socket.on('set_char_id', (charId) => { socket.data.charId = charId; });

    socket.on('load_player', async (charId) => {
        if (!supabase) return;
        try {
            const { data } = await supabase.from('players').select('*').eq('char_id', charId).single();
            if (data && data.data) {
                players[charId] = data.data; 
                socket.emit('player_loaded', data.data);
            } else { socket.emit('player_loaded', null); }
            socket.emit('world_boss_status', worldBoss);
        } catch (e) { socket.emit('player_loaded', null); }
    });

    socket.on('save_player', async (playerData) => {
        if (!supabase || !playerData || !playerData.charId) return;
        players[playerData.charId] = playerData; 
        try { await supabase.from('players').upsert({ char_id: playerData.charId, data: playerData }); } catch (e) {}
    });

    socket.on('get_world_boss_status', () => { socket.emit('world_boss_status', worldBoss); });

    // ⚡ ВХОД В БОЙ С ПРОВЕРКОЙ КАМНЯ
    socket.on('join_world_boss', () => {
        if (!worldBoss.active) return socket.emit('craft_error', 'Босс уже мертв или ушел!');
        const p = players[socket.data.charId];
        if (!p) return;

        const stoneIdx = (p.inv || []).findIndex(x => x.name === 'Камень телепортации');
        if (stoneIdx === -1 && !p.hasTpStone) {
            return socket.emit('craft_error', 'У вас нет Камня телепортации! Купите в лавке.');
        }
        // Сжигаем камень
        if (stoneIdx !== -1) {
            p.inv.splice(stoneIdx, 1);
            p.hasTpStone = false;
            socket.emit('save_player', p);
        }

        if (!worldBoss.playersInFight.includes(socket.data.charId)) {
            worldBoss.playersInFight.push(socket.data.charId);
        }
        
        const participants = worldBoss.playersInFight.map(id => {
            const pl = players[id];
            return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100 };
        });

        socket.emit('world_boss_state', { ...worldBoss, participants });
    });

    // ⚡ УРОН ПО БОССУ (Синхронизация)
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
            return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100 };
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
                    if (s) { s.emit('world_boss_defeated', { loot }); s.emit('save_player', players[pid]); }
                }
            });
            io.emit('world_boss_failed'); 
        }
    });

    socket.on('leave_world_boss', () => {
        if (worldBoss.active) {
            worldBoss.playersInFight = worldBoss.playersInFight.filter(id => id !== socket.data.charId);
        }
    });

    // ... (Кузница, Мастерская, Аукцион, Группы остаются без изменений, они есть в твоем текущем коде) ...
    // ⚡ Для экономии места я оставил их, но они у тебя уже написаны. 
    // Если нужно, я могу прислать их снова. Но они не относятся к фиксу босса.
});
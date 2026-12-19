// server.js
const registerAdminIntents = require('./admin.js');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { DUNGEONS, generateBossLoot, genItem, calcStats, getSetBonus, GATHERING_DATA, CRAFTING_DATA, getAdjForDungeon, CLASSES, TUTORIAL_STEPS } = require('./gameData.js');
const { createClient } = require('@supabase/supabase-js'); 

const registerIntents = require('./intents.js');
const { publicState } = require('./playerState.js');
const rateLimit = require('./rateLimit.js');
const { registerAuctionIntents, startAuctionCleanup } = require('./auction.js');
const { cleanText } = require('./badWords.js');

const ADMIN_IDS = ['ID_1797226107055_530', 'ID_1797164379928_840']; 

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
const supportChats = {};

function safeEmit(target, event, data) {
    try {
        let clean;
        try {
            clean = JSON.parse(JSON.stringify(data));
        } catch (e) {
            const seen = new WeakSet();
            clean = JSON.parse(JSON.stringify(data, (key, value) => {
                if (typeof value === 'object' && value !== null) {
                    if (seen.has(value)) return '[Circular]';
                    seen.add(value);
                }
                return value;
            }));
        }
        if (target && typeof target.emit === 'function') {
            target.emit(event, clean);
        } else {
            io.to(target).emit(event, clean);
        }
    } catch (e) {
        console.error('❌ Ошибка сериализации при отправке', event, e.message);
    }
}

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

const WB_ROOM = 'world_boss';
const WB_HP = 500000;
const WB_LIFETIME_MS = 60 * 60 * 1000;
const WB_RESPAWN_MS = 5 * 60 * 60 * 1000;
const WB_ATTACK_EVERY_MS = 4000;
const WB_MP_REGEN_PCT = 0.03;

const worldBoss = {
    active: false, 
    hp: WB_HP,     
    maxHp: WB_HP,  
    endTime: 0,
    nextSpawnTime: Date.now() + 10000, 
    damageStats: {},
    playersInFight: [],
    paid: {},
    name: "Древний Ужас", icon: "👁️", atk: 500, def: 20,
    lastHitCharId: null
};
let worldBossAttackInterval = null;
let worldBossEndTimer = null;
let worldBossSpawnTimer = null;

async function savePlayer(S) {
    if (!S || !S.charId) return;
    players[S.charId] = S;
    if (supabase) {
        try { 
            const { error } = await supabase.from('players').upsert({ 
                char_id: S.charId, 
                data: S 
            }); 
            if (error) console.error('❌ ОШИБКА БАЗЫ ДАННЫХ:', error.message);
        } catch(e) { 
            console.error('❌ КРИТИЧЕСКАЯ ОШИБКА:', e.message); 
        }
    }
    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === S.charId);
    if (s) safeEmit(s, 'player_state', publicState(S));
}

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

async function cleanupOldMessages() {
    if (!supabase) return;
    try {
        const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
        const { error } = await supabase.from('tavern_messages').delete().lt('created_at', threeHoursAgo);
    } catch (e) {}
}
setInterval(cleanupOldMessages, 60 * 60 * 1000);

startAuctionCleanup(io, { players, savePlayer, supabase, auctionLots, publicState });

setInterval(async () => {
    if (!supabase) return;
    try {
        for (const pId in parties) {
            const party = parties[pId];
            if (party && party.id) {
                const cleanParty = {
                    id: party.id, leaderId: party.leaderId, leaderName: party.leaderName,
                    members: party.members, status: party.status, dungeonId: party.dungeonId,
                    difficulty: party.difficulty, currentStage: party.currentStage, wave: party.wave,
                    enemies: party.enemies, bossPhase: party.bossPhase, bossTurn: party.bossTurn,
                    healBoss: party.healBoss
                };
                await supabase.from('active_parties').upsert({ id: party.id, data: cleanParty });
            }
        }
        for (const lotId in auctionLots) {
            await supabase.from('auction_lots').upsert({ id: lotId, data: auctionLots[lotId] });
        }
    } catch (e) {}
}, 5000);

function wbSocketOf(charId) { return Array.from(io.sockets.sockets.values()).find(x => x.data.charId === charId); }
function wbPublic() { return { active: worldBoss.active, hp: worldBoss.hp, maxHp: worldBoss.maxHp, endTime: worldBoss.endTime, nextSpawnTime: worldBoss.nextSpawnTime, name: worldBoss.name, icon: worldBoss.icon, atk: worldBoss.atk, def: worldBoss.def }; }
function wbParticipants() {
    return worldBoss.playersInFight.map(id => {
        const pl = players[id];
        return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100, dead: pl ? pl.hp <= 0 : true, dmg: worldBoss.damageStats[id] || 0, offline: !wbSocketOf(id) };
    });
}
function wbStateFor(charId, withParticipants) { const st = { ...wbPublic(), joined: !!worldBoss.paid[charId] }; if (withParticipants) st.participants = wbParticipants(); return st; }
function wbEmitFighters(event, data) { safeEmit(WB_ROOM, event, data); }
function wbBroadcastParticipants() { wbEmitFighters('world_boss_participants', { participants: wbParticipants(), hp: worldBoss.hp, maxHp: worldBoss.maxHp }); }
function wbRemoveFighter(charId) { const i = worldBoss.playersInFight.indexOf(charId); if (i === -1) return; worldBoss.playersInFight.splice(i, 1); const s = wbSocketOf(charId); if (s) s.leave(WB_ROOM); wbBroadcastParticipants(); }

function spawnWorldBoss() {
    if (worldBoss.active) return; 
    if (worldBossSpawnTimer) { clearTimeout(worldBossSpawnTimer); worldBossSpawnTimer = null; }
    worldBoss.active = true; worldBoss.hp = WB_HP; worldBoss.maxHp = WB_HP; worldBoss.endTime = Date.now() + WB_LIFETIME_MS; worldBoss.nextSpawnTime = 0; worldBoss.damageStats = {}; worldBoss.playersInFight = []; worldBoss.paid = {}; worldBoss.lastHitCharId = null;
    io.emit('world_boss_spawned', wbPublic());
    if (worldBossAttackInterval) clearInterval(worldBossAttackInterval);
    worldBossAttackInterval = setInterval(wbTick, WB_ATTACK_EVERY_MS);
    if (worldBossEndTimer) clearTimeout(worldBossEndTimer);
    worldBossEndTimer = setTimeout(() => endWorldBoss(false), WB_LIFETIME_MS);
}

function wbBonusDamage(charId, amount) {
    if (!worldBoss.active || !amount || amount <= 0) return 0;
    worldBoss.hp = Math.max(0, worldBoss.hp - amount);
    worldBoss.damageStats[charId] = (worldBoss.damageStats[charId] || 0) + amount;
    return amount;
}

function wbTick() {
    if (!worldBoss.active) { clearInterval(worldBossAttackInterval); return; }
    
    worldBoss.playersInFight.forEach(id => {
        const pl = players[id];
        if (!pl || pl.hp <= 0) return;
        const st = calcStats(pl);
        if ((pl.mp || 0) < st.mpMax) {
            pl.mp = Math.min(st.mpMax, (pl.mp || 0) + Math.max(1, Math.ceil(st.mpMax * WB_MP_REGEN_PCT)));
            const s = wbSocketOf(id);
            if (s) safeEmit(s, 'player_state', publicState(pl));
        }
    });

    const alive = worldBoss.playersInFight.filter(id => players[id] && players[id].hp > 0 && wbSocketOf(id));
    if (alive.length === 0) return; 

    const targetId = alive[Math.floor(Math.random() * alive.length)];
    const target = players[targetId];
    const st = calcStats(target);
    
    let dmg = Math.max(1, Math.round((worldBoss.atk * (0.8 + Math.random() * 0.4) - st.def * 0.5)/2));

    if (target.lightShieldActive) {
        const reduced = Math.floor(dmg * (1 - (target.lightShieldBonus || 0.2)));
        const absorbed = dmg - reduced;
        dmg = reduced;
        target.lightShieldActive = false;
        if (absorbed > 0) wbEmitFighters('system_msg', { text: `☀️ Защита света поглотила ${absorbed} урона!` });
    }
    if (target.fireShieldActive) {
        target.fireShieldActive = false;
        const recoil = Math.floor(dmg * (target.fireRecoilBonus || 0.2));
        if (recoil > 0) {
            wbBonusDamage(targetId, recoil);
            wbEmitFighters('system_msg', { text: `🔥 Объятия пламени обжигают босса на ${recoil} урона!` });
            wbBroadcastParticipants();
            if (worldBoss.hp <= 0) { worldBoss.lastHitCharId = targetId; endWorldBoss(true); return; }
        }
    }

    target.hp = Math.max(0, target.hp - dmg);

    wbEmitFighters('world_boss_player_hit', {
        targetId, name: target.name, dmg, newHp: target.hp, isDead: target.hp <= 0,
        participants: wbParticipants()
    });
    
    const s = wbSocketOf(targetId);
    if (s) safeEmit(s, 'player_state', publicState(target));
}

function createChest(tier, name, icon, img) {
    return {
        id: Date.now() + Math.random(),
        name: name,
        icon: icon,
        img: img,
        rar: 'legend',
        slot: 'misc',
        price: 500,
        tier: 0,
        chestTier: tier
    };
}

function giveBossChest(player, tier, name, icon, img) {
    if (!player.inv) player.inv = [];
    const chest = createChest(tier, name, icon, img);
    
    if (player.inv.length >= player.invMax) {
        if (!player.mailbox) player.mailbox = [];
        player.mailbox.push({
            id: Date.now() + Math.random(),
            type: 'parcel',
            sender: 'Мировой Босс',
            item: chest,
            price: 0,
            date: new Date().toLocaleString()
        });
        const s = wbSocketOf(player.charId);
        if (s) s.emit('toast', '⚠️ Рюкзак полон! Награда отправлена на почту.');
    } else {
        player.inv.push(chest);
    }
}

async function wbLoadPlayer(pid) {
    let pl = players[pid];
    if (!pl && supabase) {
        try {
            const { data } = await supabase.from('players').select('*').eq('char_id', pid).single();
            if (data && data.data) { pl = data.data; players[pid] = pl; }
        } catch (e) {}
    }
    return pl;
}

async function wbGiveRewards(victory, damageStats, lastHitCharId) {
    const sortedDamage = Object.entries(damageStats)
        .filter(([pid, dmg]) => dmg > 0)
        .sort((a, b) => b[1] - a[1]);
    const top5Ids = sortedDamage.slice(0, 5).map(entry => entry[0]);

    for (const [pid, dmgDealt] of sortedDamage) {
        const pl = await wbLoadPlayer(pid);
        if (!pl) continue;

        const gotLoot = [];

        giveBossChest(pl, 1, 'Серебряная шкатулка', '📦', 'chest_silver.png');
        gotLoot.push('Серебряная шкатулка');

        if (victory && pid === lastHitCharId) {
            giveBossChest(pl, 3, 'Мифриловая шкатулка', '🎁', 'chest_mithril.png');
            gotLoot.push('Мифриловая шкатулка');
        }

        if (top5Ids.includes(pid)) {
            giveBossChest(pl, 2, 'Золотая шкатулка', '🏆', 'chest_gold.png');
            gotLoot.push('Золотая шкатулка');
        }

        await savePlayer(pl);

        const s = wbSocketOf(pid);
        if (s) {
            if (victory) {
                safeEmit(s, 'world_boss_defeated', { loot: gotLoot, damage: dmgDealt });
            } else {
                safeEmit(s, 'world_boss_rewards', { loot: gotLoot, damage: dmgDealt, victory: false });
                s.emit('toast', `👁️ Босс ушёл, но за ваш урон (${dmgDealt}) вы получили: ${gotLoot.join(', ')}`);
            }
        }
    }
}

function endWorldBoss(victory) {
    if (!worldBoss.active) return;
    worldBoss.active = false; 
    worldBoss.nextSpawnTime = Date.now() + WB_RESPAWN_MS;
    
    if (worldBossAttackInterval) { clearInterval(worldBossAttackInterval); worldBossAttackInterval = null; }
    if (worldBossEndTimer) { clearTimeout(worldBossEndTimer); worldBossEndTimer = null; }
    
    const fighters = [...worldBoss.playersInFight];
    const damageSnapshot = { ...worldBoss.damageStats };
    const lastHit = worldBoss.lastHitCharId;

    if (victory) {
        console.log('🏆 Мировой Босс повержен!');
        wbGiveRewards(true, damageSnapshot, lastHit)
            .catch(e => console.error('❌ Ошибка выдачи наград босса:', e.message))
            .then(() => io.emit('world_boss_status', wbPublic()));
    } else {
        console.log('👁️ Мировой Босс ушёл. Ждем следующего.');
        io.emit('world_boss_failed', { nextSpawnTime: worldBoss.nextSpawnTime });
        wbGiveRewards(false, damageSnapshot, lastHit)
            .catch(e => console.error('❌ Ошибка выдачи наград босса:', e.message));
    }
    
    fighters.forEach(pid => { const s = wbSocketOf(pid); if (s) s.leave(WB_ROOM); });
    worldBoss.playersInFight = [];
    if (worldBossSpawnTimer) clearTimeout(worldBossSpawnTimer);
    worldBossSpawnTimer = setTimeout(spawnWorldBoss, WB_RESPAWN_MS);
}

function wbGetFighter(socket) {
    if (!worldBoss.active) { socket.emit('world_boss_kicked', { msg: '👁️ Босс уже ушёл.' }); return null; }
    const charId = socket.data.charId;
    if (!charId || !worldBoss.playersInFight.includes(charId)) { socket.emit('world_boss_kicked', { msg: '⚠️ Вы не участвуете.' }); return null; }
    const p = players[charId];
    if (!p) return null;
    if (p.hp <= 0) { socket.emit('toast', '💀 Вы погибли! Восстановите здоровье.'); return null; }
    return p;
}

function wbDealSkillDamage(charId, p, dmg, isCrit, skillName) {
    worldBoss.hp = Math.max(0, worldBoss.hp - dmg);
    worldBoss.damageStats[charId] = (worldBoss.damageStats[charId] || 0) + dmg;

    wbEmitFighters('world_boss_damage', {
        charId, name: p.name, dmg, isCrit: !!isCrit,
        newHp: worldBoss.hp, maxHp: worldBoss.maxHp,
        participants: wbParticipants(), skillName: skillName || null
    });

    if (worldBoss.hp <= 0) {
        worldBoss.lastHitCharId = charId;
        endWorldBoss(true);
    }
}

function wbDealBasicDamage(charId, p, dmg, isCrit) {
    let sendState = false;
    
    if (p.shadowBuff) {
        const shadowBonus = getSetBonus(p.equip, 'Тёмный').bonus;
        if (shadowBonus > 0) {
            dmg = Math.floor(dmg * (1 + shadowBonus));
            wbEmitFighters('system_msg', { text: `🌑 ${p.name} наносит усиленный удар из тени!` });
        }
        p.shadowBuff = false;
        sendState = true;
    }
    
    const bloodBonus = getSetBonus(p.equip, 'Кровавый').bonus;
    if (bloodBonus > 0) {
        const heal = Math.floor(dmg * bloodBonus);
        const maxHp = calcStats(p).hpMax;
        p.hp = Math.min(maxHp, p.hp + heal);
        wbEmitFighters('system_msg', { text: `🩸 ${p.name} восстанавливает ${heal} HP!` });
        sendState = true;
    }

    if (p.stormChargeActive) {
        p.stormChargeActive = false;
        const shock = Math.floor(dmg * (p.stormShockBonus || 0.2));
        wbBonusDamage(charId, shock);
        wbEmitFighters('system_msg', { text: `⚡ Электрошок наносит ${shock} урона!` });
        sendState = true;
    }

    if (p.iceGolem && !p.iceGolem.dead) {
        const gDmg = Math.max(1, Math.round(p.iceGolem.atk * (0.8 + Math.random() * 0.4) - worldBoss.def * 0.3));
        wbBonusDamage(charId, gDmg);
        wbEmitFighters('system_msg', { text: `🗿 Ледяной Голем наносит ${gDmg} урона!` });
    }

    if (sendState) {
        const s = wbSocketOf(charId);
        if (s) safeEmit(s, 'player_state', publicState(p));
    }

    worldBoss.hp = Math.max(0, worldBoss.hp - dmg);
    worldBoss.damageStats[charId] = (worldBoss.damageStats[charId] || 0) + dmg;

    wbEmitFighters('world_boss_damage', {
        charId, name: p.name, dmg, isCrit: !!isCrit,
        newHp: worldBoss.hp, maxHp: worldBoss.maxHp,
        participants: wbParticipants(), skillName: null
    });

    if (worldBoss.hp <= 0) {
        worldBoss.lastHitCharId = charId;
        endWorldBoss(true);
    }
}

function wbUseSkill(socket, skillId) {
    const p = wbGetFighter(socket);
    if (!p) return;
    const charId = socket.data.charId;
    const classData = CLASSES[p.cls];
    const sk = classData && classData.skills.find(s => s.id === skillId);
    if (!sk) return;

    if (p.lvl < sk.reqLvl) return socket.emit('toast', `❌ Нужен ${sk.reqLvl} уровень!`);
    if (!p.skillCooldowns) p.skillCooldowns = {};
    if (p.skillCooldowns[sk.id] > Date.now()) return socket.emit('toast', `⏳ Перезарядка!`);
    if ((p.mp || 0) < sk.cost) return socket.emit('toast', 'Не хватает маны!');

    const lv = (p.skillLv && p.skillLv[sk.id]) || 1;
    p.mp -= sk.cost;
    if (sk.type === 'buff') p.skillCooldowns[sk.id] = Date.now() + 80000;
    else if (sk.cd) p.skillCooldowns[sk.id] = Date.now() + (sk.cd * 1000);
    else p.skillCooldowns[sk.id] = Date.now() + 5000;

    const st = calcStats(p);
    const mult = (sk.mult || 1) * (1 + 0.15 * (lv - 1));
    const healPct = (sk.heal || 0.3) * (1 + 0.2 * (lv - 1));

    if (sk.heal || sk.type === 'massheal') {
        if (sk.type === 'massheal') {
            worldBoss.playersInFight.forEach(id => {
                const pl = players[id];
                if (pl && pl.hp > 0) {
                    const hpMax = calcStats(pl).hpMax;
                    pl.hp = Math.min(hpMax, pl.hp + Math.floor(hpMax * healPct));
                    const s = wbSocketOf(id);
                    if (s && id !== charId) safeEmit(s, 'player_state', publicState(pl));
                }
            });
            socket.emit('system_msg', { text: `✨ «${sk.name}» исцелило всех!` });
        } else {
            const healed = Math.min(st.hpMax - p.hp, Math.floor(st.hpMax * healPct));
            p.hp += Math.max(0, healed);
            socket.emit('system_msg', { text: `💚 Вы исцелили себя на ${Math.max(0, healed)} HP!` });
        }
        savePlayer(p);
        wbBroadcastParticipants();
        return;
    }

    if (sk.type === 'buff') {
        if (!p.buffs) p.buffs = {};
        const buffValues = [0, 30, 40, 50, 70, 100, 130, 170, 220, 270, 350];
        p.buffs[sk.buff] = buffValues[lv] || 30;
        p.buffs[sk.buff + 'Time'] = Date.now() + (10 + lv * 5) * 1000;
        socket.emit('system_msg', { text: `✨ Вы применили ${sk.name}!` });
        savePlayer(p);
        return;
    }

    const hits = sk.hits || 1;
    let totalDmg = 0;
    let anyCrit = false;
    for (let i = 0; i < hits; i++) {
        let d = Math.max(1, Math.round(st.atk * mult * (0.85 + Math.random() * 0.3) - worldBoss.def * 0.5));
        if (Math.random() < st.crit) { d = Math.floor(d * 1.7); anyCrit = true; }
        totalDmg += d;
    }

    if (p.equip) {
        if (getSetBonus(p.equip, 'Тёмный').bonus > 0) { p.shadowBuff = true; socket.emit('system_msg', { text: `🌑 ${p.name} слился с тенью!` }); }
        if (getSetBonus(p.equip, 'Светлый').bonus > 0) { p.lightShieldActive = true; p.lightShieldBonus = getSetBonus(p.equip, 'Светлый').bonus; socket.emit('system_msg', { text: `☀️ ${p.name} окутан светом!` }); }
        if (getSetBonus(p.equip, 'Огненный').bonus > 0) { p.fireShieldActive = true; p.fireRecoilBonus = getSetBonus(p.equip, 'Огненный').bonus; socket.emit('system_msg', { text: `🔥 ${p.name} окутан пламенем!` }); }
        if (getSetBonus(p.equip, 'Грозовой').bonus > 0) { p.stormChargeActive = true; p.stormShockBonus = getSetBonus(p.equip, 'Грозовой').bonus; socket.emit('system_msg', { text: `⚡ ${p.name} зарядил электрошок!` }); }
        if (getSetBonus(p.equip, 'Ледяной').bonus > 0 && (!p.iceGolem || p.iceGolem.dead) && Math.random() < 0.30) {
            const golemHp = Math.floor(st.hpMax * 0.3);
            p.iceGolem = { name: 'Ледяной Голем', hp: golemHp, hpMax: golemHp, atk: Math.floor(st.atk * 0.5), dead: false };
            socket.emit('system_msg', { text: `❄️ ${p.name} призвал Ледяного Голема!` });
        }
        
        const blessedBonus = getSetBonus(p.equip, 'Благословенный').bonus;
        if (blessedBonus > 0) {
            if (!p.blessedStacks) p.blessedStacks = 0;
            p.blessedStacks += 1;
            if (!p.blessedAtkBonus) p.blessedAtkBonus = 0;
            p.blessedAtkBonus += 0.10;
            socket.emit('system_msg', { text: `✨ ${p.name} получает +10% к атаке (стак ${p.blessedStacks})!` });
        }
    }

    savePlayer(p);
    wbDealSkillDamage(charId, p, totalDmg, anyCrit, sk.name);
}

setTimeout(spawnWorldBoss, 10000);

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
    const stage = party.currentStage || 0;

    let stones = [];
    if (d.id === 4) { for(let i=0; i<3; i++) stones.push(stage === 0 ? 'stone_dark' : 'stone_light'); }
    if (d.id === 5) {
        if (stage === 0) for(let i=0; i<3; i++) stones.push('stone_fire');
        if (stage === 1) for(let i=0; i<3; i++) stones.push('stone_ice');
        if (stage === 2) for(let i=0; i<3; i++) stones.push('stone_storm');
    }
    if (d.id === 7) for(let i=0; i<2; i++) stones.push('stone_blood');
    stones.forEach(s => { materials[s] = (materials[s] || 0) + 1; });

    let items = [];
    const pickAdj = () => getAdjForDungeon(d.id || 1, stage) || 'Железный';
    
    for (let i = 0; i < 2; i++) {
        let rarity = 'common'; let rand = Math.random();
        if (diffKey === 'silver') rarity = rand < 0.60 ? 'common' : 'improved';
        else if (diffKey === 'gold') rarity = rand < 0.70 ? 'improved' : 'rare';
        items.push(genItem(0, rarity, false, pickAdj()));
    }

    if (diffKey === 'bronze') {
        if (d.id === 8) { if (Math.random() < 0.10) items.push(genItem(0, 'improved', false, 'Благословенный')); }
        else { items.push(genItem(0, 'improved', false, pickAdj())); } 
    } 
    else if (diffKey === 'silver') { items.push(genItem(0, 'rare', false, pickAdj())); } 
    else if (diffKey === 'gold') {
        items.push(genItem(0, 'rare', false, pickAdj()));
        if (d.id <= 3) { 
            if (Math.random() < 0.80) items.push(genItem(0, 'rare', false, pickAdj())); 
            else items.push(genItem(0, 'unique', false, pickAdj())); 
        }
        else if (d.id === 4) { 
            if (Math.random() < 0.60) items.push(genItem(0, 'rare', false, pickAdj())); 
            else items.push(genItem(0, 'improved', false, pickAdj())); 
        }
        else if (d.id === 7) { items.push(genItem(0, 'rare', false, pickAdj())); }
    }
    return { gold, xp, materials, items };
}

function distributeLootServer(party) {
    if (!party || !party.loot) return;
    if (party.lootTimer) clearTimeout(party.lootTimer);

    const cloneItem = (it) => JSON.parse(JSON.stringify(it));

    const members = party.members || [];
    const items = party.loot.items || [];
    const results = {};
    members.forEach(m => results[m.id] = []);

    items.forEach(item => {
        if (members.length === 0) return;
        const winner = members[Math.floor(Math.random() * members.length)];
        results[winner.id].push(item);
    });

    const memCount = members.length || 1;
    const matsEach = {};
    const lootMats = party.loot.materials || {};
    for (const mat in lootMats) {
        const q = Math.floor(lootMats[mat] / memCount);
        if (q > 0) matsEach[mat] = q;
    }

    const summary = members.map(m => ({
        id: m.id, name: m.name, cls: m.cls, lvl: m.lvl,
        items: (results[m.id] || []).map(cloneItem)
    }));
    const dungeonName = (party.dungeonData || {}).name || 'Подземелье';

    members.forEach(m => {
        const p = players[m.id];
        const wonItems = results[m.id] || [];
        let mailed = 0;

        if (p) {
            wonItems.forEach(it => {
                if (!p.inv) p.inv = [];
                if (p.inv.length >= (p.invMax || 20)) {
                    if (!p.mailbox) p.mailbox = [];
                    p.mailbox.push({
                        id: Date.now() + Math.random(),
                        type: 'parcel',
                        sender: 'Подземелье',
                        item: it,
                        price: 0,
                        date: new Date().toLocaleString()
                    });
                    mailed++;
                } else {
                    p.inv.push(it);
                }
            });
            if (supabase) {
                supabase.from('players').upsert({ char_id: m.id, data: p }).then();
            }
        }

        const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
        if (s) {
            if (p) safeEmit(s, 'player_state', publicState(p));
            if (mailed > 0) s.emit('toast', '⚠️ Рюкзак полон! Часть добычи отправлена на почту.');
            safeEmit(s, 'loot_distributed', {
                myItems: wonItems.map(cloneItem),
                summary: summary,
                gold: party.loot.gold || 0,
                materials: matsEach,
                dungeonName: dungeonName,
                mailed: mailed
            });
        }
    });

    delete parties[party.id];
    if (supabase) supabase.from('active_parties').delete().eq('id', party.id).then();
}

const BUFF_VALUES = [0, 30, 40, 50, 70, 100, 130, 170, 220, 270, 350];

function findSocket(charId) {
    return Array.from(io.sockets.sockets.values()).find(x => x.data.charId === charId);
}

function getBuff(member, type) {
    if (!member) return 0;
    const key = type === 'atk' ? 'buffAtk' : 'buffDef';
    if (!member[key]) return 0;
    const end = member[key + 'End'];
    if (end && end < Date.now()) { member[key] = 0; member[key + 'End'] = 0; return 0; }
    return member[key];
}

function healMember(member, amount) {
    const p = players[member.id];
    const maxHp = p ? calcStats(p).hpMax : (member.maxHp || 100);
    const before = Number(member.hp) || 0;
    member.maxHp = maxHp;
    member.hp = Math.min(maxHp, before + amount);
    if (p) {
        p.hp = member.hp;
        const s = findSocket(member.id);
        if (s) safeEmit(s, 'player_state', publicState(p));
    }
    return member.hp - before;
}

function rollSkillDamage(atk, mult, hits, critChance, def) {
    let total = 0, crit = false;
    for (let i = 0; i < hits; i++) {
        let d = Math.max(1, Math.round(atk * mult * (0.85 + Math.random() * 0.3) - def * 0.5));
        if (Math.random() < critChance) { d = Math.floor(d * 1.7); crit = true; }
        total += d;
    }
    return { dmg: total, crit };
}

function hitEnemyBySkill(party, enemy, dmg, crit, attacker, p, sk, socket) {
    enemy.hp = Math.max(0, enemy.hp - dmg);

    if (enemy.hp === 0 && enemy.count > 1) {
        enemy.count--; enemy.hp = enemy.maxHp;
        broadcastToParty(party, 'enemy_hit', { enemyId: String(enemy.id), newHp: enemy.hp, maxHp: enemy.maxHp, isDead: false, attackerName: attacker.name, dmg, isCrit: crit, newCount: enemy.count, skillName: sk.name });
        broadcastToParty(party, 'system_msg', { text: `☠️ ${enemy.name} повержен. Осталось: ${enemy.count}` });
        return;
    }

    if (enemy.hp === 0) {
        enemy.dead = true;
        const goldReward = enemy.gold || 10, xpReward = enemy.xp || 5, dropPot = Math.random() < 0.4;
        p.silver = (p.silver || 0) + goldReward;
        p.totalGold = (p.totalGold || 0) + goldReward;
        p.xp = (p.xp || 0) + xpReward;
        if (dropPot) { if (!p.pot) p.pot = { hp: 0, mp: 0 }; p.pot.hp = (p.pot.hp || 0) + 1; }
        const XP_NEED = (lvl) => Math.floor(50 * Math.pow(lvl, 1.5));
        while (p.xp >= XP_NEED(p.lvl)) { p.xp -= XP_NEED(p.lvl); p.lvl++; p.points = (p.points || 0) + 3; socket.emit('toast', `🎉 Уровень ${p.lvl}!`); }
        socket.emit('monster_reward', { gold: goldReward, xp: xpReward, dropPot });
    }

    broadcastToParty(party, 'enemy_hit', { enemyId: String(enemy.id), newHp: enemy.hp, maxHp: enemy.maxHp, isDead: !!enemy.dead, attackerName: attacker.name, dmg, isCrit: crit, newCount: enemy.count || 1, skillName: sk.name });
}

io.on('connection', (socket) => {

    socket.use((packet, next) => {
        if (socket.data.banned) return;
        const name = packet[0];
        if (name === 'set_char_id' || name === 'load_player') return next();
        if (name.startsWith('auction:') || name === 'get_chat_history' || name === 'send_chat_message') return next();
        
        const charId = socket.data.charId;
        if (charId && !rateLimit.allow(charId)) {
            return socket.emit('error_msg', 'rate_limited');
        }
        next();
    });

    registerIntents(io, socket, {
        players, savePlayer, supabase, parties, auctionLots, worldBoss, activeCrafts, activeWorkshop, battles: {}, safeEmit
    });

    registerAuctionIntents(io, socket, {
        players, savePlayer, supabase, auctionLots, publicState
    });

    registerAdminIntents(io, socket, {
        players, savePlayer, supabase, parties, ADMIN_IDS, loadPlayer: wbLoadPlayer
    });
    socket.on('intent:insert_gem', async (data) => {
    const charId = socket.data.charId;
    const p = players[charId];
    if (!p) return;
    if (!data) return;

    const { itemIdx, isEquipped, slot, gemIdx, boost } = data;
    const SLOTS_BY_RAR = { common: 0, improved: 1, rare: 2, unique: 3, legend: 3 };

    let item = null;
    if (isEquipped && slot && p.equip) item = p.equip[slot];
    else if (itemIdx !== null && itemIdx !== undefined && p.inv) item = p.inv[itemIdx];
    if (!item) return socket.emit('toast', '❌ Вещь не найдена');

    const needSlots = SLOTS_BY_RAR[item.rar] || 0;
    if (needSlots <= 0) return socket.emit('toast', '❌ В этот предмет нельзя вставлять камни');

    if (!Array.isArray(item.gems)) item.gems = [];
    while (item.gems.length < needSlots) item.gems.push(null);
    const freeIdx = item.gems.findIndex(g => !g);
    if (freeIdx === -1) return socket.emit('toast', '❌ Нет свободных слотов');

    if (!p.inv || !p.inv[gemIdx]) return socket.emit('toast', '❌ Камень не найден');
    const gem = p.inv[gemIdx];
    if (gem.type !== 'gem' && gem.slot !== 'gem') return socket.emit('toast', '❌ Это не камень');

    let chance = 50;
    const cost = { scrap: 100, dust: 100, skull: 50, silver: 500 };
    if (!p.materials) p.materials = {};
    if (boost) {
        if (boost.scrap && (p.materials.scrap || 0) >= cost.scrap) { p.materials.scrap -= cost.scrap; chance += 10; }
        else if (boost.scrap) return socket.emit('toast', '❌ Не хватает металлолома');
        if (boost.dust && (p.materials.dust || 0) >= cost.dust) { p.materials.dust -= cost.dust; chance += 10; }
        else if (boost.dust) return socket.emit('toast', '❌ Не хватает пыли');
        if (boost.skull && (p.materials.skull || 0) >= cost.skull) { p.materials.skull -= cost.skull; chance += 10; }
        else if (boost.skull) return socket.emit('toast', '❌ Не хватает черепов');
        if (boost.silver && (p.silver || 0) >= cost.silver) { p.silver -= cost.silver; chance += 10; }
        else if (boost.silver) return socket.emit('toast', '❌ Не хватает серебра');
    }
    chance = Math.min(100, chance);

    p.inv.splice(gemIdx, 1);
    const success = Math.random() * 100 < chance;

    if (success) {
        item.gems[freeIdx] = gem;
        socket.emit('toast', `✅ Камень «${gem.name}» вставлен в «${item.name}»!`);
    } else {
        socket.emit('toast', `💥 Вставка не удалась! Камень «${gem.name}» разрушен.`);
    }

    await savePlayer(p);
    safeEmit(socket, 'player_state', publicState(p));
    socket.emit('gem_insert_result', { success, chance });
});

    socket.on('set_char_id', async (charId) => { 
        socket.data.charId = charId; 

        if (charId) {
            const banCheck = await wbLoadPlayer(charId);
            if (banCheck && banCheck.isBanned) {
                socket.data.banned = true;
                socket.emit('toast', '⛔ Ваш аккаунт заблокирован администратором.');
                setTimeout(() => socket.disconnect(), 500);
                return;
            }
        }
        socket.emit('admin_status', ADMIN_IDS.includes(charId));

        for (const pId in parties) {
            const party = parties[pId];
            const member = party.members.find(m => m.id === charId);
            if (member) {
                member.socketId = socket.id;
                member.offline = false;
                socket.join(pId);
                safeEmit(socket, 'party_updated', party);
                if (party.status === 'in_progress') {
                    safeEmit(socket, 'sync_battle_state', { 
                        foes: party.enemies, 
                        partyMembers: party.members,
                        currentStage: party.currentStage || 0,
                        dungeonId: party.dungeonId,
                        dungeonName: (party.dungeonData || {}).name,
                        difficulty: party.difficulty
                    });
                    safeEmit(socket, 'dungeon_started', { 
                        battleState: { 
                            foes: party.enemies, 
                            partyMembers: party.members, 
                            wave: party.wave,
                            dungeonName: (party.dungeonData || {}).name,
                            dungeonId: party.dungeonId,
                            currentStage: party.currentStage || 0,
                            difficulty: party.difficulty
                        } 
                    });
                }
                break;
            }
        }
    });
    
    socket.on('get_chat_history', async (channel) => {
        if (channel.startsWith('support_')) {
            const targetId = channel.replace('support_', '');
            const isAdmin = ADMIN_IDS.includes(socket.data.charId);
            const isOwner = socket.data.charId === targetId;
            if (!isAdmin && !isOwner) return;
            socket.join(channel);
            return socket.emit('chat_history', { channel, messages: supportChats[targetId]?.messages || [] });
        }

        if (channel.startsWith('party_')) {
            const partyId = channel.replace('party_', '');
            const party = parties[partyId];
            return socket.emit('chat_history', { channel, messages: party ? (party.chatHistory || []) : [] });
        }

        if (!supabase) return socket.emit('chat_history', { channel, messages: [] });
        
        const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
        const { data, error } = await supabase
            .from('tavern_messages')
            .select('*')
            .eq('channel', channel)
            .gt('created_at', threeHoursAgo)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error) return socket.emit('chat_history', { channel, messages: [] });
        const messages = (data || []).reverse();
        socket.emit('chat_history', { channel, messages });
    });

    socket.on('send_chat_message', async (data) => {
        const { channel, text } = data;
        const charId = socket.data.charId;
        const p = players[charId];
        if (!p || !text || !text.trim()) return;

        if (p.isMuted) return socket.emit('toast', '🔇 Вам запрещено писать в чат.');

        if (channel.startsWith('support_')) {
            const targetId = channel.replace('support_', '');
            const isAdmin = ADMIN_IDS.includes(charId);
            const isOwner = charId === targetId;
            if (!isAdmin && !isOwner) return;

            const cleanMsg = cleanText(text.trim());
            const msg = { 
                id: 's_' + Date.now(), 
                sender_name: p.name, 
                text: cleanMsg, 
                channel, 
                isAdmin: isAdmin 
            };
            
            if (!supportChats[targetId]) {
                supportChats[targetId] = { name: isOwner ? p.name : 'Игрок', messages: [], lastUpdate: Date.now() };
            }
            supportChats[targetId].messages.push(msg);
            supportChats[targetId].lastUpdate = Date.now();
            if (isOwner) supportChats[targetId].name = p.name;

            io.to(channel).emit('new_chat_message', msg);

            if (!isAdmin) {
                ADMIN_IDS.forEach(adminId => {
                    const adminSocket = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === adminId);
                    if (adminSocket) adminSocket.emit('new_support_ticket', { charId: targetId, name: p.name });
                });
            }
            return;
        }

        if (channel === 'tavern' || channel === 'auction') {
            const now = Date.now();
            const ONE_MINUTE = 60 * 1000;
            
            if (!p.lastChatTimes) p.lastChatTimes = {};
            if (!p.lastChatTimes[channel]) p.lastChatTimes[channel] = [];

            p.lastChatTimes[channel] = p.lastChatTimes[channel].filter(time => now - time < ONE_MINUTE);

            if (p.lastChatTimes[channel].length >= 2) {
                const waitTime = Math.ceil((ONE_MINUTE - (now - p.lastChatTimes[channel][0])) / 1000);
                return socket.emit('toast', `⏳ Не так быстро! Подождите ${waitTime} сек. (Лимит: 2 сообщения/мин)`);
            }

            p.lastChatTimes[channel].push(now);
        }

        if (channel === 'tavern') {
            if (!p.materials) p.materials = {};
            if (!p.materials.skull || p.materials.skull < 1) return socket.emit('toast', '❌ Недостаточно черепов!');
        } else if (channel === 'auction') {
            if (p.silver < 5) return socket.emit('toast', '❌ Недостаточно серебра!');
        }

        const cleanMsgText = cleanText(text.trim());
        const row = { sender_name: p.name, text: cleanMsgText, channel: channel };

        let msgId = 'm_' + Date.now() + '_' + Math.floor(Math.random() * 1000000);
        if (supabase && !channel.startsWith('party_')) {
            const { data: inserted, error } = await supabase.from('tavern_messages').insert([row]).select('id').single();
            if (error) return socket.emit('toast', '❌ Ошибка сервера.');
            if (inserted && inserted.id !== undefined && inserted.id !== null) msgId = inserted.id;
        }
        const msg = { id: msgId, ...row };
        
        if (channel === 'tavern') p.materials.skull -= 1;
        else if (channel === 'auction') p.silver -= 5;

        if (channel.startsWith('party_')) {
            const partyId = channel.replace('party_', '');
            const party = parties[partyId];
            if (party) {
                if (!party.chatHistory) party.chatHistory = [];
                party.chatHistory.push(msg);
                if (party.chatHistory.length > 50) party.chatHistory.shift();
                broadcastToParty(party, 'new_chat_message', msg);
            }
        } else {
            io.emit('new_chat_message', msg); 
        }
        await savePlayer(p);
    });

    socket.on('load_player', async (charId) => {
        if (!supabase) return;
        try {
            const { data } = await supabase.from('players').select('*').eq('char_id', charId).single();
            if (data && data.data) {
                players[charId] = data.data; 
                safeEmit(socket, 'player_state', publicState(data.data));
            } else { safeEmit(socket, 'player_state', null); }
            safeEmit(socket, 'world_boss_status', wbStateFor(charId, false));
        } catch (e) { safeEmit(socket, 'player_state', null); }
    });

    socket.on('get_world_boss_status', () => { safeEmit(socket, 'world_boss_status', wbStateFor(socket.data.charId, false)); });

    socket.on('join_world_boss', async () => {
        if (!worldBoss.active) return socket.emit('toast', '❌ Босс уже мертв или ушел!');
        const charId = socket.data.charId;
        if (!charId) return socket.emit('toast', '❌ Нет авторизации.');
        let p = players[charId];
        if (!p && supabase) {
            try { const { data } = await supabase.from('players').select('*').eq('char_id', charId).single(); if (data && data.data) { p = data.data; players[charId] = p; } } catch(e) {}
        }
        if (!p) return socket.emit('toast', '❌ Профиль не найден.');
        
        const alreadyIn = worldBoss.playersInFight.includes(charId);
        if (!alreadyIn) {
            if (p.hp <= 0) return socket.emit('toast', '💀 Сначала восстановите здоровье!');
            if (!worldBoss.paid[charId]) {
                const stoneIdx = (p.inv || []).findIndex(x => x.name === 'Камень телепортации');
                if (stoneIdx === -1 && !p.hasTpStone) return socket.emit('toast', '❌ У вас нет Камня телепортации!');
                if (stoneIdx !== -1) p.inv.splice(stoneIdx, 1);
                p.hasTpStone = false;
                worldBoss.paid[charId] = true;
                safeEmit(socket, 'player_state', publicState(p)); 
            }
            worldBoss.playersInFight.push(charId);
        }
        socket.join(WB_ROOM);
        safeEmit(socket, 'world_boss_state', wbStateFor(charId, true));
        wbBroadcastParticipants();
    });

    socket.on('attack_world_boss', () => {
        const now = Date.now();
        if (!socket.data.lastBossAttack) socket.data.lastBossAttack = 0;
        if (now - socket.data.lastBossAttack < 100) return;
        socket.data.lastBossAttack = now;

        const p = wbGetFighter(socket);
        if (!p) return;
        const charId = socket.data.charId;
        const st = calcStats(p);
        const atk = applyFatigue(p);
        let dmg = Math.max(1, Math.round(atk * (0.85 + Math.random() * 0.3) - worldBoss.def * 0.5));
        const isCrit = Math.random() < st.crit;
        if (isCrit) dmg = Math.floor(dmg * 1.7);
        
        wbDealBasicDamage(charId, p, dmg, isCrit);
    });

    socket.on('world_boss_skill_hit', (data) => {
        wbUseSkill(socket, data && data.skillId);
    });

    socket.on('leave_world_boss', () => { wbRemoveFighter(socket.data.charId); });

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

        const step = p.tutorial ? TUTORIAL_STEPS[p.tutorial.step] : null;
        const isFreeForge = (p.tutorial && p.tutorial.status === 'active' && step && step.id === 'forge' && !p.flags?.freeForgeUsed);

        if (isFreeForge) {
            p.flags = p.flags || {};
            p.flags.freeForgeUsed = true;
            socket.emit('toast', '🎓 Бесплатная ковка (обучение)!');
        } else {
            let missing = false;
            for (let mat in cost) { if ((p.materials[mat] || 0) < cost[mat]) missing = true; }
            if (missing) return socket.emit('craft_error', 'Не хватает ресурсов!');
            for (let mat in cost) { p.materials[mat] -= cost[mat]; }
        }

        const CRAFT_TIME = 3600000; 
        activeCrafts[charId] = { prefix, type, name, endTime: Date.now() + CRAFT_TIME };
        safeEmit(socket, 'player_state', publicState(p)); 
        socket.emit('craft_started', { key: prefix + '_' + type, endTime: activeCrafts[charId].endTime });
        
        setTimeout(() => {
            if (!activeCrafts[charId]) return;
            const craft = activeCrafts[charId];
            let adjName = craft.prefix === 'blood' ? 'Кровавый' : craft.prefix === 'dark' ? 'Тёмный' : craft.prefix === 'light' ? 'Светлый' : craft.prefix === 'fire' ? 'Огненный' : craft.prefix === 'ice' ? 'Ледяной' : 'Грозовой';
            
            const it = genItem(0, 'unique', false, adjName, craft.type);
            it.name = craft.name + ' +0';
            it.img = `${craft.prefix}_${craft.type}.png`;
            if(craft.prefix === 'blood') {
                it.atk = Math.ceil((it.atk||0) * 1.5); it.def = Math.ceil((it.def||0) * 1.5);
                it.hp = Math.ceil((it.hp ||0) * 1.5); if(it.luck) it.luck = Math.ceil(it.luck * 1.5);
            }
            if (players[charId]) {
                if (!players[charId].inv) players[charId].inv = [];
                players[charId].inv.push(it);
                socket.emit('craft_finished', { item: it, key: craft.prefix + '_' + craft.type });
                safeEmit(socket, 'player_state', publicState(players[charId]));
            }
            delete activeCrafts[charId];
        }, CRAFT_TIME);
    });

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
                    const targetName = mat==='eye'?'Глаз монстра':mat==='wing'?'Крыло монстра':mat==='horn'?'Рог монстра':null;
                    let rem = needed;
                    for (let i = p.inv.length - 1; i >= 0; i--) {
                        if (p.inv[i].name === targetName) {
                            if (p.inv[i].count > rem) { p.inv[i].count -= rem; rem = 0; break; }
                            else { rem -= p.inv[i].count; p.inv.splice(i, 1); }
                        }
                    }
                }
                else p.materials[mat] -= needed;
            }
        }

        activeWorkshop[charId] = { prof, itemId, queueCount, endTime: Date.now() + (item.timeSec * 1000), isGathering };
        safeEmit(socket, 'player_state', publicState(p));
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
            safeEmit(socket, 'player_state', publicState(players[charId]));
            
            if (act.queueCount > 1) {
                act.queueCount--;
                act.endTime = Date.now() + (item.timeSec * 1000);
                socket.emit('workshop_started', { prof, itemId, endTime: act.endTime, queueCount: act.queueCount });
            } else {
                delete activeWorkshop[charId];
            }
        }, item.timeSec * 1000);
    });

    socket.on('cancel_workshop', () => {
        const charId = socket.data.charId;
        if (!activeWorkshop[charId]) return; 
        delete activeWorkshop[charId];
        socket.emit('workshop_canceled');
    });

    socket.on('get_support_tickets', () => {
        if (!ADMIN_IDS.includes(socket.data.charId)) return;
        const tickets = Object.entries(supportChats).map(([id, data]) => ({
            id, 
            name: data.name, 
            lastMessage: data.messages[data.messages.length - 1]?.text || '', 
            time: data.lastUpdate
        })).sort((a, b) => b.time - a.time);
        socket.emit('support_tickets_list', tickets);
    });

    socket.on('get_online_players', () => {
        const myCharId = socket.data.charId;
        if (!myCharId) return;
        const onlinePlayers = [];
        for (const [id, p] of Object.entries(players)) {
            if (id === myCharId) continue;
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === id);
            if (s) {
                const isInParty = Object.values(parties).some(party => party.members.some(m => m.id === id));
                onlinePlayers.push({ id: p.charId, name: p.name, lvl: p.lvl, cls: p.cls, inParty: isInParty });
            }
        }
        socket.emit('online_players_list', { players: onlinePlayers });
    });

    socket.on('send_party_invite', (data) => {
        const { targetId, partyId } = data;
        const party = parties[partyId];
        if (!party) return socket.emit('toast', '❌ Группа не найдена!');
        if (party.members.length >= 5) return socket.emit('toast', '❌ Группа уже заполнена!');
        
        const inviter = players[socket.data.charId];
        const targetSocket = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === targetId);
        if (!targetSocket) return socket.emit('toast', '❌ Игрок уже вышел из игры!');
        
        const isInParty = Object.values(parties).some(p => p.members.some(m => m.id === targetId));
        if (isInParty) return socket.emit('toast', '❌ Этот игрок уже состоит в другой группе!');

        const d = DUNGEONS.find(x => x.id === party.dungeonId);
        targetSocket.emit('party_invite_received', {
            partyId: party.id,
            inviterName: inviter ? inviter.name : 'Игрок',
            dungeonName: d ? d.name : 'Неизвестно'
        });
    });

    socket.on('respond_party_invite', (data) => {
        const { partyId, accept } = data;
        const charId = socket.data.charId;
        if (!accept) return;

        const party = parties[partyId];
        if (!party) return socket.emit('toast', '❌ Группа уже распалась.');
        if (party.status !== 'waiting') return socket.emit('toast', '❌ Группа уже начала бой.');
        if (party.members.length >= 5) return socket.emit('toast', '❌ Группа внезапно заполнилась.');

        const p = players[charId];
        if (!p) return;
        if (party.members.some(m => m.id === charId)) return;

        const st = calcStats(p);
        party.members.push({
            id: p.charId, socketId: socket.id, name: p.name,
            hp: p.hp, maxHp: st.hpMax, lvl: p.lvl,
            cls: p.cls, race: p.race, stats: p.stats || {},
            equip: p.equip || {}, offline: false, dead: false, shadowBuff: false, lightShield: false
        });

        socket.join(partyId);
        safeEmit(socket, 'join_success', party);
        broadcastToParty(party, 'party_updated', party);
        if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();

        if (p && p.tutorial && p.tutorial.status === 'active' && !p.tutorial.ready) {
            const step = TUTORIAL_STEPS[p.tutorial.step];
            if (step && step.id === 'party') {
                p.tutorial.ready = true;
                if (supabase) supabase.from('players').upsert({ char_id: p.charId, data: p }).then();
                safeEmit(socket, 'player_state', publicState(p));
            }
        }
    });
    
    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;

        const bannedCheck = players[data.charId];
        if (bannedCheck && bannedCheck.isBanned) {
            socket.data.banned = true;
            socket.emit('toast', '⛔ Ваш аккаунт заблокирован администратором.');
            setTimeout(() => socket.disconnect(), 500);
            return;
        }
        socket.emit('admin_status', ADMIN_IDS.includes(data.charId));
        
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
                safeEmit(socket, 'party_updated', party);
                if (party.status === 'in_progress') {
                    safeEmit(socket, 'sync_battle_state', { 
                        foes: party.enemies, partyMembers: party.members, currentStage: party.currentStage || 0, dungeonId: party.dungeonId, dungeonName: (party.dungeonData || {}).name, difficulty: party.difficulty
                    });
                    safeEmit(socket, 'dungeon_started', { battleState: { foes: party.enemies, partyMembers: party.members, wave: party.wave, dungeonName: (party.dungeonData || {}).name, dungeonId: party.dungeonId, currentStage: party.currentStage || 0, difficulty: party.difficulty } });
                }
            }
        }

        if (worldBoss.active && worldBoss.playersInFight.includes(data.charId)) {
            socket.join(WB_ROOM);
            safeEmit(socket, 'world_boss_state', wbStateFor(data.charId, true));
            wbBroadcastParticipants();
        }
    });

    socket.on('create_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const partyId = 'P_' + Date.now() + '_' + Math.floor(Math.random()*1000);
        
        parties[partyId] = {
            id: partyId, leaderId: data.charId, leaderName: data.name,
            members: [{ id: data.charId, socketId: socket.id, name: data.name, hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, cls: data.cls, race: data.race, stats: data.stats || {}, equip: data.equip || {}, offline: false, dead: false, shadowBuff: false, lightShield: false }],
            status: 'waiting', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze',
            currentStage: 0, wave: 0, enemies: [], bossPhase: false, bossTurn: 0, healBoss: false,
            lootParticipants: [], chatHistory: [] 
        };
        
        socket.join(partyId);
        if (supabase) supabase.from('active_parties').upsert({ id: partyId, data: parties[partyId] }).then();
        
        const p = players[data.charId];
        if (p && p.tutorial && p.tutorial.status === 'active' && !p.tutorial.ready) {
            const step = TUTORIAL_STEPS[p.tutorial.step];
            if (step && step.id === 'party') {
                p.tutorial.ready = true;
                if (supabase) supabase.from('players').upsert({ char_id: p.charId, data: p }).then();
                safeEmit(socket, 'player_state', publicState(p));
            }
        }  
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
            safeEmit(socket, 'join_success', party);
            if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();

            const p = players[data.charId];
            if (p && p.tutorial && p.tutorial.status === 'active' && !p.tutorial.ready) {
                const step = TUTORIAL_STEPS[p.tutorial.step];
                if (step && step.id === 'party') {
                    p.tutorial.ready = true;
                    if (supabase) supabase.from('players').upsert({ char_id: p.charId, data: p }).then();
                    safeEmit(socket, 'player_state', publicState(p));
                }
            }
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    socket.on('start_solo_dungeon', (data) => {
        socket.data.charId = data.charId;
        const p = players[data.charId];
        if (!p) return socket.emit('error_msg', 'Профиль не найден!');

        const st = calcStats(p);
        const partyId = 'P_' + Date.now() + '_' + Math.floor(Math.random()*1000);
        const startStage = parseInt(data.stage, 10) || 0;
           
        if (data.isBounty && data.quest) {
            const q = data.quest;
            const need = q.need || 1;
            const progress = q.progress || 0;
            const mkMob = () => ({
                id: Date.now() + Math.random(),
                name: q.m.n, icon: q.m.i,
                hp: 200 + (p.lvl * 50), maxHp: 200 + (p.lvl * 50),
                atk: 15 + (p.lvl * 5), def: 2 + p.lvl,
                lvl: p.lvl + 1, dead: false, boss: true,
                gold: q.gold, xp: q.xp, count: 1,
                _bountyMob: true
            });

            parties[partyId] = {
                id: partyId, leaderId: p.charId, leaderName: p.name,
                members: [{ id: p.charId, socketId: socket.id, name: p.name, hp: p.hp, maxHp: st.hpMax, lvl: p.lvl, cls: p.cls, race: p.race, stats: p.stats || {}, equip: p.equip || {}, offline: false, dead: false }],
                status: 'in_progress', dungeonId: 0, difficulty: 'bronze', currentStage: 0, wave: 0, 
                enemies: [mkMob()], 
                bossPhase: true, bossTurn: 0, healBoss: false, lootParticipants: [],
                isBounty: true, bountyQuest: { ...q, need, progress }, bountyNeed: need,
                chatHistory: [] 
            };
            const party = parties[partyId];
            party.dungeonData = { name: 'Заказ: ' + q.m.n, icon: q.m.i, id: 0 };
            socket.join(partyId);
            safeEmit(socket, 'bounty_started', { battleState: { foes: party.enemies, partyMembers: party.members, dungeonName: party.dungeonData.name, progress: party.bountyQuest.progress, need: party.bountyNeed } });
            startEnemyTurnLoop(partyId); startRegenLoop(partyId);
            return;
        }
        
        parties[partyId] = {
            id: partyId, leaderId: p.charId, leaderName: p.name,
            members: [{ id: p.charId, socketId: socket.id, name: p.name, hp: p.hp, maxHp: st.hpMax, lvl: p.lvl, cls: p.cls, race: p.race, stats: p.stats || {}, equip: p.equip || {}, offline: false, dead: false }],
            status: 'in_progress', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze', currentStage: startStage, wave: 0, enemies: [], bossPhase: false, bossTurn: 0, healBoss: false, lootParticipants: [], chatHistory: [] 
        };

        const party = parties[partyId];
        party.dungeonData = DUNGEONS.find(d => d.id === party.dungeonId) || DUNGEONS[0];
        socket.join(partyId);
        spawnWave(party);
        safeEmit(socket, 'dungeon_started', { battleState: { foes: party.enemies, partyMembers: party.members, dungeonName: party.dungeonData.name, dungeonId: party.dungeonId, currentStage: party.currentStage, difficulty: party.difficulty, wave: 1 } });
        startEnemyTurnLoop(partyId); startRegenLoop(partyId);
    });

    socket.on('start_dungeon', (data) => {
        const partyId = typeof data === 'string' ? data : (data && data.partyId);
        const stage = (typeof data === 'object' && data && parseInt(data.stage, 10)) ? parseInt(data.stage, 10) : 0;
        const party = parties[partyId];
        if (!party || party.leaderId !== socket.data.charId || party.status === 'in_progress') return;

        party.status = 'in_progress'; party.currentStage = stage; party.wave = 0; party.bossPhase = false; party.bossTurn = 0;
        party.dungeonData = DUNGEONS.find(d => d.id === party.dungeonId) || DUNGEONS[0];
        party.healBoss = false; party.lootParticipants = [];
        
        party.members.forEach(m => { 
            if (!m.hp || isNaN(m.hp) || m.hp <= 0) { const st = calcStats(m); m.hp = st.hpMax; m.maxHp = st.hpMax; }
            m.dead = false; m.shadowBuff = false; m.lightShield = false; m.iceGolem = null;
        });

        spawnWave(party);
        broadcastToParty(party, 'dungeon_started', { battleState: { foes: party.enemies, partyMembers: party.members, dungeonName: party.dungeonData.name, dungeonId: party.dungeonId, currentStage: party.currentStage, difficulty: party.difficulty, wave: 1 } });
        startEnemyTurnLoop(partyId); startRegenLoop(partyId);
        if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();
    });

    socket.on('request_battle_state', () => {
        let party = null;
        for (const pId in parties) { if (parties[pId].members.some(m => m.id === socket.data.charId)) { party = parties[pId]; break; } }
        if (!party || party.status !== 'in_progress') return socket.emit('party_lost');
        safeEmit(socket, 'sync_battle_state', { foes: party.enemies, partyMembers: party.members, currentStage: party.currentStage || 0, dungeonId: party.dungeonId, dungeonName: (party.dungeonData || {}).name, difficulty: party.difficulty });
    });

    socket.on('player_attack', (data) => {
        const charId = socket.data.charId || data.charId;
        
        const now = Date.now();
        if (!socket.data.lastAttack) socket.data.lastAttack = 0;
        if (now - socket.data.lastAttack < 100) return;
        socket.data.lastAttack = now;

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

        const p = players[charId]; if (!p) return;
        let atkValue = applyFatigue(p); 
        let critValue = calcStats(p).crit;

        let baseDmg = atkValue * (0.85 + Math.random() * 0.3);
        let enemyDef = enemy.def || 0;
        let dmg = Math.max(1, Math.round(baseDmg - enemyDef * 0.5)); 

        const isCrit = Math.random() < critValue; 
        if (isCrit) dmg = Math.floor(dmg * 1.7);

        if (attacker.shadowBuff) {
            const shadowSet = getSetBonus(p.equip, 'Тёмный');
            if (shadowSet.bonus > 0) {
                dmg = Math.floor(dmg * (1 + shadowSet.bonus));
                broadcastToParty(party, 'system_msg', { text: `🌑 ${attacker.name} наносит усиленный удар из тени!` });
            }
            attacker.shadowBuff = false;
            p.shadowBuff = false;
        }

        enemy.hp = Math.max(0, enemy.hp - dmg);
        
        const bloodSet = getSetBonus(p.equip, 'Кровавый');
        if (bloodSet.bonus > 0) {
            const healAmt = Math.floor(dmg * bloodSet.bonus);
            const maxHp = attacker.maxHp || calcStats(p).hpMax;
            attacker.hp = Math.min(maxHp, attacker.hp + healAmt);
            p.hp = attacker.hp;
            broadcastToParty(party, 'system_msg', { text: `🩸 ${attacker.name} восстанавливает ${healAmt} HP!` });
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === p.charId);
            if (s) safeEmit(s, 'player_state', publicState(p));
        }

        if (attacker.stormChargeActive) {
            attacker.stormChargeActive = false;
            p.stormChargeActive = false;
            const shockDmg = Math.floor(dmg * (attacker.stormShockBonus || 0.2));
            broadcastToParty(party, 'system_msg', { text: `⚡ Электрошок наносит ${shockDmg} урона всем врагам!` });
            party.enemies.forEach(e => { if (e.hp > 0) e.hp = Math.max(0, e.hp - shockDmg); });
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === p.charId);
            if (s) safeEmit(s, 'player_state', publicState(p));
        }

        if (attacker.iceGolem && !attacker.iceGolem.dead) {
            const gDmg = Math.max(1, Math.round(attacker.iceGolem.atk * (0.8 + Math.random() * 0.4) - (enemy.def || 0) * 0.3));
            enemy.hp = Math.max(0, enemy.hp - gDmg);
            broadcastToParty(party, 'system_msg', { text: `🗿 Ледяной Голем наносит ${gDmg} урона!` });
        }

        if (enemy.hp === 0 && enemy.count > 1) {
            enemy.count--;
            enemy.hp = enemy.maxHp;
            broadcastToParty(party, 'enemy_hit', { enemyId: String(enemy.id), newHp: enemy.hp, isDead: false, attackerName: attacker.name, dmg, isCrit, newCount: enemy.count });
            broadcastToParty(party, 'system_msg', { text: `☠️ ${enemy.name} повержен. Осталось: ${enemy.count}` });
            return; 
        } else if (enemy.hp === 0 && enemy.count <= 1) {
            enemy.dead = true;
            if (enemy.bomber) {
                let bDmg = Math.round((8 + 2 * party.dungeonId) * (1 + Math.random() * 0.4));
                attacker.hp = Math.max(0, attacker.hp - bDmg);
                if (attacker.hp === 0) attacker.dead = true;
                broadcastToParty(party, 'player_hit', { targetId: attacker.id, newHp: attacker.hp, isDead: attacker.dead, attackerName: `${enemy.name} (Взрыв)`, dmg: bDmg });
            }
            
            const goldReward = enemy.gold || 10;
            const xpReward = enemy.xp || 5;
            const dropPot = Math.random() < 0.4;
            
            p.silver = (p.silver || 0) + goldReward;
            p.totalGold = (p.totalGold || 0) + goldReward;
            p.xp = (p.xp || 0) + xpReward;
            if (dropPot) { if (!p.pot) p.pot = { hp: 0, mp: 0 }; p.pot.hp = (p.pot.hp || 0) + 1; }
            
            const XP_NEED = (lvl) => Math.floor(50 * Math.pow(lvl, 1.5));
            while (p.xp >= XP_NEED(p.lvl)) { p.xp -= XP_NEED(p.lvl); p.lvl++; p.points = (p.points || 0) + 3; socket.emit('toast', `🎉 Уровень ${p.lvl}!`); }
            
            savePlayer(p);
            socket.emit('monster_reward', { gold: goldReward, xp: xpReward, dropPot: dropPot });
        }

        broadcastToParty(party, 'enemy_hit', { enemyId: String(enemy.id), newHp: enemy.hp, maxHp: enemy.maxHp, isDead: !!enemy.dead, attackerName: attacker.name, dmg, isCrit, newCount: enemy.count || 1 });
        checkBossPhase(party, enemy);
        checkWaveCleared(party);
    });

    const handleSkillUse = async (data) => { 
        data = data || {};

        if (socket.data.inRift) return;
        if (data.isWorldBoss) return wbUseSkill(socket, data.skillId);

        const charId = socket.data.charId || data.charId;
        const party = Object.values(parties).find(p => p.members.some(m => m.id === charId));
        if (!party || party.status !== 'in_progress') return socket.emit('party_lost');

        const attacker = party.members.find(m => m.id === charId);
        if (!attacker || attacker.dead) return;

        let p = players[charId]; 
        if (!p && supabase) {
            const { data: dbData } = await supabase.from('players').select('*').eq('char_id', charId).single();
            if (dbData && dbData.data) { p = dbData.data; players[charId] = p; }
        }
        if (!p) return;

        const st = calcStats(p); 
        const classData = CLASSES[attacker.cls]; if (!classData) return;
        const sk = classData.skills.find(s => s.id === data.skillId); if (!sk) return;

        if (sk.reqLvl && p.lvl < sk.reqLvl) return socket.emit('toast', `❌ Нужен ${sk.reqLvl} уровень!`);
        if (!p.skillCooldowns) p.skillCooldowns = {};
        if (p.skillCooldowns[sk.id] > Date.now()) return socket.emit('toast', '⏳ Перезарядка!');
        if ((p.mp || 0) < sk.cost) return socket.emit('toast', 'Не хватает маны!');

        const lv = (p.skillLv && p.skillLv[sk.id]) || 1;
        const mult = (sk.mult || 1) * (1 + 0.15 * (lv - 1));
        const healPct = (sk.heal || 0.3) * (1 + 0.2 * (lv - 1));

        const isMassHeal = sk.type === 'massheal';
        const isHeal = !!sk.heal || isMassHeal;
        const isBuff = sk.type === 'buff';
        const isAoe = sk.type === 'aoe' || sk.aoe === true;

        let healTarget = null, enemy = null;
        if (isHeal && !isMassHeal) {
            healTarget = data.targetAllyId
                ? party.members.find(m => String(m.id) === String(data.targetAllyId))
                : attacker;
            if (!healTarget) healTarget = attacker;
            if (healTarget.dead || healTarget.hp <= 0) return socket.emit('toast', '💀 Нельзя лечить павшего союзника!');
        } else if (!isHeal && !isBuff && !isAoe) {
            enemy = party.enemies.find(e => (e.id === data.enemyId || e.id === data.targetId) && e.hp > 0)
                 || party.enemies.find(e => e.hp > 0);
            if (!enemy) return;
        }

        p.mp -= sk.cost;
        if (isBuff) p.skillCooldowns[sk.id] = Date.now() + 80000;
        else if (sk.cd) p.skillCooldowns[sk.id] = Date.now() + sk.cd * 1000;
        else p.skillCooldowns[sk.id] = Date.now() + 5000;

        if (isHeal) {
            const healAmount = Math.floor(st.hpMax * healPct);
            if (isMassHeal) {
                party.members.forEach(m => { if (!m.dead && m.hp > 0) healMember(m, healAmount); });
                broadcastToParty(party, 'system_msg', { text: `💚 ${attacker.name} исцелил всю группу!` });
            } else {
                const healed = healMember(healTarget, healAmount);
                const who = healTarget.id === attacker.id ? 'себя' : healTarget.name;
                broadcastToParty(party, 'system_msg', { text: `💚 ${attacker.name} исцелил ${who} на ${healed} HP!` });
            }
            await savePlayer(p);
            broadcastToParty(party, 'party_updated', party);
            return;
        }

        if (isBuff) {
            const val = (sk.buff === 'hp')
                ? ((sk.val || 200) + (lv - 1) * 50)
                : (BUFF_VALUES[lv] || sk.val || 30);
            const end = Date.now() + (10 + lv * 5) * 1000;

            party.members.forEach(m => {
                if (m.dead) return;
                const pl = players[m.id];
                if (!pl) return;

                const oldMaxHp = calcStats(pl).hpMax;

                if (!pl.buffs) pl.buffs = {};
                pl.buffs[sk.buff] = val;
                pl.buffs[sk.buff + 'Time'] = end;

                if (sk.buff === 'hp') {
                    const newMaxHp = calcStats(pl).hpMax;
                    const delta = newMaxHp - oldMaxHp;
                    m.maxHp = newMaxHp;
                    m.buffHp = val;
                    m.buffHpEnd = end;
                    if (delta > 0) {
                        m.hp = Math.min(newMaxHp, (Number(m.hp) || 0) + delta);
                        pl.hp = m.hp;
                    }
                }
                if (sk.buff === 'atk') { m.buffAtk = val; m.buffAtkEnd = end; }
                if (sk.buff === 'def') { m.buffDef = val; m.buffDefEnd = end; }

                if (m.id !== charId) {
                    const ms = findSocket(m.id);
                    if (ms) safeEmit(ms, 'player_state', publicState(pl));
                    if (supabase) supabase.from('players').upsert({ char_id: pl.charId, data: pl }).then();
                }
            });

            broadcastToParty(party, 'system_msg', { text: `✨ ${attacker.name} накладывает на всю группу: ${sk.name}!` });
            await savePlayer(p);
            broadcastToParty(party, 'party_updated', party);
            return;
        }

        const atkNow = st.atk;

        if (isAoe) {
            broadcastToParty(party, 'system_msg', { text: `✨ ${attacker.name} использует ${sk.icon || ''} ${sk.name} по всем врагам!` });
            party.enemies.filter(e => e.hp > 0).forEach(e => {
                const r = rollSkillDamage(atkNow, mult, sk.hits || 1, st.crit, e.def || 0);
                hitEnemyBySkill(party, e, r.dmg, r.crit, attacker, p, sk, socket);
            });
        }
        else if (sk.type === 'dot') {
            enemy.dot = { dmg: Math.round(atkNow * mult), turns: sk.duration || 3, name: sk.name };
            broadcastToParty(party, 'system_msg', { text: `💀 ${attacker.name} проклял ${enemy.name} умением «${sk.name}»!` });
        }
        else {
            const r = rollSkillDamage(atkNow, mult, sk.hits || 1, st.crit, enemy.def || 0);
            hitEnemyBySkill(party, enemy, r.dmg, r.crit, attacker, p, sk, socket);
        }

        const shadowBonus = getSetBonus(p.equip, 'Тёмный').bonus;
        if (shadowBonus > 0) { attacker.shadowBuff = true; p.shadowBuff = true; broadcastToParty(party, 'system_msg', { text: `🌑 ${attacker.name} слился с тенью!` }); }
        const lightBonus = getSetBonus(p.equip, 'Светлый').bonus;
        if (lightBonus > 0) { attacker.lightShieldActive = true; attacker.lightShieldBonus = lightBonus; p.lightShieldActive = true; p.lightShieldBonus = lightBonus; broadcastToParty(party, 'system_msg', { text: `☀️ ${attacker.name} окутан светом!` }); }
        const fireBonus = getSetBonus(p.equip, 'Огненный').bonus;
        if (fireBonus > 0) { attacker.fireShieldActive = true; attacker.fireRecoilBonus = fireBonus; p.fireShieldActive = true; p.fireRecoilBonus = fireBonus; broadcastToParty(party, 'system_msg', { text: `🔥 ${attacker.name} окутан пламенем!` }); }
        const stormBonus = getSetBonus(p.equip, 'Грозовой').bonus;
        if (stormBonus > 0) { attacker.stormChargeActive = true; attacker.stormShockBonus = stormBonus; p.stormChargeActive = true; p.stormShockBonus = stormBonus; broadcastToParty(party, 'system_msg', { text: `⚡ ${attacker.name} зарядил электрошок!` }); }
        const golemBonus = getSetBonus(p.equip, 'Ледяной').bonus;
        if (golemBonus > 0 && (!attacker.iceGolem || attacker.iceGolem.dead) && Math.random() < 0.30) {
            const golemHp = Math.floor(st.hpMax * 0.3);
            attacker.iceGolem = { name: 'Ледяной Голем', hp: golemHp, hpMax: golemHp, atk: Math.floor(st.atk * 0.5), dead: false };
            p.iceGolem = attacker.iceGolem;
            broadcastToParty(party, 'system_msg', { text: `❄️ ${attacker.name} призвал Ледяного Голема!` });
        }
        
        const blessedBonus = getSetBonus(p.equip, 'Благословенный').bonus;
        if (blessedBonus > 0) {
            if (!p.blessedStacks) p.blessedStacks = 0;
            p.blessedStacks += 1;
            if (!p.blessedAtkBonus) p.blessedAtkBonus = 0;
            p.blessedAtkBonus += 0.10;
            broadcastToParty(party, 'system_msg', { text: `✨ ${attacker.name} получает +10% к атаке (стак ${p.blessedStacks})!` });
        }

        await savePlayer(p);
        broadcastToParty(party, 'party_updated', party);
        checkBossPhase(party, enemy || party.enemies[0]);
        checkWaveCleared(party);
    };

    socket.on('intent:use_skill', handleSkillUse);
    socket.on('use_skill', handleSkillUse);

    socket.on('sync_hp', (data) => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === socket.data.charId);
            if (member) {
                const newHp = Number(data.hp);
                if (!isNaN(newHp) && newHp >= 0) member.hp = newHp;
                broadcastToParty(party, 'party_updated', party);
                break;
            }
        }
    });

    socket.on('join_loot_roll', () => {
        let party = null;
        for (const pId in parties) { if (parties[pId].members.some(m => m.id === socket.data.charId)) { party = parties[pId]; break; } }
        if (!party || party.status !== 'finished') return;
        if (!party.lootParticipants) party.lootParticipants = [];
        if (!party.lootParticipants.includes(socket.data.charId)) {
            party.lootParticipants.push(socket.data.charId);
            broadcastToParty(party, 'loot_participants_updated', { participants: party.lootParticipants });
        }
    });

    socket.on('finish_loot', () => {
        let party = null;
        for (const pId in parties) { if (parties[pId].members.some(m => m.id === socket.data.charId)) { party = parties[pId]; break; } }
        if (party && party.leaderId === socket.data.charId) distributeLootServer(party);
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) { socket.emit('left_success'); return; }

        // ⚡ Если игрок выходит из заказа — сбрасываем прогресс
        if (party.isBounty && party.bountyQuest) {
            const q = party.bountyQuest;
            const p = players[socket.data.charId];
            if (p && p.quests) {
                const plq = p.quests.find(x => x.id === q.id);
                if (plq) plq.progress = 0;
            }
            q.progress = 0;
        }

        party.members = party.members.filter(m => m.id !== socket.data.charId);
        socket.leave(partyId);
        
        if (party.members.length === 0) { 
            delete parties[partyId]; 
            if (party.enemyInterval) clearInterval(party.enemyInterval);
            if (party.regenInterval) clearInterval(party.regenInterval);
            if (party.lootTimer) clearTimeout(party.lootTimer);
            if (supabase) supabase.from('active_parties').delete().eq('id', partyId).then(); 
        } else {
            if (party.leaderId === socket.data.charId) { party.leaderId = party.members[0].id; party.leaderName = party.members[0].name; }
            broadcastToParty(party, 'party_updated', party);
            if (supabase) supabase.from('active_parties').upsert({ id: partyId, data: party }).then();
        }
        socket.emit('left_success');
    });

    socket.on('disconnect', () => {
        const wbCharId = socket.data.charId;
        if (wbCharId && worldBoss.playersInFight.includes(wbCharId)) {
            wbBroadcastParticipants();
            setTimeout(() => { if (worldBoss.playersInFight.includes(wbCharId) && !wbSocketOf(wbCharId)) wbRemoveFighter(wbCharId); }, 60000);
        }

        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.data.charId);
            if (!me) continue;
            me.offline = true;

            // ⚡ Если игрок отключается из заказа — сбрасываем прогресс
            if (party.isBounty && party.bountyQuest) {
                const q = party.bountyQuest;
                const p = players[socket.data.charId];
                if (p && p.quests) {
                    const plq = p.quests.find(x => x.id === q.id);
                    if (plq) plq.progress = 0;
                }
                q.progress = 0;
            }

            broadcastToParty(party, 'party_updated', party);
            if (party.members.every(m => m.offline)) {
                setTimeout(() => {
                    const currentParty = parties[partyId];
                    if (currentParty && currentParty.members.every(m => m.offline)) {
                        delete parties[partyId];
                        if (currentParty.enemyInterval) clearInterval(currentParty.enemyInterval);
                        if (currentParty.regenInterval) clearInterval(currentParty.regenInterval);
                        if (currentParty.lootTimer) clearTimeout(currentParty.lootTimer);
                        if (supabase) supabase.from('active_parties').delete().eq('id', partyId).then();
                    }
                }, 300000);
            }
        }
    });
});

function spawnWave(party) {
    if (party.status !== 'in_progress') return;
    const d = party.dungeonData;
    const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
    const waveDef = d.waves[party.wave] || { count: 3, note: 'Финальная волна' };

    party.enemies = [];
    for (let i = 0; i < waveDef.count; i++) {
        let mobTemplate = d.mobs[Math.floor(Math.random() * d.mobs.length)];
        let mobIcon = d.micons[Math.floor(Math.random() * d.micons.length)];
        let spec = { name: mobTemplate, icon: mobIcon };
        const rr = Math.random();

        if (d.id === 1) { if (i === 0 && party.wave >= 1) spec = { name: 'Скелет-жрец', icon: '🧙', priest: true }; }
        else if (d.id === 2) { if (i === 0 && party.wave >= 1) spec = { name: 'Каменный голем', icon: '🗿', slow: true }; }
        else if (d.id === 3) { if (rr < 0.35) spec = { name: 'Бандит-лучник', icon: '🏹', archer: true }; else if (rr < 0.6) spec = { name: 'Плут', icon: '🎭', thief: true }; }
        else if (d.id === 4) { if (rr < 0.3) spec = { name: 'Тёмный жрец', icon: '🧙', priest: true }; else if (rr < 0.5) spec = { name: 'Светлый элементаль', icon: '✨', bomber: true }; else if (rr < 0.7) spec = { name: 'Еретик', icon: '🔥', curse: true }; }
        else if (d.id === 5) { if (party.currentStage === 0 && rr < 0.5) spec = { name: 'Лавовый элементаль', icon: '🔥', bomber: true }; else if (party.currentStage === 1 && rr < 0.5) spec = { name: 'Ледяной элементаль', icon: '❄️', slow: true }; else if (party.currentStage === 2 && rr < 0.5) spec = { name: 'Грозовой элементаль', icon: '⚡', archer: true }; }
        else if (d.id === 6) { if (rr < 0.3) spec = { name: 'Дух-хранитель', icon: '👻', evasive: true }; else if (rr < 0.5) spec = { name: 'Мумия', icon: '🧟', curse: true }; }
        else if (d.id === 7) { if (rr < 0.3) spec = { name: 'Вампир-слуга', icon: '🧛', thief: true }; else if (rr < 0.6) spec = { name: 'Призрак замка', icon: '👻', evasive: true }; }
        else if (d.id === 8) { if (rr < 0.3) spec = { name: 'Некромант', icon: '🧙', necro: true }; else if (rr < 0.6) spec = { name: 'Призрак', icon: '👻', evasive: true }; else if (rr < 0.8) spec = { name: 'Лич', icon: '💀', curse: true }; }

        const currentMult = (d.stages && d.stages[party.currentStage]) ? d.stages[party.currentStage].mult : d.mult;
        let mobHp = Math.floor((30 + 12 * currentMult) * 10 * diffMult * (d.id >= 4 ? 2 : 1));
let mobAtk = Math.floor((7 + 2.2 * currentMult) * 2 * diffMult * (d.id >= 4 ? 2.5 : 1));
let mobDef = Math.floor(currentMult * 2 * diffMult * (d.id >= 4 ? 2 : 1));
        if (spec.archer) mobAtk = Math.floor(mobAtk * 1.5);

        party.enemies.push({
            id: Date.now() + Math.random(), name: spec.name, icon: spec.icon,
            hp: mobHp, maxHp: mobHp, atk: mobAtk, def: mobDef, lvl: party.members[0] ? (party.members[0].lvl || 1) : 1, dead: false,
            gold: 10 + Math.floor(currentMult * 5), xp: 5 + Math.floor(currentMult * 2),
            priest: spec.priest, slow: spec.slow, archer: spec.archer, thief: spec.thief, 
            bomber: spec.bomber, evasive: spec.evasive, necro: spec.necro, curse: spec.curse
        });
    }
    const seen = {}, merged = [];
    for (const f of party.enemies) {
        const key = f.name;
        if (seen[key] !== undefined) merged[seen[key]].count = (merged[seen[key]].count || 1) + 1;
        else { seen[key] = merged.length; f.count = f.count || 1; merged.push(f); }
    }
    party.enemies = merged;
    broadcastToParty(party, 'wave_spawned', { wave: party.wave + 1, enemies: party.enemies, note: waveDef.note });
}

function checkWaveCleared(party) {
    if (party.status !== 'in_progress') return;
    const allDead = party.enemies.every(e => e.hp <= 0 || e.dead || e.count <= 0);
    
    if (party.enemies.length > 0 && allDead) {
        const d = party.dungeonData;
        if (party.bossPhase) {
            party.status = 'finished';
            clearInterval(party.enemyInterval);
            if (party.regenInterval) clearInterval(party.regenInterval); 

            if (d.stages && party.currentStage < d.stages.length - 1) {
                let lootData = { gold: 100, xp: 50, materials: { skull: 5 }, items: [] };
                try { lootData = generateFinalLoot(party); } catch (e) { console.log("❌ Ошибка лута:", e.message); }
                let earnedGold = 0, droppedItems = [];
                const memCount = party.members.length || 1;
                party.members.forEach(m => {
                    const p = players[m.id];
                    if (p) {
                        const goldShare = Math.floor(lootData.gold / memCount), xpShare = Math.floor(lootData.xp / memCount);
                        p.silver = (p.silver || 0) + goldShare; p.totalGold = (p.totalGold || 0) + goldShare; p.xp = (p.xp || 0) + xpShare;
                        earnedGold += goldShare;
                        const XP_NEED = (lvl) => Math.floor(50 * Math.pow(lvl, 1.5));
                        while (p.xp >= XP_NEED(p.lvl)) { p.xp -= XP_NEED(p.lvl); p.lvl++; p.points = (p.points || 0) + 3; }
                        for (let mat in lootData.materials) { const qty = Math.floor(lootData.materials[mat] / memCount); if (qty > 0) p.materials[mat] = (p.materials[mat] || 0) + qty; }
                        if (supabase) supabase.from('players').upsert({ char_id: m.id, data: p }).then();
                        const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                        if (s) safeEmit(s, 'player_state', publicState(p));
                    }
                });

                const items = lootData.items || [];
                items.forEach(it => {
                    const winner = party.members[Math.floor(Math.random() * party.members.length)];
                    if (winner) {
                        const wp = players[winner.id];
                        if (wp && wp.inv && wp.inv.length < wp.invMax) {
                            wp.inv.push(it); droppedItems.push(it);
                            const ws = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === winner.id);
                            if (ws) { safeEmit(ws, 'toast', `🎁 Выпал предмет: ${it.name}`); safeEmit(ws, 'player_state', publicState(wp)); if (supabase) supabase.from('players').upsert({ char_id: winner.id, data: wp }).then(); }
                        }
                    }
                });

                broadcastToParty(party, 'stage_completed', { stage: party.currentStage, nextStage: party.currentStage + 1, dungeonId: party.dungeonId, dungeonName: d.name, earned: earnedGold, lootItems: droppedItems });
                delete parties[party.id];
                if (supabase) supabase.from('active_parties').delete().eq('id', party.id).then();
                return;
            }

            // ⚡ ЗАКАЗЫ (BOUNTY): поочередный спавн мобов
            if (party.isBounty && party.bountyQuest) {
                const q = party.bountyQuest;
                q.progress = (q.progress || 0) + 1;

                if (q.progress < (q.need || 1)) {
                    const pLdr = players[party.leaderId];
                    const lvl = pLdr ? pLdr.lvl : 1;
                    party.enemies = [{
                        id: Date.now() + Math.random(),
                        name: q.m.n, icon: q.m.i,
                        hp: 200 + (lvl * 50), maxHp: 200 + (lvl * 50),
                        atk: 15 + (lvl * 5), def: 2 + lvl,
                        lvl: lvl + 1, dead: false, boss: true,
                        gold: q.gold, xp: q.xp, count: 1,
                        _bountyMob: true
                    }];
                    party.bossPhase = true;
                    if (pLdr && pLdr.quests) {
                        const plq = pLdr.quests.find(x => x.id === q.id);
                        if (plq) plq.progress = q.progress;
                        if (supabase) supabase.from('players').upsert({ char_id: pLdr.charId, data: pLdr }).then();
                    }
                    broadcastToParty(party, 'wave_spawned', { wave: 'Заказ', enemies: party.enemies, note: `Осталось: ${q.need - q.progress}` });
              // ⚡ бой продолжается 
              party.status = 'in_progress'; startEnemyTurnLoop(party.id); startRegenLoop(party.id);      
                    return;
                }

                const p = players[party.leaderId];
                if (p) {
                    p.silver += q.gold || 0; p.totalGold = (p.totalGold || 0) + (q.gold || 0); p.xp += q.xp || 0;
                    if (q.skull) {
                        if (!p.materials) p.materials = {};
                        p.materials.skull = (p.materials.skull || 0) + q.skull;
                    }
                    if (q.rare) { p.rareTaken = p.rareTaken || {}; p.rareTaken[q.id] = true; }
                    if (p.tutorial && p.tutorial.status === 'active' && !p.tutorial.ready) {
                        const step = TUTORIAL_STEPS[p.tutorial.step];
                        if (step && step.id === 'bounty') { p.flags = p.flags || {}; p.flags.bountyCompleted = true; p.tutorial.ready = true; }
                    }
                    const qIndex = p.quests.findIndex(x => x.id === q.id);
                    if (qIndex !== -1) p.quests.splice(qIndex, 1);
                    if (supabase) supabase.from('players').upsert({ char_id: p.charId, data: p }).then();
                    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === p.charId);
                    if (s) { safeEmit(s, 'player_state', publicState(p)); s.emit('toast', `🎯 Заказ выполнен!`); s.emit('bounty_finished'); }
                }
                delete parties[party.id]; return;
            }

            let lootData = { gold: 100, xp: 50, materials: { skull: 5 }, items: [] };
            try { lootData = generateFinalLoot(party); } catch (e) { console.log("❌ Ошибка лута:", e.message); }

            party.loot = lootData;

            party.members.forEach(m => {
                const p = players[m.id];
                if (p) {
                    p.silver += lootData.gold;
                    p.totalGold = (p.totalGold || 0) + lootData.gold;

                    const dungeonDef = DUNGEONS.find(d => d.id === party.dungeonId);
                    if (dungeonDef && dungeonDef.cd) {
                        if (!p.dungeonCd) p.dungeonCd = {};
                        p.dungeonCd[party.dungeonId] = Date.now() + dungeonDef.cd;
                    }

                    for (let mat in lootData.materials) {
                        const qty = Math.floor(lootData.materials[mat] / party.members.length);
                        if (qty > 0) {
                            if (!p.materials) p.materials = {};
                            p.materials[mat] = (p.materials[mat] || 0) + qty;
                        }
                    }

                    if (supabase) supabase.from('players').upsert({ char_id: m.id, data: p }).then();

                    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                    if (s) safeEmit(s, 'player_state', publicState(p));
                }
            });

            party.members.forEach(m => {
                const p = players[m.id];
                if (p && p.tutorial && p.tutorial.status === 'active' && !p.tutorial.ready) {
                    const step = TUTORIAL_STEPS[p.tutorial.step];
                    if (step && step.id === 'dungeon') {
                        p.tutorial.ready = true;
                        if (supabase) supabase.from('players').upsert({ char_id: m.id, data: p }).then();
                        const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                        if (s) safeEmit(s, 'player_state', publicState(p));
                    }
                }
            });

            broadcastToParty(party, 'dungeon_finished', { loot: lootData });
            distributeLootServer(party);
            return;
        }

        party.wave++;
        if (party.wave >= (d.waves ? d.waves.length : 0)) spawnBoss(party);
        else setTimeout(() => spawnWave(party), 3000);
        if (supabase) supabase.from('active_parties').upsert({ id: party.id, data: party }).then();
    }
}

function spawnBoss(party) {
    if (party.status !== 'in_progress') return;
    const d = party.dungeonData;
    const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
    const currentMult = (d.stages && d.stages[party.currentStage]) ? d.stages[party.currentStage].mult : d.mult;
    let bossHp = Math.floor((150 + 70 * currentMult) * 2.3 * 10 * diffMult * (d.id >= 4 ? 2 : 1));
let bossAtk = Math.floor((12 + 5.5 * currentMult) * 1.55 * 2 * diffMult * (d.id >= 4 ? 3 : 1));
let bossDef = Math.floor((4 + 2.5 * currentMult) * 1.3 * diffMult * (d.id >= 4 ? 2 : 1));
    const stageData = d.stages ? d.stages[party.currentStage || 0] : null;
    const bossName = stageData ? stageData.boss : d.boss;
    const bossIcon = stageData ? stageData.bicon : d.bicon;
    const bossImg  = stageData ? (stageData.bossImage || d.bossImage) : d.bossImage;  // ⚡ новая строка

    if (stageData && stageData.healBoss) party.healBoss = true;

    party.enemies = [{
        id: Date.now() + Math.random(),
        name: bossName,
        icon: bossIcon,
        img: bossImg,                       // ⚡ передаём картинку
        hp: bossHp, maxHp: bossHp,
        atk: bossAtk, def: bossDef,
        lvl: (party.members[0] ? (party.members[0].lvl || 1) : 1) + 3,
        dead: false, boss: true,
        gold: 100, xp: 50, count: 1
    }];
    party.bossPhase = true; party.bossTurn = 0;
    broadcastToParty(party, 'boss_spawned', { boss: party.enemies[0] });
}

function checkBossPhase(party, boss) {
    if (!boss || !boss.boss || boss.dead || boss.isCopy) return;
    const pct = boss.hp / boss.maxHp;
    const d = party.dungeonData;

    if (d.id === 5 && boss.name.includes('Повелитель Пламени') && pct <= 0.5 && !boss.invulnTriggered) {
        boss.invulnTriggered = true; party.invuln = true;
        for(let i=0; i<2; i++) { party.enemies.push({ id: Date.now() + Math.random() + i, name: 'Лавовый элементаль', icon: '🔥', hp: Math.floor(boss.maxHp * 0.1), maxHp: Math.floor(boss.maxHp * 0.1), atk: Math.floor(boss.atk * 0.6), def: 10, lvl: boss.lvl, dead: false, bossminion: true, gold: 20, xp: 10, count: 1 }); }
        broadcastToParty(party, 'wave_spawned', { wave: 'Босс', enemies: party.enemies, note: 'Повелитель Пламени неуязвим!' });
    }

    if (d.id === 8 && boss.name.includes('Владыка Теней') && pct <= 0.66 && !boss.split1) {
        boss.split1 = true;
        const hpEach = Math.floor(boss.hp / 3); boss.hp = hpEach;
        for(let i=0; i<2; i++) { party.enemies.push({ ...boss, id: Date.now() + Math.random(), name: boss.name + ' (копия)', hp: hpEach, maxHp: hpEach, isCopy: true, dead: false, boss: false, count: 1 }); }
        broadcastToParty(party, 'wave_spawned', { wave: 'Босс', enemies: party.enemies, note: 'Владыка Теней разделяется!' });
    }
}

function startRegenLoop(partyId) {
    const party = parties[partyId];
    if (!party) return;
    if (party.regenInterval) clearInterval(party.regenInterval);

    party.regenInterval = setInterval(() => {
        if (party.status !== 'in_progress') { clearInterval(party.regenInterval); return; }
        party.members.forEach(m => {
            getBuff(m, 'atk'); getBuff(m, 'def');
            if (!m.dead && m.hp > 0) {
                const p = players[m.id];
                if (p) {
                    const st = calcStats(p);
                    const regenHp = Math.max(1, Math.floor(st.hpMax * 0.02));
                    const regenMp = 5;
                    const oldHp = m.hp, oldMp = p.mp;
                    m.hp = Math.min(st.hpMax, m.hp + regenHp); p.hp = m.hp; 
                    p.mp = Math.min(st.mpMax, p.mp + regenMp);
                    const actualHp = m.hp - oldHp, actualMp = p.mp - oldMp;
                    if (actualHp > 0 || actualMp > 0) {
                        const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
                        if (s) safeEmit(s, 'player_state', publicState(p));
                        broadcastToParty(party, 'system_msg', { text: `💚 ${m.name} восстанавливает ${actualHp} HP и ${actualMp} MP.` });
                    }
                }
            }
        });
        broadcastToParty(party, 'party_updated', party);
    }, 10000);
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

        aliveEnemies.forEach(enemy => {
            if (enemy.dot && enemy.dot.turns > 0) {
                enemy.hp = Math.max(0, enemy.hp - enemy.dot.dmg);
                enemy.dot.turns--;
                broadcastToParty(party, 'system_msg', { text: `💀 ${enemy.name} страдает от ${enemy.dot.name}: -${enemy.dot.dmg} HP.` });
                if (enemy.hp === 0 && enemy.count <= 1) enemy.dead = true;
            }
        });
        checkWaveCleared(party);
        if (party.status !== 'in_progress') return;

        if (party.bossPhase && party.enemies[0] && !party.enemies[0].dead && party.enemies[0].name.includes('Жироклык')) {
            party.bossTurn = (party.bossTurn || 0) + 1;
            if (party.bossTurn % 3 === 0) {
                const bossMaxHp = party.enemies[0].maxHp;
                const bossAtk = party.enemies[0].atk;
                const bossLvl = party.enemies[0].lvl;
                const ratSpec = { id: Date.now() + Math.random(), name: 'Крыса', icon: '🐀', hp: Math.floor(bossMaxHp * 0.02), maxHp: Math.floor(bossMaxHp * 0.02), atk: Math.floor(bossAtk * 2.4), def: 5, lvl: bossLvl, dead: false, bossminion: true, gold: 5, xp: 2, count: 1 };
                const existingRat = party.enemies.find(e => e.name === 'Крыса' && !e.dead);
                if (existingRat) existingRat.count = (existingRat.count || 1) + 2;
                else { ratSpec.count = 2; party.enemies.push(ratSpec); }
                broadcastToParty(party, 'wave_spawned', { wave: 'Босс', enemies: party.enemies, note: 'Жироклык призывает стаю крыс!' });
            }
        }

        if (party.healBoss && party.enemies[0] && !party.enemies[0].dead && party.enemies[0].hp < party.enemies[0].maxHp) {
            const healAmt = Math.floor(party.enemies[0].maxHp * 0.05);
            party.enemies[0].hp = Math.min(party.enemies[0].maxHp, party.enemies[0].hp + healAmt);
        }

        aliveEnemies.forEach(f => {
            if (f.priest) {
                const injured = aliveEnemies.filter(x => x !== f && x.hp < x.maxHp);
                if (injured.length > 0) { const target = injured[0]; const heal = Math.floor(target.maxHp * 0.15); target.hp = Math.min(target.maxHp, target.hp + heal); }
            }
        });

        aliveEnemies.forEach(f => {
            if (f.necro && !f._revived && Math.random() < 0.3) {
                const dead = party.enemies.find(x => x.dead && !x.boss);
                if (dead) { dead.dead = false; dead.hp = Math.floor(dead.maxHp * 0.5); f._revived = true; }
            }
        });

        const enemy = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
        const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];

        if (enemy.slow && Math.random() < 0.35) return; 

        let isMassive = false;
        if (enemy.boss && party.dungeonId === 2) { party.bossTurn = (party.bossTurn || 0) + 1; if (party.bossTurn % 7 === 0) isMassive = true; }

        const realPlayer = players[target.id];
        const targetStats = realPlayer ? calcStats(realPlayer) : { def: 0 };
        
        let baseDmg = enemy.atk * (0.8 + Math.random() * 0.4);
        let finalDmg = Math.max(1, Math.round(baseDmg - targetStats.def * 0.5));
        if (isMassive) finalDmg = Math.floor(finalDmg * 1.5);

        if (target.iceGolem && !target.iceGolem.dead && Math.random() < 0.5) {
            const d = Math.max(1, Math.round(enemy.atk * (0.85 + Math.random() * 0.3)));
            target.iceGolem.hp = Math.max(0, target.iceGolem.hp - d);
            broadcastToParty(party, 'system_msg', { text: `${enemy.icon} ${enemy.name} атакует Ледяного Голема на ${d} урона.` });
            if (target.iceGolem.hp <= 0) { target.iceGolem.dead = true; broadcastToParty(party, 'system_msg', { text: `❄️ Ледяной Голем рассыпался!` }); }
            return;
        }

        if (target.lightShieldActive) {
            const reducedDmg = Math.floor(finalDmg * (1 - (target.lightShieldBonus || 0.2)));
            const absorbed = finalDmg - reducedDmg; 
            finalDmg = reducedDmg;
            target.lightShieldActive = false;
            if (realPlayer) realPlayer.lightShieldActive = false;
            if (absorbed > 0) broadcastToParty(party, 'system_msg', { text: `☀️ Защита света поглотила ${absorbed} урона!` });
        }

        if (target.fireShieldActive) {
            target.fireShieldActive = false;
            if (realPlayer) realPlayer.fireShieldActive = false;
            const recoilDmg = Math.floor(finalDmg * (target.fireRecoilBonus || 0.2));
            if (recoilDmg > 0) {
                enemy.hp = Math.max(0, enemy.hp - recoilDmg);
                broadcastToParty(party, 'system_msg', { text: `🔥 Объятия пламени обжигают ${enemy.name} на ${recoilDmg} урона!` });
                if (enemy.hp <= 0) { checkWaveCleared(party); if (party.status !== 'in_progress') return; }
            }
        }

        target.hp = Math.max(0, target.hp - finalDmg);
        if (target.hp === 0) target.dead = true;

        if (realPlayer) {
            realPlayer.hp = target.hp;
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === target.id);
            if (s) safeEmit(s, 'player_state', publicState(realPlayer));
        }

        broadcastToParty(party, 'player_hit', { targetId: String(target.id), newHp: Number(target.hp) || 0, isDead: !!target.dead, attackerName: String(enemy.name), dmg: finalDmg, isMassive: !!isMassive });

        if (enemy.thief && Math.random() < 0.3) broadcastToParty(party, 'system_msg', { text: `🎭 ${enemy.name} крадёт зелье у ${target.name}!` });
        if (enemy.curse && Math.random() < 0.3) broadcastToParty(party, 'system_msg', { text: `💀 ${enemy.name} проклинает ${target.name}.` });
        if (enemy.boss && party.dungeonId === 3 && Math.random() < 0.4) broadcastToParty(party, 'system_msg', { text: `🩸 ${enemy.name} накладывает кровотечение на ${target.name}!` });

        if (party.members.every(p => p.dead)) {
            party.status = 'finished';
            broadcastToParty(party, 'party_failed');
            clearInterval(party.enemyInterval);
            if (party.regenInterval) clearInterval(party.regenInterval);
        } else {
            checkWaveCleared(party); 
        }
    }, 4000);
}

function broadcastToParty(party, event, data) {
    let cleanData = data;
    if (event === 'party_updated') {
        const isWaiting = party.status === 'waiting';
        cleanData = {
            id: party.id, leaderId: party.leaderId, leaderName: party.leaderName,
            members: party.members.map(m => {
                if (isWaiting) {
                    const p = players[m.id] || {};
                    return { id: m.id, name: m.name, hp: m.hp, maxHp: m.maxHp, lvl: m.lvl, cls: m.cls, race: m.race, dead: m.dead, offline: m.offline, equip: p.equip || {}, stats: p.stats || {}, calculatedStats: calcStats(p) };
                } else {
                    return { id: m.id, name: m.name, hp: m.hp, maxHp: m.maxHp, lvl: m.lvl, cls: m.cls, race: m.race, dead: m.dead, buffAtk: m.buffAtk, buffDef: m.buffDef, shadowBuff: m.shadowBuff, lightShield: m.lightShieldActive, fireShield: m.fireShieldActive, stormCharge: m.stormChargeActive, iceGolem: m.iceGolem };
                }
            }),
            status: party.status, dungeonId: party.dungeonId, difficulty: party.difficulty, 
            currentStage: party.currentStage, wave: party.wave, enemies: party.enemies, bossPhase: party.bossPhase, bossTurn: party.bossTurn, healBoss: party.healBoss
        };
    } 
    else if (event === 'dungeon_started') {
        const cleanMembers = party.members.map(m => ({ id: m.id, name: m.name, hp: m.hp, maxHp: m.maxHp, lvl: m.lvl, cls: m.cls, race: m.race, dead: m.dead, buffAtk: m.buffAtk, buffDef: m.buffDef }));
        if (data.battleState) { data.battleState.partyMembers = cleanMembers; data.battleState.foes = party.enemies; cleanData = data; } 
        else { cleanData = { battleState: { partyMembers: cleanMembers, foes: party.enemies, dungeonId: party.dungeonId, dungeonName: (party.dungeonData || {}).name, currentStage: party.currentStage || 0, difficulty: party.difficulty } }; }
    }
    else if (event === 'sync_battle_state') {
        const cleanMembers = party.members.map(m => ({ id: m.id, name: m.name, hp: m.hp, maxHp: m.maxHp, lvl: m.lvl, cls: m.cls, race: m.race, dead: m.dead, buffAtk: m.buffAtk, buffDef: m.buffDef }));
        cleanData = { foes: party.enemies, partyMembers: cleanMembers, currentStage: party.currentStage || 0, dungeonId: party.dungeonId, dungeonName: (party.dungeonData || {}).name, difficulty: party.difficulty };
    }
    safeEmit(party.id, event, cleanData);
}
require('./pvp.js')(io, { players, savePlayer, supabase, loadPlayer: wbLoadPlayer, ADMIN_IDS });
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log(`Сервер запущен на порту ${PORT}`));
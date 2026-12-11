// intents.js
const crypto = require('crypto');
const { createNewPlayer, publicState } = require('./playerState.js');
const { calcStats, CLASSES, TUTORIAL_STEPS, QUEST_MOBS, QUEST_BOSSES, QUEST_CHAINS, genItem, GATHERING_DATA, CRAFTING_DATA, MATERIALS, getSetBonus } = require('./gameData.js');

const XP_NEED = (lvl) => Math.floor(50 * Math.pow(lvl, 1.5));

function applyFatigue(S) {
    const now = Date.now();
    if (!S.lastAttackTime) S.lastAttackTime = 0;
    const elapsed = now - S.lastAttackTime;
    const FATIGUE_MS = 4000;
    let currentAtk = calcStats(S).atk;
    if (elapsed < FATIGUE_MS) {
        const t = elapsed / FATIGUE_MS;
        currentAtk = Math.max(1, Math.round(1 + (currentAtk - 1) * t));
    }
    S.lastAttackTime = now;
    return currentAtk;
}

function checkLevelUp(S, socket) {
    let leveledUp = false;
    while (S.xp >= XP_NEED(S.lvl)) {
        S.xp -= XP_NEED(S.lvl);
        S.lvl++;
        S.points = (S.points || 0) + 3;
        leveledUp = true;
        if (socket) socket.emit('toast', `🎉 Уровень ${S.lvl}! +3 очка характеристик.`);
    }
    return leveledUp;
}

function getMatCount(S, matKey) {
    if (matKey === 'potion_hp') return S.pot.hp || 0;
    if (matKey === 'potion_mp') return S.pot.mp || 0;
    let targetName = null;
    if (matKey === 'eye') targetName = 'Глаз монстра';
    if (matKey === 'wing') targetName = 'Крыло монстра';
    if (matKey === 'horn') targetName = 'Рог монстра';
    if (targetName) {
        const item = S.inv.find(x => x.name === targetName);
        return item ? (item.count || 1) : 0;
    }
    return S.materials[matKey] || 0;
}

function removeMat(S, matKey, amount) {
    if (matKey === 'potion_hp') { S.pot.hp -= amount; return; }
    if (matKey === 'potion_mp') { S.pot.mp -= amount; return; }
    let targetName = null;
    if (matKey === 'eye') targetName = 'Глаз монстра';
    if (matKey === 'wing') targetName = 'Крыло монстра';
    if (matKey === 'horn') targetName = 'Рог монстра';
    if (targetName) {
        let remaining = amount;
        for(let i = S.inv.length - 1; i >= 0; i--) {
            if (S.inv[i].name === targetName) {
                let count = S.inv[i].count || 1;
                if (count > remaining) { S.inv[i].count = count - remaining; break; } 
                else { remaining -= count; S.inv.splice(i, 1); }
            }
        }
        return;
    }
    S.materials[matKey] -= amount;
}

function genQuest(lvl) {
    const type = Math.random() < 0.6 ? 'hunt' : 'bounty';
    let m, need, gold, xp, title;
    if (type === 'hunt') {
        m = QUEST_MOBS[Math.floor(Math.random() * QUEST_MOBS.length)];
        need = Math.floor(Math.random() * 3) + 1 + Math.floor(lvl / 4);
        gold = Math.floor((50 + lvl * 20) / 10);
        xp = 30 + lvl * 15;
        title = `Убить ${need} × ${m.n}`;
    } else {
        m = QUEST_BOSSES[Math.floor(Math.random() * QUEST_BOSSES.length)];
        need = 1;
        gold = Math.floor((150 + lvl * 40) / 10);
        xp = 80 + lvl * 30;
        title = `Убить заказную цель: ${m.n}`;
    }
    return { id: Date.now() + Math.random(), type, m, need, progress: 0, gold, xp, title };
}

function addChainQuest(S, chain, stepIdx) {
    const tpl = chain.quests[stepIdx];
    if (!tpl) return;
    S.quests.push({
        id: Date.now() + Math.random(),
        chainId: chain.id,
        chainStep: stepIdx,
        type: tpl.type,
        m: tpl.mob,
        need: tpl.need,
        progress: 0,
        gold: tpl.gold,
        xp: tpl.xp,
        title: `📜 [${chain.name}] ${tpl.title}`
    });
}

const MONSTER_DROPS = [
  { name: 'Крыло монстра', icon: '🦇', img: 'wing.png', rar: 'rare', slot: 'misc', price: 50, lore: 'Жуткое доказательство победы над тварью из разлома.' },
  { name: 'Рог монстра', icon: '🦄', img: 'horn.png', rar: 'rare', slot: 'misc', price: 60, lore: 'Острый, как клинок. Из него можно сделать отличное оружие.' },
  { name: 'Глаз монстра', icon: '👁️', img: 'eye.png', rar: 'unique', slot: 'misc', price: 100, lore: 'Всё ещё следит за тобой, даже когда ты отворачиваешься...' }
];

function safeEmit(socket, event, data) {
    try {
        const seen = new WeakSet();
        const clean = JSON.parse(JSON.stringify(data, (key, value) => {
            if (typeof value === 'object' && value !== null) {
                if (seen.has(value)) return '[Circular]';
                seen.add(value);
            }
            return value;
        }));
        socket.emit(event, clean);
    } catch (e) {
        console.error('❌ Ошибка сериализации при отправке', event, e.message);
    }
}

module.exports = function registerIntents(io, socket, ctx) {
  const { players, savePlayer, supabase, parties, battles, worldBoss } = ctx; 

  function hashPassword(password) {
      return crypto.createHash('sha256').update(password).digest('hex');
  }

  socket.on('intent:auth_register', async (data) => {
    if (!supabase) return socket.emit('auth_error', 'База данных недоступна.');
    const { username, password } = data;
    if (!username || username.length < 3) return socket.emit('auth_error', 'Логин должен быть от 3 символов.');
    if (!password || password.length < 4) return socket.emit('auth_error', 'Пароль должен быть от 4 символов.');
    try {
        const { data: existing } = await supabase.from('accounts').select('id').eq('username', username).single();
        if (existing) return socket.emit('auth_error', 'Этот логин уже занят!');
        const charId = 'ID_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        const passHash = hashPassword(password);
        const { error } = await supabase.from('accounts').insert([{ id: charId, username: username, password_hash: passHash }]);
        if (error) throw error;
        socket.emit('auth_success', { charId: charId, isNew: true });
    } catch (e) {
        console.error('❌ Ошибка регистрации:', e);
        socket.emit('auth_error', 'Ошибка сервера при регистрации.');
    }
  });

  socket.on('intent:auth_login', async (data) => {
    if (!supabase) return socket.emit('auth_error', 'База данных недоступна.');
    const { username, password } = data;
    try {
        const { data: user, error } = await supabase.from('accounts').select('*').eq('username', username).single();
        if (error || !user) return socket.emit('auth_error', 'Неверный логин или пароль.');
        const passHash = hashPassword(password);
        if (user.password_hash !== passHash) return socket.emit('auth_error', 'Неверный логин или пароль.');
        socket.emit('auth_success', { charId: user.id, isNew: false });
    } catch (e) {
        console.error('❌ Ошибка входа:', e);
        socket.emit('auth_error', 'Ошибка сервера при входе.');
    }
  });

  socket.on('intent:create_player', async (data) => {
    try {
      const charId = socket.data.charId;
      if (!charId) return socket.emit('error_msg', 'no_char_id');
      if (players[charId]) return socket.emit('player_state', publicState(players[charId]));
      const S = createNewPlayer({ name: data && data.name, race: data && data.race, cls: data && data.cls, charId: charId });
      while (S.qBoard.length < 4) { S.qBoard.push(genQuest(S.lvl)); }
      players[charId] = S;
      await savePlayer(S);
      socket.emit('toast', 'Персонаж создан!');
    } catch (e) { socket.emit('error_msg', 'create_failed: ' + e.message); }
  });

  socket.on('intent:request_state', async () => {
    const charId = socket.data.charId;
    if (!charId) return socket.emit('error_msg', 'no_char_id');
    let S = null;
    if (supabase) {
      const { data, error } = await supabase.from('players').select('*').eq('char_id', charId).single();
      if (!error && data && data.data) { S = data.data; players[charId] = S; }
    }
    if (!S) S = players[charId];
    if (!S) return socket.emit('no_player');
    safeEmit(socket, 'player_state', publicState(S));
  });

  socket.on('intent:get_player_profile', async (data) => {
    const targetId = data.targetId;
    if (!targetId) return socket.emit('toast', '❌ Ошибка: не указан ID игрока.');
    let targetPlayer = players[targetId];
    if (!targetPlayer && supabase) {
        const { data: dbData, error } = await supabase.from('players').select('*').eq('char_id', targetId).single();
        if (!error && dbData && dbData.data) { targetPlayer = dbData.data; }
    }
    if (!targetPlayer) return socket.emit('toast', '❌ Игрок не найден (возможно, не существует).');
    const profileData = {
        id: targetPlayer.charId || targetId, name: targetPlayer.name, lvl: targetPlayer.lvl, cls: targetPlayer.cls, race: targetPlayer.race,
        points: targetPlayer.points || 0, hp: targetPlayer.hp !== undefined ? targetPlayer.hp : 0, mp: targetPlayer.mp !== undefined ? targetPlayer.mp : 0,
        equip: targetPlayer.equip || { weapon: null, armor: null, amulet: null }, stats: targetPlayer.stats || { atk: 0, def: 0, hp: 0, mp: 0, crit: 0 }
    };
    safeEmit(socket, 'player_profile_data', profileData);
  });

  socket.on('intent:alloc', async (data) => {
    const charId = socket.data.charId; const S = players[charId];
    if (!S || S.points <= 0) return;
    const stat = data.stat;
    if (!['atk', 'def', 'hp', 'mp', 'crit'].includes(stat)) return;
    S.points--; S.stats[stat] = (S.stats[stat] || 0) + 1;
    const st = calcStats(S);
    if (S.hp > st.hpMax) S.hp = st.hpMax;
    if (S.mp > st.mpMax) S.mp = st.mpMax;
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'stats') S.tutorial.ready = true;
    }
    await savePlayer(S);
  });

  socket.on('intent:camp_rest', async () => {
    const charId = socket.data.charId; const S = players[charId];
    if (!S) return;
    const st = calcStats(S); S.hp = st.hpMax; S.mp = st.mpMax;
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'heal') S.tutorial.ready = true;
    }
    await savePlayer(S); socket.emit('toast', '🔥 Здоровье и мана восстановлены!');
  });

  socket.on('intent:equip_item', async (data) => {
    const charId = socket.data.charId; const S = players[charId];
    const idx = Number(data.index);
    if (!S || !S.inv || !S.inv[idx]) return socket.emit('toast', '❌ Ошибка: предмет не найден!');
    const it = S.inv[idx];
    if (it.slot === 'misc' || !['weapon', 'armor', 'amulet', 'shield'].includes(it.slot)) return socket.emit('toast', '❌ Этот предмет нельзя надеть!');
    if (it.reqLvl && S.lvl < it.reqLvl) return socket.emit('toast', '❌ Нужен ' + it.reqLvl + ' уровень!');
    let targetSlot = it.slot;
    if (it.slot === 'shield') targetSlot = 'armor';
    if (it.slot === 'weapon' || it.type === 'weapon') targetSlot = 'weapon';
    if (it.slot === 'amulet' || it.type === 'amulet') targetSlot = 'amulet';
    if (!S.equip) S.equip = { weapon: null, armor: null, amulet: null };
    if (S.equip[targetSlot]) S.inv.push(S.equip[targetSlot]);
    S.equip[targetSlot] = it; S.inv.splice(idx, 1);
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'equip') S.tutorial.ready = true;
    }
    await savePlayer(S); socket.emit('toast', '✅ Предмет надет!');
  });

  socket.on('intent:unequip_item', async (data) => {
    const charId = socket.data.charId; const S = players[charId]; if (!S) return;
    let actualSlot = data.slot;
    if (!S.equip || !S.equip[actualSlot]) { for (let slot in (S.equip || {})) { if (S.equip[slot]) { actualSlot = slot; break; } } }
    if (!S.equip || !S.equip[actualSlot]) return socket.emit('toast', '❌ Экипировка пуста!');
    const it = S.equip[actualSlot]; S.inv.push(it); S.equip[actualSlot] = null;
    await savePlayer(S); socket.emit('toast', 'Предмет снят.');
  });

  socket.on('intent:sell_item', async (data) => {
    const charId = socket.data.charId; const S = players[charId];
    const idx = Number(data.index);
    if (!S || !S.inv[idx]) return;
    const it = S.inv[idx]; let price = it.price;
    if (!price || isNaN(price)) {
        const baseValue = (it.atk || 0) + (it.def || 0) + (it.hp || 0) + (it.luck || 0) * 3;
        price = Math.floor(baseValue * 0.3) + 10;
    } else { price = Math.floor(price * 0.3); }
    S.silver += price; S.totalGold = (S.totalGold || 0) + price;
    if (it.count && it.count > 1) { it.count--; } else { S.inv.splice(idx, 1); }
    await savePlayer(S); socket.emit('toast', '💰 Продано за ' + price + ' серебра!');
  });

  socket.on('intent:dismantle_item', async (data) => {
    const charId = socket.data.charId; const S = players[charId];
    const idx = Number(data.index);
    if (!S || !S.inv[idx]) return;
    const it = S.inv[idx];
    const scrap = Math.floor(20 * ((it.tier || 0) + 1)); const dust = Math.floor(10 * ((it.tier || 0) + 1));
    S.materials.scrap = (S.materials.scrap || 0) + scrap; S.materials.dust = (S.materials.dust || 0) + dust;
    if (it.count && it.count > 1) { it.count--; } else { S.inv.splice(idx, 1); }
    await savePlayer(S); socket.emit('toast', `🔨 Разобрано: +${scrap} лома, +${dust} пыли.`);
  });

  socket.on('intent:throw_item', async (data) => {
    const charId = socket.data.charId; const S = players[charId];
    const idx = Number(data.index);
    if (!S || !S.inv[idx]) return;
    const it = S.inv[idx];
    if (it.count && it.count > 1) { it.count--; } else { S.inv.splice(idx, 1); }
    await savePlayer(S); socket.emit('toast', '🗑 Предмет выброшен.');
  });

  socket.on('intent:throw_material', async (data) => {
    const charId = socket.data.charId; const S = players[charId];
    if (!S || !S.materials[data.key] || S.materials[data.key] <= 0) return;
    S.materials[data.key]--;
    await savePlayer(S); socket.emit('toast', '🗑 Материал выброшен.');
  });

  socket.on('intent:expand_inv', async () => {
    const charId = socket.data.charId; const S = players[charId];
    if (!S) return;
    const cost = 50 + (S.invMax - 20) * 25;
    if (S.silver < cost) return socket.emit('toast', 'Не хватает серебра!');
    S.silver -= cost; S.invMax += 5;
    await savePlayer(S); socket.emit('toast', '🎒 Инвентарь расширен до ' + S.invMax + ' слотов!');
  });

  socket.on('intent:delete_player', async () => {
    const charId = socket.data.charId; if (!charId) return;
    delete players[charId]; if (supabase) { try { await supabase.from('players').delete().eq('char_id', charId); } catch(e) {} }
    socket.emit('player_deleted');
  });

  socket.on('intent:upgrade_skill', async (data) => {
    const charId = socket.data.charId; const S = players[charId]; if (!S) return;
    const skId = data.skillId; const classData = CLASSES[S.cls]; if (!classData) return;
    const sk = classData.skills.find(s => s.id === skId); if (!sk) return socket.emit('toast', '❌ Умение не найдено!');
    if (S.lvl < sk.reqLvl) return socket.emit('toast', `❌ Нужен ${sk.reqLvl} уровень!`);
    const currentLv = S.skillLv[skId] || 0; if (currentLv >= 10) return socket.emit('toast', '❌ Максимальный уровень умения!');
    const cost = 150 * currentLv * currentLv;
    if (S.silver < cost) return socket.emit('toast', `❌ Не хватает серебра! Нужно ${cost}⚪`);
    S.silver -= cost; S.skillLv[skId] = currentLv + 1;
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'skill') S.tutorial.ready = true;
    }
    await savePlayer(S); socket.emit('toast', `✅ Умение ${sk.name} улучшено до ур. ${currentLv + 1}!`);
  });

  socket.on('intent:take_quest', async (data) => {
    const charId = socket.data.charId; const S = players[charId]; if (!S) return;
    const qi = Number(data.index); const q = S.qBoard[qi]; if (!q) return;
    const activeCount = S.quests.filter(x => !x.chainId).length; if (activeCount >= 3) return socket.emit('toast', '❌ Максимум 3 активных заказа!');
    S.qBoard.splice(qi, 1); S.quests.push(q);
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'tavern') S.tutorial.ready = true;
    }
    while (S.qBoard.length < 4) { S.qBoard.push(genQuest(S.lvl)); }
    await savePlayer(S); socket.emit('toast', '📋 Заказ взят!');
  });

  socket.on('intent:drop_quest', async (data) => {
    const charId = socket.data.charId; const S = players[charId]; if (!S) return;
    const qi = Number(data.index); const q = S.quests[qi]; if (!q) return;
    if (q.chainId) { const ch = S.chains[q.chainId]; if (ch) { ch.status = 'available'; ch.step = 0; } }
    S.quests.splice(qi, 1);
    await savePlayer(S); socket.emit('toast', '🏳️ Вы отказались. Прогресс сброшен.');
  });

  socket.on('intent:start_chain', async (data) => {
    const charId = socket.data.charId; const S = players[charId]; if (!S) return;
    const chainId = data.chainId; const chain = QUEST_CHAINS.find(c => c.id === chainId); if (!chain) return;
    if (S.lvl < chain.reqLvl) return socket.emit('toast', `❌ Нужен ${chain.reqLvl} уровень!`);
    if (!S.chains) S.chains = {}; const ch = S.chains[chainId];
    if (!ch || ch.status !== 'available') return;
    ch.status = 'active'; ch.step = 0; addChainQuest(S, chain, 0);
    await savePlayer(S); socket.emit('toast', `📜 Цепочка «${chain.name}» начата!`);
  });

  socket.on('intent:accept_tutorial', async () => {
    const charId = socket.data.charId; const S = players[charId]; if (!S || !S.tutorial) return;
    S.tutorial.status = 'active'; S.tutorial.step = 0; S.tutorial.ready = false;
    await savePlayer(S); socket.emit('toast', '🎓 Обучение началось!');
  });

  socket.on('intent:decline_tutorial', async () => {
    const charId = socket.data.charId; const S = players[charId]; if (!S || !S.tutorial) return;
    S.tutorial.status = 'declined';
    await savePlayer(S); socket.emit('toast', 'Обучение пропущено.');
  });

  socket.on('intent:claim_tutorial_reward', async () => {
    const charId = socket.data.charId; const S = players[charId]; if (!S || !S.tutorial) return;
    const step = TUTORIAL_STEPS[S.tutorial.step]; if (!step) return;
    let isReady = S.tutorial.ready;
    if (!isReady && (step.id === 'inventory' || step.id === 'shop')) isReady = true;
    if (!isReady) return;
    const r = step.reward || {};
    if (r.silver) { S.silver += r.silver; S.totalGold = (S.totalGold || 0) + r.silver; }
    if (r.skull) { S.materials.skull = (S.materials.skull || 0) + r.skull; }
    if (r.potion_hp) { S.pot.hp = (S.pot.hp || 0) + r.potion_hp; }
    S.tutorial.step++; S.tutorial.ready = false;
    if (S.tutorial.step >= TUTORIAL_STEPS.length) {
        S.tutorial.status = 'complete';
    } else {
        const nextStep = TUTORIAL_STEPS[S.tutorial.step];
        if (nextStep) {
            if (nextStep.id === 'stats' && (S.stats.atk > 0 || S.stats.def > 0 || S.stats.hp > 0 || S.stats.mp > 0 || S.stats.crit > 0)) S.tutorial.ready = true;
            if (nextStep.id === 'equip' && (S.equip.weapon || S.equip.armor || S.equip.amulet)) S.tutorial.ready = true;
            if (nextStep.id === 'skill' && Object.values(S.skillLv).some(lv => lv > 1)) S.tutorial.ready = true;
            if (nextStep.id === 'tavern' && S.quests.length > 0) S.tutorial.ready = true;
            if (nextStep.id === 'rift' && (S.riftTotalKills || 0) > 0) S.tutorial.ready = true;
            if (nextStep.id === 'dungeon' && Object.keys(S.done).length > 0) S.tutorial.ready = true;
            if (nextStep.id === 'party' && S.party && S.party.id) S.tutorial.ready = true;
            if (nextStep.id === 'professions' && S.professions && S.professions.mining && S.professions.mining.activeAction) S.tutorial.ready = true;
        }
    }
    await savePlayer(S); socket.emit('toast', '🎁 Награда получена!');
  });

  // ================= РАЗЛОМ =================
  const activeRifts = {}; 
  
  function genRiftMob(n) {
      const steps = Math.floor((n - 1) / 3); const power = 1 + steps * 0.02; const base = 1 + (n - 1) * 0.12;
      const hpMax = Math.floor(40 * base * power * 5); const atk = Math.floor(8 * base * power * 2);
      const def = Math.floor(3 * base * power); const xp = Math.floor(20 * base * power);
      const mobs = [{ n: 'Искажённый ужас', i: '👁️' }, { n: 'Пустотный ползун', i: '🕷️' }, { n: 'Эхо бездны', i: '🌀' }, { n: 'Теневой осколок', i: '🔮' }, { n: 'Пожиратель грани', i: '👄' }, { n: 'Странник разлома', i: '🚪' }, { n: 'Кривой двойник', i: '👤' }];
      const m = mobs[Math.floor(Math.random() * mobs.length)];
      return { id: 'rift_' + Date.now() + '_' + Math.random(), name: `${m.n} #${n}`, icon: m.i, dead: false, hp: hpMax, hpMax: hpMax, atk, def, xp, rift: true, riftNum: n, power: Math.round(power * 100) };
  }

  async function handleRiftMobDeath(charId, rift, deadMob) {
      const S = players[charId]; if (!S) return;
      
      rift.killed++; 
      S.riftTotalKills = (S.riftTotalKills || 0) + 1; 
      S.riftBest = Math.max(S.riftBest || 0, rift.killed);
      
      const xp = deadMob.xp; 
      S.xp += xp; 
      S.silver += Math.floor(xp / 2); 
      S.totalGold = (S.totalGold || 0) + Math.floor(xp / 2);
      
      checkLevelUp(S, socket);
      
      let dropMsg = '';
      const template = MONSTER_DROPS[Math.floor(Math.random() * MONSTER_DROPS.length)];
      const existingItem = S.inv.find(it => it.name === template.name && it.rar === template.rar);
      
      if (existingItem) {
          existingItem.count = (existingItem.count || 1) + 1;
          dropMsg = ` 🎁 Выпал предмет: ${existingItem.name} (x${existingItem.count})!`;
      } else {
          if (S.inv.length < S.invMax) {
              const newItem = { ...template, id: Date.now() + Math.random(), tier: 0, count: 1 };
              S.inv.push(newItem); 
              dropMsg = ` 🎁 Выпал предмет: ${newItem.name}!`;
          } else {
              dropMsg = ` ❌ Рюкзак полон! Предмет не выпал.`;
          }
      }

      let questDoneMsg = '';
      for (let i = S.quests.length - 1; i >= 0; i--) {
          const q = S.quests[i];
          if (q.progress < q.need) {
              q.progress++;
              if (q.progress >= q.need) {
                  S.silver += q.gold; S.totalGold += q.gold;
                  S.xp += q.xp; 
                  checkLevelUp(S, socket);
                  questDoneMsg += ` ✅ Квест "${q.title}" выполнен!`;
                  S.quests.splice(i, 1);
              }
          }
      }

      if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
          const step = TUTORIAL_STEPS[S.tutorial.step];
          if (step && step.id === 'rift') S.tutorial.ready = true;
      }

      rift.mobs = rift.mobs.filter(m => m.id !== deadMob.id);

      // ⚡ Если все мертвы — сразу спавним нового и сбрасываем таймер
      if (rift.mobs.length === 0) {
          rift.num++;
          const newMob = genRiftMob(rift.num);
          rift.mobs.push(newMob);
          rift.nextSpawn = Date.now() + 20000; // сбрасываем таймер на 20 сек
          socket.emit('toast', `🌀 Появился ${newMob.name}!`);
      }

      await savePlayer(S);
      socket.emit('rift_mob_dead', { xp, dropMsg, mobName: deadMob.name, killed: rift.killed, silver: Math.floor(xp/2), questDoneMsg, mobId: deadMob.id });
      
      const sendState = () => { 
          socket.emit('rift_state', { 
              mobs: rift.mobs, 
              killed: rift.killed, 
              num: rift.num, 
              nextAttack: rift.nextAttack, 
              nextSpawn: rift.nextSpawn, 
              playerHp: S.hp, 
              playerMp: S.mp 
          }); 
      };
      sendState();
  }

  socket.on('intent:start_rift', async () => {
      const charId = socket.data.charId; const S = players[charId]; if (!S) return;
      if (activeRifts[charId]) return socket.emit('toast', 'Вы уже в разломе!');
      const st = calcStats(S); S.hp = st.hpMax; S.mp = st.mpMax;
      
      const firstMob = genRiftMob(1);
      const state = { killed: 0, num: 1, mobs: [firstMob], nextAttack: Date.now() + 3000 + Math.random() * 4000, nextSpawn: Date.now() + 20000, lastAttackTime: 0 };
      activeRifts[charId] = state;
      
      const sendState = () => { 
          socket.emit('rift_state', { 
              mobs: state.mobs, 
              killed: state.killed, 
              num: state.num, 
              nextAttack: state.nextAttack, 
              nextSpawn: state.nextSpawn, 
              playerHp: S.hp, 
              playerMp: S.mp 
          }); 
      };
      sendState(); socket.emit('toast', '🌌 Вы вошли в разлом!');
      
      state.timer = setInterval(async () => {
          const s = players[charId];
          if (!s || !activeRifts[charId] || s.hp <= 0) { clearInterval(activeRifts[charId]?.timer); clearInterval(activeRifts[charId]?.spawnTimer); delete activeRifts[charId]; return; }
          
          activeRifts[charId].mobs.forEach(mob => {
              if (!mob.dead) {
                  const st = calcStats(s); 
                  const dmg = Math.max(1, Math.round(mob.atk * (0.85 + Math.random() * 0.3) - st.def * 0.55));
                  s.hp = Math.max(0, s.hp - dmg);
                  socket.emit('rift_monster_hit', { mobId: mob.id, dmg, mobName: mob.name, playerHp: s.hp, attacker: false });
              }
          });

          if (s.hp <= 0) {
              clearInterval(activeRifts[charId].timer); clearInterval(activeRifts[charId].spawnTimer);
              s.silver = Math.max(0, s.silver - Math.floor(s.silver * 0.05)); s.riftBest = Math.max(s.riftBest || 0, activeRifts[charId].killed);
              delete activeRifts[charId]; socket.emit('rift_end', { success: false, killed: s.riftBest, msg: '💀 Вы погибли в разломе.' }); await savePlayer(s);
          } else {
              activeRifts[charId].nextAttack = Date.now() + 3000 + Math.random() * 4000; sendState(); await savePlayer(s);
          }
      }, 5000);

      // ⚡ Таймер спавна: каждые 20 секунд добавляет ЕЩЕ одного моба
      state.spawnTimer = setInterval(() => {
          if (!activeRifts[charId]) return;
          activeRifts[charId].num++;
          const newMob = genRiftMob(activeRifts[charId].num);
          activeRifts[charId].mobs.push(newMob);
          activeRifts[charId].nextSpawn = Date.now() + 20000;
          sendState(); 
          socket.emit('toast', `🌀 Появился ${newMob.name}!`);
      }, 20000);
  });

  socket.on('intent:rift_attack', async (data) => {
      const charId = socket.data.charId; const S = players[charId]; const rift = activeRifts[charId];
      if (!S || !rift) return;
      
      const mob = rift.mobs.find(m => m.id === data.enemyId && !m.dead);
      if (!mob) return;

      const currentAtk = applyFatigue(S); 
      let dmg = Math.max(1, Math.round(currentAtk * (0.85 + Math.random() * 0.3) - mob.def * 0.6));
      const isCrit = Math.random() < calcStats(S).crit; 
      if (isCrit) dmg = Math.round(dmg * 1.7);
      
      // ⚡ СЕТЫ В РАЗЛОМЕ (ДО НАНЕСЕНИЯ УРОНА)
      if (S.equip) {
          const shadowBonus = getSetBonus(S.equip, 'Тёмный').bonus;
          if (shadowBonus > 0 && S.shadowBuff) {
              dmg = Math.floor(dmg * (1 + shadowBonus));
              S.shadowBuff = false;
              socket.emit('toast', '🌑 Удар из тени усилен!');
          }
          const bloodBonus = getSetBonus(S.equip, 'Кровавый').bonus;
          if (bloodBonus > 0) {
              const heal = Math.floor(dmg * bloodBonus);
              S.hp = Math.min(calcStats(S).hpMax, S.hp + heal);
              socket.emit('toast', `🩸 Кровавый сет восстановил ${heal} HP!`);
          }
      }
      
      mob.hp = Math.max(0, mob.hp - dmg); 
      socket.emit('rift_monster_hit', { mobId: mob.id, dmg, isCrit, mobName: mob.name, mobHp: mob.hp, maxHp: mob.hpMax, attacker: S.name });
      
      if (mob.hp <= 0) { 
          mob.dead = true; 
          await handleRiftMobDeath(charId, rift, mob); 
          await savePlayer(S); 
      }
  });

  socket.on('intent:leave_rift', async () => {
      const charId = socket.data.charId; const S = players[charId];
      if (activeRifts[charId]) {
          clearInterval(activeRifts[charId].timer); clearInterval(activeRifts[charId].spawnTimer);
          const killed = activeRifts[charId].killed; S.riftBest = Math.max(S.riftBest || 0, killed);
          delete activeRifts[charId]; await savePlayer(S);
          socket.emit('rift_end', { success: true, killed, msg: `🌌 Вы покинули разлом. Убито: ${killed}.` });
      }
  });

  // ================= ИСПОЛЬЗОВАНИЕ ЗЕЛИЙ =================
  socket.on('intent:use_potion', async (data) => {
    const charId = socket.data.charId; 
    const S = players[charId];
    if (!S) return;

    const potType = data.type; 
    const now = Date.now();
    const POT_CD_MS = 5000; 

    if (now - (S.lastPot || 0) < POT_CD_MS) {
        const left = Math.ceil((POT_CD_MS - (now - S.lastPot)) / 1000);
        return socket.emit('toast', `⏳ Перезарядка зелья: ${left}с`);
    }

    if (potType === 'hp') {
        if (!S.pot || S.pot.hp <= 0) return socket.emit('toast', '❌ Нет зелий HP!');
        S.pot.hp--;
    } else if (potType === 'mp') {
        if (!S.pot || S.pot.mp <= 0) return socket.emit('toast', '❌ Нет зелий MP!');
        S.pot.mp--;
    } else {
        return;
    }

    const st = calcStats(S);
    if (potType === 'hp') {
        const heal = Math.floor(st.hpMax * 0.3); 
        S.hp = Math.min(st.hpMax, S.hp + heal);
    } else {
        const heal = Math.floor(st.mpMax * 0.3);
        S.mp = Math.min(st.mpMax, S.mp + heal);
    }

    S.lastPot = now; 

    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'potions') {
            S.tutorial.ready = true;
        }
    }

    await savePlayer(S);
    socket.emit('toast', potType === 'hp' ? '🧪 Здоровье восстановлено!' : '🔷 Мана восстановлена!');
  });

  socket.on('intent:use_tincture', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S) return;

      const potId = data.id;
      if (!S.materials || !S.materials[potId] || S.materials[potId] <= 0) {
          return socket.emit('toast', '❌ У вас нет этого зелья!');
      }

      const st = calcStats(S);
      const now = Date.now();
      if (!S.buffs) S.buffs = {};

      let toastMsg = '';

      if (potId === 'potion_attack') {
          S.buffs.atk = 20;
          S.buffs.atkTime = now + 5 * 60 * 1000;
          toastMsg = '🌿 Вы выпили настойку атаки (+20)!';
      } 
      else if (potId === 'potion_defense') {
          S.buffs.def = 20;
          S.buffs.defTime = now + 5 * 60 * 1000;
          toastMsg = '🌼 Вы выпили настойку защиты (+20)!';
      } 
      else if (potId === 'potion_health') {
          S.buffs.hp = 500;
          S.buffs.hpTime = now + 5 * 60 * 1000;
          S.hp += 500;
          if (S.hp > st.hpMax + 500) S.hp = st.hpMax + 500;
          toastMsg = '🍃 Вы выпили настойку здоровья (+500 HP)!';
      }
      else if (potId === 'potion_mana_elixir') {
          S.buffs.mp = 20;
          S.buffs.mpTime = now + 10 * 60 * 1000;
          toastMsg = '💠 Вы выпили Элексир Маны (+20 MP)!';
      }
      else if (potId === 'potion_hp_big') {
          S.hp = Math.min(st.hpMax, S.hp + 750);
          toastMsg = '🧪 Вы выпили большое зелье (+750 HP)!';
      }
      else if (potId === 'potion_mp_big') {
          S.mp = Math.min(st.mpMax, S.mp + 50);
          toastMsg = '🔷 Вы выпили большое зелье (+50 MP)!';
      } else {
          return;
      }

      S.materials[potId]--;
      if (S.materials[potId] <= 0) delete S.materials[potId];

      await savePlayer(S);
      socket.emit('toast', toastMsg);
  });

  // ================= ИСПОЛЬЗОВАНИЕ УМЕНИЙ =================
  const handleSkillUse = async (data) => {
      const myCharId = data.charId || socket.data.charId;
      const S = players[myCharId];
      if (!S) return;

      // ⚡ ПРОВЕРКА: МИРОВОЙ БОСС
      if (worldBoss && worldBoss.active && worldBoss.playersInFight.includes(myCharId)) {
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
              let healed = Math.min(st.hpMax - S.hp, Math.floor(st.hpMax * healPct));
              S.hp += healed;
              socket.emit('toast', `💚 Вы исцелили себя на ${healed} HP!`);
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
              // ⚡ НАНОСИМ УРОН БОССУ (с учетом сетов)
              let dmg = Math.max(1, Math.round(st.atk * mult * (0.85 + Math.random() * 0.3) - worldBoss.def * 0.5));
              const isCrit = Math.random() < st.crit;
              if (isCrit) dmg = Math.floor(dmg * 1.7);
              
              if (S.equip) {
                  const shadowBonus = getSetBonus(S.equip, 'Тёмный').bonus;
                  if (shadowBonus > 0 && S.shadowBuff) {
                      dmg = Math.floor(dmg * (1 + shadowBonus));
                      S.shadowBuff = false;
                  }
                  const bloodBonus = getSetBonus(S.equip, 'Кровавый').bonus;
                  if (bloodBonus > 0) {
                      const heal = Math.floor(dmg * bloodBonus);
                      S.hp = Math.min(st.hpMax, S.hp + heal);
                  }
              }

              worldBoss.hp = Math.max(0, worldBoss.hp - dmg);
              if (!worldBoss.damageStats[myCharId]) worldBoss.damageStats[myCharId] = 0;
              worldBoss.damageStats[myCharId] += dmg;

              const participants = worldBoss.playersInFight.map(id => {
                  const pl = players[id];
                  return { id, name: pl ? pl.name : 'Неизвестный', hp: pl ? pl.hp : 0, maxHp: pl ? calcStats(pl).hpMax : 100, dead: pl ? pl.hp <= 0 : true };
              });

              io.emit('world_boss_damage', { charId: myCharId, name: S.name, dmg, isCrit, newHp: worldBoss.hp, participants, skillName: sk.name });

              if (worldBoss.hp === 0) {
                  worldBoss.active = false;
                  if (worldBoss.nextSpawnTime) {
                      setTimeout(() => { if (typeof spawnWorldBoss === 'function') spawnWorldBoss(); }, 5 * 60 * 60 * 1000);
                  }
                  worldBoss.playersInFight.forEach(pid => {
                      if (players[pid]) {
                          const loot = [genItem(3, 'unique'), genItem(3, 'rare')];
                          if (!players[pid].inv) players[pid].inv = [];
                          loot.forEach(it => players[pid].inv.push(it));
                          const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === pid);
                          if (s) { safeEmit(s, 'world_boss_defeated', { loot }); safeEmit(s, 'player_state', publicState(players[pid])); }
                      }
                  });
                  io.emit('world_boss_failed'); 
              }
          }

          await savePlayer(S);
          return;
      }

      // ⚡ ПРОВЕРКА: РАЗЛОМ
      if (activeRifts[myCharId]) {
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
              let healed = Math.min(st.hpMax - S.hp, Math.floor(st.hpMax * healPct));
              S.hp += healed;
              socket.emit('toast', `💚 Вы исцелили себя на ${healed} HP!`);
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
              let target = activeRifts[myCharId].mobs.find(m => m.id === data.enemyId && !m.dead);
              if (!target) target = activeRifts[myCharId].mobs.find(m => !m.dead);
              
              if (target) {
                  if (sk.aoe) {
                      let dmg = Math.max(1, Math.round(st.atk * mult * (0.85 + Math.random() * 0.3) - target.def * 0.6));
                      
                      if (S.equip) {
                          const shadowBonus = getSetBonus(S.equip, 'Тёмный').bonus;
                          if (shadowBonus > 0 && S.shadowBuff) { dmg = Math.floor(dmg * (1 + shadowBonus)); S.shadowBuff = false; }
                          const bloodBonus = getSetBonus(S.equip, 'Кровавый').bonus;
                          if (bloodBonus > 0) { S.hp = Math.min(st.hpMax, S.hp + Math.floor(dmg * bloodBonus)); }
                      }

                      target.hp = Math.max(0, target.hp - dmg);
                      socket.emit('rift_monster_hit', { mobId: target.id, dmg, mobName: target.name, mobHp: target.hp, maxHp: target.hpMax, attacker: S.name, skillName: sk.name });
                      
                      if (target.hp <= 0) {
                          target.dead = true;
                          await handleRiftMobDeath(myCharId, activeRifts[myCharId], target);
                      }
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

                      if (S.equip) {
                          const shadowBonus = getSetBonus(S.equip, 'Тёмный').bonus;
                          if (shadowBonus > 0 && S.shadowBuff) { totalDmg = Math.floor(totalDmg * (1 + shadowBonus)); S.shadowBuff = false; }
                          const bloodBonus = getSetBonus(S.equip, 'Кровавый').bonus;
                          if (bloodBonus > 0) { S.hp = Math.min(st.hpMax, S.hp + Math.floor(totalDmg * bloodBonus)); }
                          
                          // ⚡ АКТИВАЦИЯ ОСТАЛЬНЫХ СЕТОВ В РАЗЛОМЕ (ПРИ УМЕНИИ)
                          const fireBonus = getSetBonus(S.equip, 'Огненный').bonus;
                          if (fireBonus > 0) { S.fireShieldActive = true; S.fireRecoilBonus = fireBonus; socket.emit('toast', '🔥 Вы окутаны пламенем!'); }
                          const stormBonus = getSetBonus(S.equip, 'Грозовой').bonus;
                          if (stormBonus > 0) { S.stormChargeActive = true; S.stormShockBonus = stormBonus; socket.emit('toast', '⚡ Вы зарядили электрошок!'); }
                          const lightBonus = getSetBonus(S.equip, 'Светлый').bonus;
                          if (lightBonus > 0) { S.lightShieldActive = true; S.lightShieldBonus = lightBonus; socket.emit('toast', '☀️ Щит света активен!'); }
                          const golemBonus = getSetBonus(S.equip, 'Ледяной').bonus;
                          if (golemBonus > 0 && (!S.iceGolem || S.iceGolem.dead) && Math.random() < 0.30) {
                              const golemHp = Math.floor(st.hpMax * 0.3);
                              S.iceGolem = { name: 'Ледяной Голем', hp: golemHp, hpMax: golemHp, atk: Math.floor(st.atk * 0.5), dead: false };
                              socket.emit('toast', '❄️ Ледяной Голем призван!');
                          }
                      }

                      target.hp = Math.max(0, target.hp - totalDmg);
                      socket.emit('rift_monster_hit', { mobId: target.id, dmg: totalDmg, isCrit: anyCrit, mobName: target.name, mobHp: target.hp, maxHp: target.hpMax, attacker: S.name, skillName: sk.name });
                      
                      if (target.hp <= 0) { 
                          target.dead = true; 
                          await handleRiftMobDeath(myCharId, activeRifts[myCharId], target); 
                      }
                  }
                  socket.emit('toast', `✨ ${sk.name} наносит урон!`);
              }
          }

          await savePlayer(S);
          return;
      }
  };

  socket.on('intent:use_skill', handleSkillUse);
  socket.on('use_skill', handleSkillUse);

  socket.on('intent:forge_item', async (data) => {
    const charId = socket.data.charId; 
    const S = players[charId];
    if (!S) return;

    let item = null;
    if (data.isEquipped && data.slot) { item = S.equip[data.slot]; } 
    else if (data.index !== null && data.index !== undefined) { item = S.inv[Number(data.index)]; }

    if (!item) return socket.emit('toast', '❌ Предмет не найден!');
    if (item.tier >= 6) return socket.emit('toast', '❌ Максимальный тир!');

    const statSum = (item.atk || 0) + (item.def || 0) + (item.hp || 0) + (item.luck || 0) * 3;
    const cost = { gold: Math.floor(50 + (item.tier * 20) + (statSum * 0.05)), skull: 5 + (item.tier * 2) };

    const step = S.tutorial ? TUTORIAL_STEPS[S.tutorial.step] : null;
    const isFreeForge = (S.tutorial && S.tutorial.status === 'active' && step && step.id === 'forge' && !S.flags?.freeForgeUsed);

    if (isFreeForge) {
        S.flags = S.flags || {};
        S.flags.freeForgeUsed = true;
        socket.emit('toast', '🎓 Бесплатная ковка (обучение)!');
    } else {
        if (S.silver < cost.gold) return socket.emit('toast', '❌ Не хватает серебра!');
        if ((S.materials.skull || 0) < cost.skull) return socket.emit('toast', '❌ Не хватает черепов!');
        S.silver -= cost.gold;
        S.materials.skull -= cost.skull;
    }

    item.tier += 1;
    item.name = item.name.replace(/\+\d+$/, `+${item.tier}`);
    item.atk = Math.ceil((item.atk || 0) * 1.1);
    item.def = Math.ceil((item.def || 0) * 1.1);
    item.hp = Math.ceil((item.hp || 0) * 1.1);
    if (item.luck) item.luck = Math.ceil(item.luck * 1.1);

    await savePlayer(S);
    socket.emit('toast', `✅ Предмет улучшен до +${item.tier}!`);
  });

  socket.on('intent:open_chest', async (data) => {
    const charId = socket.data.charId; 
    const S = players[charId];
    if (!S) return;

    const idx = Number(data.index);
    const chest = S.inv[idx];
    
    if (!chest || (!chest.name.includes('Шкатулка') && !chest.chestTier)) {
      return socket.emit('toast', '❌ Это не шкатулка!');
    }

    if (chest.count && chest.count > 1) { chest.count--; } else { S.inv.splice(idx, 1); }

    let rewardText = "";

    if (chest.name.includes('Шкатулка с сокровищами')) {
        S.silver += 300; 
        S.totalGold += 300;
        S.materials.skull = (S.materials.skull || 0) + 20;
        S.pot.hp = (S.pot.hp || 0) + 2;
        S.pot.mp = (S.pot.mp || 0) + 2;
        rewardText = "+3🪙, +20💀, +2🧪 HP, +2🔷 MP";
    } else {
        const tier = chest.chestTier || 1; 

        if (tier === 1) { 
            S.silver += 500; 
            S.materials.skull += 100;
            const stones = ['stone_dark', 'stone_light', 'stone_ice'];
            for(let i=0;i<3;i++) { const st = stones[Math.floor(Math.random() * stones.length)]; S.materials[st] = (S.materials[st] || 0) + 1; }
            rewardText = "+5🪙, +100💀, 3 камня (тьмы/света/льда)";
        } else if (tier === 2) { 
            S.silver += 1000; 
            S.materials.skull += 150;
            const stones = ['stone_dark', 'stone_light', 'stone_fire', 'stone_ice', 'stone_storm', 'stone_blood'];
            for(let i=0;i<6;i++) { const st = stones[Math.floor(Math.random() * stones.length)]; S.materials[st] = (S.materials[st] || 0) + 1; }
            rewardText = "+10🪙, +150💀, 6 случайных камней";
        } else if (tier === 3) { 
            S.silver += 1500; 
            S.materials.skull += 200;
            const allStones = ['stone_dark','stone_light','stone_ice','stone_fire','stone_storm','stone_blood'];
            allStones.forEach(st => S.materials[st] = (S.materials[st] || 0) + 2);
            rewardText = "+15🪙, +200💀, по 2 каждого камня";
        }
    }

    await savePlayer(S);
    socket.emit('toast', `🎁 ${chest.name} открыта: ${rewardText}!`);
  });

  socket.on('intent:get_manager_chest', async () => {
    const charId = socket.data.charId; 
    const S = players[charId];
    if (!S) return;

    if (S.flags && S.flags.managerChestClaimed) {
        return socket.emit('toast', '❌ Вы уже получали подарок!');
    }

    if (S.inv.length >= S.invMax) {
        return socket.emit('toast', '❌ Рюкзак полон!');
    }

    const chest = {
        id: Date.now() + Math.random(),
        name: 'Шкатулка с сокровищами',
        icon: '🎁',
        img: 'chest.png',
        rar: 'legend',
        slot: 'misc',
        price: 500,
        tier: 0,
        chestTier: 0 
    };

    S.inv.push(chest);
    S.flags = S.flags || {};
    S.flags.managerChestClaimed = true;

    await savePlayer(S);
    socket.emit('toast', '🎁 Вы получили Шкатулку с сокровищами!');
  });

  socket.on('intent:manager_buff', async () => {
    const charId = socket.data.charId; 
    const S = players[charId];
    if (!S) return;

    if (!S.buffs) S.buffs = {};
    const MANAGER_BUFF_DURATION = 20 * 60 * 1000;

    if (S.buffs.managerTime && S.buffs.managerTime > Date.now()) {
        return socket.emit('toast', '⏳ Бафф Менеджера уже активен!');
    }

    S.buffs.managerTime = Date.now() + MANAGER_BUFF_DURATION;
    
    await savePlayer(S);
    socket.emit('toast', '🔥 Бафф Менеджера активирован на 20 минут!');
  });

  socket.on('intent:buy_potion', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S) return;

      const price = data.type === 'hp' ? 10 : 15;
      
      if (S.silver < price) return socket.emit('toast', '❌ Не хватает серебра!');

      S.silver -= price;
      if (data.type === 'hp') S.pot.hp = (S.pot.hp || 0) + 1;
      else if (data.type === 'mp') S.pot.mp = (S.pot.mp || 0) + 1;

      await savePlayer(S);
      socket.emit('toast', `🧪 Куплено зелье ${data.type.toUpperCase()}!`);
  });
  // ================= ПОКУПКА КАМНЯ ТЕЛЕПОРТАЦИИ =================
socket.on('intent:buy_tp_stone', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const PRICE = 10;
    if (S.silver < PRICE) return socket.emit('toast', '❌ Не хватает серебра!');
    
    const hasStone = (S.inv || []).some(x => x.name === 'Камень телепортации') || S.hasTpStone;
    if (hasStone) return socket.emit('toast', '❌ У вас уже есть Камень телепортации!');

    S.silver -= PRICE;
    
    if (!S.inv) S.inv = [];
    S.inv.push({
        id: Date.now() + Math.random(),
        name: 'Камень телепортации',
        icon: '💎',
        img: 'tp_stone.png',
        rar: 'rare',
        slot: 'misc',
        price: 50,
        count: 1
    });
    
    await savePlayer(S);
    socket.emit('toast', '💎 Камень телепортации куплен!');
});

socket.on('intent:get_free_tp_stone', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const hasStone = (S.inv || []).some(x => x.name === 'Камень телепортации') || S.hasTpStone;
    if (hasStone) return socket.emit('toast', '❌ У вас уже есть Камень телепортации!');

    if (!S.inv) S.inv = [];
    S.inv.push({
        id: Date.now() + Math.random(),
        name: 'Камень телепортации',
        icon: '💎',
        img: 'tp_stone.png',
        rar: 'rare',
        slot: 'misc',
        price: 50,
        count: 1
    });
    
    await savePlayer(S);
    socket.emit('toast', '💎 Бесплатный Камень телепортации получен!');
});

  socket.on('intent:craft_speedup', async (data) => {
      const charId = socket.data.charId; 
      const S = players[charId];
      if (!S || !S.craftingQueue || !S.craftingQueue[data.key]) return;

      if (typeof S.craftingQueue[data.key] === 'object') {
          S.craftingQueue[data.key].end = Date.now();
      } else {
          S.craftingQueue[data.key] = Date.now();
      }
      
      await savePlayer(S);
      socket.emit('toast', '⚡ Крафт ускорен! Заберите предмет.');
  });

  function scheduleWorkshopTimer(charId, prof, endTime) {
      const delay = endTime - Date.now();
      if (delay <= 0) {
          processWorkshopResult(charId, prof);
          return;
      }
      setTimeout(async () => {
          const S = players[charId];
          if (!S) return;
          await processWorkshopResult(charId, prof);
      }, delay);
  }

  async function processWorkshopResult(charId, prof) {
      const S = players[charId];
      if (!S || !S.professions || !S.professions[prof]) return;
      
      const pData = S.professions[prof];
      if (!pData.activeAction) return;

      const action = pData.activeAction;
      if (Date.now() < action.endTime) return; 

      const isGathering = GATHERING_DATA[prof] !== undefined;
      const list = isGathering ? GATHERING_DATA[prof] : CRAFTING_DATA[prof];
      const item = list.find(i => i.id === action.id);

      let msg = '';

      if (item) {
          if (isGathering) {
              const amount = Math.floor(Math.random() * (item.max - item.min + 1)) + item.min;
              S.materials[item.id] = (S.materials[item.id] || 0) + amount;
              msg = `⛏️ Добыто: ${item.name} x${amount}`;
          } else {
              if (item.id.startsWith('potion_')) {
                  if (item.id === 'potion_mana_elixir') { S.materials['potion_mana_elixir'] = (S.materials['potion_mana_elixir'] || 0) + 1; }
                  else if (item.id === 'potion_hp_big') { S.materials['potion_hp_big'] = (S.materials['potion_hp_big'] || 0) + 1; }
                  else if (item.id === 'potion_mp_big') { S.materials['potion_mp_big'] = (S.materials['potion_mp_big'] || 0) + 1; }
                  else { S.materials[item.id] = (S.materials[item.id] || 0) + 1; }
              } else {
                  S.materials[item.id] = (S.materials[item.id] || 0) + 1;
              }
              msg = `⚒️ Создано: ${item.name}`;
          }

          if (item.xp) {
              pData.xp = (pData.xp || 0) + item.xp;
              const xpNeed = (pData.lvl || 1) * 100;
              if (pData.xp >= xpNeed && pData.lvl < 5) {
                  pData.xp -= xpNeed;
                  pData.lvl = (pData.lvl || 1) + 1;
                  msg += ` 🎉 Уровень профессии повышен до ${pData.lvl}!`;
              }
          }
      }

      if (action.queue > 1) {
          action.queue -= 1;
          action.endTime = Date.now() + (item.timeSec * 1000);
          scheduleWorkshopTimer(charId, prof, action.endTime);
      } else {
          pData.activeAction = null; 
      }

      await savePlayer(S);

      const socketForUser = Array.from(io.sockets.sockets.values()).find(s => s.data.charId === charId);
      if (socketForUser) {
          socketForUser.emit('toast', msg);
      }
  }

  socket.on('intent:workshop_start', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S) return;

      const { prof, itemId, queueCount } = data;
      if (!S.professions) S.professions = {};
      if (!S.professions[prof]) S.professions[prof] = { lvl: 1, xp: 0, activeAction: null };

      if (S.professions[prof].activeAction) {
          return socket.emit('toast', '❌ Вы уже заняты в этой профессии!');
      }

      const isGathering = GATHERING_DATA[prof] !== undefined;
      const list = isGathering ? GATHERING_DATA[prof] : CRAFTING_DATA[prof];
      const item = list.find(i => i.id === itemId);
      
      if (!item) return socket.emit('toast', '❌ Ошибка: предмет не найден в базе сервера!');

      if (!isGathering) {
          let missing = false;
          for (let mat in item.mats) {
              const needed = item.mats[mat] * queueCount;
              if (getMatCount(S, mat) < needed) missing = true;
          }
          if (missing) return socket.emit('toast', '❌ Не хватает ресурсов!');
          
          for (let mat in item.mats) {
              removeMat(S, mat, item.mats[mat] * queueCount);
          }
      }

      const endTime = Date.now() + (item.timeSec * 1000);
      S.professions[prof].activeAction = {
          id: itemId,
          queue: queueCount,
          endTime: endTime,
          isGathering: isGathering
      };

      if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
          const step = TUTORIAL_STEPS[S.tutorial.step];
          if (step && step.id === 'professions') S.tutorial.ready = true;
      }

      await savePlayer(S);
      scheduleWorkshopTimer(charId, prof, endTime);

      socket.emit('toast', `⏳ Начато: ${item.name}`);
  });

  socket.on('intent:workshop_claim', async (data) => {
      await processWorkshopResult(socket.data.charId, data.prof);
  });

  socket.on('intent:workshop_speedup', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S || !S.professions || !S.professions[data.prof]) return;

      const action = S.professions[data.prof].activeAction;
      if (action) {
          action.endTime = Date.now();
          await savePlayer(S);
          socket.emit('toast', '⚡ Процесс ускорен!');
          await processWorkshopResult(charId, data.prof);
      }
  });

  socket.on('intent:workshop_cancel', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S || !S.professions || !S.professions[data.prof]) return;
      
      S.professions[data.prof].activeAction = null;
      await savePlayer(S);
      socket.emit('toast', '❌ Процесс отменен.');
  });

  async function findPlayerByName(name) {
      let target = Object.values(players).find(p => p.name === name);
      if (!target && supabase) {
          const { data } = await supabase.from('players').select('*').filter('data->>name', 'eq', name).single();
          if (data && data.data) target = data.data;
      }
      return target;
  }

  socket.on('intent:send_letter', async (data) => {
      const charId = socket.data.charId;
      const sender = players[charId];
      if (!sender) return;
      const { recipientName, text } = data;
      if (!text || !text.trim()) return socket.emit('toast', '❌ Письмо пустое');

      const recipient = await findPlayerByName(recipientName);
      if (!recipient) return socket.emit('toast', '❌ Игрок с таким ником не найден!');
      if (!recipient.mailbox) recipient.mailbox = [];

      recipient.mailbox.push({
          id: Date.now() + Math.random(),
          type: 'letter',
          sender: sender.name,
          text: text.trim(),
          date: new Date().toLocaleString()
      });

      if (players[recipient.charId]) {
          players[recipient.charId] = recipient;
          const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === recipient.charId);
          if (s) { s.emit('player_state', publicState(recipient)); s.emit('toast', '✉️ Вам пришло новое письмо!'); }
          await savePlayer(recipient);
      } else if (supabase) {
          await supabase.from('players').upsert({ char_id: recipient.charId, data: recipient });
      }
      socket.emit('toast', '✉️ Письмо отправлено!');
  });

  socket.on('intent:send_parcel', async (data) => {
      const charId = socket.data.charId;
      const sender = players[charId];
      if (!sender) return;
      const { to, type, idx, matKey, qty, price } = data;

      const recipient = await findPlayerByName(to);
      if (!recipient) return socket.emit('toast', '❌ Игрок с таким ником не найден!');
      if (!recipient.mailbox) recipient.mailbox = [];

      let parcelData = {
          id: Date.now() + Math.random(),
          type: 'parcel',
          sender: sender.name,
          price: price || 0,
          date: new Date().toLocaleString()
      };


      if (type === 'item') {
          const item = sender.inv[idx];
          if (!item) return socket.emit('toast', '❌ Предмет не найден!');
          parcelData.item = item;
          sender.inv.splice(idx, 1); // Извлекаем предмет из рюкзака
      } else if (type === 'mat') {
          if (!sender.materials[matKey] || sender.materials[matKey] < qty) return socket.emit('toast', '❌ Не хватает материалов!');
          parcelData.matKey = matKey;
          parcelData.matName = MATERIALS[matKey] ? MATERIALS[matKey].name : matKey;
          parcelData.icon = MATERIALS[matKey] ? MATERIALS[matKey].icon : '📦';
          parcelData.qty = qty;
          sender.materials[matKey] -= qty;
      }

      recipient.mailbox.push(parcelData);

      await savePlayer(sender);
      if (players[recipient.charId]) {
          players[recipient.charId] = recipient;
          const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === recipient.charId);
          if (s) { s.emit('player_state', publicState(recipient)); s.emit('toast', '📦 Вам пришла посылка!'); }
          await savePlayer(recipient);
      } else if (supabase) {
          await supabase.from('players').upsert({ char_id: recipient.charId, data: recipient });
      }
      socket.emit('toast', '📦 Посылка отправлена!');
  });

  socket.on('intent:claim_parcel', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S) return;
      const { mailId } = data;
      const mailIdx = S.mailbox.findIndex(m => String(m.id) === String(mailId));
      if (mailIdx === -1) return;
      const m = S.mailbox[mailIdx];

      if (S.silver < m.price) return socket.emit('toast', '❌ Не хватает серебра для выкупа!');
      
      if (m.item && S.inv.length >= S.invMax) return socket.emit('toast', '❌ Рюкзак полон!');

      S.silver -= m.price;

      if (m.item) {
          S.inv.push(m.item);
      } else {
          if (!S.materials) S.materials = {};
          S.materials[m.matKey] = (S.materials[m.matKey] || 0) + m.qty;
      }

      if (m.price > 0) {
          const sender = await findPlayerByName(m.sender);
          if (sender) {
              sender.silver = (sender.silver || 0) + m.price;
              if (players[sender.charId]) {
                  players[sender.charId] = sender;
                  await savePlayer(sender);
                  const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === sender.charId);
                  if (s) s.emit('toast', `💰 Вам пришло ${m.price} серебра за посылку от ${S.name}!`);
              } else if (supabase) {
                  await supabase.from('players').upsert({ char_id: sender.charId, data: sender });
              }
          }
      }

      S.mailbox.splice(mailIdx, 1);
      await savePlayer(S);
      socket.emit('toast', '✅ Посылка получена!');
  });

  socket.on('intent:decline_parcel', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S) return;
      const { mailId } = data;
      const mailIdx = S.mailbox.findIndex(m => String(m.id) === String(mailId));
      if (mailIdx === -1) return;
      const m = S.mailbox[mailIdx];

      const sender = await findPlayerByName(m.sender);
      if (sender) {
          if (!sender.mailbox) sender.mailbox = [];
          sender.mailbox.push({
              id: Date.now() + Math.random(),
              type: 'parcel',
              sender: 'Система (Возврат)',
              item: m.item,
              matKey: m.matKey,
              matName: m.matName,
              icon: m.icon,
              qty: m.qty,
              price: 0,
              date: new Date().toLocaleString()
          });
          if (players[sender.charId]) {
              players[sender.charId] = sender;
              await savePlayer(sender);
              const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === sender.charId);
              if (s) { s.emit('player_state', publicState(sender)); s.emit('toast', '📦 Ваша посылка была отклонена и возвращена!'); }
          } else if (supabase) {
              await supabase.from('players').upsert({ char_id: sender.charId, data: sender });
          }
      }

      S.mailbox.splice(mailIdx, 1);
      await savePlayer(S);
      socket.emit('toast', '❌ Вы отказались от посылки.');
  });

  socket.on('intent:delete_letter', async (data) => {
      const charId = socket.data.charId;
      const S = players[charId];
      if (!S) return;
      const { mailId } = data;
      const mailIdx = S.mailbox.findIndex(m => String(m.id) === String(mailId));
      if (mailIdx !== -1) {
          S.mailbox.splice(mailIdx, 1);
          await savePlayer(S);
          socket.emit('toast', '🗑 Письмо удалено');
      }
  });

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

// ================= АРЕНА (PvP) =================
const activeArenas = {};

socket.on('intent:arena_start', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;
    if (activeArenas[charId]) return socket.emit('toast', 'Вы уже в бою на арене!');

    // Генерация противника на сервере (бот)
    const lvl = Math.max(1, S.lvl + Math.floor(Math.random() * 3) - 1);
    const hpMax = 500 + lvl * 120;
    const atk = 40 + lvl * 15;
    const def = 10 + lvl * 8;
    
    const botNames = ['Громила99', 'ПаладинОлег', 'Тень_Ночи', 'МистерСлайм', 'КраснаяФурия'];
    const botName = botNames[Math.floor(Math.random() * botNames.length)];

    const opp = {
        id: 'bot_' + Date.now(),
        name: botName,
        icon: '🤺',
        lvl: lvl,
        hpMax: hpMax,
        hp: hpMax,
        atk: atk,
        def: def,
        crit: 0.15,
        dead: false,
        pvp: true
    };

    activeArenas[charId] = { bot: opp, over: false };
    
    // Отправляем состояние боя клиенту
    socket.emit('arena_started', { 
        battleState: { foes: [opp], partyMembers: [S] } 
    });
});

socket.on('intent:arena_attack', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    const arena = activeArenas[charId];
    if (!S || !arena || arena.over) return;

    // Удар игрока
    const st = calcStats(S);
    let dmg = Math.max(1, Math.round(st.atk * (0.85 + Math.random() * 0.3) - arena.bot.def * 0.5));
    const isCrit = Math.random() < st.crit;
    if (isCrit) dmg = Math.floor(dmg * 1.7);

    arena.bot.hp = Math.max(0, arena.bot.hp - dmg);

    if (arena.bot.hp <= 0) {
        arena.over = true;
        S.pvpWins = (S.pvpWins || 0) + 1;
        S.rating = (S.rating || 1000) + Math.floor(Math.random() * 13) + 12; // +12..+25
        const gold = Math.floor((30 + S.lvl * 10) / 10);
        S.silver += gold;
        S.totalGold = (S.totalGold || 0) + gold;
        
        await savePlayer(S);
        socket.emit('arena_end', { win: true, rating: S.rating, gold: gold });
        delete activeArenas[charId];
        return;
    }

    // Ответный удар бота (с задержкой 1 сек)
    setTimeout(async () => {
        if (!activeArenas[charId] || activeArenas[charId].over) return;
        
        let dmgBot = Math.max(1, Math.round(arena.bot.atk * (0.85 + Math.random() * 0.3) - st.def * 0.5));
        const critBot = Math.random() < arena.bot.crit;
        if (critBot) dmgBot = Math.floor(dmgBot * 1.7);

        S.hp = Math.max(0, S.hp - dmgBot);

        if (S.hp <= 0) {
            arena.over = true;
            S.pvpLoses = (S.pvpLoses || 0) + 1;
            S.rating = Math.max(0, (S.rating || 1000) - (Math.floor(Math.random() * 11) + 10)); // -10..-20
            
            await savePlayer(S);
            socket.emit('arena_end', { win: false, rating: S.rating });
            delete activeArenas[charId];
            return;
        }

        await savePlayer(S);
        // Отправляем обновление ХП обеих сторон
        socket.emit('arena_turn_update', { 
            botHp: arena.bot.hp, 
            playerHp: S.hp,
            dmgPlayer: dmg,
            dmgBot: dmgBot,
            isCritPlayer: isCrit,
            isCritBot: critBot
        });
    }, 1000);
});

socket.on('intent:arena_leave', () => {
    const charId = socket.data.charId;
    if (activeArenas[charId]) {
        delete activeArenas[charId];
        socket.emit('arena_left');
    }
});
}; // Закрывающая скобка
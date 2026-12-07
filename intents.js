// intents.js
const { createNewPlayer, publicState } = require('./playerState.js');
const { calcStats, CLASSES, TUTORIAL_STEPS, QUEST_MOBS, QUEST_BOSSES, QUEST_CHAINS } = require('./gameData.js');

// --- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДЛЯ КВЕСТОВ ---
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

module.exports = function registerIntents(io, socket, ctx) {
  const { players, savePlayer, supabase } = ctx;

  // --- СОЗДАНИЕ И ЗАГРУЗКА ---
  socket.on('intent:create_player', async (data) => {
    try {
      const charId = socket.data.charId;
      if (!charId) return socket.emit('error_msg', 'no_char_id');
      if (players[charId]) return socket.emit('player_state', publicState(players[charId]));

      const S = createNewPlayer({
        name: data && data.name, race: data && data.race, cls: data && data.cls, charId: charId
      });

      // Генерируем стартовые квесты
      while (S.qBoard.length < 4) {
          S.qBoard.push(genQuest(S.lvl));
      }

      players[charId] = S;
      await savePlayer(S);
      socket.emit('toast', 'Персонаж создан!');
    } catch (e) {
      socket.emit('error_msg', 'create_failed: ' + e.message);
    }
  });

  // ⚡ ИСПРАВЛЕННЫЙ ЗАПРОС СОСТОЯНИЯ (БЕРЕТ ИЗ БАЗЫ И ОБНОВЛЯЕТ ПАМЯТЬ)
  socket.on('intent:request_state', async () => {
    const charId = socket.data.charId;
    if (!charId) return socket.emit('error_msg', 'no_char_id');
    
    let S = null;
    
    if (supabase) {
      const { data, error } = await supabase.from('players').select('*').eq('char_id', charId).single();
      if (!error && data && data.data) { 
          S = data.data; 
          players[charId] = S; // ⚡ Обновляем память свежими данными!
      }
    }
    
    if (!S) S = players[charId];
    
    if (!S) return socket.emit('no_player');
    
    socket.emit('player_state', publicState(S));
  });

  // --- ХАРАКТЕРИСТИКИ ---
  socket.on('intent:alloc', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S || S.points <= 0) return;

    const stat = data.stat;
    if (!['atk', 'def', 'hp', 'mp', 'crit'].includes(stat)) return;

    S.points--;
    S.stats[stat] = (S.stats[stat] || 0) + 1;

    const st = calcStats(S);
    if (S.hp > st.hpMax) S.hp = st.hpMax;
    if (S.mp > st.mpMax) S.mp = st.mpMax;

    // ⚡ ПРОВЕРКА ОБУЧЕНИЯ
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'stats') {
            S.tutorial.ready = true;
        }
    }

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
  });

  // --- ОТДЫХ В ЛАГЕРЕ ---
  socket.on('intent:camp_rest', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const st = calcStats(S);
    S.hp = st.hpMax;
    S.mp = st.mpMax;

    // ⚡ ПРОВЕРКА ОБУЧЕНИЯ (добавлено для шага heal)
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'heal') {
            S.tutorial.ready = true;
        }
    }

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '🔥 Здоровье и мана восстановлены!');
  });

  // --- ЭКИПИРОВКА ---
  socket.on('intent:equip_item', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    
    if (!S || !S.inv || !S.inv[data.index]) {
      return socket.emit('toast', '❌ Ошибка: предмет не найден!');
    }

    const it = S.inv[data.index];
    
    if (it.slot === 'misc' || !['weapon', 'armor', 'amulet', 'shield'].includes(it.slot)) {
      return socket.emit('toast', '❌ Этот предмет нельзя надеть!');
    }

    if (it.reqLvl && S.lvl < it.reqLvl) {
      return socket.emit('toast', '❌ Нужен ' + it.reqLvl + ' уровень!');
    }

    let targetSlot = it.slot;
    if (it.slot === 'shield') targetSlot = 'armor';
    if (it.slot === 'weapon' || it.type === 'weapon') targetSlot = 'weapon';
    if (it.slot === 'amulet' || it.type === 'amulet') targetSlot = 'amulet';

    if (!S.equip) S.equip = { weapon: null, armor: null, amulet: null };

    if (S.equip[targetSlot]) {
      S.inv.push(S.equip[targetSlot]);
    }

    S.equip[targetSlot] = it;
    S.inv.splice(data.index, 1);

    // ⚡ ПРОВЕРКА ОБУЧЕНИЯ
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'equip') {
            S.tutorial.ready = true;
        }
    }

    // ⚡ Сохраняем в базу и ждем ответа
    if (supabase) {
        const { error } = await supabase.from('players').upsert({ char_id: S.charId, data: S });
        if (error) {
            console.error('❌ ОШИБКА БАЗЫ ПРИ НАДЕВАНИИ:', error.message);
            return socket.emit('toast', '❌ Ошибка базы данных!');
        }
    }
    
    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === charId);
    if (s) s.emit('player_state', publicState(S));
    
    socket.emit('toast', '✅ Предмет надет!');
  });

  // ⚡ ИСПРАВЛЕННОЕ СНЯТИЕ
  socket.on('intent:unequip_item', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    let actualSlot = data.slot;
    
    // ⚡ Если в указанном слоте пусто, ищем ЛЮБОЙ непустой слот
    if (!S.equip || !S.equip[actualSlot]) {
        for (let slot in (S.equip || {})) {
            if (S.equip[slot]) {
                actualSlot = slot;
                break;
            }
        }
    }
    
    if (!S.equip || !S.equip[actualSlot]) {
        return socket.emit('toast', '❌ Экипировка пуста!');
    }

    const it = S.equip[actualSlot];
    S.inv.push(it);
    S.equip[actualSlot] = null;

    // ⚡ Сохраняем в базу и ждем ответа
    if (supabase) {
        const { error } = await supabase.from('players').upsert({ char_id: S.charId, data: S });
        if (error) {
            console.error('❌ ОШИБКА БАЗЫ ПРИ СНЯТИИ:', error.message);
            return socket.emit('toast', '❌ Ошибка базы данных!');
        }
    }

    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === charId);
    if (s) s.emit('player_state', publicState(S));
    
    socket.emit('toast', 'Предмет снят.');
  });

  // --- ПРОДАЖА И РАЗБОР ---
  socket.on('intent:sell_item', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S || !S.inv[data.index]) return;

    const it = S.inv[data.index];
    
    let price = it.price;
    if (!price || isNaN(price)) {
        const baseValue = (it.atk || 0) + (it.def || 0) + (it.hp || 0) + (it.luck || 0) * 3;
        price = Math.floor(baseValue * 0.3) + 10;
    } else {
        price = Math.floor(price * 0.3);
    }

    S.silver += price;
    S.totalGold = (S.totalGold || 0) + price;

    if (it.count && it.count > 1) {
      it.count--;
    } else {
      S.inv.splice(data.index, 1);
    }

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '💰 Продано за ' + price + ' серебра!');
  });

  socket.on('intent:dismantle_item', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S || !S.inv[data.index]) return;

    const it = S.inv[data.index];
    const scrap = Math.floor(20 * ((it.tier || 0) + 1));
    const dust = Math.floor(10 * ((it.tier || 0) + 1));

    S.materials.scrap = (S.materials.scrap || 0) + scrap;
    S.materials.dust = (S.materials.dust || 0) + dust;

    if (it.count && it.count > 1) {
      it.count--;
    } else {
      S.inv.splice(data.index, 1);
    }

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', `🔨 Разобрано: +${scrap} лома, +${dust} пыли.`);
  });

  // --- РАСШИРЕНИЕ ИНВЕНТАРЯ ---
  socket.on('intent:expand_inv', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const cost = 50 + (S.invMax - 20) * 25;
    if (S.silver < cost) {
      return socket.emit('toast', 'Не хватает серебра!');
    }

    S.silver -= cost;
    S.invMax += 5;

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '🎒 Инвентарь расширен до ' + S.invMax + ' слотов!');
  });

  // --- УДАЛЕНИЕ ПЕРСОНАЖА ---
  socket.on('intent:delete_player', async () => {
    const charId = socket.data.charId;
    if (!charId) return;

    delete players[charId];
    if (supabase) {
      try { await supabase.from('players').delete().eq('char_id', charId); } catch(e) {}
    }
    socket.emit('player_deleted');
  });

  // --- ПРОКАЧКА УМЕНИЙ ---
  socket.on('intent:upgrade_skill', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const skId = data.skillId;
    const classData = CLASSES[S.cls];
    if (!classData) return;

    const sk = classData.skills.find(s => s.id === skId);
    if (!sk) return socket.emit('toast', '❌ Умение не найдено!');

    if (S.lvl < sk.reqLvl) {
      return socket.emit('toast', `❌ Нужен ${sk.reqLvl} уровень!`);
    }

    const currentLv = S.skillLv[skId] || 0;
    if (currentLv >= 10) {
      return socket.emit('toast', '❌ Максимальный уровень умения!');
    }

    const cost = 150 * currentLv * currentLv;
    if (S.silver < cost) {
      return socket.emit('toast', `❌ Не хватает серебра! Нужно ${cost}⚪`);
    }

    S.silver -= cost;
    S.skillLv[skId] = currentLv + 1;

    // ⚡ ПРОВЕРКА ОБУЧЕНИЯ
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'skill') {
            S.tutorial.ready = true;
        }
    }

    if (supabase) {
        const { error } = await supabase.from('players').upsert({ char_id: S.charId, data: S });
        if (error) {
            console.error('❌ ОШИБКА ПРИ ПРОКАЧКЕ УМЕНИЯ:', error.message);
            return socket.emit('toast', '❌ Ошибка базы данных!');
        }
    }

    const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === charId);
    if (s) s.emit('player_state', publicState(S));
    
    socket.emit('toast', `✅ Умение ${sk.name} улучшено до ур. ${currentLv + 1}!`);
  });

  // --- КВЕСТЫ ---
  socket.on('intent:take_quest', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const qi = data.index;
    const q = S.qBoard[qi];
    if (!q) return;

    const activeCount = S.quests.filter(x => !x.chainId).length;
    if (activeCount >= 3) return socket.emit('toast', '❌ Максимум 3 активных заказа!');

    S.qBoard.splice(qi, 1);
    S.quests.push(q);

    // ⚡ ПРОВЕРКА ОБУЧЕНИЯ (добавлено для шага tavern)
    if (S.tutorial && S.tutorial.status === 'active' && !S.tutorial.ready) {
        const step = TUTORIAL_STEPS[S.tutorial.step];
        if (step && step.id === 'tavern') {
            S.tutorial.ready = true;
        }
    }
    
    while (S.qBoard.length < 4) {
        S.qBoard.push(genQuest(S.lvl));
    }

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '📋 Заказ взят!');
  });

  socket.on('intent:drop_quest', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const qi = data.index;
    const q = S.quests[qi];
    if (!q) return;

    if (q.chainId) {
        const ch = S.chains[q.chainId];
        if (ch) { ch.status = 'available'; ch.step = 0; }
    }
    S.quests.splice(qi, 1);

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '🏳️ Вы отказались. Прогресс сброшен.');
  });

  socket.on('intent:start_chain', async (data) => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S) return;

    const chainId = data.chainId;
    const chain = QUEST_CHAINS.find(c => c.id === chainId);
    if (!chain) return;
    if (S.lvl < chain.reqLvl) return socket.emit('toast', `❌ Нужен ${chain.reqLvl} уровень!`);

    if (!S.chains) S.chains = {};
    const ch = S.chains[chainId];
    if (!ch || ch.status !== 'available') return;

    ch.status = 'active';
    ch.step = 0;
    
    addChainQuest(S, chain, 0);

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', `📜 Цепочка «${chain.name}» начата!`);
  });

  // --- ОБУЧЕНИЕ ---
  socket.on('intent:accept_tutorial', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S || !S.tutorial) return;

    S.tutorial.status = 'active';
    S.tutorial.step = 0;
    S.tutorial.ready = false;

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '🎓 Обучение началось!');
  });

  socket.on('intent:decline_tutorial', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S || !S.tutorial) return;

    S.tutorial.status = 'declined';

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', 'Обучение пропущено.');
  });

  socket.on('intent:claim_tutorial_reward', async () => {
    const charId = socket.data.charId;
    const S = players[charId];
    if (!S || !S.tutorial) return; // Убрали строгую проверку ready

    const step = TUTORIAL_STEPS[S.tutorial.step];
    if (!step) return;

    // ⚡ Проверка готовности. Если сервер не знает (inventory/shop), доверяем клиенту
    let isReady = S.tutorial.ready;
    if (!isReady && (step.id === 'inventory' || step.id === 'shop')) {
        isReady = true;
    }

    if (!isReady) return;
    
    const r = step.reward || {};
    if (r.silver) { S.silver += r.silver; S.totalGold = (S.totalGold || 0) + r.silver; }
    if (r.skull) { S.materials.skull = (S.materials.skull || 0) + r.skull; }
    if (r.potion_hp) { S.pot.hp = (S.pot.hp || 0) + r.potion_hp; }

    S.tutorial.step++;
    S.tutorial.ready = false;

    if (S.tutorial.step >= TUTORIAL_STEPS.length) {
        S.tutorial.status = 'complete';
    } else {
        // ⚡ АВТОПРОВЕРКА СЛЕДУЮЩЕГО ШАГА (на сервере)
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

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '🎁 Награда получена!');
  });
};
// intents.js
const { createNewPlayer, publicState } = require('./playerState.js');
const { calcStats } = require('./gameData.js');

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

      players[charId] = S;
      await savePlayer(S);
      socket.emit('toast', 'Персонаж создан!');
    } catch (e) {
      socket.emit('error_msg', 'create_failed: ' + e.message);
    }
  });

  socket.on('intent:request_state', async () => {
    const charId = socket.data.charId;
    if (!charId) return socket.emit('error_msg', 'no_char_id');
    let S = players[charId];
    
    if (!S && supabase) {
      const { data } = await supabase.from('players').select('*').eq('char_id', charId).single();
      if (data && data.data) { S = data.data; players[charId] = S; }
    }
    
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

    await savePlayer(S);
    socket.emit('player_state', publicState(S));
    socket.emit('toast', '🔥 Здоровье и мана восстановлены!');
  });
// --- ЭКИПИРОВКА ---
socket.on('intent:equip_item', async (data) => {
  const charId = socket.data.charId;
  const S = players[charId];
  if (!S || !S.inv[data.index]) return;

  const it = S.inv[data.index];
  if (it.slot === 'misc') return; // Нельзя надеть расходник

  // Проверка уровня
  if (it.reqLvl && S.lvl < it.reqLvl) {
    return socket.emit('toast', '❌ Нужен ' + it.reqLvl + ' уровень!');
  }

  // Снимаем старую вещь, если она есть
  if (S.equip[it.slot]) {
    S.inv.push(S.equip[it.slot]);
  }

  // Надеваем новую
  S.equip[it.slot] = it;
  S.inv.splice(data.index, 1);

  await savePlayer(S);
  socket.emit('player_state', publicState(S));
  socket.emit('toast', '✅ Предмет надет!');
});

socket.on('intent:unequip_item', async (data) => {
  const charId = socket.data.charId;
  const S = players[charId];
  if (!S || !S.equip[data.slot]) return;

  // Проверяем, есть ли место в рюкзаке
  if (S.inv.length >= (S.invMax || 20)) {
    return socket.emit('toast', '❌ Рюкзак полон!');
  }

  const it = S.equip[data.slot];
  S.inv.push(it);
  S.equip[data.slot] = null;

  await savePlayer(S);
  socket.emit('player_state', publicState(S));
  socket.emit('toast', 'Предмет снят.');
});

// --- ПРОДАЖА И РАЗБОР ---
socket.on('intent:sell_item', async (data) => {
  const charId = socket.data.charId;
  const S = players[charId];
  if (!S || !S.inv[data.index]) return;

  const it = S.inv[data.index];
  // Считаем цену (30% от стоимости)
  const price = Math.floor((it.price || 10) * 0.3);
  S.silver += price;
  S.totalGold = (S.totalGold || 0) + price;

  // Удаляем или уменьшаем количество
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
  
  // Считаем добычу (простая формула)
  const scrap = Math.floor(20 * (it.tier + 1));
  const dust = Math.floor(10 * (it.tier + 1));

  S.materials.scrap = (S.materials.scrap || 0) + scrap;
  S.materials.dust = (S.materials.dust || 0) + dust;

  // Удаляем или уменьшаем количество
  if (it.count && it.count > 1) {
    it.count--;
  } else {
    S.inv.splice(data.index, 1);
  }

  await savePlayer(S);
  socket.emit('player_state', publicState(S));
  socket.emit('toast', `🔨 Разобрано: +${scrap} лома, +${dust} пыли.`);
});

}; // ⚡ ЗАКРЫВАЮЩАЯ СКОБКА
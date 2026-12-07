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

    const stat = data.stat; // 'atk', 'def', 'hp', 'mp', 'crit'
    if (!['atk', 'def', 'hp', 'mp', 'crit'].includes(stat)) return;

    S.points--;
    S.stats[stat] = (S.stats[stat] || 0) + 1;

    // Пересчитываем здоровье и ману
    const st = calcStats(S);
    if (S.hp > st.hpMax) S.hp = st.hpMax;
    if (S.mp > st.mpMax) S.mp = st.mpMax;

    await savePlayer(S);
    
    // ⚡ ДОБАВЛЕНО: Отправляем обновленное состояние клиенту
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

    await savePlayer(S); // Сохраняем в базу
    
    // ⚡ ДОБАВЛЕНО: Отправляем обновленное состояние клиенту
    socket.emit('player_state', publicState(S));
    
    socket.emit('toast', '🔥 Здоровье и мана восстановлены!');
  });

}; // ⚡ ДОБАВЛЕНА ЗАКРЫВАЮЩАЯ СКОБКА ФУНКЦИИ
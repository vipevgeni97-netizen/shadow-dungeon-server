// intents.js
const { createNewPlayer, publicState } = require('./playerState.js');

module.exports = function registerIntents(io, socket, ctx) {
  const { players, savePlayer, supabase } = ctx;

  // Создание персонажа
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

  // Запрос состояния (когда игрок заходит в игру)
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
};
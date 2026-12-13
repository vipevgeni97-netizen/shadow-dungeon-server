// admin.js

module.exports = function registerAdminIntents(io, socket, ctx) {
    const { players, savePlayer, supabase, parties, ADMIN_IDS } = ctx;

    // Функция проверки прав (дублируется локально для безопасности)
    function isAdmin(charId) {
        return ADMIN_IDS.includes(charId);
    }

    // 1. Удаление сообщения
    socket.on('intent:admin_delete_msg', async (data) => {
        const charId = socket.data.charId;
        if (!isAdmin(charId)) return socket.emit('toast', '❌ У вас нет прав!');

        const { channel, msgId } = data;
        
        if (supabase && !channel.startsWith('party_')) {
            await supabase.from('tavern_messages').delete().eq('id', msgId);
        } else if (channel.startsWith('party_')) {
            const partyId = channel.replace('party_', '');
            const party = parties[partyId];
            if (party && party.chatHistory) {
                party.chatHistory = party.chatHistory.filter(m => String(m.id) !== String(msgId));
            }
        }
        
        // Сообщаем всем клиентам, что сообщение удалено
        io.emit('msg_deleted', { channel, msgId });
        socket.emit('toast', '🗑 Сообщение удалено!');
    });

    // 2. Мут / Бан игрока
    socket.on('intent:admin_punish_player', async (data) => {
        const charId = socket.data.charId;
        if (!isAdmin(charId)) return socket.emit('toast', '❌ У вас нет прав!');

        const { targetId, type } = data; // type = 'mute' или 'ban'
        const target = players[targetId];
        if (!target) return socket.emit('toast', '❌ Игрок не найден онлайн.');

        if (type === 'mute') {
            target.isMuted = !target.isMuted;
            await savePlayer(target);
            socket.emit('toast', `🔇 Игрок ${target.name} ${target.isMuted ? 'заглушен' : 'разглушен'}.`);
            
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === targetId);
            if (s) s.emit('toast', target.isMuted ? '🔇 Вам запретили писать в чат!' : '🔊 Вам разрешили писать в чат.');
        } 
        else if (type === 'ban') {
            target.isBanned = true;
            await savePlayer(target);
            socket.emit('toast', `⛔ Игрок ${target.name} забанен.`);
            
            // Кикаем игрока с сервера
            const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === targetId);
            if (s) {
                s.emit('toast', '⛔ Вы были забанены администратором.');
                setTimeout(() => s.disconnect(), 1000);
            }
        }
    });

    // 3. Выдача / Снятие админки (если ты хочешь делать это прямо из игры)
    socket.on('intent:admin_give_rights', async (data) => {
        const charId = socket.data.charId;
        if (!isAdmin(charId)) return;

        const { targetId, action } = data;
        if (action === 'add' && !ADMIN_IDS.includes(targetId)) {
            ADMIN_IDS.push(targetId);
            socket.emit('toast', `👑 Игрок ${targetId} теперь админ!`);
        } else if (action === 'remove') {
            const idx = ADMIN_IDS.indexOf(targetId);
            if (idx !== -1) { ADMIN_IDS.splice(idx, 1); socket.emit('toast', 'Права сняты.'); }
        }
    });
};
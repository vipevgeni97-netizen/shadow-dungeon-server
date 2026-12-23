// admin.js
// Команды модерации. Доступны только игрокам, чей charId есть в ADMIN_IDS (см. server.js).

module.exports = function registerAdminIntents(io, socket, ctx) {
    const { players, savePlayer, supabase, parties, ADMIN_IDS, loadPlayer } = ctx;

    function isAdmin(charId) {
        return !!charId && ADMIN_IDS.includes(charId);
    }

    // Проверка прав для текущего сокета (права берутся с сервера, клиенту верить нельзя)
    function requireAdmin() {
        if (!isAdmin(socket.data.charId)) {
            socket.emit('toast', '❌ У вас нет прав!');
            return false;
        }
        return true;
    }

    function socketsOf(charId) {
        return Array.from(io.sockets.sockets.values()).filter(x => x.data.charId === charId);
    }

    // Ищем игрока по charId или по нику (в памяти, затем в БД) — работает и для тех, кто сейчас оффлайн
    async function findTarget(data) {
        data = data || {};
        if (data.targetId) {
            return loadPlayer ? await loadPlayer(data.targetId) : players[data.targetId];
        }
        const name = typeof data.targetName === 'string' ? data.targetName.trim() : '';
        if (!name) return null;

        let target = Object.values(players).find(p => p && p.name === name);
        if (!target && supabase) {
            try {
            let row = null;
const { data: rows } = await supabase.from('players').select('char_id, data');
if (Array.isArray(rows)) {
    const found = rows.find(r => {
        const d = (typeof r.data === 'string') ? JSON.parse(r.data) : (r.data || {});
        return d.name === name;
    });
    if (found) row = { char_id: found.char_id, data: (typeof found.data === 'string') ? JSON.parse(found.data) : found.data };
}    
                if (row && row.data && row.data.charId) {
                    target = players[row.data.charId] || row.data;
                    if (!players[target.charId]) players[target.charId] = target;
                }
            } catch (e) {}
        }
        return target || null;
    }

    // 0. Клиент может запросить свой статус админа
    socket.on('intent:admin_status', () => {
        socket.emit('admin_status', isAdmin(socket.data.charId));
    });

    // 1. Удаление сообщения из чата (таверна / аукцион / чат группы)
    socket.on('intent:admin_delete_msg', async (data) => {
        if (!requireAdmin()) return;

        const { channel, msgId } = data || {};
        if (typeof channel !== 'string' || msgId === undefined || msgId === null) return;

        // ⚡ Конвертируем ID в число (так как в базе int8)
        const numericId = Number(msgId);
        if (isNaN(numericId)) {
            return socket.emit('toast', '❌ Некорректный ID сообщения.');
        }

        if (channel.startsWith('party_')) {
            const partyId = channel.replace('party_', '');
            const party = parties[partyId];
            if (party && party.chatHistory) {
                party.chatHistory = party.chatHistory.filter(m => String(m.id) !== String(msgId));
            }
            io.to(partyId).emit('msg_deleted', { channel, msgId });
            socket.emit('toast', '🗑 Сообщение удалено!');
        } else {
            if (supabase) {
                // ⚡ Добавляем .select(), чтобы проверить, реально ли удалились данные
                const { data: deletedData, error } = await supabase
                    .from('tavern_messages')
                    .delete()
                    .eq('id', numericId) 
                    .eq('channel', channel)
                    .select();
                
                if (error) {
                    console.error('❌ ОШИБКА УДАЛЕНИЯ ИЗ БД:', error); 
                    // Показываем точную ошибку от Supabase на экран админу
                    return socket.emit('toast', `❌ Ошибка БД: ${error.message}`); 
                }

                // Если массив пустой, значит RLS заблокировал удаление
                if (!deletedData || deletedData.length === 0) {
                    console.warn('⚠️ Сообщение не найдено или RLS заблокировал удаление.');
                    return socket.emit('toast', '❌ Нет прав (RLS) или сообщение уже удалено.');
                }
            }
            
            // Если всё успешно, рассылаем всем игрокам команду убрать это сообщение из чата
            io.emit('msg_deleted', { channel, msgId });
            socket.emit('toast', '🗑 Сообщение удалено!');
        }
    });

    // 2. Наказания: mute / unmute / ban / unban / kick
    //    Цель указывается по targetId или по нику (targetName). Работает и для игроков не в сети.
    socket.on('intent:admin_punish_player', async (data) => {
        if (!requireAdmin()) return;

        const type = data && data.type;
        if (!['mute', 'unmute', 'ban', 'unban', 'kick'].includes(type)) return;

        const target = await findTarget(data);
        if (!target || !target.charId) return socket.emit('toast', '❌ Игрок не найден.');
        if (isAdmin(target.charId)) return socket.emit('toast', '❌ Нельзя применить это к администратору.');

        const targetSockets = socketsOf(target.charId);
        const adminName = (players[socket.data.charId] || {}).name || socket.data.charId;

        if (type === 'mute' || type === 'unmute') {
            target.isMuted = (type === 'mute');
            await savePlayer(target);
            socket.emit('toast', `${target.isMuted ? '🔇' : '🔊'} Игрок ${target.name} ${target.isMuted ? 'заглушен' : 'разглушен'}.`);
            targetSockets.forEach(s => s.emit('toast', target.isMuted ? '🔇 Вам запретили писать в чат!' : '🔊 Вам снова разрешено писать в чат.'));
        }
        else if (type === 'ban') {
            target.isBanned = true;
            await savePlayer(target);
            socket.emit('toast', `⛔ Игрок ${target.name} забанен.`);
            targetSockets.forEach(s => {
                s.data.banned = true;
                s.emit('toast', '⛔ Вы были забанены администратором.');
                setTimeout(() => s.disconnect(), 1000);
            });
        }
        else if (type === 'unban') {
            target.isBanned = false;
            await savePlayer(target);
            socket.emit('toast', `✅ Игрок ${target.name} разбанен.`);
        }
        else if (type === 'kick') {
            if (targetSockets.length === 0) return socket.emit('toast', '❌ Игрок сейчас не в сети.');
            socket.emit('toast', `👢 Игрок ${target.name} отключён от сервера.`);
            targetSockets.forEach(s => {
                s.emit('toast', '👢 Вы были отключены администратором.');
                setTimeout(() => s.disconnect(), 1000);
            });
        }

        console.log(`👑 Админ ${adminName} -> ${type} -> ${target.name} (${target.charId})`);
    });

    // 3. Объявление для всех игроков онлайн
    socket.on('intent:admin_announce', (data) => {
        if (!requireAdmin()) return;
        const text = String((data && data.text) || '').trim().slice(0, 200);
        if (!text) return;
        io.emit('toast', `📢 ${text}`);
    });

    // 4. Выдача / снятие админки (действует до перезапуска сервера; постоянные админы — в ADMIN_IDS в server.js)
    socket.on('intent:admin_give_rights', async (data) => {
        if (!requireAdmin()) return;

        const { targetId, action } = data || {};
        if (!targetId || typeof targetId !== 'string') return;

        if (action === 'add' && !ADMIN_IDS.includes(targetId)) {
            ADMIN_IDS.push(targetId);
            socketsOf(targetId).forEach(s => s.emit('admin_status', true));
            socket.emit('toast', `👑 Игрок ${targetId} теперь админ!`);
        } else if (action === 'remove') {
            if (targetId === socket.data.charId) return socket.emit('toast', '❌ Нельзя снять права с самого себя.');
            const idx = ADMIN_IDS.indexOf(targetId);
            if (idx !== -1) {
                ADMIN_IDS.splice(idx, 1);
                socketsOf(targetId).forEach(s => s.emit('admin_status', false));
                socket.emit('toast', 'Права сняты.');
            }
        }
    });
};
// security.js
const crypto = require('crypto');

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 дней
const SCRYPT_KEYLEN = 64;

/* ---------- Пароли ---------- */
function hashPassword(plain) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(String(plain), salt, SCRYPT_KEYLEN).toString('hex');
    return `scrypt$${salt}$${hash}`;
}
function verifyPassword(stored, plain) {
    if (!stored || typeof stored !== 'string') return false;
    if (stored.startsWith('scrypt$')) {
        const [, salt, hash] = stored.split('$');
        if (!salt || !hash) return false;
        try {
            const calc = crypto.scryptSync(String(plain), salt, SCRYPT_KEYLEN).toString('hex');
            const a = Buffer.from(hash, 'hex');
            const b = Buffer.from(calc, 'hex');
            return a.length === b.length && crypto.timingSafeEqual(a, b);
        } catch (e) { return false; }
    }
    // старый формат sha256(hex) — для миграции
    if (/^[a-f0-9]{64}$/i.test(stored)) {
        const calc = crypto.createHash('sha256').update(String(plain)).digest('hex');
        try {
            return crypto.timingSafeEqual(Buffer.from(stored, 'hex'), Buffer.from(calc, 'hex'));
        } catch (e) { return false; }
    }
    return false;
}

/* ---------- Токены ---------- */
function genToken() { return crypto.randomBytes(32).toString('base64url'); }
function hashToken(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }

/* ---------- Rate-limit для auth (по IP + логину) ---------- */
const authBuckets = new Map();
function allowAuth(key, capacity = 5, refillPerMin = 5) {
    if (!key) return false;
    const now = Date.now();
    let b = authBuckets.get(key);
    if (!b) { b = { tokens: capacity, lastRefill: now }; authBuckets.set(key, b); }
    const dt = (now - b.lastRefill) / 1000;
    b.tokens = Math.min(capacity, b.tokens + dt * (refillPerMin / 60));
    b.lastRefill = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
}

/* ---------- Основной модуль ---------- */
function initSecurity(io, ctx) {
    const { supabase, ADMIN_IDS = [] } = ctx;

    // 1) Валидация токена на handshake
    io.use(async (socket, next) => {
        socket.data.auth = false;
        socket.data.charId = null;
        const token = socket.handshake && socket.handshake.auth && socket.handshake.auth.token;
        if (!token || !supabase) return next();
        try {
            const { data, error } = await supabase
                .from('accounts')
                .select('id, session_token_hash, session_expires')
                .eq('session_token_hash', hashToken(token))
                .single();
            if (error || !data) return next();
            if (new Date(data.session_expires) < new Date()) {
                await supabase.from('accounts')
                    .update({ session_token_hash: null, session_expires: null })
                    .eq('id', data.id);
                return next();
            }
            socket.data.charId = data.id;
            socket.data.auth = true;
        } catch (e) { /* пропускаем, auth остаётся false */ }
        next();
    });

    // 2) Запрет «старых» эвентов подмены charId
    const FORBIDDEN = new Set(['set_char_id', 'reconnect_player', 'load_player']);
    io.use((socket, next) => {
        socket.use((packet, nextEv) => {
            const name = packet && packet[0];
            if (FORBIDDEN.has(name)) return nextEv(new Error('forbidden'));
            nextEv();
        });
        next();
    });

    // 3) На коннекте: если с этим charId уже есть активный сокет — кикаем его
    io.on('connection', (socket) => {
        if (socket.data.auth && socket.data.charId) {
            const myId = socket.data.charId;
            for (const s of io.sockets.sockets.values()) {
                if (s.id === socket.id) continue;
                if (s.data && s.data.auth && s.data.charId === myId && s.connected) {
                    s.emit('toast', '⚠️ Вход с другого устройства. Сессия закрыта.');
                    s.emit('force_logout');
                    setTimeout(() => { try { s.disconnect(true); } catch (e) {} }, 500);
                }
            }
        }

        // Регистрация
        socket.on('intent:auth_register', async (data) => {
            if (!supabase) return socket.emit('auth_error', 'База данных недоступна.');
            data = data || {};
            const username = String(data.username || '').trim();
            const password = String(data.password || '');
            if (username.length < 3) return socket.emit('auth_error', 'Логин должен быть от 3 символов.');
            if (password.length < 4) return socket.emit('auth_error', 'Пароль должен быть от 4 символов.');

            const ip = socket.handshake.address || '?';
            if (!allowAuth('reg:' + ip)) return socket.emit('auth_error', 'Слишком много попыток. Попробуйте позже.');

            try {
                const { data: existing } = await supabase.from('accounts')
                    .select('id').eq('username', username).single();
                if (existing) return socket.emit('auth_error', 'Этот логин уже занят!');

                const charId = 'ID_' + Date.now() + '_' + crypto.randomInt(1000, 9999);
                const passHash = hashPassword(password);
                const token = genToken();
                const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();

                const { error } = await supabase.from('accounts').insert([{
                    id: charId, username,
                    password_hash: passHash,
                    session_token_hash: hashToken(token),
                    session_expires: expires
                }]);
                if (error) throw error;

                socket.data.charId = charId;
                socket.data.auth = true;
                socket.emit('auth_success', { charId, token, isNew: true });
                socket.emit('admin_status', ADMIN_IDS.includes(charId));
            } catch (e) {
                console.error('❌ Ошибка регистрации:', e);
                socket.emit('auth_error', 'Ошибка сервера при регистрации.');
            }
        });

        // Логин
        socket.on('intent:auth_login', async (data) => {
            if (!supabase) return socket.emit('auth_error', 'База данных недоступна.');
            data = data || {};
            const username = String(data.username || '').trim();
            const password = String(data.password || '');

            const ip = socket.handshake.address || '?';
            if (!allowAuth('login:' + ip + ':' + username)) {
                return socket.emit('auth_error', 'Слишком много попыток. Подождите.');
            }

            try {
                const { data: user, error } = await supabase.from('accounts')
                    .select('*').eq('username', username).single();
                if (error || !user) return socket.emit('auth_error', 'Неверный логин или пароль.');
                if (!verifyPassword(user.password_hash, password)) {
                    return socket.emit('auth_error', 'Неверный логин или пароль.');
                }

                // миграция старых sha256 → scrypt
                if (!String(user.password_hash).startsWith('scrypt$')) {
                    const newHash = hashPassword(password);
                    await supabase.from('accounts').update({ password_hash: newHash }).eq('id', user.id);
                }

                // новая сессия (перезаписывает старую → «одна сессия на аккаунт»)
                const token = genToken();
                const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
                await supabase.from('accounts').update({
                    session_token_hash: hashToken(token),
                    session_expires: expires
                }).eq('id', user.id);

                // кикаем все другие сокеты с этим charId
                for (const s of io.sockets.sockets.values()) {
                    if (s.id === socket.id) continue;
                    if (s.data && s.data.charId === user.id) {
                        s.emit('toast', '⚠️ Вход с другого устройства. Сессия закрыта.');
                        s.emit('force_logout');
                        setTimeout(() => { try { s.disconnect(true); } catch (e) {} }, 500);
                    }
                }

                socket.data.charId = user.id;
                socket.data.auth = true;
                socket.emit('auth_success', { charId: user.id, token, isNew: false });
                socket.emit('admin_status', ADMIN_IDS.includes(user.id));
            } catch (e) {
                console.error('❌ Ошибка входа:', e);
                socket.emit('auth_error', 'Ошибка сервера при входе.');
            }
        });

        // Логаут — очищает сессию и в БД
        socket.on('intent:auth_logout', async () => {
            const charId = socket.data.charId;
            if (charId && supabase) {
                try {
                    await supabase.from('accounts').update({
                        session_token_hash: null, session_expires: null
                    }).eq('id', charId);
                } catch (e) {}
            }
            socket.data.auth = false;
            socket.data.charId = null;
            socket.emit('logout_success');
        });
    });
}

module.exports = initSecurity;
module.exports.hashPassword = hashPassword;
module.exports.verifyPassword = verifyPassword;
module.exports.hashToken = hashToken;
module.exports.genToken = genToken;
'use strict';

const { calcStats, CLASSES, RACES } = require('./gameData.js');

module.exports = function initPvp(io, ctx) {
    const { players, savePlayer, supabase } = ctx;
    const loadPlayer = ctx.loadPlayer || (async (id) => players[id]);
    const ADMIN_IDS = ctx.ADMIN_IDS || [];

    const CFG = {
        START_RATING: 1000,
        K_PLACEMENT: 48,
        K_NORMAL: 32,
        PLACEMENT_GAMES: 10,
        ARENA_MIN_LVL: 2,
        BF_MIN_LVL: 2,
        DUEL_MAX_MS: 120000,
        DUEL_DISCONNECT_GRACE: 20000,
        PVP_DMG_MULT: 1,
        BF_DMG_MULT: 2.2,
        ATTACK_INTERVAL: 700,
        GCD: 600,
        FATIGUE_MS: 4000,
        QUEUE_RANGE_START: 150,
        QUEUE_RANGE_STEP: 75,
        QUEUE_STEP_MS: 10000,
        QUEUE_RANGE_MAX: 800,
        QUEUE_TIMEOUT: 120000,
        QUEUE_BOT_AFTER: 15000,
        SAME_OPP_WINDOW: 60 * 60 * 1000,
        SAME_OPP_MAX: 3,
        DAILY_REWARDED_FIGHTS: 20,
        FIRST_WIN_COINS: 20,
        PRACTICE_DAILY_REWARDS: 5,
        BF_RESPAWN_MS: 12000,
        BF_PROTECT_MS: 5000,
        BF_REGEN_DELAY: 6000,
        BF_STATE_MS: 1000,
        BF_FEED_MAX: 14,
        BF_KILL_POINTS: 10,
        BF_ASSIST_POINTS: 4,
        BF_FARM_WINDOW: 10 * 60 * 1000,
        BF_DAILY_COIN_CAP: 60,
        BF_MIN_HONOR_REWARD: 30,
        SEASON_SOFT_RESET: 0.5,
    };

    const LEAGUES = [
        { id: 'bronze', name: 'Бронза', icon: '🥉', min: 0, title: 'Новобранец' },
        { id: 'silver', name: 'Серебро', icon: '🥈', min: 1100, title: 'Боец' },
        { id: 'gold', name: 'Золото', icon: '🥇', min: 1300, title: 'Гладиатор' },
        { id: 'platinum', name: 'Платина', icon: '💠', min: 1500, title: 'Чемпион' },
        { id: 'diamond', name: 'Алмаз', icon: '💎', min: 1700, title: 'Мастер арены' },
        { id: 'legend', name: 'Легенда', icon: '👑', min: 1900, title: 'Легенда арены' }
    ];

    const SHOP = [
        { id: 'pot_hp5', name: 'Зелья HP ×5', icon: '🧪', cost: 25, kind: 'potion', potion: 'hp', qty: 5 },
        { id: 'pot_mp5', name: 'Зелья MP ×5', icon: '🔷', cost: 25, kind: 'potion', potion: 'mp', qty: 5 },
        { id: 'chest_silver', name: 'Серебряная шкатулка', icon: '📦', cost: 120, kind: 'chest', tier: 1, img: 'chest_silver.png' },
        { id: 'chest_gold', name: 'Золотая шкатулка', icon: '🏆', cost: 300, kind: 'chest', tier: 2, img: 'chest_gold.png' },
        { id: 'title_gladiator', name: 'Титул «Гладиатор»', icon: '🎖️', cost: 200, kind: 'title', title: 'Гладиатор' },
        { id: 'title_conqueror', name: 'Титул «Покоритель арены»', icon: '🎖️', cost: 500, kind: 'title', title: 'Покоритель арены' },
        { id: 'title_scourge', name: 'Титул «Бич рас»', icon: '🎖️', cost: 800, kind: 'title', title: 'Бич рас' },
        { id: 'gem_diamond_hp', name: 'Алмаз ХП', icon: '💎', img: 'diamond_hp.png', cost: 150, kind: 'gem', hp: 300, atk: 0, def: 0, gemType: 'diamond_hp', desc: 'Используется для вставки в экипировку. Даёт +300 здоровья.' },
        { id: 'gem_diamond_atk', name: 'Алмаз атаки', icon: '💎', img: 'diamond_atk.png', cost: 150, kind: 'gem', hp: 0, atk: 30, def: 0, gemType: 'diamond_atk', desc: 'Используется для вставки в экипировку. Даёт +30 атаки.' },
        { id: 'gem_diamond_def', name: 'Алмаз защиты', icon: '💎', img: 'diamond_def.png', cost: 150, kind: 'gem', hp: 0, atk: 0, def: 30, gemType: 'diamond_def', desc: 'Используется для вставки в экипировку. Даёт +30 защиты.' },
        { id: 'gem_ruby_hp', name: 'Рубин ХП', icon: '♦️', img: 'ruby_hp.png', cost: 400, kind: 'gem', hp: 500, atk: 0, def: 0, gemType: 'ruby_hp', desc: 'Используется для вставки в экипировку. Даёт +500 здоровья.' },
        { id: 'gem_ruby_atk', name: 'Рубин атаки', icon: '♦️', img: 'ruby_atk.png', cost: 400, kind: 'gem', hp: 0, atk: 50, def: 0, gemType: 'ruby_atk', desc: 'Используется для вставки в экипировку. Даёт +50 атаки.' },
        { id: 'gem_ruby_def', name: 'Рубин защиты', icon: '♦️', img: 'ruby_def.png', cost: 400, kind: 'gem', hp: 0, atk: 0, def: 50, gemType: 'ruby_def', desc: 'Используется для вставки в экипировку. Даёт +50 защиты.' },
        { id: 'gem_sapphire_hp', name: 'Сапфир ХП', icon: '🔷', img: 'sapphire_hp.png', cost: 800, kind: 'gem', hp: 1000, atk: 0, def: 0, gemType: 'sapphire_hp', desc: 'Используется для вставки в экипировку. Даёт +1000 здоровья.' },
        { id: 'gem_sapphire_atk', name: 'Сапфир атаки', icon: '🔷', img: 'sapphire_atk.png', cost: 800, kind: 'gem', hp: 0, atk: 100, def: 0, gemType: 'sapphire_atk', desc: 'Используется для вставки в экипировку. Даёт +100 атаки.' },
        { id: 'gem_sapphire_def', name: 'Сапфир защиты', icon: '🔷', img: 'sapphire_def.png', cost: 800, kind: 'gem', hp: 0, atk: 0, def: 100, gemType: 'sapphire_def', desc: 'Используется для вставки в экипировку. Даёт +100 защиты.' }
    ];

    const BUFF_VALUES = [0, 30, 40, 50, 70, 100, 130, 170, 220, 270, 350];
    const RACE_KEYS = Object.keys(RACES);

    const now = () => Date.now();
    const dayKey = (t) => new Date(t || now()).toISOString().slice(0, 10);
    const nextMidnightUTC = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); };

    function isoWeekId(ts) {
        const date = new Date(ts || now());
        const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
        const dayNum = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
        return d.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
    }
    function seasonEndsAt() {
        const t = new Date();
        const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
        const dayNum = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + (8 - dayNum));
        return d.getTime();
    }
    const seasonNow = () => isoWeekId();

    function leagueOf(r) { let l = LEAGUES[0]; for (const x of LEAGUES) if (r >= x.min) l = x; return l; }
    function nextLeagueOf(r) { return LEAGUES.find(x => x.min > r) || null; }

    function freshPvp() {
        return {
            rating: CFG.START_RATING, bestRating: CFG.START_RATING,
            games: 0, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0,
            sGames: 0, sWins: 0, sLosses: 0,
            coins: 0, honor: 0, totalHonor: 0, warKills: 0, warDeaths: 0,
            seasonId: seasonNow(), title: null, titles: [],
            daily: { date: '', rated: 0, firstWin: false, practice: 0, bfCoins: 0 },
            recent: {}
        };
    }
    function softReset(pv) {
        pv.rating = Math.max(0, Math.round(CFG.START_RATING + (pv.rating - CFG.START_RATING) * CFG.SEASON_SOFT_RESET));
        pv.honor = 0; pv.streak = 0; pv.sGames = 0; pv.sWins = 0; pv.sLosses = 0;
        pv.seasonId = seasonNow(); pv.recent = {};
    }
    function pvpOf(p) {
        if (!p.pvp) p.pvp = freshPvp();
        const pv = p.pvp;
        if (!Array.isArray(pv.titles)) pv.titles = [];
        if (!pv.recent) pv.recent = {};
        if (pv.seasonId !== seasonNow()) softReset(pv);
        const today = dayKey();
        if (!pv.daily || pv.daily.date !== today) pv.daily = { date: today, rated: 0, firstWin: false, practice: 0, bfCoins: 0 };
        return pv;
    }

    const ladder = new Map();
    function ladderTouch(p) {
        const pv = p.pvp; if (!pv) return;
        const lg = leagueOf(pv.rating);
        ladder.set(p.charId, {
            id: p.charId, name: p.name, race: p.race, cls: p.cls, lvl: p.lvl,
            rating: pv.rating, sGames: pv.sGames || 0, sWins: pv.sWins || 0, sLosses: pv.sLosses || 0,
            honor: pv.honor || 0, seasonId: pv.seasonId, league: lg.id, leagueIcon: lg.icon,
            title: pv.title || lg.title
        });
    }

    // ⚡ ИСПРАВЛЕНО: без JSONB-стрелок и .not() — берём char_id + data и разбираем в JS
    async function loadLadderFromDB() {
        if (!supabase) return;
        try {
            const { data, error } = await supabase.from('players')
                .select('char_id, data')
                .limit(5000);
            if (error) { console.error('⚔️ PvP: не удалось загрузить рейтинг:', error.message); return; }
            (data || []).forEach(r => {
                const d = (typeof r.data === 'string') ? JSON.parse(r.data) : (r.data || {});
                const pv = d.pvp;
                if (!pv) return;
                const lg = leagueOf(pv.rating || CFG.START_RATING);
                if (ladder.has(r.char_id)) return;
                ladder.set(r.char_id, {
                    id: r.char_id,
                    name: d.name || '???',
                    race: d.race,
                    cls: d.cls,
                    lvl: Number(d.lvl) || 1,
                    rating: pv.rating || CFG.START_RATING,
                    sGames: pv.sGames || 0, sWins: pv.sWins || 0, sLosses: pv.sLosses || 0,
                    honor: pv.honor || 0, seasonId: pv.seasonId,
                    league: lg.id, leagueIcon: lg.icon,
                    title: pv.title || lg.title
                });
            });
        } catch (e) { console.error('⚔️ PvP: ошибка загрузки рейтинга:', e.message); }
    }

    const dirty = new Set();
    function markDirty(p) { if (p && p.charId) dirty.add(p.charId); }
    async function flushDirty() {
        const ids = [...dirty]; dirty.clear();
        for (const id of ids) { const p = players[id]; if (p) { try { await savePlayer(p); } catch (e) {} } }
    }

    const byChar = new Map();
    function socketOf(id) {
        const s = byChar.get(id);
        if (s && s.connected && s.data.charId === id) return s;
        for (const x of io.sockets.sockets.values()) { if (x.data.charId === id) { byChar.set(id, x); return x; } }
        return null;
    }
    function emitTo(id, ev, data) { const s = socketOf(id); if (s) s.emit(ev, data); }
    function toast(id, text) { emitTo(id, 'toast', text); }

    function kindOf(sk) {
        if (sk.type === 'buff') return 'buff';
        if (sk.type === 'dot') return 'dot';
        if (sk.type === 'massheal' || sk.heal) return 'heal';
        if (sk.type === 'aoe' || sk.aoe) return 'aoe';
        return 'damage';
    }
    function cdMsOf(sk, kind) {
        if (kind === 'buff') return Math.max((sk.cd || 15) * 1000, 30000);
        if (kind === 'heal') return Math.max((sk.cd || 6) * 1000, 6000);
        return (sk.cd || 5) * 1000;
    }

    function makeCombatant(p, opts) {
        opts = opts || {};
        const st = calcStats(p);
        const cls = CLASSES[p.cls];
        const skills = (cls ? cls.skills : []).map(sk => {
            const lv = (p.skillLv && p.skillLv[sk.id]) || 0;
            const kind = kindOf(sk);
            return {
                id: sk.id, name: sk.name, icon: sk.icon, kind, cost: sk.cost || 0,
                mult: sk.mult || 1, hits: sk.hits || 1, heal: sk.heal || 0, buff: sk.buff || null,
                val: sk.val || 0, duration: sk.duration || 3, cdMs: cdMsOf(sk, kind), lv,
                locked: lv < 1 || (sk.reqLvl && p.lvl < sk.reqLvl)
            };
        });
        const hpScale = opts.hpScale || 1, atkScale = opts.atkScale || 1;
        const maxHp = Math.max(50, Math.floor(st.hpMax * hpScale));
        return {
            id: opts.id || p.charId, name: opts.name || p.name, race: opts.race || p.race, cls: p.cls, lvl: p.lvl,
            maxHp, hp: maxHp, maxMp: st.mpMax, mp: st.mpMax,
            atk: Math.max(1, Math.floor(st.atk * atkScale)), def: st.def, crit: st.crit,
            skills, cds: {}, gcdUntil: 0, lastAttack: 0, lastHitAt: 0,
            buffs: { atk: 0, atkUntil: 0, def: 0, defUntil: 0, hp: 0, hpUntil: 0 },
            dots: [], isBot: !!opts.isBot
        };
    }

    function effAtk(c, t) { return c.atk + (c.buffs.atkUntil > t ? c.buffs.atk : 0); }
    function effDef(c, t) { return c.def + (c.buffs.defUntil > t ? c.buffs.def : 0); }

    function rollDamage(att, def, mult, hits, scale) {
        const t = now();
        const atk = effAtk(att, t), df = effDef(def, t);
        let total = 0, crit = false;
        for (let i = 0; i < hits; i++) {
            let d = Math.max(1, Math.round(atk * mult * (0.85 + Math.random() * 0.3) - df * 0.5));
            if (Math.random() < att.crit) { d = Math.floor(d * 1.7); crit = true; }
            total += d;
        }
        return { dmg: Math.max(1, Math.round(total * scale)), crit };
    }

    function executeAction(actor, targets, action, skillId, dmgMult) {
        const t = now();
        if (actor.hp <= 0) return { ok: false, err: 'Вы повержены' };
        if (t < actor.gcdUntil) return { ok: false, err: null };
        const out = { ok: true, hits: [], self: null, skill: null };

        if (action === 'attack') {
            const tgt = targets[0];
            if (!tgt) return { ok: false, err: 'Нет цели' };
            if (t - actor.lastAttack < CFG.ATTACK_INTERVAL) return { ok: false, err: null };
            const elapsed = t - actor.lastAttack;
            const fatigue = elapsed >= CFG.FATIGUE_MS ? 1 : Math.max(0.2, elapsed / CFG.FATIGUE_MS);
            actor.lastAttack = t; actor.gcdUntil = t + CFG.GCD;
            const r = rollDamage(actor, tgt, 1, 1, fatigue * dmgMult);
            out.hits.push({ target: tgt, dmg: r.dmg, crit: r.crit });
            return out;
        }

        const sk = actor.skills.find(s => s.id === skillId);
        if (!sk) return { ok: false, err: 'Умение не найдено' };
        if (sk.locked) return { ok: false, err: 'Умение не открыто' };
        if ((actor.cds[sk.id] || 0) > t) return { ok: false, err: 'Перезарядка' };
        if (actor.mp < sk.cost) return { ok: false, err: 'Не хватает маны' };
        const needTarget = (sk.kind === 'damage' || sk.kind === 'dot' || sk.kind === 'aoe');
        if (needTarget && !targets[0]) return { ok: false, err: 'Нет цели' };

        actor.mp -= sk.cost;
        actor.cds[sk.id] = t + sk.cdMs;
        actor.gcdUntil = t + CFG.GCD;
        out.skill = sk;
        const lvl = Math.max(1, sk.lv);

        if (sk.kind === 'damage') {
            const mult = sk.mult * (1 + 0.15 * (lvl - 1));
            const r = rollDamage(actor, targets[0], mult, sk.hits, dmgMult);
            out.hits.push({ target: targets[0], dmg: r.dmg, crit: r.crit });
        } else if (sk.kind === 'aoe') {
            const mult = sk.mult * (1 + 0.15 * (lvl - 1));
            const list = targets.slice(0, 3);
            list.forEach((tg) => {
                const r = rollDamage(actor, tg, mult, sk.hits, dmgMult * (list.length > 1 ? 0.7 : 1));
                out.hits.push({ target: tg, dmg: r.dmg, crit: r.crit });
            });
        } else if (sk.kind === 'dot') {
            const tg = targets[0];
            const mult = sk.mult * (1 + 0.15 * (lvl - 1));
            const per = rollDamage(actor, tg, mult * 0.5, 1, dmgMult).dmg;
            tg.dots.push({ fromId: actor.id, name: sk.name, dmg: per, ticksLeft: sk.duration * 2, nextAt: t + 2000 });
            out.self = { kind: 'dot', target: tg, amount: per };
        } else if (sk.kind === 'heal') {
            const pct = (sk.heal || 0.3) * (1 + 0.2 * (lvl - 1));
            const amount = Math.max(1, Math.floor(actor.maxHp * pct));
            const before = actor.hp;
            actor.hp = Math.min(actor.maxHp, actor.hp + amount);
            out.self = { kind: 'heal', amount: actor.hp - before };
        } else if (sk.kind === 'buff') {
            const dur = (10 + lvl * 5) * 1000;
            if (sk.buff === 'hp') {
                const val = Math.round((sk.val || 200) * (1 + 0.2 * (lvl - 1)));
                if (actor.buffs.hpUntil > t) { actor.maxHp -= actor.buffs.hp; }
                actor.buffs.hp = val; actor.buffs.hpUntil = t + dur;
                actor.maxHp += val; actor.hp = Math.min(actor.maxHp, actor.hp + val);
                out.self = { kind: 'buff', buff: 'hp', amount: val };
            } else {
                const val = BUFF_VALUES[lvl] || sk.val || 30;
                actor.buffs[sk.buff] = val; actor.buffs[sk.buff + 'Until'] = t + dur;
                out.self = { kind: 'buff', buff: sk.buff, amount: val };
            }
        }
        return out;
    }

    function tickCombatant(c, regenHpPct) {
        const t = now(); const dotHits = [];
        c.dots = c.dots.filter(d => {
            if (d.ticksLeft <= 0) return false;
            if (t >= d.nextAt) {
                d.nextAt += 2000; d.ticksLeft--;
                if (c.hp > 0) { c.hp = Math.max(0, c.hp - d.dmg); c.lastHitAt = t; dotHits.push({ dmg: d.dmg, fromId: d.fromId, name: d.name }); }
            }
            return d.ticksLeft > 0;
        });
        if (c.buffs.hpUntil && c.buffs.hpUntil <= t) {
            c.maxHp = Math.max(50, c.maxHp - c.buffs.hp); c.hp = Math.min(c.hp, c.maxHp);
            c.buffs.hp = 0; c.buffs.hpUntil = 0;
        }
        if (c.hp > 0) {
            c.mp = Math.min(c.maxMp, c.mp + Math.max(1, Math.round(c.maxMp * 0.025)));
            if (regenHpPct && t - c.lastHitAt > CFG.BF_REGEN_DELAY) c.hp = Math.min(c.maxHp, c.hp + Math.max(1, Math.round(c.maxHp * regenHpPct)));
        }
        return dotHits;
    }

    function pubCombatant(c, isSelf) {
        const t = now();
        const o = {
            id: c.id, name: c.name, race: c.race, cls: c.cls, lvl: c.lvl,
            hp: Math.max(0, Math.round(c.hp)), maxHp: c.maxHp,
            buffs: { atk: c.buffs.atkUntil > t, def: c.buffs.defUntil > t, hp: c.buffs.hpUntil > t },
            dots: c.dots.length
        };
        if (isSelf) {
            o.mp = Math.round(c.mp); o.maxMp = c.maxMp;
            o.cds = {};
            c.skills.forEach(s => { const left = (c.cds[s.id] || 0) - t; if (left > 0) o.cds[s.id] = left; });
            o.gcd = Math.max(0, c.gcdUntil - t);
            o.skills = c.skills.map(s => ({ id: s.id, name: s.name, icon: s.icon, cost: s.cost, kind: s.kind, locked: !!s.locked, cdMs: s.cdMs }));
        }
        return o;
    }

    const queue = [];
    const activeDuels = new Map();
    const playerDuel = new Map();
    let duelSeq = 1;

    const inBf = (id) => bf.players.has(id);
    const inQueue = (id) => queue.some(q => q.id === id);
    function removeFromQueue(id) { const i = queue.findIndex(q => q.id === id); if (i !== -1) queue.splice(i, 1); }

    function queueState(id) {
        const q = queue.find(x => x.id === id);
        return q ? { inQueue: true, since: q.joinedAt, size: queue.length, range: rangeFor(q) } : { inQueue: false };
    }
    function rangeFor(q) {
        const steps = Math.floor((now() - q.joinedAt) / CFG.QUEUE_STEP_MS);
        return Math.min(CFG.QUEUE_RANGE_MAX, CFG.QUEUE_RANGE_START + steps * CFG.QUEUE_RANGE_STEP);
    }

    function matchmake() {
        const t = now();
        for (let i = queue.length - 1; i >= 0; i--) {
            if (t - queue[i].joinedAt > CFG.QUEUE_TIMEOUT) {
                const id = queue[i].id; queue.splice(i, 1);
                emitTo(id, 'pvp:queue_state', { inQueue: false, timeout: true });
            }
        }
        const used = new Set();
        const sorted = queue.slice().sort((a, b) => a.joinedAt - b.joinedAt);
        for (const A of sorted) {
            if (used.has(A.id)) continue;
            const pA = players[A.id]; if (!pA) continue;
            const rA = pvpOf(pA).rating;
            let best = null, bestDiff = Infinity;
            for (const B of sorted) {
                if (B.id === A.id || used.has(B.id)) continue;
                const pB = players[B.id]; if (!pB) continue;
                const diff = Math.abs(rA - pvpOf(pB).rating);
                if (diff <= Math.max(rangeFor(A), rangeFor(B)) && diff < bestDiff) { best = B; bestDiff = diff; }
            }
            if (best) {
                used.add(A.id); used.add(best.id);
                removeFromQueue(A.id); removeFromQueue(best.id);
                startDuel(players[A.id], players[best.id], 'ranked');
            }
        }
        for (let i = queue.length - 1; i >= 0; i--) {
            const q = queue[i];
            if (t - q.joinedAt < CFG.QUEUE_BOT_AFTER) continue;
            const p = players[q.id];
            queue.splice(i, 1);
            emitTo(q.id, 'pvp:queue_state', { inQueue: false });
            if (p) {
                toast(q.id, '🤖 Соперник не найден — начинается рейтинговый бой с ботом');
                startDuel(p, null, 'ranked');
            }
        }
    }

    function botFor(p) {
        const names = ['Страж арены', 'Тренировочный воин', 'Теневой двойник', 'Железный гладиатор'];
        const races = Object.keys(RACES).filter(r => r !== p.race);
        const botRace = races.length ? races[Math.floor(Math.random() * races.length)] : p.race;
        const c = makeCombatant(p, {
            id: 'bot_' + duelSeq + '_' + Math.floor(Math.random() * 1000),
            name: names[Math.floor(Math.random() * names.length)],
            race: botRace, hpScale: 0.9, atkScale: 0.85, isBot: true
        });
        c.botRating = pvpOf(p).rating;
        c.botNextAct = now() + 2500;
        return c;
    }

    function startDuel(pA, pB, mode) {
        const a = makeCombatant(pA);
        const b = pB ? makeCombatant(pB) : botFor(pA);
        const id = 'D' + (duelSeq++);
        const t = now();
        const duel = { id, mode, startedAt: t, endsAt: t + CFG.DUEL_MAX_MS, f: { [a.id]: a, [b.id]: b }, aId: a.id, bId: b.id, log: [], over: false, offlineSince: {}, timer: null };
        activeDuels.set(id, duel);
        playerDuel.set(a.id, id); if (!b.isBot) playerDuel.set(b.id, id);
        [a, b].forEach(c => {
            if (c.isBot) return;
            const opp = c === a ? b : a;
            const oppP = players[opp.id];
            emitTo(c.id, 'pvp:queue_state', { inQueue: false });
            emitTo(c.id, 'pvp:duel_start', {
                id, mode, endsAt: duel.endsAt,
                opp: { name: opp.name, race: opp.race, cls: opp.cls, lvl: opp.lvl, rating: oppP ? pvpOf(oppP).rating : (opp.botRating || null), isBot: !!opp.isBot }
            });
        });
        duel.timer = setInterval(() => tickDuel(duel), 1000);
        broadcastDuel(duel);
        return duel;
    }

    function logDuel(duel, e) { e.t = now(); duel.log.push(e); if (duel.log.length > 40) duel.log.shift(); }

    function viewDuel(duel, id) {
        const me = duel.f[id]; const oppId = id === duel.aId ? duel.bId : duel.aId; const opp = duel.f[oppId];
        return { id: duel.id, mode: duel.mode, now: now(), endsAt: duel.endsAt, you: pubCombatant(me, true), opp: pubCombatant(opp, false), log: duel.log.slice(-14) };
    }
    function broadcastDuel(duel) {
        [duel.aId, duel.bId].forEach(id => { const c = duel.f[id]; if (c && !c.isBot) emitTo(id, 'pvp:duel_state', viewDuel(duel, id)); });
    }

    function duelAction(id, data) {
        const dId = playerDuel.get(id); const duel = dId && activeDuels.get(dId);
        if (!duel || duel.over) return;
        const me = duel.f[id]; const oppId = id === duel.aId ? duel.bId : duel.aId; const opp = duel.f[oppId];
        const type = data && data.type;
        if (type === 'forfeit') return finishDuel(duel, oppId, 'forfeit');
        if (type !== 'attack' && type !== 'skill') return;
        const res = executeAction(me, [opp], type, data.skillId, CFG.PVP_DMG_MULT);
        if (!res.ok) { if (res.err) toast(id, '⚔️ ' + res.err); return; }
        applyDuelResult(duel, me, opp, res);
    }

    function applyDuelResult(duel, me, opp, res) {
        res.hits.forEach(h => {
            h.target.hp = Math.max(0, h.target.hp - h.dmg); h.target.lastHitAt = now();
            logDuel(duel, { kind: res.skill ? 'skill' : 'hit', who: me.id, whoName: me.name, tgt: h.target.id, tgtName: h.target.name, dmg: h.dmg, crit: h.crit, skill: res.skill ? res.skill.name : null, icon: res.skill ? res.skill.icon : null });
        });
        if (res.self) {
            if (res.self.kind === 'heal') logDuel(duel, { kind: 'heal', who: me.id, whoName: me.name, amount: res.self.amount, skill: res.skill.name, icon: res.skill.icon });
            if (res.self.kind === 'buff') logDuel(duel, { kind: 'buff', who: me.id, whoName: me.name, buff: res.self.buff, amount: res.self.amount, skill: res.skill.name, icon: res.skill.icon });
            if (res.self.kind === 'dot') logDuel(duel, { kind: 'dotstart', who: me.id, whoName: me.name, tgtName: res.self.target.name, skill: res.skill.name, icon: res.skill.icon });
        }
        if (opp.hp <= 0) return finishDuel(duel, me.id, 'ko');
        if (me.hp <= 0) return finishDuel(duel, opp.id, 'ko');
        broadcastDuel(duel);
    }

    function botAct(duel, bot, foe) {
        const t = now();
        if (t < bot.botNextAct) return;
        bot.botNextAct = t + 2200 + Math.random() * 1800;
        const ready = (s) => !s.locked && (bot.cds[s.id] || 0) <= t && bot.mp >= s.cost;
        const heal = bot.skills.find(s => s.kind === 'heal' && ready(s));
        const buff = bot.skills.find(s => s.kind === 'buff' && ready(s) && !(s.buff === 'hp' ? bot.buffs.hpUntil > t : bot.buffs[s.buff + 'Until'] > t));
        const dmgSk = bot.skills.filter(s => (s.kind === 'damage' || s.kind === 'aoe' || s.kind === 'dot') && ready(s));
        let res;
        if (heal && bot.hp < bot.maxHp * 0.4) res = executeAction(bot, [foe], 'skill', heal.id, CFG.PVP_DMG_MULT);
        else if (buff && Math.random() < 0.6) res = executeAction(bot, [foe], 'skill', buff.id, CFG.PVP_DMG_MULT);
        else if (dmgSk.length && Math.random() < 0.55) res = executeAction(bot, [foe], 'skill', dmgSk[Math.floor(Math.random() * dmgSk.length)].id, CFG.PVP_DMG_MULT);
        else { bot.lastAttack = t - CFG.FATIGUE_MS; res = executeAction(bot, [foe], 'attack', null, CFG.PVP_DMG_MULT); }
        if (res && res.ok) applyDuelResult(duel, bot, foe, res);
    }

    function tickDuel(duel) {
        if (duel.over) return;
        const t = now();
        for (const id of [duel.aId, duel.bId]) {
            const c = duel.f[id];
            const dotHits = tickCombatant(c, 0);
            dotHits.forEach(h => { const src = duel.f[h.fromId]; logDuel(duel, { kind: 'dot', who: h.fromId, whoName: src ? src.name : '', tgt: id, tgtName: c.name, dmg: h.dmg, skill: h.name }); });
            if (c.hp <= 0) { const other = id === duel.aId ? duel.bId : duel.aId; return finishDuel(duel, other, 'ko'); }
            if (!c.isBot) {
                if (!socketOf(id)) {
                    if (!duel.offlineSince[id]) duel.offlineSince[id] = t;
                    if (t - duel.offlineSince[id] > CFG.DUEL_DISCONNECT_GRACE) { const other = id === duel.aId ? duel.bId : duel.aId; return finishDuel(duel, other, 'disconnect'); }
                } else duel.offlineSince[id] = 0;
            }
        }
        const A = duel.f[duel.aId], B = duel.f[duel.bId];
        if (A.isBot) botAct(duel, A, B); if (duel.over) return;
        if (B.isBot) botAct(duel, B, A); if (duel.over) return;
        if (t >= duel.endsAt) {
            const pa = A.hp / A.maxHp, pb = B.hp / B.maxHp;
            if (Math.abs(pa - pb) < 0.02) return finishDuel(duel, null, 'time');
            return finishDuel(duel, pa > pb ? A.id : B.id, 'time');
        }
        broadcastDuel(duel);
    }

    function eloDelta(ra, rb, score, k) {
        const exp = 1 / (1 + Math.pow(10, (rb - ra) / 400));
        return Math.round(k * (score - exp));
    }
    function sameOppLimited(pv, oppId) {
        const t = now();
        const arr = (pv.recent[oppId] || []).filter(x => t - x < CFG.SAME_OPP_WINDOW);
        pv.recent[oppId] = arr;
        return arr.length >= CFG.SAME_OPP_MAX;
    }
    function rememberOpp(pv, oppId) {
        const t = now();
        (pv.recent[oppId] = (pv.recent[oppId] || [])).push(t);
        const keys = Object.keys(pv.recent);
        if (keys.length > 30) keys.forEach(k => { pv.recent[k] = (pv.recent[k] || []).filter(x => t - x < CFG.SAME_OPP_WINDOW); if (!pv.recent[k].length) delete pv.recent[k]; });
    }

    function giveSilver(p, n) { if (!n) return; p.silver = (p.silver || 0) + n; p.totalGold = (p.totalGold || 0) + n; }

    async function finishDuel(duel, winnerId, reason) {
        if (duel.over) return;
        duel.over = true; clearInterval(duel.timer);
        activeDuels.delete(duel.id);
        const A = duel.f[duel.aId], B = duel.f[duel.bId];
        playerDuel.delete(A.id); playerDuel.delete(B.id);

        const out = {};
        const real = [A, B].filter(c => !c.isBot);

        if (duel.mode === 'ranked') {
            const pA = A.isBot ? null : players[A.id];
            const pB = B.isBot ? null : players[B.id];
            if (pA && pB) {
                const pvA = pvpOf(pA), pvB = pvpOf(pB);
                const scoreA = winnerId === A.id ? 1 : winnerId === B.id ? 0 : 0.5;
                const limited = sameOppLimited(pvA, B.id) || sameOppLimited(pvB, A.id);
                const kA = pvA.games < CFG.PLACEMENT_GAMES ? CFG.K_PLACEMENT : CFG.K_NORMAL;
                const kB = pvB.games < CFG.PLACEMENT_GAMES ? CFG.K_PLACEMENT : CFG.K_NORMAL;
                let dA = eloDelta(pvA.rating, pvB.rating, scoreA, kA);
                let dB = eloDelta(pvB.rating, pvA.rating, 1 - scoreA, kB);
                if (scoreA === 1) { dA = Math.max(1, dA); dB = Math.min(-1, dB); }
                if (scoreA === 0) { dB = Math.max(1, dB); dA = Math.min(-1, dA); }
                if (scoreA === 1 && pvA.streak >= 2) dA += Math.min(10, pvA.streak * 2);
                if (scoreA === 0 && pvB.streak >= 2) dB += Math.min(10, pvB.streak * 2);
                if (limited) { dA = 0; dB = 0; }
                out[A.id] = settleRated(pA, pvA, B, pB, pvB, scoreA, dA, limited, reason);
                out[B.id] = settleRated(pB, pvB, A, pA, pvA, 1 - scoreA, dB, limited, reason);
                rememberOpp(pvA, B.id); rememberOpp(pvB, A.id);
                ladderTouch(pA); ladderTouch(pB);
            } else if (pA && B.isBot) {
                const pvA = pvpOf(pA);
                const scoreA = winnerId === A.id ? 1 : winnerId === B.id ? 0 : 0.5;
                const kA = pvA.games < CFG.PLACEMENT_GAMES ? CFG.K_PLACEMENT : CFG.K_NORMAL;
                const botRating = B.botRating != null ? B.botRating : pvA.rating;
                let dA = eloDelta(pvA.rating, botRating, scoreA, kA);
                if (scoreA === 1) dA = Math.max(1, dA);
                if (scoreA === 0) dA = Math.min(-1, dA);
                if (scoreA === 1 && pvA.streak >= 2) dA += Math.min(10, pvA.streak * 2);
                out[A.id] = settleRated(pA, pvA, B, null, { rating: botRating }, scoreA, dA, false, reason);
                ladderTouch(pA);
            } else if (pB && A.isBot) {
                const pvB = pvpOf(pB);
                const scoreB = winnerId === B.id ? 1 : winnerId === A.id ? 0 : 0.5;
                const kB = pvB.games < CFG.PLACEMENT_GAMES ? CFG.K_PLACEMENT : CFG.K_NORMAL;
                const botRating = A.botRating != null ? A.botRating : pvB.rating;
                let dB = eloDelta(pvB.rating, botRating, scoreB, kB);
                if (scoreB === 1) dB = Math.max(1, dB);
                if (scoreB === 0) dB = Math.min(-1, dB);
                if (scoreB === 1 && pvB.streak >= 2) dB += Math.min(10, pvB.streak * 2);
                out[B.id] = settleRated(pB, pvB, A, null, { rating: botRating }, scoreB, dB, false, reason);
                ladderTouch(pB);
            }
        } else {
            real.forEach(c => {
                const p = players[c.id]; if (!p) return;
                const pv = pvpOf(p);
                const won = winnerId === c.id;
                let silver = 0;
                if (won && pv.daily.practice < CFG.PRACTICE_DAILY_REWARDS) { pv.daily.practice++; silver = 10 + p.lvl; giveSilver(p, silver); }
                const opp = c === A ? B : A;
                out[c.id] = { result: winnerId === null ? 'draw' : won ? 'win' : 'loss', reason, mode: 'practice', delta: 0, rating: pv.rating, rewards: { silver, coins: 0 }, opp: { name: opp.name, race: opp.race, cls: opp.cls, lvl: opp.lvl, isBot: !!opp.isBot } };
            });
        }

        lbCache.arena = null;
        lbCache.honor = null;

        for (const c of real) {
            const p = players[c.id];
            if (p) { try { await savePlayer(p); } catch (e) {} }
            const body = out[c.id] || { result: winnerId === c.id ? 'win' : winnerId === null ? 'draw' : 'loss', reason, mode: duel.mode, delta: 0, rewards: { silver: 0, coins: 0 } };
            emitTo(c.id, 'pvp:duel_end', body);
            emitTo(c.id, 'pvp:profile', profileOf(c.id));
        }
    }

    function settleRated(p, pv, opp, oppP, oppPv, score, delta, limited, reason) {
        const oldRating = pv.rating, oldLeague = leagueOf(oldRating);
        pv.rating = Math.max(0, pv.rating + delta);
        const realDelta = pv.rating - oldRating;
        pv.bestRating = Math.max(pv.bestRating || 0, pv.rating);
        pv.games++; pv.sGames++;
        if (score === 1) { pv.wins++; pv.sWins++; pv.streak++; pv.bestStreak = Math.max(pv.bestStreak, pv.streak); }
        else if (score === 0) { pv.losses++; pv.sLosses++; pv.streak = 0; }
        else pv.draws++;

        pv.daily.rated++;
        let silver = 0, coins = 0, firstWin = false;
        const capped = pv.daily.rated > CFG.DAILY_REWARDED_FIGHTS;
        if (!capped && !limited) {
            if (score === 1) { silver = 30 + p.lvl * 5; coins = 8 + Math.min(pv.streak, 5) * 2; if (!pv.daily.firstWin) { pv.daily.firstWin = true; coins += CFG.FIRST_WIN_COINS; firstWin = true; } }
            else if (score === 0) { silver = 10; coins = 2; }
            else { silver = 15; coins = 4; }
        }
        giveSilver(p, silver); pv.coins += coins;
        const lg = leagueOf(pv.rating);
        return {
            result: score === 1 ? 'win' : score === 0 ? 'loss' : 'draw', reason, mode: 'ranked',
            delta: realDelta, oldRating, rating: pv.rating,
            league: { id: lg.id, name: lg.name, icon: lg.icon }, leagueChanged: lg.id !== oldLeague.id ? (pv.rating > oldRating ? 'up' : 'down') : null,
            streak: pv.streak, rewards: { silver, coins, firstWin }, capped, limited,
            opp: { name: opp.name, race: opp.race, cls: opp.cls, lvl: opp.lvl, rating: oppPv ? oppPv.rating : (opp.botRating || 0), isBot: !!opp.isBot }
        };
    }

    const bf = {
        players: new Map(),
        score: {}, kills: {},
        feed: [], history: [], allTimeWins: {},
        dayStats: new Map(),
        killLog: new Map(),
        day: dayKey(),
        botsSpawned: false
    };
    RACE_KEYS.forEach(r => { bf.score[r] = 0; bf.kills[r] = 0; bf.allTimeWins[r] = 0; });

    function bfCounts() { const c = {}; RACE_KEYS.forEach(r => c[r] = 0); bf.players.forEach(rec => { c[rec.race]++; }); return c; }
    function balanceMult(race) {
        const c = bfCounts(); const total = RACE_KEYS.reduce((s, r) => s + c[r], 0);
        if (total < 4) return 1;
        const m = (total / RACE_KEYS.length) / Math.max(1, c[race]);
        return Math.max(0.7, Math.min(1.5, Math.round(m * 100) / 100));
    }
    function bfFeed(text) { bf.feed.push({ t: now(), text }); if (bf.feed.length > CFG.BF_FEED_MAX) bf.feed.shift(); }
    function dayStat(rec) {
        let s = bf.dayStats.get(rec.id);
        if (!s) { s = { id: rec.id, name: rec.name, race: rec.race, points: 0, kills: 0, honor: 0 }; bf.dayStats.set(rec.id, s); }
        return s;
    }

    function ensureBfBots(templateP) {
        if (!templateP || bf.botsSpawned) return;
        bf.botsSpawned = true;
        const classes = Object.keys(CLASSES);
        const perRace = 2;
        RACE_KEYS.forEach((race, ri) => {
            for (let i = 1; i <= perRace; i++) {
                const id = 'bfbot_' + race + '_' + i;
                if (bf.players.has(id)) continue;
                let botP;
                try { botP = JSON.parse(JSON.stringify(templateP)); } catch (e) { botP = {}; }
                botP.charId = id;
                botP.name = `${RACES[race].icon} ${RACES[race].name} #${i}`;
                botP.race = race;
                botP.cls = (classes.length && classes[(ri + i) % classes.length]) || templateP.cls;
                botP.lvl = Math.max(CFG.BF_MIN_LVL, (templateP.lvl || CFG.BF_MIN_LVL)) + (i === 2 ? 1 : 0);
                botP.equip = {};
                botP.skillLv = {};
                botP.skillCooldowns = {};
                botP.buffs = {};
                delete botP.inv; delete botP.mailbox; delete botP.pvp; delete botP.quests;
                if (!botP.stats) botP.stats = { str: 10, agi: 10, int: 10, vit: 10, luck: 5 };
                const cls = CLASSES[botP.cls];
                if (cls && cls.skills) cls.skills.forEach(sk => { botP.skillLv[sk.id] = 1; });
                let c;
                try { c = makeCombatant(botP); } catch (e) { console.error('bf bot makeCombatant:', e.message); continue; }
                const rec = {
                    id, name: botP.name, race: botP.race, cls: botP.cls, lvl: botP.lvl,
                    c, kills: 0, deaths: 0, assists: 0, points: 0, honorSession: 0,
                    deadUntil: 0, protectedUntil: now() + CFG.BF_PROTECT_MS,
                    dmgFrom: new Map(), joinedAt: now(),
                    isBot: true, botPlayer: botP,
                    botNextAct: now() + 2500 + Math.random() * 3000
                };
                bf.players.set(id, rec);
            }
        });
        bfFeed('🤖 На поле битвы прибыли отряды наёмников!');
    }

    function bfJoin(id) {
        const p = players[id]; if (!p) return;
        if (p.lvl < CFG.BF_MIN_LVL) return toast(id, '🏰 Поле битвы доступно с ' + CFG.BF_MIN_LVL + ' уровня');
        if (playerDuel.has(id)) return toast(id, '⚔️ Сначала завершите дуэль');
        if (inBf(id)) return emitTo(id, 'pvp:bf_joined', { ok: true });
        removeFromQueue(id);
        const c = makeCombatant(p);
        const rec = { id, name: p.name, race: p.race, cls: p.cls, lvl: p.lvl, c, kills: 0, deaths: 0, assists: 0, points: 0, honorSession: 0, deadUntil: 0, protectedUntil: now() + CFG.BF_PROTECT_MS, dmgFrom: new Map(), joinedAt: now() };
        bf.players.set(id, rec);
        const s = socketOf(id); if (s) s.join('pvp_bf');
        bfFeed(`${RACES[p.race].icon} ${p.name} вступил(а) в битву`);
        emitTo(id, 'pvp:bf_joined', { ok: true });
        ensureBfBots(p);
        pushBfState(true);
    }
    function bfLeave(id, silent) {
        const rec = bf.players.get(id); if (!rec) return;
        if (rec.isBot) return;
        bf.players.delete(id);
        const s = socketOf(id); if (s) s.leave('pvp_bf');
        if (!silent) { bfFeed(`${RACES[rec.race].icon} ${rec.name} покинул(а) поле`); emitTo(id, 'pvp:bf_left', { ok: true }); }
        const p = players[id]; if (p) { ladderTouch(p); markDirty(p); }
    }

    function bfAttack(id, data) {
        const rec = bf.players.get(id); if (!rec) return;
        const t = now();
        if (rec.deadUntil > t) return toast(id, '💀 Возрождение через ' + Math.ceil((rec.deadUntil - t) / 1000) + ' с');
        const action = data && data.type === 'skill' ? 'skill' : 'attack';
        const enemies = [...bf.players.values()].filter(r => r.race !== rec.race && r.deadUntil <= t && r.protectedUntil <= t);
        let sk = action === 'skill' ? rec.c.skills.find(s => s.id === data.skillId) : null;
        let targets = [];

        if (!(sk && (sk.kind === 'buff' || sk.kind === 'heal'))) {
            let primary = data && data.targetId ? bf.players.get(data.targetId) : null;
            if (primary && (primary.race === rec.race || primary.deadUntil > t || primary.protectedUntil > t)) primary = null;
            if (!primary) {
                const sorted = enemies.slice().sort((a, b) => (b.points || 0) - (a.points || 0));
                primary = sorted[0] || null;
            }
            if (!primary) {
                const anyAlive = [...bf.players.values()].some(r => r.race !== rec.race && r.deadUntil <= t);
                toast(id, anyAlive ? '🛡️ Все враги под защитой возрождения' : '🎯 На поле нет живых врагов');
                return;
            }
            targets = [primary];
            if (sk && sk.kind === 'aoe') {
                const others = enemies.filter(r => r.id !== primary.id).sort(() => Math.random() - 0.5).slice(0, 2);
                targets = [primary, ...others];
            }
        }
        const res = executeAction(rec.c, targets.map(r => r.c), action, data && data.skillId, CFG.BF_DMG_MULT);
        if (!res.ok) { if (res.err) toast(id, '⚔️ ' + res.err); return; }
        rec.protectedUntil = 0;
        let killed = false;
        res.hits.forEach(h => {
            const victim = bf.players.get(h.target.id); if (!victim) return;
            const before = h.target.hp;
            h.target.hp = Math.max(0, h.target.hp - h.dmg); h.target.lastHitAt = t;
            const done = before - h.target.hp;
            const prev = victim.dmgFrom.get(id) || { dmg: 0, t };
            victim.dmgFrom.set(id, { dmg: prev.dmg + done, t });
            emitTo(victim.id, 'pvp:bf_hit', { from: rec.name, dmg: h.dmg, crit: h.crit });
            emitTo(id, 'pvp:bf_dealt', { to: victim.name, dmg: h.dmg, crit: h.crit, skill: res.skill ? res.skill.name : null });
            if (h.target.hp <= 0) { bfKill(rec, victim); killed = true; }
        });
        if (res.self && res.self.kind === 'dot') {
            const victim = bf.players.get(res.self.target.id); if (victim) emitTo(id, 'pvp:bf_dealt', { to: victim.name, dmg: 0, skill: res.skill.name, dot: true });
        }
        if (killed) pushBfState(false);
    }

    function bfBotAct(rec) {
        const t = now();
        if (rec.deadUntil > t || rec.protectedUntil > t) return;
        const enemies = [...bf.players.values()].filter(r =>
            r.race !== rec.race && r.deadUntil <= t && r.protectedUntil <= t && r.c.hp > 0);
        if (!enemies.length) { rec.botNextAct = t + 1500; return; }
        const target = enemies[Math.floor(Math.random() * enemies.length)];
        const ready = (s) => !s.locked && (rec.c.cds[s.id] || 0) <= t && rec.c.mp >= s.cost;
        const heal = rec.c.skills.find(s => s.kind === 'heal' && ready(s));
        const buff = rec.c.skills.find(s => s.kind === 'buff' && ready(s));
        const dmgSkills = rec.c.skills.filter(s => (s.kind === 'damage' || s.kind === 'aoe' || s.kind === 'dot') && ready(s));
        let action = 'attack', skillId = null, targets = [target.c];
        if (heal && rec.c.hp < rec.c.maxHp * 0.45) { action = 'skill'; skillId = heal.id; }
        else if (buff && Math.random() < 0.25) { action = 'skill'; skillId = buff.id; }
        else if (dmgSkills.length && Math.random() < 0.55) {
            const skObj = dmgSkills[Math.floor(Math.random() * dmgSkills.length)];
            action = 'skill'; skillId = skObj.id;
            if (skObj.kind === 'aoe') {
                const others = enemies.filter(r => r.id !== target.id).slice(0, 2);
                targets = [target.c, ...others.map(r => r.c)];
            }
        }
        let res = executeAction(rec.c, targets, action, skillId, CFG.BF_DMG_MULT);
        if (!res.ok) res = executeAction(rec.c, [target.c], 'attack', null, CFG.BF_DMG_MULT);
        if (!res.ok) { rec.botNextAct = t + 1500; return; }
        rec.protectedUntil = 0;
        res.hits.forEach(h => {
            const victim = bf.players.get(h.target.id); if (!victim) return;
            const before = h.target.hp;
            h.target.hp = Math.max(0, h.target.hp - h.dmg); h.target.lastHitAt = t;
            const done = before - h.target.hp;
            const prev = victim.dmgFrom.get(rec.id) || { dmg: 0, t };
            victim.dmgFrom.set(rec.id, { dmg: prev.dmg + done, t });
            if (!victim.isBot) emitTo(victim.id, 'pvp:bf_hit', { from: rec.name, dmg: h.dmg, crit: h.crit });
            if (h.target.hp <= 0) bfKill(rec, victim);
        });
        rec.botNextAct = t + 2200 + Math.random() * 2500;
    }

    function bfKill(killer, victim, byDot) {
        const t = now();
        victim.c.hp = 0; victim.c.dots = []; victim.deadUntil = t + CFG.BF_RESPAWN_MS; victim.deaths++;
        const vp = players[victim.id], kp = players[killer.id];
        if (vp) { const pv = pvpOf(vp); pv.warDeaths++; markDirty(vp); }

        const key = killer.id + ':' + victim.id;
        const arr = (bf.killLog.get(key) || []).filter(x => t - x < CFG.BF_FARM_WINDOW); arr.push(t); bf.killLog.set(key, arr);
        let factor = arr.length >= 4 ? 0 : arr.length === 3 ? 0.5 : 1;
        if (victim.lvl + 10 < killer.lvl) factor *= 0.25;

        const mult = balanceMult(killer.race);
        const points = Math.round(CFG.BF_KILL_POINTS * factor * mult);
        const honor = Math.round(10 * factor);
        bf.score[killer.race] += points; bf.kills[killer.race]++;
        killer.kills++; killer.points += points; killer.honorSession += honor;
        if (!killer.isBot) {
            const ds = dayStat(killer); ds.points += points; ds.kills++; ds.honor += honor;
        }

        let silver = 0, coins = 0;
        if (kp) {
            const pv = pvpOf(kp);
            pv.honor += honor; pv.totalHonor += honor; pv.warKills++;
            if (factor > 0) {
                silver = Math.round((5 + victim.lvl) * factor);
                giveSilver(kp, silver);
                if (pv.daily.bfCoins < CFG.BF_DAILY_COIN_CAP) { coins = 1; pv.coins += 1; pv.daily.bfCoins += 1; }
            }
            ladderTouch(kp); markDirty(kp);
        }

        const assistIds = [];
        victim.dmgFrom.forEach((v, aid) => {
            if (aid === killer.id || t - v.t > 15000 || v.dmg < victim.c.maxHp * 0.25) return;
            const arec = bf.players.get(aid); if (!arec) return;
            assistIds.push(aid);
            const ap = Math.round(CFG.BF_ASSIST_POINTS * factor * balanceMult(arec.race));
            bf.score[arec.race] += ap; arec.assists++; arec.points += ap;
            if (!arec.isBot) {
                const ads = dayStat(arec); ads.points += ap; ads.honor += Math.round(4 * factor);
            }
            const apl = players[aid]; if (apl) { const apv = pvpOf(apl); const h = Math.round(4 * factor); apv.honor += h; apv.totalHonor += h; markDirty(apl); }
            emitTo(aid, 'pvp:bf_event', { kind: 'assist', text: '🤝 Помощь в убийстве ' + victim.name + ' (+' + ap + ' очк.)' });
        });
        victim.dmgFrom.clear();

        bfFeed(`${RACES[killer.race].icon} ${killer.name} сразил(а) ${RACES[victim.race].icon} ${victim.name}${byDot ? ' (проклятие)' : ''}`);
        emitTo(killer.id, 'pvp:bf_event', { kind: 'kill', text: factor > 0 ? `💀 Вы сразили ${victim.name}! +${points} очк., +${honor} чести, +${silver}🪙` : `💀 ${victim.name} повержен (награды нет: частое убийство одной цели)`, points, honor, silver, coins });
        emitTo(victim.id, 'pvp:bf_event', { kind: 'death', text: `☠️ Вас сразил ${killer.name}. Возрождение через ${Math.round(CFG.BF_RESPAWN_MS / 1000)} с` });
    }

    function bfRespawn(rec) {
        const t = now();
        rec.deadUntil = 0;
        rec.protectedUntil = t + CFG.BF_PROTECT_MS;
        if (rec.isBot) {
            try { rec.c = makeCombatant(rec.botPlayer); }
            catch (e) { rec.c.hp = rec.c.maxHp; rec.c.mp = rec.c.maxMp; rec.c.dots = []; }
            rec.botNextAct = t + 2000 + Math.random() * 3000;
        } else {
            const p = players[rec.id];
            if (p) {
                const fresh = makeCombatant(p);
                rec.c = fresh; rec.lvl = p.lvl; rec.race = p.race; rec.cls = p.cls; rec.name = p.name;
            } else { rec.c.hp = rec.c.maxHp; rec.c.mp = rec.c.maxMp; rec.c.dots = []; }
            emitTo(rec.id, 'pvp:bf_event', { kind: 'respawn', text: '✨ Вы возродились (защита ' + Math.round(CFG.BF_PROTECT_MS / 1000) + ' с)' });
        }
    }

    function bfPublicRow(rec) {
        const t = now();
        return {
            id: rec.id, name: rec.name, race: rec.race, cls: rec.cls, lvl: rec.lvl,
            hp: Math.max(0, Math.round(rec.c.hp)), maxHp: rec.c.maxHp,
            dead: rec.deadUntil > t, protectedMs: Math.max(0, rec.protectedUntil - t),
            points: rec.points, kills: rec.kills,
            isBot: !!rec.isBot
        };
    }
    function bfYou(rec) {
        const t = now();
        return Object.assign(pubCombatant(rec.c, true), {
            kills: rec.kills, deaths: rec.deaths, assists: rec.assists, points: rec.points, honor: rec.honorSession,
            deadMs: Math.max(0, rec.deadUntil - t), protectedMs: Math.max(0, rec.protectedUntil - t)
        });
    }
    function bfScoresView() {
        const counts = bfCounts(); const mults = {};
        RACE_KEYS.forEach(r => mults[r] = balanceMult(r));
        return { scores: bf.score, counts, mults, endsAt: nextMidnightUTC() };
    }
    function pushBfState(force) {
        if (!bf.players.size && !force) return;
        const rows = [...bf.players.values()].map(bfPublicRow).sort((a, b) => b.points - a.points).slice(0, 100);
        io.to('pvp_bf').emit('pvp:bf_state', Object.assign({ now: now(), players: rows, feed: bf.feed.slice(-CFG.BF_FEED_MAX), total: bf.players.size }, bfScoresView()));
        bf.players.forEach(rec => emitTo(rec.id, 'pvp:bf_you', bfYou(rec)));
    }

    function bfTick() {
        const t = now();
        if (dayKey() !== bf.day) finishWarDay().catch(e => console.error('⚔️ PvP: итоги войны:', e.message));

        let humans = 0;
        bf.players.forEach(r => { if (!r.isBot) humans++; });
        if (humans === 0 && bf.botsSpawned) {
            [...bf.players.values()].filter(r => r.isBot).forEach(r => bf.players.delete(r.id));
            bf.botsSpawned = false;
        }

        bf.players.forEach(rec => {
            if (!rec.isBot && !socketOf(rec.id)) { bfLeave(rec.id, true); return; }
            if (rec.deadUntil > 0) { if (t >= rec.deadUntil) bfRespawn(rec); return; }
            const dotHits = tickCombatant(rec.c, 0.03);
            dotHits.forEach(h => { if (rec.c.hp <= 0) { const k = bf.players.get(h.fromId); if (k && rec.deadUntil <= t) bfKill(k, rec, true); } });
            if (rec.isBot && rec.deadUntil <= 0 && rec.c.hp > 0 && rec.protectedUntil <= t) {
                if (!rec.botNextAct) rec.botNextAct = t + 2000 + Math.random() * 3000;
                if (t >= rec.botNextAct) bfBotAct(rec);
            }
        });
        pushBfState(false);
    }

    async function giveLetter(p, text) {
        if (!p.mailbox) p.mailbox = [];
        p.mailbox.push({ id: now() + Math.random(), type: 'letter', sender: 'Поле битвы', text, date: new Date().toLocaleString() });
    }
    function giveChest(p, tier, sender) {
        const names = { 1: ['Серебряная шкатулка', '📦', 'chest_silver.png'], 2: ['Золотая шкатулка', '🏆', 'chest_gold.png'], 3: ['Мифриловая шкатулка', '🎁', 'chest_mithril.png'] };
        const n = names[tier] || names[1];
        const chest = { id: now() + Math.random(), name: n[0], icon: n[1], img: n[2], rar: 'legend', slot: 'misc', price: 500, tier: 0, chestTier: tier };
        if (!p.inv) p.inv = [];
        if (p.inv.length >= (p.invMax || 20)) {
            if (!p.mailbox) p.mailbox = [];
            p.mailbox.push({ id: now() + Math.random(), type: 'parcel', sender: sender || 'Арена', item: chest, price: 0, date: new Date().toLocaleString() });
            return 'mail';
        }
        p.inv.push(chest);
        return 'inv';
    }

    async function finishWarDay() {
        const day = bf.day; bf.day = dayKey();
        const scores = Object.assign({}, bf.score);
        const ranked = RACE_KEYS.slice().sort((a, b) => scores[b] - scores[a]);
        const winner = scores[ranked[0]] > 0 && scores[ranked[0]] !== scores[ranked[1]] ? ranked[0] : null;
        bf.history.unshift({ day, winner, scores });
        if (bf.history.length > 7) bf.history.pop();
        if (winner) bf.allTimeWins[winner]++;
        const stats = [...bf.dayStats.values()];
        RACE_KEYS.forEach(r => { bf.score[r] = 0; bf.kills[r] = 0; });
        bf.dayStats.clear(); bf.killLog.clear();

        if (winner) bfFeed(`🏆 Раса «${RACES[winner].name}» победила в войне суток!`);
        const winnersSorted = stats.filter(s => s.race === winner).sort((a, b) => b.points - a.points);
        for (const s of stats) {
            if (s.honor < CFG.BF_MIN_HONOR_REWARD) continue;
            const p = await loadPlayer(s.id); if (!p) continue;
            const pv = pvpOf(p);
            let text, silver = 0, coins = 0, chest = 0;
            if (winner && s.race === winner) {
                silver = 200; coins = 40;
                const idx = winnersSorted.findIndex(x => x.id === s.id);
                if (idx === 0) chest = 2; else if (idx <= 2) chest = 1;
                text = `🏆 Ваша раса «${RACES[winner].name}» победила в войне рас! Награда: +${silver} серебра, +${coins} знаков арены` + (chest ? ' и шкатулка за выдающийся вклад (в рюкзаке/на почте).' : '.');
            } else {
                coins = 15;
                text = winner ? `⚔️ Война рас завершена: победили «${RACES[winner].name}». За участие вы получили +${coins} знаков арены.` : `⚔️ Война рас завершилась вничью. За участие вы получили +${coins} знаков арены.`;
            }
            giveSilver(p, silver); pv.coins += coins;
            if (chest) giveChest(p, chest, 'Поле битвы');
            await giveLetter(p, text);
            try { await savePlayer(p); } catch (e) {}
            toast(s.id, '🏰 Итоги войны рас — проверьте почту!');
        }
    }

    let rolloverBusy = false;
    function seasonReward(rank, sGames) {
        if (sGames < CFG.PLACEMENT_GAMES) return null;
        if (rank === 1) return { chest: 3, coins: 500, title: 'Чемпион сезона' };
        if (rank <= 3) return { chest: 2, coins: 300, title: null };
        if (rank <= 10) return { chest: 1, coins: 150, title: null };
        return { chest: 0, coins: 50, title: null };
    }
    async function processSeasonRollover() {
        if (rolloverBusy) return; rolloverBusy = true;
        try {
            const cur = seasonNow();
            const stale = [...ladder.values()].filter(e => e.seasonId !== cur && e.sGames > 0).sort((a, b) => b.rating - a.rating || b.sWins - a.sWins);
            for (let i = 0; i < stale.length; i++) {
                const e = stale[i];
                const p = await loadPlayer(e.id); if (!p || !p.pvp) continue;
                const pv = p.pvp;
                if (pv.seasonId === cur) { ladderTouch(p); continue; }
                const reward = seasonReward(i + 1, pv.sGames || 0);
                const oldRating = pv.rating;
                softReset(pv);
                let text = `🏁 Сезон арены завершён. Ваш итог: ${i + 1}-е место (рейтинг ${oldRating}). Новый сезон начался с рейтинга ${pv.rating}.`;
                if (reward) {
                    pv.coins += reward.coins;
                    if (reward.chest) giveChest(p, reward.chest, 'Арена');
                    if (reward.title && !pv.titles.includes(reward.title)) pv.titles.push(reward.title);
                    text += ` Награда: +${reward.coins} знаков арены` + (reward.chest ? ', шкатулка' : '') + (reward.title ? `, титул «${reward.title}»` : '') + '.';
                }
                if (!p.mailbox) p.mailbox = [];
                p.mailbox.push({ id: now() + Math.random(), type: 'letter', sender: 'Арена', text, date: new Date().toLocaleString() });
                ladderTouch(p);
                try { await savePlayer(p); } catch (err) {}
            }
        } catch (e) { console.error('⚔️ PvP: сезон:', e.message); }
        finally { rolloverBusy = false; }
    }

    function sortedLadder(type) {
        const cur = seasonNow();
        const all = [...ladder.values()];
        if (type === 'honor') return all.filter(e => e.seasonId === cur && e.honor > 0).sort((a, b) => b.honor - a.honor);
        return all.filter(e => e.seasonId === cur && e.sGames > 0).sort((a, b) => b.rating - a.rating || b.sWins - a.sWins);
    }
    function rankOf(id) { const i = sortedLadder('arena').findIndex(e => e.id === id); return i === -1 ? null : i + 1; }

    function profileOf(id) {
        const p = players[id]; if (!p) return null;
        const pv = pvpOf(p), lg = leagueOf(pv.rating), nx = nextLeagueOf(pv.rating);
        return {
            rating: pv.rating, bestRating: pv.bestRating, league: { id: lg.id, name: lg.name, icon: lg.icon, min: lg.min }, nextLeague: nx ? { name: nx.name, icon: nx.icon, min: nx.min } : null,
            games: pv.games, wins: pv.wins, losses: pv.losses, draws: pv.draws, streak: pv.streak, bestStreak: pv.bestStreak,
            sGames: pv.sGames, sWins: pv.sWins, sLosses: pv.sLosses,
            coins: pv.coins, honor: pv.honor, totalHonor: pv.totalHonor, warKills: pv.warKills, warDeaths: pv.warDeaths,
            title: pv.title || lg.title, titles: pv.titles, defaultTitle: lg.title,
            daily: { rated: pv.daily.rated, cap: CFG.DAILY_REWARDED_FIGHTS, firstWin: pv.daily.firstWin, practice: pv.daily.practice, practiceCap: CFG.PRACTICE_DAILY_REWARDS, bfCoins: pv.daily.bfCoins, bfCoinCap: CFG.BF_DAILY_COIN_CAP },
            season: { id: pv.seasonId, endsAt: seasonEndsAt() },
            rank: rankOf(id), minLvl: CFG.ARENA_MIN_LVL, bfMinLvl: CFG.BF_MIN_LVL,
            inQueue: inQueue(id), inDuel: playerDuel.has(id), inBf: inBf(id), queue: queueState(id)
        };
    }

    const lbCache = {};
    function leaderboard(type, id) {
        if (type === 'races') {
            return { type, season: seasonNow(), races: Object.assign({ today: bf.score, kills: bf.kills, history: bf.history, allTimeWins: bf.allTimeWins, endsAt: nextMidnightUTC() }, { counts: bfCounts() }) };
        }
        const key = type;
        let c = lbCache[key];
        if (!c || now() - c.at > 5000) { c = lbCache[key] = { at: now(), rows: sortedLadder(type) }; }
        const rows = c.rows.slice(0, 50).map((e, i) => ({ rank: i + 1, id: e.id, name: e.name, race: e.race, cls: e.cls, lvl: e.lvl, rating: e.rating, honor: e.honor, league: e.league, leagueIcon: e.leagueIcon, title: e.title, wins: e.sWins, losses: e.sLosses }));
        const idx = c.rows.findIndex(e => e.id === id);
        const me = idx === -1 ? null : { rank: idx + 1, rating: c.rows[idx].rating, honor: c.rows[idx].honor };
        return { type, season: seasonNow(), endsAt: seasonEndsAt(), total: c.rows.length, rows, me };
    }

    function shopList(id) {
        const p = players[id]; const pv = p ? pvpOf(p) : null;
        return {
            coins: pv ? pv.coins : 0,
            items: SHOP.map(i => ({
                id: i.id, name: i.name, icon: i.icon, img: i.img || null, cost: i.cost, kind: i.kind,
                desc: i.desc || null, hp: i.hp || 0, atk: i.atk || 0, def: i.def || 0, gemType: i.gemType || null,
                owned: i.kind === 'title' && pv ? pv.titles.includes(i.title) : false
            })),
            titles: pv ? pv.titles : [], title: pv ? pv.title : null
        };
    }
    async function shopBuy(id, itemId) {
        const p = players[id]; if (!p) return;
        const it = SHOP.find(x => x.id === itemId); if (!it) return;
        const pv = pvpOf(p);
        if (it.kind === 'title' && pv.titles.includes(it.title)) return toast(id, '❌ Этот титул уже у вас есть');
        if (pv.coins < it.cost) return toast(id, '❌ Не хватает знаков арены');
        pv.coins -= it.cost;
        let msg = '🛒 Куплено: ' + it.name;
        if (it.kind === 'potion') { if (!p.pot) p.pot = { hp: 0, mp: 0 }; p.pot[it.potion] = (p.pot[it.potion] || 0) + it.qty; }
        else if (it.kind === 'chest') { const where = giveChest(p, it.tier, 'Магазин арены'); if (where === 'mail') msg += ' (рюкзак полон — отправлено на почту)'; }
        else if (it.kind === 'title') { pv.titles.push(it.title); pv.title = it.title; ladderTouch(p); }
        else if (it.kind === 'gem') {
            const gemItem = {
                id: now() + Math.random(),
                name: it.name,
                icon: it.icon,
                img: it.img,
                rar: it.id.startsWith('gem_sapphire') ? 'legend' : (it.id.startsWith('gem_ruby') ? 'unique' : 'rare'),
                slot: 'gem',
                type: 'gem',
                gemType: it.gemType,
                atk: it.atk || 0,
                def: it.def || 0,
                hp: it.hp || 0,
                desc: it.desc || 'Используется для вставки в экипировку.',
                price: it.cost,
                count: 1
            };
            if (!p.inv) p.inv = [];
            if (p.inv.length >= (p.invMax || 20)) {
                if (!p.mailbox) p.mailbox = [];
                p.mailbox.push({ id: now() + Math.random(), type: 'parcel', sender: 'Магазин арены', item: gemItem, price: 0, date: new Date().toLocaleString() });
                msg += ' (рюкзак полон — отправлено на почту)';
            } else {
                p.inv.push(gemItem);
            }
        }
        try { await savePlayer(p); } catch (e) {}
        toast(id, msg);
        emitTo(id, 'pvp:shop', shopList(id));
        emitTo(id, 'pvp:profile', profileOf(id));
    }
    async function titleEquip(id, title) {
        const p = players[id]; if (!p) return;
        const pv = pvpOf(p);
        if (title !== null && !pv.titles.includes(title)) return;
        pv.title = title || null; ladderTouch(p);
        try { await savePlayer(p); } catch (e) {}
        emitTo(id, 'pvp:shop', shopList(id)); emitTo(id, 'pvp:profile', profileOf(id));
    }

    io.on('connection', (socket) => {
        const me = () => socket.data.charId;
        const withPlayer = (fn) => (data) => {
            const id = me(); if (!id) return;
            const p = players[id]; if (!p) return;
            byChar.set(id, socket);
            try { return fn(id, p, data || {}); } catch (e) { console.error('⚔️ PvP ошибка:', e.message); }
        };

        socket.on('pvp:get_state', withPlayer((id, p) => {
            pvpOf(p); ladderTouch(p);
            socket.emit('pvp:profile', profileOf(id));
            const dId = playerDuel.get(id); const duel = dId && activeDuels.get(dId);
            if (duel) {
                const oppId = id === duel.aId ? duel.bId : duel.aId; const opp = duel.f[oppId]; const oppP = players[oppId];
                socket.emit('pvp:duel_start', { id: duel.id, mode: duel.mode, endsAt: duel.endsAt, opp: { name: opp.name, race: opp.race, cls: opp.cls, lvl: opp.lvl, rating: oppP ? pvpOf(oppP).rating : (opp.botRating || null), isBot: !!opp.isBot }, resumed: true });
                socket.emit('pvp:duel_state', viewDuel(duel, id));
            }
            if (inBf(id)) { socket.join('pvp_bf'); socket.emit('pvp:bf_joined', { ok: true, resumed: true }); pushBfState(true); }
            socket.emit('pvp:queue_state', queueState(id));
        }));

        socket.on('pvp:queue_join', withPlayer((id, p, d) => {
            if (p.lvl < CFG.ARENA_MIN_LVL) return toast(id, '⚔️ Арена доступна с ' + CFG.ARENA_MIN_LVL + ' уровня');
            if (playerDuel.has(id)) return toast(id, '⚔️ Вы уже в бою');
            if (inBf(id)) return toast(id, '🏰 Сначала покиньте поле битвы');
            pvpOf(p);
            if (d.mode === 'practice') { startDuel(p, null, 'practice'); return; }
            if (inQueue(id)) return;
            queue.push({ id, joinedAt: now() });
            socket.emit('pvp:queue_state', queueState(id));
            matchmake();
        }));
        socket.on('pvp:queue_leave', withPlayer((id) => { removeFromQueue(id); socket.emit('pvp:queue_state', { inQueue: false }); }));
        socket.on('pvp:duel_action', withPlayer((id, p, d) => duelAction(id, d)));

        socket.on('pvp:bf_join', withPlayer((id) => bfJoin(id)));
        socket.on('pvp:bf_leave', withPlayer((id) => bfLeave(id)));
        socket.on('pvp:bf_attack', withPlayer((id, p, d) => bfAttack(id, d)));

        socket.on('pvp:leaderboard', withPlayer((id, p, d) => socket.emit('pvp:leaderboard', leaderboard(['arena', 'honor', 'races'].includes(d.type) ? d.type : 'arena', id))));
        socket.on('pvp:shop_list', withPlayer((id) => socket.emit('pvp:shop', shopList(id))));
        socket.on('pvp:shop_buy', withPlayer((id, p, d) => shopBuy(id, d.id)));
        socket.on('pvp:title_equip', withPlayer((id, p, d) => titleEquip(id, d.title || null)));

        socket.on('disconnect', () => {
            const id = socket.data.charId; if (!id) return;
            if (byChar.get(id) === socket) byChar.delete(id);
            if (socketOf(id)) return;
            removeFromQueue(id);
            bfLeave(id, true);
        });
    });

    setInterval(matchmake, 2000);
    setInterval(bfTick, CFG.BF_STATE_MS);
    setInterval(flushDirty, 8000);
    setInterval(() => { processSeasonRollover(); }, 60000);
    loadLadderFromDB().then(() => processSeasonRollover());

    return { CFG, LEAGUES, SHOP, ladder, bf, activeDuels, queue, leagueOf, isoWeekId, finishWarDay, processSeasonRollover, pvpOf };
};
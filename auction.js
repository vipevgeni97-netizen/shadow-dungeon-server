// auction.js
const COMMISSION_PCT = 5;
const LOT_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_PRICE = 1;
const MAX_LOTS_PER_PLAYER = 10;

function findSocketByCharId(io, charId) {
  return Array.from(io.sockets.sockets.values()).find(s => s.data.charId === charId);
}

function getAvailableCount(p, type, key) {
  if (type === 'item') {
    const idx = Number(key);
    if (!p.inv || !p.inv[idx]) return 0;
    return p.inv[idx].count || 1;
  }
  if (type === 'material') return (p.materials && p.materials[key]) || 0;
  if (type === 'potion_hp') return (p.pot && p.pot.hp) || 0;
  if (type === 'potion_mp') return (p.pot && p.pot.mp) || 0;
  return 0;
}

function takeFromPlayer(p, type, key, qty) {
  if (type === 'item') {
    const idx = Number(key);
    const it = p.inv[idx];
    if (!it) return null;
    const available = it.count || 1;
    if (available < qty) return null;
    if (available === qty) { p.inv.splice(idx, 1); return { item: it }; }
    it.count = available - qty;
    const copy = JSON.parse(JSON.stringify(it));
    copy.count = qty;
    return { item: copy };
  }
  if (type === 'material') {
    if ((p.materials[key] || 0) < qty) return null;
    p.materials[key] -= qty;
    if (p.materials[key] <= 0) delete p.materials[key];
    return { matKey: key, qty };
  }
  if (type === 'potion_hp') {
    if ((p.pot.hp || 0) < qty) return null;
    p.pot.hp -= qty;
    return { qty };
  }
  if (type === 'potion_mp') {
    if ((p.pot.mp || 0) < qty) return null;
    p.pot.mp -= qty;
    return { qty };
  }
  return null;
}

function giveToPlayer(p, lot) {
  if (lot.type === 'item') {
    if (!p.inv) p.inv = [];
    p.inv.push(lot.payload.item);
  } else if (lot.type === 'material') {
    if (!p.materials) p.materials = {};
    p.materials[lot.payload.matKey] = (p.materials[lot.payload.matKey] || 0) + lot.payload.qty;
  } else if (lot.type === 'potion_hp') {
    if (!p.pot) p.pot = { hp: 0, mp: 0 };
    p.pot.hp = (p.pot.hp || 0) + lot.payload.qty;
  } else if (lot.type === 'potion_mp') {
    if (!p.pot) p.pot = { hp: 0, mp: 0 };
    p.pot.mp = (p.pot.mp || 0) + lot.payload.qty;
  }
}

function describeLot(lot) {
  if (lot.type === 'item') return lot.payload.item.name;
  if (lot.type === 'material') return lot.payload.matKey + ' x' + lot.payload.qty;
  if (lot.type === 'potion_hp') return 'Зелье HP x' + lot.payload.qty;
  if (lot.type === 'potion_mp') return 'Зелье MP x' + lot.payload.qty;
  return 'Лот';
}

function registerAuctionIntents(io, socket, ctx) {
  const { players, savePlayer, supabase, auctionLots, publicState } = ctx;

  async function pushState(charId) {
    const p = players[charId];
    if (!p) return;
    const s = findSocketByCharId(io, charId);
    if (s) s.emit('player_state', publicState(p));
    await savePlayer(p);
  }

  async function persistLot(lot) {
    if (supabase) {
      try { await supabase.from('auction_lots').upsert({ id: lot.id, data: lot }); }
      catch (e) { console.error('auction persist:', e.message); }
    }
  }
  async function removeLotFromDB(lotId) {
    if (supabase) { try { await supabase.from('auction_lots').delete().eq('id', lotId); } catch (e) {} }
  }

  // ================= СОЗДАНИЕ ЛОТА =================
  socket.on('auction:create', async (data) => {
    const charId = socket.data.charId;
    const p = players[charId];
    if (!p) return socket.emit('toast', '❌ Профиль не найден.');

    const type = data && data.type;
    const key = data && data.key;
    const qty = Math.max(1, parseInt(data && data.qty, 10) || 1);
    const price = Math.floor(Number(data && data.price));

    if (!['item', 'material', 'potion_hp', 'potion_mp'].includes(type)) {
      return socket.emit('toast', '❌ Неверный тип лота.');
    }
    if (!Number.isFinite(price) || price < MIN_PRICE) {
      return socket.emit('toast', `❌ Цена должна быть не меньше ${MIN_PRICE}.`);
    }
    if (price > 1000000) return socket.emit('toast', '❌ Слишком большая цена.');

    const myLots = Object.values(auctionLots).filter(l => l.sellerId === charId);
    if (myLots.length >= MAX_LOTS_PER_PLAYER) {
      return socket.emit('toast', `❌ Максимум ${MAX_LOTS_PER_PLAYER} лотов.`);
    }

    if (getAvailableCount(p, type, key) < qty) {
      return socket.emit('toast', '❌ Недостаточно предметов.');
    }

    const payload = takeFromPlayer(p, type, key, qty);
    if (!payload) return socket.emit('toast', '❌ Ошибка списания.');

    const lot = {
      id: 'lot_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
      sellerId: charId,
      sellerName: p.name,
      type,
      payload,
      price,
      createdAt: Date.now(),
      expireAt: Date.now() + LOT_TTL_MS
    };

    auctionLots[lot.id] = lot;
    await persistLot(lot);
    await pushState(charId);

    socket.emit('auction:lot_created', lot);
    socket.emit('toast', '✅ Лот выставлен!');
  });

  // ================= ПОКУПКА =================
  socket.on('auction:buy', async (data) => {
    const charId = socket.data.charId;
    const p = players[charId];
    if (!p) return socket.emit('toast', '❌ Профиль не найден.');

    const lotId = data && data.lotId;
    const lot = auctionLots[lotId];
    if (!lot) return socket.emit('toast', '❌ Лот не найден.');
    if (lot.sellerId === charId) return socket.emit('toast', '❌ Нельзя купить свой лот.');
    if (Date.now() > lot.expireAt) {
      delete auctionLots[lotId];
      await removeLotFromDB(lotId);
      return socket.emit('toast', '❌ Лот истёк.');
    }
    if (p.silver < lot.price) return socket.emit('toast', '❌ Недостаточно серебра.');

    p.silver -= lot.price;
    giveToPlayer(p, lot);

    const commission = Math.floor(lot.price * COMMISSION_PCT / 100);
    const payout = lot.price - commission;

    const seller = players[lot.sellerId];
    if (seller) {
      seller.silver = (seller.silver || 0) + payout;
      seller.totalGold = (seller.totalGold || 0) + payout;
      const sSock = findSocketByCharId(io, lot.sellerId);
      if (sSock) {
        sSock.emit('toast', `💰 Лот продан за ${lot.price}⚪ (комиссия ${commission}⚪, начислено ${payout}⚪).`);
        sSock.emit('player_state', publicState(seller));
      }
      await savePlayer(seller);
    } else if (supabase) {
      try {
        const { data: row } = await supabase.from('players').select('*').eq('char_id', lot.sellerId).single();
        if (row && row.data) {
          row.data.silver = (row.data.silver || 0) + payout;
          row.data.totalGold = (row.data.totalGold || 0) + payout;
          await supabase.from('players').upsert({ char_id: lot.sellerId, data: row.data });
        }
      } catch (e) {}
    }

    delete auctionLots[lotId];
    await removeLotFromDB(lotId);
    await pushState(charId);

    socket.emit('auction:lot_bought', { lotId, type: lot.type, payload: lot.payload });
    socket.emit('toast', `✅ Куплено за ${lot.price}⚪!`);
  });

  // ================= ОТМЕНА =================
  socket.on('auction:cancel', async (data) => {
    const charId = socket.data.charId;
    const p = players[charId];
    if (!p) return socket.emit('toast', '❌ Профиль не найден.');

    const lotId = data && data.lotId;
    const lot = auctionLots[lotId];
    if (!lot) return socket.emit('toast', '❌ Лот не найден.');
    if (lot.sellerId !== charId) return socket.emit('toast', '❌ Это не ваш лот.');

    giveToPlayer(p, lot);
    delete auctionLots[lotId];
    await removeLotFromDB(lotId);
    await pushState(charId);

    socket.emit('auction:lot_cancelled', { lotId });
    socket.emit('toast', '↩️ Лот снят.');
  });

  // ================= СПИСКИ =================
  socket.on('auction:get_all', () => {
    const now = Date.now();
    const list = Object.values(auctionLots)
      .filter(l => l.expireAt > now)
      .sort((a, b) => b.createdAt - a.createdAt);
    socket.emit('auction:data', list);
  });

  socket.on('auction:get_my', () => {
    const charId = socket.data.charId;
    const now = Date.now();
    const list = Object.values(auctionLots)
      .filter(l => l.sellerId === charId && l.expireAt > now)
      .sort((a, b) => b.createdAt - a.createdAt);
    socket.emit('auction:my_data', list);
  });
}

// Периодическая очистка просроченных лотов — регистрируется один раз при старте сервера
function startAuctionCleanup(io, ctx) {
  const { players, savePlayer, supabase, auctionLots, publicState } = ctx;
  setInterval(async () => {
    const now = Date.now();
    for (const lotId in auctionLots) {
      const lot = auctionLots[lotId];
      if (!lot || lot.expireAt > now) continue;

      const seller = players[lot.sellerId];
      if (seller) {
        giveToPlayer(seller, lot);
        const sSock = findSocketByCharId(io, lot.sellerId);
        if (sSock) {
          sSock.emit('toast', `⏳ Лот «${describeLot(lot)}» истёк и возвращён.`);
          sSock.emit('player_state', publicState(seller));
        }
        await savePlayer(seller);
      } else if (supabase) {
        try {
          const { data: row } = await supabase.from('players').select('*').eq('char_id', lot.sellerId).single();
          if (row && row.data) {
            giveToPlayer(row.data, lot);
            await supabase.from('players').upsert({ char_id: lot.sellerId, data: row.data });
          }
        } catch (e) {}
      }

      delete auctionLots[lotId];
      if (supabase) { try { await supabase.from('auction_lots').delete().eq('id', lotId); } catch (e) {} }
    }
  }, 60 * 1000);
}

module.exports = { registerAuctionIntents, startAuctionCleanup };
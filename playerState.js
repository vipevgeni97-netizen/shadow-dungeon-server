// playerState.js
const { calcStats, CLASSES, RACES, genItem } = require('./gameData.js');

function createNewPlayer({ name, race, cls, charId }) {
  if (!RACES[race]) throw new Error('bad_race');
  if (!CLASSES[cls]) throw new Error('bad_class');

  const S = {
    charId: charId,
    name: String(name || 'Герой').slice(0, 16),
    ver: 5,
    race: race, cls: cls,
    lvl: 1, xp: 0, silver: 50, rating: 1000, points: 3,
    stats: { hp:0, mp:0, atk:0, def:0, crit:0 },
    invMax: 20, skillLv: {}, hp: 0, mp: 0,
    pot: { hp:3, mp:2 },
    equip: { weapon:null, armor:null, amulet:null },
    inv: [], materials: { scrap:0, dust:0, skull:0 },
    quests: [], qBoard: [], ach: {},
    kills: 0, totalGold: 0, pvpWins: 0, pvpLoses: 0,
    riftBest: 0, riftTotalKills: 0, done: {}, dungeonCd: {},
    shop: null, shopDay: null, hallDiff: {}, lastPot: 0,
    chains: {},
    tutorial: { status:'offer', step:0, ready:false },
    flags: {}, pendingLoot: [],
    party: { id:null, leaderId:null, members:[], status:'idle', dungeonId:null, difficulty:'bronze' },
    chatLog: [], buffs: { atk:0, def:0, hp:0, atkTime:0, defTime:0, hpTime:0 },
    skillCooldowns: {}, mailbox: [], sentMail: [],
    auctionLots: [], myAuctionLots: [],
    worldBoss: { active:false, endTime:0, bossHp:0, bossHpMax:0, playerDmg:0, playerHasJoined:false, topDmg:[] },
    hasTpStone: false,
    professions: {},
    craftingQueue: {},
    tavernChat: [], auctionChat: [],
    createdAt: Date.now()
  };

  CLASSES[cls].skills.forEach(s => { S.skillLv[s.id] = s.reqLvl <= 1 ? 1 : 0; });

  // Выдаем стартовый предмет (проверь, что genItem есть в gameData.js)
  if (typeof genItem === 'function') {
      S.inv.push(genItem(1, 'common', true, null, null, cls));
  }

  const st = calcStats(S);
  S.hp = st.hpMax;
  S.mp = st.mpMax;

  return S;
}

function publicState(S) {
  if (!S) return null;
  return { ...S };
}

module.exports = { createNewPlayer, publicState };
// gameData.js

const RACES = {
    human:{name:'Человек',icon:'🧑',desc:'+10% ко всему опыту.',hp:1,mp:1,atk:1,def:1,crit:.08,xp:1.1},
    elf:{name:'Эльф',icon:'🧝',desc:'+30% маны, +7% крита.',hp:.9,mp:1.3,atk:1.05,def:.9,crit:.15,xp:1},
    dwarf:{name:'Дворф',icon:'🧔',desc:'+25% HP, +20% защиты.',hp:1.25,mp:.9,atk:1,def:1.2,crit:.06,xp:1},
    orc:{name:'Орк',icon:'👹',desc:'+20% атаки, −10% маны.',hp:1.05,mp:.9,atk:1.2,def:.95,crit:.07,xp:1}
};

const CLASSES = {
    warrior:{name:'Воин',icon:'⚔️',hp:1.35,mp:.8,atk:1.1,def:1.35,crit:.05, skills:[
        {id:'power',name:'Мощный удар',icon:'💥',mult:1.9,cost:12,reqLvl:1},
        {id:'execute',name:'Казнь',icon:'🪓',mult:3.2,cost:20,reqLvl:5},
        {id:'w_def',name:'Стойка защиты',icon:'🛡️',type:'buff',buff:'def',val:30,cost:15,reqLvl:8,cd:15},
        {id:'w_hp',name:'Крик жизни',icon:'❤️',heal:0.4,cost:20,reqLvl:10,cd:20}
    ]},
    archer:{name:'Лучник',icon:'🏹',hp:1,mp:1,atk:1.2,def:.9,crit:.22, skills:[
        {id:'double',name:'Двойной выстрел',icon:'🎯',mult:.9,cost:14,hits:2,reqLvl:1},
        {id:'aim',name:'Прицельный',icon:'🏹',mult:2.7,cost:26,reqLvl:6},
        {id:'a_atk',name:'Взгляд хищника',icon:'⚔️',type:'buff',buff:'atk',val:30,cost:18,reqLvl:8,cd:15},
        {id:'a_aoe',name:'Град стрел',icon:'🌪️',type:'aoe',mult:1.2,cost:30,reqLvl:10,cd:20}
    ]},
    mage:{name:'Маг',icon:'🔮',hp:.8,mp:1.5,atk:1.3,def:.75,crit:.1, skills:[
        {id:'fireball',name:'Огненный шар',icon:'🔥',mult:2.4,cost:16,reqLvl:1},
        {id:'frost',name:'Ледяная стрела',icon:'❄️',mult:1.7,cost:13,freeze:.3,reqLvl:4},
        {id:'arcane',name:'Взрыв',icon:'💫',mult:1.2,cost:30,aoe:true,reqLvl:8},
        {id:'m_meteor',name:'Метеор',icon:'☄️',mult:2.5,cost:40,aoe:true,reqLvl:10,cd:20}
    ]},
    priest:{name:'Жрец',icon:'✨',hp:1.1,mp:1.3,atk:.95,def:1.1,crit:.06, skills:[
        {id:'heal',name:'Исцеление',icon:'💚',heal:.4,cost:18,reqLvl:1},
        {id:'smite',name:'Кара',icon:'⚡',mult:1.8,cost:12,reqLvl:3},
        {id:'p_curse',name:'Проклятие',icon:'💀',type:'dot',mult:0.8,duration:3,cost:15,reqLvl:8,cd:15},
        {id:'p_massheal',name:'Массовый хил',icon:'✨',type:'massheal',heal:.25,cost:25,reqLvl:10,cd:25}
    ]}
};

const DUNGEONS = [
    { id: 1, name: 'Склеп', reqLvl: 1, mult: 1, count: 3, mobs: ['Скелет', 'Зомби'], micons: ['💀', '🧟'], waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}], boss: 'Жироклык', bicon: '🐀', skullRange:[2,10], cd: 15*60*1000 },
    { id: 2, name: 'Каменные залы', reqLvl: 5, mult: 2, count: 4, mobs: ['Голем', 'Гоблин'], micons: ['🗿', '👺'], waves: [{count:3,note:'Волна 1'}, {count:4,note:'Волна 2'}], boss: 'Каменный страж', bicon: '🗿', skullRange:[5,15], cd: 15*60*1000 },
    { id: 3, name: 'Разбойничье логово', reqLvl: 10, mult: 3, count: 5, mobs: ['Бандит', 'Лучник'], micons: ['🗡️', '🏹'], waves: [{count:4,note:'Волна 1'}, {count:5,note:'Волна 2'}], boss: 'Атаман', bicon: '🥷', skullRange:[10,25], cd: 20*60*1000 },
    { id: 4, name: 'Забытый храм', reqLvl: 15, mult: 4, count: 6, mobs: ['Жрец', 'Элементаль'], micons: ['🧙', '✨'], waves: [{count:5,note:'Волна 1'}, {count:6,note:'Волна 2'}], boss: 'Верховный жрец', bicon: '🕍', skullRange:[15,35], cd: 25*60*1000 },
    { id: 5, name: 'Огненная бездна', reqLvl: 20, mult: 5, count: 7, mobs: ['Бес', 'Демон'], micons: ['👿', '🔥'], waves: [{count:6,note:'Волна 1'}, {count:7,note:'Волна 2'}], boss: 'Повелитель Пламени', bicon: '🌋', skullRange:[20,45], cd: 30*60*1000, stages: [{name:'Этап Огня', mult: 5, boss:'Повелитель Пламени', bicon:'🌋', healBoss:false}, {name:'Этап Льда', mult: 6, boss:'Ледяная Королева', bicon:'❄️', healBoss:false}] },
    { id: 6, name: 'Проклятые пески', reqLvl: 25, mult: 6, count: 8, mobs: ['Мумия', 'Скорпион'], micons: ['🧟', '🦂'], waves: [{count:7,note:'Волна 1'}, {count:8,note:'Волна 2'}], boss: 'Фараон', bicon: '⚱️', skullRange:[25,55], cd: 35*60*1000 },
    { id: 7, name: 'Кровавый замок', reqLvl: 30, mult: 7, count: 9, mobs: ['Вампир', 'Гарпия'], micons: ['🧛', '🦇'], waves: [{count:8,note:'Волна 1'}, {count:9,note:'Волна 2'}], boss: 'Граф Дракула', bicon: '🦇', skullRange:[30,65], cd: 40*60*1000 },
    { id: 8, name: 'Теневой разлом', reqLvl: 40, mult: 8, count: 10, mobs: ['Тень', 'Лич'], micons: ['👻', '💀'], waves: [{count:9,note:'Волна 1'}, {count:10,note:'Волна 2'}], boss: 'Владыка Теней', bicon: '🌑', skullRange:[40,80], cd: 45*60*1000 }
];

const RARITY = [
    { k: 'common', name: 'Обычный', mult: 1, color: '#fff' },
    { k: 'improved', name: 'Улучшенный', mult: 1.3, color: '#4CAF50' },
    { k: 'rare', name: 'Редкий', mult: 1.7, color: '#2196F3' },
    { k: 'unique', name: 'Уникальный', mult: 2.2, color: '#9C27B0' },
    { k: 'legend', name: 'Легендарный', mult: 3.0, color: '#FF9800' }
];

const ADJ_DATA = [
    { n: 'Железный', bonus: 1 },
    { n: 'Стальной', bonus: 2 },
    { n: 'Кровавый', bonus: 3 },
    { n: 'Тёмный', bonus: 4 },
    { n: 'Светлый', bonus: 5 },
    { n: 'Ледяной', bonus: 6 },
    { n: 'Огненный', bonus: 7 },
    { n: 'Грозовой', bonus: 8 }
];

// ⚡ ДОБАВИЛИ ВСЕ ТИПЫ ОРУЖИЯ И ИСПРАВИЛИ СЛОТ ЩИТА НА ARMOR
const ITEM_TYPES = [
    { n: 'Кинжал', icon: '🗡️', base: 'weapon', en: 'dagger' },
    { n: 'Лук', icon: '🏹', base: 'weapon', en: 'bow' },
    { n: 'Посох', icon: '🪄', base: 'weapon', en: 'staff' },
    { n: 'Булава', icon: '🔨', base: 'weapon', en: 'mace' },
    { n: 'Щит', icon: '🛡️', base: 'armor', en: 'shield' }, // ⚡ ТЕПЕРЬ БРОНЯ
    { n: 'Амулет', icon: '📿', base: 'amulet', en: 'amulet' }
];

const WEAPON_BASE = { common:{atk:5,def:0,hp:0,luck:0}, improved:{atk:10,def:0,hp:0,luck:0}, rare:{atk:20,def:0,hp:0,luck:1}, unique:{atk:40,def:0,hp:0,luck:2} };
const SHIELD_BASE = { common:{atk:0,def:5,hp:10,luck:0}, improved:{atk:0,def:10,hp:20,luck:0}, rare:{atk:0,def:20,hp:50,luck:1}, unique:{atk:0,def:40,hp:100,luck:2} };
const AMULET_BASE = { common:{atk:0,def:0,hp:20,luck:1}, improved:{atk:0,def:0,hp:50,luck:2}, rare:{atk:0,def:0,hp:100,luck:4}, unique:{atk:0,def:0,hp:200,luck:8} };

const ADJ_BY_DUNGEON = {
    1: { bronze: ['Железный'], silver: ['Железный','Стальной'], gold: ['Стальной','Кровавый'] },
    2: { bronze: ['Железный'], silver: ['Стальной'], gold: ['Кровавый','Тёмный'] },
    3: { bronze: ['Стальной'], silver: ['Кровавый'], gold: ['Тёмный','Светлый'] },
    4: { bronze: ['Кровавый'], silver: ['Тёмный','Светлый'], gold: ['Ледяной','Огненный'] },
    5: { bronze: ['Тёмный'], silver: ['Огненный'], gold: ['Ледяной','Грозовой'] },
    6: { bronze: ['Светлый'], silver: ['Ледяной'], gold: ['Огненный','Грозовой'] },
    7: { bronze: ['Кровавый'], silver: ['Тёмный'], gold: ['Грозовой'] },
    8: { bronze: ['Тёмный'], silver: ['Грозовой'], gold: ['Ледяной','Огненный'] }
};

const GATHERING_DATA = {
    mining: [{ id: 'copper', name: 'Медь', timeSec: 10, min: 1, max: 3 }, { id: 'iron', name: 'Железо', timeSec: 20, min: 1, max: 2 }],
    herbalism: [{ id: 'herb', name: 'Трава', timeSec: 10, min: 1, max: 3 }]
};

const CRAFTING_DATA = {
    alchemy: [{ id: 'potion_hp', name: 'Зелье HP', timeSec: 15, mats: { herb: 2 } }, { id: 'potion_mp', name: 'Зелье MP', timeSec: 15, mats: { herb: 1, dust: 1 } }]
};

// --- ФУНКЦИИ ---
function genItem(tier, rarity, isBoss, adjName, typeName) {
    const type = typeName ? ITEM_TYPES.find(t => t.n === typeName) : ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)];
    const baseSet = type.base === 'weapon' ? WEAPON_BASE : (type.base === 'armor' ? SHIELD_BASE : AMULET_BASE); // ⚡ SHIELD -> ARMOR
    const rarData = RARITY.find(r => r.k === rarity) || RARITY[0];
    const b = baseSet[rarity] || baseSet.common;
    const adj = ADJ_DATA.find(a => a.n === adjName) || ADJ_DATA[0];
    
    const statMult = rarData.mult * (1 + (adj.bonus * 0.1));
    
    const atk = Math.floor(b.atk * statMult);
    const def = Math.floor(b.def * statMult);
    const hp = Math.floor(b.hp * statMult * 10);
    const luck = Math.floor(b.luck * statMult);

    const adjEn = {
        'Железный': 'iron', 'Стальной': 'steel', 'Серебряный': 'silver',
        'Рунический': 'runic', 'Тёмный': 'dark', 'Светлый': 'light',
        'Огненный': 'fire', 'Ледяной': 'ice', 'Грозовой': 'storm',
        'Древний': 'ancient', 'Кровавый': 'blood', 'Благословенный': 'blessed'
    }[adj.n] || 'iron';

    const typeEn = type.en || 'dagger'; // ⚡ Берем английское имя из ITEM_TYPES

    return {
        name: `${adj.n} ${type.n} +${tier}`,
        icon: type.icon,
        img: `${adjEn}_${typeEn}.png`,
        type: type.base,
        slot: type.base,
        rar: rarity,
        adj: adj.n,
        tier: tier,
        atk: atk,
        def: def,
        hp: hp,
        luck: luck,
        price: Math.floor((atk + def + hp + luck * 3) * (1 + tier * 0.1)) + 10
    };
}

function generateBossLoot(dungeon, diffKey, stage) {
    const loot = [];
    const adjList = (ADJ_BY_DUNGEON[dungeon.id] && ADJ_BY_DUNGEON[dungeon.id][diffKey]) || ['Железный'];
    const adj = adjList[Math.floor(Math.random() * adjList.length)];

    if (diffKey === 'bronze') {
        loot.push(genItem(0, 'improved', false, adj));
    } else if (diffKey === 'silver') {
        loot.push(genItem(0, 'rare', false, adj));
    } else if (diffKey === 'gold') {
        loot.push(genItem(0, 'rare', false, adj));
        if (Math.random() < 0.3) loot.push(genItem(0, 'unique', false, adj));
    }
    return loot;
}

// ⚡ ИСПРАВЛЕННАЯ ФУНКЦИЯ РАСЧЕТА СТАТОВ
function calcStats(p) {
    if (!p) return { atk: 10, def: 5, hpMax: 100, mpMax: 50, crit: 0.05 };

    const r = RACES[p.race] || RACES.human;
    const c = CLASSES[p.cls] || CLASSES.warrior;
    const st = p.stats || { hp:0, mp:0, atk:0, def:0, crit:0 };
    
    let hpMax = Math.floor((60 * r.hp * c.hp + st.hp * 18 * r.hp) * 10);
    let mpMax = Math.floor(30 * r.mp * c.mp + st.mp * 9 * r.mp);
    let atk = Math.floor(12 * r.atk * c.atk + st.atk * 3 * r.atk);
    let def = Math.floor(5 * r.def * c.def + st.def * 1.6 * r.def);
    let crit = Math.min(.6, r.crit + c.crit + st.crit * .01);

    if (p.equip) {
        for (const slot of ['weapon', 'armor', 'amulet']) {
            const item = p.equip[slot];
            if (item) {
                if (item.reqLvl && p.lvl < item.reqLvl) continue;
                atk += item.atk || 0;
                def += item.def || 0;
                hpMax += item.hp || 0;
                mpMax += item.mp || 0;
                crit += (item.luck ? item.luck / 100 : (item.crit || 0));
            }
        }
    }

    if (p.buffs) {
        const now = Date.now();
        if ((p.buffs.atkTime || 0) > now) atk += (p.buffs.atk || 0);
        if ((p.buffs.defTime || 0) > now) def += (p.buffs.def || 0);
        if ((p.buffs.hpTime || 0) > now) hpMax += (p.buffs.hp || 0);
    }

    return { hpMax, mpMax, atk, def, crit: Math.min(1, crit) };
}

function getSetBonus(equip, adjName) {
    if (!equip) return { count: 0, bonus: 0, type: '' };
    let count = 0, totalBonus = 0;
    const slots = ['weapon', 'armor', 'amulet'];

    for (const slot of slots) {
        const it = equip[slot];
        if (it && it.adj === adjName) {
            count++;
            if (adjName === 'Кровавый') {
                if (it.rar === 'common') totalBonus += 0.01;
                else if (it.rar === 'improved') totalBonus += 0.02;
                else if (it.rar === 'rare') totalBonus += 0.03;
                else if (it.rar === 'unique') totalBonus += 0.04;
                else if (it.rar === 'legend') totalBonus += 0.05;
            } else if (adjName === 'Тёмный' || adjName === 'Светлый' || adjName === 'Ледяной') {
                if (it.rar === 'common') totalBonus += 0.03;
                else if (it.rar === 'improved') totalBonus += 0.05;
                else if (it.rar === 'rare') totalBonus += 0.08;
                else if (it.rar === 'unique') totalBonus += 0.11;
                else if (it.rar === 'legend') totalBonus += 0.15;
            } else if (adjName === 'Огненный') {
                if (it.rar === 'common') totalBonus += 0.10;
                else if (it.rar === 'improved') totalBonus += 0.13;
                else if (it.rar === 'rare') totalBonus += 0.16;
                else if (it.rar === 'unique') totalBonus += 0.19;
                else if (it.rar === 'legend') totalBonus += 0.23;
            } else if (adjName === 'Грозовой') {
                if (it.rar === 'common') totalBonus += 0.10;
                else if (it.rar === 'improved') totalBonus += 0.12;
                else if (it.rar === 'rare') totalBonus += 0.14;
                else if (it.rar === 'unique') totalBonus += 0.16;
                else if (it.rar === 'legend') totalBonus += 0.18;
            }
        }
    }
    return { count, bonus: count >= 3 ? totalBonus : 0, type: count >= 3 ? adjName : '' };
}

module.exports = { 
    RACES,
    CLASSES,
    DUNGEONS, 
    generateBossLoot, 
    genItem,
    calcStats, 
    getSetBonus,
    GATHERING_DATA, 
    CRAFTING_DATA,
    ADJ_BY_DUNGEON
};
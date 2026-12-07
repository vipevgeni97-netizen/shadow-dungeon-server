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

// ... (DUNGEONS, RARITY, ADJ_DATA, ITEM_TYPES, WEAPON_BASE и т.д. остаются без изменений) ...
// (Я не буду их копировать, чтобы не загромождать ответ, они у тебя уже есть)

// ⚡ ПОЛНАЯ ЛОГИКА ВСЕХ 6 СЕТОВ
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
            } else if (adjName === 'Тёмный') {
                if (it.rar === 'common') totalBonus += 0.03;
                else if (it.rar === 'improved') totalBonus += 0.05;
                else if (it.rar === 'rare') totalBonus += 0.08;
                else if (it.rar === 'unique') totalBonus += 0.11;
                else if (it.rar === 'legend') totalBonus += 0.15;
            } else if (adjName === 'Светлый') {
                if (it.rar === 'common') totalBonus += 0.03;
                else if (it.rar === 'improved') totalBonus += 0.05;
                else if (it.rar === 'rare') totalBonus += 0.08;
                else if (it.rar === 'unique') totalBonus += 0.11;
                else if (it.rar === 'legend') totalBonus += 0.15;
            } else if (adjName === 'Ледяной') {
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
    return { count, bonus: count >= 3 ? totalBonus : 0 };
}

// ... (Остальные функции и экспорт остаются без изменений) ...
module.exports = { 
    DUNGEONS, 
    generateBossLoot, 
    genItem,
    calcStats, 
    getSetBonus,
    GATHERING_DATA, 
    CRAFTING_DATA,
    CLASSES
};
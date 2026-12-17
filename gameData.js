// gameData.js

const RACES = {
    human:{name:'Человек',icon:'🧑',desc:'+10% ко всему опыту.',hp:1,mp:1,atk:1,def:1,crit:.08,xp:1.1},
    elf:{name:'Эльф',icon:'🧝',desc:'+30% маны, +7% крита.',hp:.9,mp:1.3,atk:1.05,def:.9,crit:.15,xp:1},
    dwarf:{name:'Дворф',icon:'🧔',desc:'+25% HP, +20% защиты.',hp:1.25,mp:.9,atk:1,def:1.2,crit:.06,xp:1},
    orc:{name:'Орк',icon:'👹',desc:'+20% атаки, −10% маны.',hp:1.05,mp:.9,atk:1.2,def:.95,crit:.07,xp:1}
};

const CLASSES = {
    warrior:{name:'Воин',icon:'⚔️',desc:'Высокие HP и защита.',hp:1.35,mp:.8,atk:1.1,def:1.35,crit:.05, skills:[
        {id:'power',name:'Мощный удар',icon:'💥',mult:1.9,cost:12,reqLvl:1},
        {id:'execute',name:'Казнь',icon:'🪓',mult:3.2,cost:20,reqLvl:5},
        {id:'w_def',name:'Стойка защиты',icon:'🛡️',type:'buff',buff:'def',val:30,cost:15,reqLvl:8,cd:15},
        {id:'w_hp',name:'Крик жизни',icon:'❤️',type:'buff',buff:'hp',val:200,cost:20,reqLvl:10,cd:20}
    ]},
    archer:{name:'Лучник',icon:'🏹',desc:'Высокий крит и атака.',hp:1,mp:1,atk:1.2,def:.9,crit:.22, skills:[
        {id:'double',name:'Двойной выстрел',icon:'🎯',mult:.9,cost:14,hits:2,reqLvl:1},
        {id:'aim',name:'Прицельный',icon:'🏹',mult:2.7,cost:26,reqLvl:6},
        {id:'a_atk',name:'Взгляд хищника',icon:'⚔️',type:'buff',buff:'atk',val:30,cost:18,reqLvl:8,cd:15},
        {id:'a_aoe',name:'Град стрел',icon:'🌪️',type:'aoe',mult:1.2,cost:30,reqLvl:10,cd:20}
    ]},
    mage:{name:'Маг',icon:'🔮',desc:'Огромная мана и урон.',hp:.8,mp:1.5,atk:1.3,def:.75,crit:.1, skills:[
        {id:'fireball',name:'Огненный шар',icon:'🔥',mult:2.4,cost:16,reqLvl:1},
        {id:'frost',name:'Ледяная стрела',icon:'❄️',mult:1.7,cost:13,freeze:.3,reqLvl:4},
        {id:'arcane',name:'Взрыв',icon:'💫',mult:1.2,cost:30,aoe:true,reqLvl:8},
        {id:'m_meteor',name:'Метеор',icon:'☄️',mult:2.5,cost:40,aoe:true,reqLvl:10,cd:20}
    ]},
    priest:{name:'Жрец',icon:'✨',desc:'Лечит и бьёт светом.',hp:1.1,mp:1.3,atk:.95,def:1.1,crit:.06, skills:[
        {id:'heal',name:'Исцеление',icon:'💚',heal:0.07,cost:3,reqLvl:1},
        {id:'smite',name:'Кара',icon:'⚡',mult:1.8,cost:12,reqLvl:3},
        {id:'p_curse',name:'Проклятие',icon:'💀',type:'dot',mult:0.8,duration:3,cost:15,reqLvl:8,cd:15},
        {id:'p_massheal',name:'Массовый хил',icon:'✨',type:'massheal',heal:.25,cost:25,reqLvl:10,cd:25}
    ]}
};

const DUNGEONS = [
    { id: 1, name: 'Тёмные катакомбы', reqLvl: 1, mult: 1, count: 10, mobs: ['Скелет-разведчик', 'Скелет-жрец', 'Зомби', 'Гниющий паук', 'Пещерная жаба'], micons: ['💀', '🧙', '🧟', '🕷️', '🐸'], waves: [{count:2,note:'Разминка.'}, {count:3,note:'Скелет-жрец лечит.'}, {count:3,note:'Пауки и жабы.'}], boss: 'Жироклык, вожак крыс', bicon: '🐀', skullRange:[2,15], cd: 15*60*1000 },
    { id: 2, name: 'Забытые шахты', reqLvl: 3, mult: 1.7, count: 12, mobs: ['Гоблин-вор', 'Каменный голем', 'Паук-ядерник', 'Гнолл', 'Теневой змей'], micons: ['👺', '🗿', '🕷️', '👹', '🐍'], waves: [{count:2,note:'Воры и гноллы.'}, {count:3,note:'Голем.'}, {count:4,note:'Змей.'}], boss: 'Король гоблинов Крибл', bicon: '👑', skullRange:[6,30], cd: 20*60*1000 },
    { id: 3, name: 'Логово разбойников', reqLvl: 6, mult: 2.5, count: 14, mobs: ['Разбойник', 'Наёмник', 'Бандит-лучник', 'Головорез', 'Плут'], micons: ['🗡️', '⚔️', '🏹', '🔨', '🎭'], waves: [{count:3,note:'Плуты.'}, {count:3,note:'Лучники!'}, {count:4,note:'Головорезы.'}], boss: 'Атаман Кровавый Рожок', bicon: '🪝', skullRange:[12,45], cd: 30*60*1000 },
    { id: 4, name: 'Расколотый храм', reqLvl: 9, mult: 3.5, count: 16, mobs: ['Тёмный жрец', 'Ослеплённый паладин', 'Служитель тьмы', 'Светлый элементаль', 'Еретик'], micons: ['🧙', '🛡️', '👤', '✨', '🔥'], waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}], boss: 'Падший епископ', bicon: '⛪', skullRange:[15,35], cd: 45*60*1000, stages: [{name:'Этап 1: Врата Света', mult:3.5, boss:'Падший епископ', bicon:'⛪'}, {name:'Этап 2: Логово Тьмы', mult:4.0, boss:'Владыка Бездны', bicon:'👁️'}] },
    { id: 5, name: 'Огненные глубины', reqLvl: 12, mult: 4.0, count: 16, mobs: ['Лавовый элементаль', 'Ифрит', 'Огненный змей', 'Демон', 'Пепельный голем'], micons: ['🔥', '👺', '🐍', '😈', '🗿'], waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}], boss: 'Повелитель Пламени', bicon: '🐉', skullRange:[20,45], cd: 45*60*1000, stages: [{name:'Этап 1: Пламя', mult:4.0, boss:'Повелитель Пламени', bicon:'🐉'}, {name:'Этап 2: Вечная мерзлота', mult:4.5, boss:'Ледяная Королева', bicon:'❄️'}, {name:'Этап 3: Гнев Небес', mult:5.0, boss:'Повелитель Грозы', bicon:'⚡'}] },
    { id: 6, name: 'Руины цивилизации', reqLvl: 15, mult: 4.5, count: 18, mobs: ['Древний страж', 'Мумия', 'Проклятый идол', 'Каменная горгулья', 'Дух-хранитель'], micons: ['🗿', '🧟', '🗿', '🦇', '👻'], waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}], boss: 'Первый Император', bicon: '👑', skullRange:[25,55], cd: 50*60*1000, stages: [{name:'Этап 1: Залы', mult:4.5, boss:'Каменный Колосс', bicon:'🗿'}, {name:'Этап 2: Усыпальница', mult:5.0, boss:'Жрец-Мумия', bicon:'🧟'}, {name:'Этап 3: Трон', mult:5.5, boss:'Первый Император', bicon:'👑'}] },
    { id: 7, name: 'Замок вампиров', reqLvl: 18, mult: 5.0, count: 20, mobs: ['Вампир-слуга', 'Кровавая дева', 'Призрак замка', 'Гарпия', 'Упырь'], micons: ['🧛', '👩‍🦰', '👻', '🦅', '🧟'], waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}], boss: 'Граф Носферату', bicon: '🧛‍♂️', skullRange:[30,65], cd: 60*60*1000, stages: [{name:'Этап 1: Врата', mult:5.0, boss:'Мажордом-Упырь', bicon:'🧟'}, {name:'Этап 2: Бальный зал', mult:5.5, boss:'Граф Носферату', bicon:'🧛‍♂️'}] },
    { id: 8, name: 'Сердце Теней', reqLvl: 21, mult: 5.5, count: 22, mobs: ['Теневой охотник', 'Призрак', 'Лич', 'Страж бездны', 'Некромант'], micons: ['👤', '👻', '💀', '🛡️', '🧙'], waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}], boss: 'Владыка Теней', bicon: '💀', skullRange:[40,80], cd: 70*60*1000, stages: [{name:'Этап 1: Преддверие', mult:5.5, boss:'Страж Бездны', bicon:'🛡️'}, {name:'Этап 2: Костяной трон', mult:6.0, boss:'Король-Лич', bicon:'☠️'}, {name:'Этап 3: Бездна', mult:6.5, boss:'Владыка Теней', bicon:'💀'}] }
];

const RARITY = [
    { k: 'grey', n: 'Потрёпанный', m: .6, c: 'r-grey' },
    { k: 'common', n: 'Обычный', m: .9, c: 'r-common' },
    { k: 'improved', n: 'Улучшенный', m: 1.1, c: 'r-improved' },
    { k: 'rare', n: 'Редкий', m: 1.3, c: 'r-rare' },
    { k: 'unique', n: 'Уникальный', m: 1.8, c: 'r-unique' },
    { k: 'legend', n: 'Легендарный', m: 2.5, c: 'r-legend' }
];

const ADJ_DATA = [
    { n: 'Железный', en: 'iron', bonus: 3, reqLvl: 1 },
    { n: 'Стальной', en: 'steel', bonus: 5, reqLvl: 2 },
    { n: 'Серебряный', en: 'silver', bonus: 7, reqLvl: 4 },
    { n: 'Рунический', en: 'runic', bonus: 10, reqLvl: 6 },
    { n: 'Тёмный', en: 'dark', bonus: 12, reqLvl: 8 },
    { n: 'Светлый', en: 'light', bonus: 14, reqLvl: 10 },
    { n: 'Огненный', en: 'fire', bonus: 16, reqLvl: 12 },
    { n: 'Ледяной', en: 'ice', bonus: 18, reqLvl: 14 },
    { n: 'Грозовой', en: 'storm', bonus: 20, reqLvl: 16 },
    { n: 'Древний', en: 'ancient', bonus: 22, reqLvl: 18 },
    { n: 'Кровавый', en: 'blood', bonus: 24, reqLvl: 20 },
    { n: 'Благословенный', en: 'blessed', bonus: 30, reqLvl: 20 }
];

const ITEM_TYPES = [ 
    {slot:'weapon', n:'Кинжал', icon:'🗡️', cls:'warrior', base:'weapon', en:'dagger'}, 
    {slot:'weapon', n:'Лук', icon:'🏹', cls:'archer', base:'weapon', en:'bow'}, 
    {slot:'weapon', n:'Посох', icon:'🪄', cls:'mage', base:'weapon', en:'staff'}, 
    {slot:'weapon', n:'Булава', icon:'🔨', cls:'priest', base:'weapon', en:'mace'},
    {slot:'armor', n:'Щит', icon:'🛡️', base:'shield', en:'shield'}, 
    {slot:'amulet', n:'Ожерелье', icon:'📿', base:'amulet', en:'amulet'}
];

const WEAPON_BASE = { common:{atk:10,def:4,hp:10,luck:0}, improved:{atk:15,def:10,hp:20,luck:5}, rare:{atk:27,def:16,hp:35,luck:7}, unique:{atk:42,def:25,hp:60,luck:11} };
const SHIELD_BASE = { common:{atk:3,def:10,hp:25,luck:0}, improved:{atk:4,def:14,hp:34,luck:0}, rare:{atk:5,def:18,hp:43,luck:0}, unique:{atk:6,def:22,hp:52,luck:0} };
const AMULET_BASE = { common:{atk:7,def:5,hp:5,luck:5}, improved:{atk:9,def:7,hp:7,luck:7}, rare:{atk:12,def:9,hp:9,luck:9}, unique:{atk:16,def:12,hp:12,luck:12} };

const TUTORIAL_STEPS = [
 { id:'stats', title:'Распределите очки характеристик', desc:'Персонаж → потратьте 1 очко.', reward:{silver:200},
   isDone:()=>((S.stats.atk||0)+(S.stats.def||0)+(S.stats.hp||0)+(S.stats.mp||0)+(S.stats.crit||0))>0 },

 { id:'inventory', title:'Загляните в инвентарь', desc:'Главная → Инвентарь → откройте предмет.', reward:{silver:100, potion_hp:1},
   isDone:()=>!!(S.flags && S.flags.openedInventory) },

 { id:'equip', title:'Экипируйте оружие', desc:'Инвентарь → предмет → «Надеть».', reward:{silver:150},
   isDone:()=>!!(S.equip.weapon || S.equip.armor || S.equip.amulet) },

 { id:'skill', title:'Прокачайте умение', desc:'Персонаж → улучшите умение.', reward:{silver:200, skull:10},
   isDone:()=>Object.entries(S.skillLv||{}).some(([id,lv])=>{const sk=CLASSES[S.cls].skills.find(s=>s.id===id);return sk&&lv>(sk.reqLvl<=1?1:0)}) },

 { id:'rift', title:'Убейте монстра в разломе', desc:'Главная → Разлом → победите врага.', reward:{silver:150, xp:50},
   isDone:()=>(S.riftTotalKills||0)>0 },

 { id:'potions', title:'Используйте зелье в бою', desc:'В бою нажмите 🧪 HP или 🔷 MP.', reward:{silver:100, potion_hp:2},
   isDone:()=>!!(S.flags && S.flags.usedPotionInCombat) },

 { id:'tavern', title:'Возьмите заказ', desc:'Таверна → «Взять».', reward:{silver:150, xp:50},
   isDone:()=>(S.quests||[]).length>0 },

 { id:'bounty', title:'Выполните заказ', desc:'Таверна → активный заказ → «В бой» → победите.', reward:{silver:200, xp:100},
   isDone:()=>(S.flags && S.flags.bountyCompleted) },

 { id:'shop', title:'Загляните в лавку', desc:'Главная → Лавка.', reward:{silver:100},
   isDone:()=>!!(S.flags && S.flags.visitedShop) },



 { id:'dungeon', title:'Пройдите подземелье', desc:'Подземелья → победите босса.', reward:{silver:500, skull:20, xp:150},
   isDone:()=>Object.keys(S.done||{}).length>0 },

 { id:'forge', title:'Поднимите тир вещи', desc:'Кузница → улучшите предмет (бесплатно в обучении).', reward:{silver:150, skull:5},
   isDone:()=>{const chk=it=>it&&it.tier>1;return chk(S.equip.weapon)||chk(S.equip.armor)||chk(S.equip.amulet)||(S.inv||[]).some(chk)} },
{ id:'party', title:'Создайте группу', desc:'Главная → Группа → выберите подземелье → «Создать группу».', reward:{silver:300, xp:200},
   isDone:()=>!!(S.party && S.party.id) },


 
 { id:'professions', title:'Начните добычу в Мастерской', desc:'Мастерская → Горное дело → «Начать добычу».', reward:{silver:200, xp:100},
   isDone:()=>{const prof=S.professions&&S.professions.mining;return !!(prof&&prof.activeAction)} }
];

const QUEST_MOBS = [
    {n:'Дикий волк',i:'🐺'}, {n:'Лесной гоблин',i:'👺'}, {n:'Огромный медведь',i:'🐻'},
    {n:'Горный тролль',i:'🧌'}, {n:'Ядовитая змея',i:'🐍'}
];

const QUEST_BOSSES = [
    {n:'Кровожадный оборотень',i:'🐺'}, {n:'Древний мимик',i:'📦'}, {n:'Бешеный минотавр',i:'🐂'},
    {n:'Король-скелет',i:'☠️'}, {n:'Ледяной великан',i:'🧊'}
];

const QUEST_CHAINS = [
 { id:'wolf_trail', reqLvl:4, name:'Волчья тропа', icon:'🐺', desc:'Следы ведут в глубину леса.',
   reward:{silver:170, xp:200},
   quests:[
     { type:'hunt',  mob:{n:'Дикий волк',i:'🐺'},   need:2, gold:20, xp:70, title:'Убить 2 × Дикий волк' },
     { type:'hunt',  mob:{n:'Лесной гоблин',i:'👺'}, need:2, gold:50, xp:90, title:'Убить 2 × Лесной гоблин' },
     { type:'bounty',mob:{n:'Вожак стаи',i:'🐺'},    need:1, gold:100, xp:200, title:'Убить вожака стаи' }
   ]},
 { id:'lost_miner', reqLvl:7, name:'Пропавший шахтёр', icon:'⛏️', desc:'Шахтёр не вернулся.',
   reward:{silver:180, xp:400, skull:5},
   quests:[
     { type:'hunt',  mob:{n:'Горный тролль',i:'🧌'}, need:3, gold:30, xp:140, title:'Убить 3 × Горный тролль' },
     { type:'hunt',  mob:{n:'Ядовитая змея',i:'🐍'}, need:2, gold:40, xp:160, title:'Убить 2 × Ядовитая змея' },
     { type:'bounty',mob:{n:'Минотавр-надзиратель',i:'🐂'}, need:1, gold:110, xp:300, title:'Убить Минотавра' }
   ]},
 { id:'undead_rise', reqLvl:10, name:'Восстание мёртвых', icon:'💀', desc:'Некромант собирает армию.',
   reward:{silver:200, xp:800, skull:15},
   quests:[
     { type:'hunt',  mob:{n:'Огромный медведь',i:'🐻'}, need:3, gold:50, xp:220, title:'Убить 3 × Медведь' },
     { type:'hunt',  mob:{n:'Лесной гоблин',i:'👺'},    need:3, gold:500, xp:240, title:'Убить 3 × Гоблин' },
     { type:'bounty',mob:{n:'Король-скелет',i:'☠️'},    need:1, gold:100, xp:500, title:'Убить Короля-скелета' }
   ]},
 { id:'winter_breath', reqLvl:12, name:'Дыхание зимы', icon:'❄️', desc:'Великаны идут на юг.',
   reward:{silver:200, xp:1200, skull:25},
   quests:[
     { type:'hunt',  mob:{n:'Горный тролль',i:'🧌'},    need:3, gold:45, xp:280, title:'Убить 3 × Тролль' },
     { type:'hunt',  mob:{n:'Дикий волк',i:'🐺'},       need:3, gold:43, xp:300, title:'Убить 3 × Волк' },
     { type:'hunt',  mob:{n:'Огромный медведь',i:'🐻'}, need:2, gold:46, xp:320, title:'Убить 2 × Медведь' },
     { type:'bounty',mob:{n:'Ледяной великан',i:'🧊'},  need:1, gold:60,xp:700, title:'Убить Ледяного великана' }
   ]},
 { id:'demon_gate', reqLvl:14, name:'Врата Бездны', icon:'🔥', desc:'Демоны прорываются наружу.',
   reward:{silver:215, xp:2000, skull:40},
   quests:[
     { type:'hunt',  mob:{n:'Ядовитая змея',i:'🐍'},    need:4, gold:40, xp:320, title:'Убить 4 × Змея' },
     { type:'hunt',  mob:{n:'Горный тролль',i:'🧌'},    need:4, gold:55, xp:350, title:'Убить 4 × Тролль' },
     { type:'hunt',  mob:{n:'Огромный медведь',i:'🐻'}, need:3, gold:70, xp:380, title:'Убить 3 × Медведь' },
     { type:'bounty',mob:{n:'Владыка демонов',i:'😈'},  need:1, gold:50,xp:900, title:'Убить Владыку демонов' }
   ]},
 { id:'shadow_lord', reqLvl:16, name:'Тень над миром', icon:'🌑', desc:'Финальная битва.',
   reward:{silver:320, xp:3500, skull:60},
   quests:[
     { type:'hunt',  mob:{n:'Лесной гоблин',i:'👺'},    need:5, gold:35, xp:420, title:'Убить 5 × Гоблин' },
     { type:'hunt',  mob:{n:'Дикий волк',i:'🐺'},       need:5, gold:75, xp:450, title:'Убить 5 × Волк' },
     { type:'hunt',  mob:{n:'Ядовитая змея',i:'🐍'},    need:5, gold:80, xp:480, title:'Убить 5 × Змея' },
     { type:'hunt',  mob:{n:'Горный тролль',i:'🧌'},    need:5, gold:85, xp:520, title:'Убить 5 × Тролль' },
     { type:'bounty',mob:{n:'Аватар Тьмы',i:'👁️'},     need:1, gold:55,xp:1400, title:'Убить Аватара Тьмы' }
   ]}
];

function ceil(n){ return Math.ceil(n - 1e-9); }
function tierMult(tier){ return 1 + tier * 0.10; }

function genItem(tier, forceRar, starter, adjName, forceType, playerClass) {
    tier = Math.max(0, Math.min(6, tier || 0));
    const rk = forceRar || 'common';
    const rarObj = RARITY.find(x => x.k === rk) || RARITY.find(x => x.k === 'common');
    const rkSafe = rarObj.k;
    let type;
    
    if (starter) { 
        const cls = playerClass || 'warrior';
        const clsMap = { warrior: 'Кинжал', archer: 'Лук', mage: 'Посох', priest: 'Булава' };
        const targetName = clsMap[cls] || 'Кинжал';
        type = ITEM_TYPES.find(t => t.slot === 'weapon' && t.n === targetName) || ITEM_TYPES[0];
    } else if (forceType) { 
        type = ITEM_TYPES.find(t => t.en === forceType) || ITEM_TYPES[0];
    } else { 
        type = ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)];
    }

    const baseRk = (rkSafe === 'legend') ? 'unique' : rkSafe;
    const baseSet = type.base === 'weapon' ? WEAPON_BASE : type.base === 'shield' ? SHIELD_BASE : AMULET_BASE;
    const base = baseSet[baseRk] || baseSet.common;
    
    let adjObj;
    if (adjName) { adjObj = ADJ_DATA.find(a => a.n === adjName) || ADJ_DATA[0]; }
    else if (starter) { adjObj = ADJ_DATA[0]; }
    else { const nm = ADJ_DATA[Math.floor(Math.random() * ADJ_DATA.length)].n; adjObj = ADJ_DATA.find(a => a.n === nm) || ADJ_DATA[0]; }
    
    const bonus = adjObj.bonus;
    const tm = tierMult(tier);
    const atk = ceil((base.atk + bonus) * tm);
    const def = ceil((base.def + bonus) * tm);
    const hp = ceil((base.hp + bonus) * tm * 10);
    const luck = ceil(((base.luck || 0) + bonus) * tm);
    
    const it = {
        id: Date.now() + Math.random(),
        tier, rar: rkSafe, slot: type.slot, icon: type.icon, 
        img: `${adjObj.en}_${type.en}.png`, 
        name: `${adjObj.n} ${type.n} +${tier}`,
        adj: adjObj.n, reqLvl: adjObj.reqLvl,
        atk, def, hp, luck
    };
    
    if (type.slot === 'weapon' && type.cls) it.cls = type.cls;
    if (!it.luck) delete it.luck;
    
    const statSum = it.atk + it.def + it.hp + (it.luck || 0) * 3;
    const rarIdx = RARITY.findIndex(r => r.k === rkSafe);
    it.price = Math.floor(statSum * (1 + rarIdx * 0.5) * (1 + tier * 0.15));
    
    return it;
}

function baseStats(p) {
    const r = RACES[p.race], c = CLASSES[p.cls], st = p.stats || { hp:0, mp:0, atk:0, def:0, crit:0 };
    return { 
        hpMax: Math.floor((60 * r.hp * c.hp + st.hp * 18 * r.hp) * 10), 
        mpMax: Math.floor(30 * r.mp * c.mp + st.mp * 9 * r.mp), 
        atk: Math.floor(12 * r.atk * c.atk + st.atk * 3 * r.atk), 
        def: Math.floor(5 * r.def * c.def + st.def * 1.6 * r.def), 
        crit: Math.min(.6, r.crit + c.crit + st.crit * .01) 
    };
}

function gearStats(p) {
    let atk = 0, def = 0, hpB = 0, mpB = 0, crit = 0;
    for (const s of ['weapon', 'armor', 'amulet']) {
        const it = p.equip[s];
        if (!it) continue;
        if (it.reqLvl && p.lvl < it.reqLvl) continue;
        atk += it.atk || 0;
        def += it.def || 0;
        hpB += it.hp || 0;
        mpB += it.mp || 0;
        crit += (it.luck ? it.luck / 100 : (it.crit || 0));
    }
    return { atk, def, hpB, mpB, crit };
}

function calcStats(p) {
    const b = baseStats(p), g = gearStats(p);
    let atk = b.atk + g.atk;
    let def = b.def + g.def;
    let hpMax = b.hpMax + g.hpB;
    let mpMax = b.mpMax + g.mpB;
    
    if (p.buffs) {
        const now = Date.now();
        if ((p.buffs.atkTime || 0) > now) atk += (p.buffs.atk || 0);
        if ((p.buffs.defTime || 0) > now) def += (p.buffs.def || 0);
        if ((p.buffs.hpTime || 0) > now) hpMax += (p.buffs.hp || 0);
        if ((p.buffs.mpTime || 0) > now) mpMax += (p.buffs.mp || 0);
        
        // ⚡ БАФФ МЕНЕДЖЕРА (Работает ТОЛЬКО по времени сервера)
        if ((p.buffs.managerTime || 0) > now) {
            atk = Math.floor(atk * 1.2);
            def = Math.floor(def * 1.2);
            hpMax = Math.floor(hpMax * 1.2);
            mpMax = Math.floor(mpMax * 1.2);
        }
    }
    return { hpMax: hpMax, mpMax: mpMax, atk: atk, def: def, crit: Math.min(1, b.crit + g.crit) };
}
function getSetBonus(equip, adjName) {
    if (!equip) return { count: 0, bonus: 0 };
    let count = 0;
    let totalBonus = 0;
    const slots = ['weapon', 'armor', 'amulet'];

    for (const slot of slots) {
        const it = equip[slot];
        if (it && it.adj === adjName) {
            count++;
            if (adjName === 'Тёмный') {
                if (it.rar === 'grey' || it.rar === 'common') totalBonus += 0.03;
                else if (it.rar === 'improved') totalBonus += 0.05;
                else if (it.rar === 'rare') totalBonus += 0.08;
                else if (it.rar === 'unique') totalBonus += 0.11;
                else if (it.rar === 'legend') totalBonus += 0.15;
            } else if (adjName === 'Светлый') {
                if (it.rar === 'grey' || it.rar === 'common') totalBonus += 0.03;
                else if (it.rar === 'improved') totalBonus += 0.05;
                else if (it.rar === 'rare') totalBonus += 0.08;
                else if (it.rar === 'unique') totalBonus += 0.11;
                else if (it.rar === 'legend') totalBonus += 0.15;
            } else if (adjName === 'Кровавый') {
                if (it.rar === 'grey' || it.rar === 'common') totalBonus += 0.01;
                else if (it.rar === 'improved') totalBonus += 0.02;
                else if (it.rar === 'rare') totalBonus += 0.03;
                else if (it.rar === 'unique') totalBonus += 0.04;
                else if (it.rar === 'legend') totalBonus += 0.05;
            } else if (adjName === 'Ледяной') {
                if (it.rar === 'grey' || it.rar === 'common') totalBonus += 3;
                else if (it.rar === 'improved') totalBonus += 5;
                else if (it.rar === 'rare') totalBonus += 8;
                else if (it.rar === 'unique') totalBonus += 11;
                else if (it.rar === 'legend') totalBonus += 15;
            } else if (adjName === 'Огненный') {
                if (it.rar === 'grey' || it.rar === 'common') totalBonus += 0.10;
                else if (it.rar === 'improved') totalBonus += 0.13;
                else if (it.rar === 'rare') totalBonus += 0.16;
                else if (it.rar === 'unique') totalBonus += 0.19;
                else if (it.rar === 'legend') totalBonus += 0.23;
            } else if (adjName === 'Грозовой') {
                if (it.rar === 'grey' || it.rar === 'common') totalBonus += 0.10;
                else if (it.rar === 'improved') totalBonus += 0.12;
                else if (it.rar === 'rare') totalBonus += 0.14;
                else if (it.rar === 'unique') totalBonus += 0.16;
                else if (it.rar === 'legend') totalBonus += 0.18;
            }
        }
    }
    if (count >= 3) {
        return { count, bonus: totalBonus };
    }
    return { count, bonus: 0 };
}

// ⚡ Генератор префиксов по подземельям и этапам
function getAdjForDungeon(dungeonId, stage = 0) {
    // 1. Тёмные катакомбы (1)
    if (dungeonId === 1) {
        return Math.random() < 0.7 ? 'Железный' : 'Стальной';
    }
    // 2. Забытые шахты (2)
    if (dungeonId === 2) {
        return 'Серебряный';
    }
    // 3. Логово разбойников (3)
    if (dungeonId === 3) {
        return 'Рунический';
    }
    // 4. Расколотый храм (4)
    if (dungeonId === 4) {
        return stage === 0 ? 'Тёмный' : 'Светлый';
    }
    // 5. Огненные глубины (5)
    if (dungeonId === 5) {
        if (stage === 0) return 'Огненный';
        if (stage === 1) return 'Ледяной';
        return 'Грозовой';
    }
    // 6. Руины цивилизации (6)
    if (dungeonId === 6) {
        return 'Древний';
    }
    // 7. Замок вампиров (7)
    if (dungeonId === 7) {
        return 'Кровавый';
    }
    // 8. Сердце Теней (8)
    if (dungeonId === 8) {
        return 'Благословенный';
    }
    
    return 'Железный'; // По умолчанию
}

module.exports = { 
    RACES,
    CLASSES,
    DUNGEONS, 
    genItem,
    calcStats, 
    getSetBonus,
    TUTORIAL_STEPS,
    QUEST_MOBS,
    QUEST_BOSSES,
    QUEST_CHAINS,
    getAdjForDungeon, // ⚡ Экспортируем новую функцию
    GATHERING_DATA: {
        mining: [
            { id: "copper_ore", name: "Медь", lvl: 1, timeSec: 3600, min: 3, max: 10, xp: 10 },
            { id: "iron_ore", name: "Железо", lvl: 3, timeSec: 7200, min: 3, max: 10, xp: 15 },
            { id: "platinum_ore", name: "Платина", lvl: 5, timeSec: 9000, min: 3, max: 10, xp: 20 }
        ],
        herbalism: [
            { id: "wormwood", name: "Полынь", lvl: 1, timeSec: 3600, min: 3, max: 10, xp: 10 },
            { id: "yarrow", name: "Тысячелистник", lvl: 3, timeSec: 7200, min: 3, max: 10, xp: 15 },
            { id: "sage", name: "Шалфей", lvl: 5, timeSec: 9000, min: 3, max: 10, xp: 20 }
        ]
    }, 
    CRAFTING_DATA: {
        smelting: [
            { id: "copper_ingot", name: "Слиток меди", lvl: 1, timeSec: 600, mats: { copper_ore: 3 } },
            { id: "iron_ingot", name: "Слиток железа", lvl: 3, timeSec: 900, mats: { iron_ore: 3, copper_ore: 2 } },
            { id: "platinum_ingot", name: "Слиток платины", lvl: 5, timeSec: 1200, mats: { platinum_ore: 3, iron_ore: 2, copper_ore: 1 } }
        ],
        alchemy: [
            { id: "potion_attack", name: "Настойка полыни (+20 атк)", lvl: 1, timeSec: 300, mats: { wormwood: 3 } },
            { id: "potion_defense", name: "Настойка тысячелистника (+20 защ)", lvl: 3, timeSec: 300, mats: { yarrow: 3 } },
            { id: "potion_health", name: "Настойка шалфея (+500 хп)", lvl: 5, timeSec: 300, mats: { sage: 3 } },

            { id: "potion_mana_elixir", name: "Элексир Маны (+20 MP на 10 мин)", lvl: 1, timeSec: 300, mats: { potion_mp: 2, eye: 5 } },
            { id: "potion_hp_big", name: "Большое зелье здоровья (750 HP)", lvl: 1, timeSec: 600, mats: { potion_hp: 2, wing: 5 } },
            { id: "potion_mp_big", name: "Большое зелье маны (50 MP)", lvl: 1, timeSec: 600, mats: { potion_mp: 2, horn: 5 } }
        ]
    }
};
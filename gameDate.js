// gameData.js
const DUNGEONS = [
 {id:1,name:'Тёмные катакомбы',icon:'⚰️',reqLvl:1,count:10,mult:1, mobs:['Скелет-разведчик','Скелет-жрец','Зомби','Гниющий паук','Пещерная жаба'], micons:['💀','🧙','🧟','🕷️','🐸'], boss:'Жироклык, вожак крыс',bicon:'🐀', waves:[{count:2,note:'Разминка.'},{count:3,note:'Скелет-жрец лечит.'},{count:3,note:'Пауки и жабы.'}], skullRange:[2,15]},
 {id:2,name:'Забытые шахты',icon:'⛏️',reqLvl:3,count:12,mult:1.7, mobs:['Гоблин-вор','Каменный голем','Паук-ядерник','Гнолл','Теневой змей'], micons:['👺','🗿','🕷️','👹','🐍'], boss:'Король гоблинов Крибл',bicon:'👑', waves:[{count:2,note:'Воры и гноллы.'},{count:3,note:'Голем.'},{count:4,note:'Змей.'}], skullRange:[6,30]},
 {id:3,name:'Логово разбойников',icon:'🏴‍☠️',reqLvl:6,count:14,mult:2.5, mobs:['Разбойник','Наёмник','Бандит-лучник','Головорез','Плут'], micons:['🗡️','⚔️','🏹','🔨','🎭'], boss:'Атаман Кровавый Рожок',bicon:'🪝', waves:[{count:3,note:'Плуты.'},{count:3,note:'Лучники!'},{count:4,note:'Головорезы.'}], skullRange:[12,45]},
 {id:4,name:'Расколотый храм',icon:'🕍',reqLvl:9,count:16,mult:3.5, mobs:['Тёмный жрец','Ослеплённый паладин','Служитель тьмы','Светлый элементаль','Еретик'], micons:['🧙','🛡️','👤','✨','🔥'], boss:'Падший епископ',bicon:'⛪', waves:[{count:3,note:'Смешанная волна.'},{count:4,note:'Служители.'},{count:4,note:'Еретики.'}], skullRange:[20,60]},
 {id:5,name:'Огненные глубины',icon:'🌋',reqLvl:12,count:16,mult:4.0, mobs:['Лавовый элементаль','Ифрит','Огненный змей','Демон','Пепельный голем'], micons:['🔥','👺','🐍','😈','🗿'], boss:'Повелитель Пламени',bicon:'🐉', waves:[{count:3,note:'Элементали.'},{count:4,note:'Демоны.'},{count:4,note:'Големы.'}], skullRange:[30,80]},
 {id:6,name:'Руины цивилизации',icon:'🏛️',reqLvl:15,count:18,mult:4.5, mobs:['Древний страж','Мумия','Проклятый идол','Каменная горгулья','Дух-хранитель'], micons:['🗿','🧟','🗿','🦇','👻'], boss:'Первый Император',bicon:'👑', waves:[{count:4,note:'Стражи.'},{count:4,note:'Мумии.'},{count:5,note:'Гаргульи.'}], skullRange:[40,100]},
 {id:7,name:'Замок вампиров',icon:'🏰',reqLvl:18,count:20,mult:5.0, mobs:['Вампир-слуга','Кровавая дева','Призрак замка','Гарпия','Упырь'], micons:['🧛','👩‍🦰','👻','🦅','🧟'], boss:'Граф Носферату',bicon:'🧛‍♂️', waves:[{count:4,note:'Слуги.'},{count:5,note:'Призраки.'},{count:5,note:'Упыри.'}], skullRange:[50,120]},
 {id:8,name:'Сердце Теней',icon:'💀',reqLvl:21,count:22,mult:5.5, mobs:['Теневой охотник','Призрак','Лич','Страж бездны','Некромант'], micons:['👤','👻','💀','🛡️','🧙'], boss:'Владыка Теней',bicon:'💀', waves:[{count:5,note:'Охотники.'},{count:5,note:'Нежить.'},{count:6,note:'Стражи.'}], skullRange:[70,150]}
];

const RARITY = [
    {k:'grey',n:'Потрёпанный',m:.6,c:'r-grey'}, {k:'common',n:'Обычный',m:.9,c:'r-common'}, 
    {k:'improved',n:'Улучшенный',m:1.1,c:'r-improved'}, {k:'rare',n:'Редкий',m:1.3,c:'r-rare'}, 
    {k:'unique',n:'Уникальный',m:1.8,c:'r-unique'}, {k:'legend',n:'Легендарный',m:2.5,c:'r-legend'}
];

const ADJ_DATA = [
    {n:'Железный', en:'iron',bonus:3,reqLvl:1}, {n:'Стальной', en:'steel',bonus:5,reqLvl:2},
    {n:'Серебряный',en:'silver',bonus:7,reqLvl:4}, {n:'Рунический', en:'runic',bonus:10,reqLvl:6},
    {n:'Тёмный',en:'dark',bonus:12,reqLvl:8}, {n:'Светлый',en:'light',bonus:14,reqLvl:10},
    {n:'Огненный',en:'fire',bonus:16,reqLvl:12}, {n:'Ледяной',en:'ice',bonus:18,reqLvl:14},
    {n:'Грозовой',en:'storm',bonus:20,reqLvl:16}, {n:'Древний',en:'ancient',bonus:22,reqLvl:18},
    {n:'Кровавый',en:'blood',bonus:24,reqLvl:20}, {n:'Благословенный',en:'blessed',bonus:30,reqLvl:20}
];
const ADJ_ALL = ADJ_DATA.map(a=>a.n);

const ITEM_TYPES = [ 
    {slot:'weapon',n:'Кинжал',icon:'🗡️',cls:'warrior',base:'weapon', en:'dagger'}, 
    {slot:'weapon',n:'Лук',icon:'🏹',cls:'archer',base:'weapon', en:'bow'}, 
    {slot:'weapon',n:'Посох',icon:'🪄',cls:'mage',base:'weapon', en:'staff'}, 
    {slot:'weapon',n:'Булава',icon:'🔨',cls:'priest',base:'weapon', en:'mace'},
    {slot:'armor',n:'Щит',icon:'🛡️',base:'shield', en:'shield'}, 
    {slot:'amulet',n:'Ожерелье',icon:'📿',base:'amulet', en:'amulet'}
];

const WEAPON_BASE={common:{atk:10,def:4,hp:10,luck:0},improved:{atk:15,def:10,hp:20,luck:5},rare:{atk:27,def:16,hp:35,luck:7},unique:{atk:42,def:25,hp:60,luck:11}};
const SHIELD_BASE=(()=>{const c={atk:3,def:10,hp:25,luck:0};const i={atk:Math.ceil(c.atk*1.35),def:Math.ceil(c.def*1.35),hp:Math.ceil(c.hp*1.35),luck:0};const r={atk:Math.ceil(i.atk*1.25),def:Math.ceil(i.def*1.25),hp:Math.ceil(i.hp*1.25),luck:0};const u={atk:Math.ceil(r.atk*1.25),def:Math.ceil(r.def*1.25),hp:Math.ceil(r.hp*1.25),luck:0};return{common:c,improved:i,rare:r,unique:u}})();
const AMULET_BASE=(()=>{const c={atk:7,def:5,hp:5,luck:5};const i={atk:Math.ceil(c.atk*1.30),def:Math.ceil(c.def*1.30),hp:Math.ceil(c.hp*1.30),luck:Math.ceil(c.luck*1.30)};const r={atk:Math.ceil(i.atk*1.30),def:Math.ceil(i.def*1.30),hp:Math.ceil(i.hp*1.30),luck:Math.ceil(i.luck*1.30)};const u={atk:Math.ceil(r.atk*1.30),def:Math.ceil(r.def*1.30),hp:Math.ceil(r.hp*1.30),luck:Math.ceil(r.luck*1.30)};return{common:c,improved:i,rare:r,unique:u}})();

const ADJ_BY_DUNGEON={
  1:{bronze:['Железный'],silver:['Железный'],gold:['Железный']},
  2:{bronze:['Стальной','Серебряный'],silver:['Стальной','Серебряный'],gold:['Стальной','Серебряный']},
  3:{bronze:['Рунический'],silver:['Рунический'],gold:['Рунический']},
  4:{bronze:['Тёмный','Светлый'],silver:['Тёмный','Светлый'],gold:['Тёмный','Светлый']},
  5:{bronze:['Огненный','Ледяной','Грозовой'],silver:['Огненный','Ледяной','Грозовой'],gold:['Огненный','Ледяной','Грозовой']},
  6:{bronze:['Древний'],silver:['Древний'],gold:['Древний']},
  7:{bronze:['Кровавый'],silver:['Кровавый'],gold:['Кровавый']},
  8:{bronze:['Благословенный'],silver:['Благословенный'],gold:['Благословенный']}
};

const ceil=(n)=>Math.ceil(n-1e-9);
const tierMult=(tier)=>1+tier*0.10;
const rnd=(a,b)=>Math.floor(Math.random()*(b-a+1))+a;
const pick=(a)=>a[Math.floor(Math.random()*a.length)];

function genItem(tier,forceRar,starter,adjName,forceType){
 tier=Math.max(0,Math.min(6,tier||0));
 const rk=forceRar||'common';
 const rarObj=RARITY.find(x=>x.k===rk)||RARITY.find(x=>x.k==='common');
 const rkSafe=rarObj.k;
 let type;
 if(starter){ type=ITEM_TYPES[0] }
 else if(forceType){type=ITEM_TYPES.find(t=>t.en===forceType)||ITEM_TYPES[0]}
 else{type=ITEM_TYPES[rnd(0,ITEM_TYPES.length-1)]}

 const baseRk=(rkSafe==='legend')?'unique':rkSafe;
 const baseSet=type.base==='weapon'?WEAPON_BASE:type.base==='shield'?SHIELD_BASE:AMULET_BASE;
 const base=baseSet[baseRk]||baseSet.common;
 let adjObj;
 if(adjName){adjObj=ADJ_DATA.find(a=>a.n===adjName)||ADJ_DATA[0]}
 else{const nm=pick(ADJ_ALL);adjObj=ADJ_DATA.find(a=>a.n===nm)||ADJ_DATA[0]}
 const bonus=adjObj.bonus;
 const tm=tierMult(tier);
 const atk=ceil((base.atk+bonus)*tm);
 const def=ceil((base.def+bonus)*tm);
 const hp=ceil((base.hp+bonus)*tm*10);
 const luck=ceil(((base.luck||0)+bonus)*tm);
 const it={id:Date.now()+Math.random(),tier,rar:rkSafe,slot:type.slot,icon:type.icon, img:`${adjObj.en}_${type.en}.png`, name:`${adjObj.n} ${type.n} +${tier}`,adj:adjObj.n,reqLvl:adjObj.reqLvl,atk,def,hp,luck};
 if(type.slot==='weapon'&&type.cls)it.cls=type.cls;
 if(!it.luck)delete it.luck;
 const statSum=it.atk+it.def+it.hp+(it.luck||0)*3;
 const rarIdx=RARITY.findIndex(r=>r.k===rkSafe);
 it.price=Math.floor(statSum*(1+rarIdx*0.5)*(1+tier*0.15));
 return it;
}

function rollAdjForDungeon(did,diffKey){
    const table=ADJ_BY_DUNGEON[did]||{bronze:ADJ_ALL,silver:ADJ_ALL,gold:ADJ_ALL};
    const arr=table[diffKey]||table.bronze||ADJ_ALL;
    return pick(arr);
}

function generateBossLoot(dungeon, diffKey, stage) {
    const loot = [];
    const adj = rollAdjForDungeon(dungeon.id, diffKey);
    const did = dungeon.id;

    if (diffKey === 'bronze') {
        if (did === 8) { if (Math.random() < 0.10) loot.push(genItem(0, 'improved', false, adj)); }
        else { loot.push(genItem(0, 'improved', false, adj)); }
        return loot;
    }
    if (diffKey === 'silver') {
        loot.push(genItem(0, 'rare', false, adj));
        return loot;
    }
    if (diffKey === 'gold') {
        if (did === 1 || did === 2 || did === 3) { 
            loot.push(genItem(0, 'rare', false, adj));
            if (Math.random() < 0.80) loot.push(genItem(0, 'rare', false, adj));
            else loot.push(genItem(0, 'unique', false, adj));
        } else if (did === 4) { 
            loot.push(genItem(0, 'rare', false, adj));
            if (Math.random() < 0.60) loot.push(genItem(0, 'rare', false, adj));
            else loot.push(genItem(0, 'improved', false, adj));
        } else if (did === 5) { 
            loot.push(genItem(0, 'rare', false, adj));
            if (Math.random() < 0.40) loot.push(genItem(0, 'rare', false, adj));
            else loot.push(genItem(0, 'improved', false, adj));
        } else if (did === 6) { 
            if (stage === 2) { loot.push(genItem(0, 'unique', false, adj)); } 
            else {
                loot.push(genItem(0, 'rare', false, adj));
                if (Math.random() < 0.50) loot.push(genItem(0, 'rare', false, adj));
                else loot.push(genItem(0, 'improved', false, adj));
            }
        } else if (did === 7) { 
            loot.push(genItem(0, 'rare', false, adj)); 
            loot.push(genItem(0, 'rare', false, adj)); 
        } else if (did === 8) { 
            loot.push(genItem(0, 'rare', false, adj));
            let r = Math.random();
            if (r < 0.10) loot.push(genItem(0, 'unique', false, adj)); 
            else if (r < 0.90) loot.push(genItem(0, 'rare', false, adj)); 
            else loot.push(genItem(0, 'improved', false, adj)); 
        }
    }
    return loot;
}

// ⚡ ЭКСПОРТ ДЛЯ СЕРВЕРА
module.exports = { 
    DUNGEONS, 
    generateBossLoot, 
    genItem 
};
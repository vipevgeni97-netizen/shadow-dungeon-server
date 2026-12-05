const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// ============================================================================
// 1. БАЗА ДАННЫХ И ГЕНЕРАТОРЫ (ПЕРЕНЕСЕНО С КЛИЕНТА ДЛЯ ЧЕСТНОГО ЛУТА)
// ============================================================================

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

// ============================================================================
// 2. ЛОГИКА СЕРВЕРА
// ============================================================================

const parties = {};

io.on('connection', (socket) => {
    console.log('Игрок подключился:', socket.id);

    socket.on('set_char_id', (charId) => { socket.data.charId = charId; });
    
    socket.on('reconnect_player', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === data.charId);
            if (member) {
                member.socketId = socket.id;
                member.offline = false;
                broadcastToParty(party, 'party_updated', party);
                break;
            }
        }
    });

    socket.on('create_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const partyId = Math.random().toString(36).substring(2, 8).toUpperCase();
        
        parties[partyId] = {
            id: partyId, leaderId: data.charId, leaderName: data.name,
            members: [{ 
                id: data.charId, socketId: socket.id, name: data.name, 
                hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, 
                cls: data.cls, race: data.race, atk: data.atk, def: data.def, crit: data.crit,
                offline: false, dead: false
            }],
            status: 'waiting', dungeonId: data.dungeonId, difficulty: data.difficulty || 'bronze',
            currentStage: 0, wave: 0, enemies: []
        };
        socket.join(partyId);
        socket.emit('party_created', parties[partyId]);
    });

    socket.on('get_parties', () => {
        const openParties = Object.values(parties).filter(p => p.status === 'waiting' && p.members.length < 5);
        socket.emit('parties_list', openParties);
    });

    socket.on('join_party', (data) => {
        socket.data.charId = data.charId;
        socket.data.name = data.name;
        const party = parties[data.partyId];
        if (party && party.status === 'waiting' && party.members.length < 5) {
            if (party.members.some(m => m.id === data.charId)) return socket.emit('error_msg', 'Вы уже в этой группе!');
            party.members.push({ 
                id: data.charId, socketId: socket.id, name: data.name, 
                hp: data.hp, maxHp: data.maxHp, lvl: data.lvl, 
                cls: data.cls, race: data.race, atk: data.atk, def: data.def, crit: data.crit,
                offline: false, dead: false 
            });
            socket.join(data.partyId);
            broadcastToParty(party, 'party_updated', party);
            socket.emit('join_success', party);
        } else {
            socket.emit('error_msg', 'Группа не найдена или уже началась.');
        }
    });

    socket.on('start_dungeon', (partyId) => {
        const party = parties[partyId];
        if (!party || party.leaderId !== socket.data.charId || party.status === 'in_progress') return;

        party.status = 'in_progress';
        party.currentStage = 0;
        party.wave = 0;
        party.dungeonData = DUNGEONS.find(d => d.id === party.dungeonId) || DUNGEONS[0];

        party.members.forEach(m => { m.hp = m.maxHp; m.dead = false; });

        spawnWave(party);

        broadcastToParty(party, 'dungeon_started', { 
            dungeonId: party.dungeonId, 
            battleState: { 
                foes: party.enemies, 
                partyMembers: party.members,
                dungeonName: party.dungeonData.name,
                wave: 1
            } 
        });

        startEnemyTurnLoop(partyId);
    });

    socket.on('player_attack', (data) => {
        const party = parties[data.partyId];
        if (!party || party.status !== 'in_progress') return;

        const attacker = party.members.find(m => m.id === socket.data.charId);
        if (!attacker || attacker.dead) return;

        let enemy = party.enemies.find(e => e.id === data.enemyId && e.hp > 0);
        if (!enemy) enemy = party.enemies.find(e => e.hp > 0); 
        if (!enemy) return;

        let dmg = Math.max(1, Math.round((data.playerAtk || 10) * (0.85 + Math.random() * 0.3) - enemy.def * 0.6));
        const isCrit = Math.random() < (attacker.crit || 0.05);
        if (isCrit) dmg = Math.floor(dmg * 1.7);

        enemy.hp = Math.max(0, enemy.hp - dmg);
        if (enemy.hp === 0) enemy.dead = true;

        broadcastToParty(party, 'enemy_hit', { 
            enemyId: enemy.id, newHp: enemy.hp, isDead: enemy.dead, 
            attackerName: attacker.name, dmg: dmg, isCrit: isCrit 
        });

        if (enemy.dead) checkWaveCleared(party);
    });

    socket.on('use_skill', (data) => {
        const party = parties[data.partyId];
        if (!party || party.status !== 'in_progress') return;

        const attacker = party.members.find(m => m.id === socket.data.charId);
        if (!attacker || attacker.dead) return;

        let enemy = party.enemies.find(e => e.id === data.targetId && e.hp > 0);
        if (!enemy) enemy = party.enemies.find(e => e.hp > 0);
        if (!enemy) return;

        let dmg = Math.max(1, Math.round((data.playerAtk || 10) * 2.0 - enemy.def * 0.5));
        enemy.hp = Math.max(0, enemy.hp - dmg);
        if (enemy.hp === 0) enemy.dead = true;

        broadcastToParty(party, 'enemy_hit', { 
            enemyId: enemy.id, newHp: enemy.hp, isDead: enemy.dead, 
            attackerName: `${data.casterName} (Скилл)`, dmg: dmg, isCrit: false 
        });

        if (enemy.dead) checkWaveCleared(party);
    });

    socket.on('sync_hp', (data) => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const member = party.members.find(m => m.id === socket.data.charId);
            if (member) {
                member.hp = data.hp;
                broadcastToParty(party, 'party_updated', party);
                break;
            }
        }
    });

    socket.on('leave_party', (partyId) => {
        const party = parties[partyId];
        if (!party) { socket.emit('left_success'); return; }
        party.members = party.members.filter(m => m.id !== socket.data.charId);
        socket.leave(partyId);
        if (party.members.length === 0) { delete parties[partyId]; }
        else {
            if (party.leaderId === socket.data.charId) { party.leaderId = party.members[0].id; party.leaderName = party.members[0].name; }
            broadcastToParty(party, 'party_updated', party);
        }
        socket.emit('left_success');
    });

    socket.on('disconnect', () => {
        for (const partyId in parties) {
            const party = parties[partyId];
            const me = party.members.find(m => m.id === socket.data.charId);
            if (!me) continue;
            me.offline = true;
            broadcastToParty(party, 'party_updated', party);
        }
    });
});

// ============================================================================
// 3. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ БОЯ
// ============================================================================

function spawnWave(party) {
    const d = party.dungeonData;
    const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
    const waveDef = d.waves[party.wave] || { count: 3, note: 'Финальная волна' };
    
    party.enemies = [];
    for (let i = 0; i < waveDef.count; i++) {
        const mobTemplate = d.mobs[Math.floor(Math.random() * d.mobs.length)];
        const mobIcon = d.micons[Math.floor(Math.random() * d.micons.length)];
        
        const hpMax = Math.floor((30 + 12 * d.mult) * 10 * diffMult);
        const atk = Math.floor((7 + 2.2 * d.mult) * 2 * diffMult);

        party.enemies.push({
            id: Date.now() + Math.random(), name: mobTemplate, icon: mobIcon,
            hp: hpMax, maxHp: hpMax, atk: atk, def: Math.floor(d.mult * 2 * diffMult),
            lvl: party.members[0].lvl, dead: false
        });
    }

    broadcastToParty(party, 'wave_spawned', { wave: party.wave + 1, enemies: party.enemies, note: waveDef.note });
}

function checkWaveCleared(party) {
    if (party.enemies.every(e => e.hp <= 0)) {
        party.wave++;
        const d = party.dungeonData;
        
        if (party.wave >= (d.waves ? d.waves.length : 0)) {
            spawnBoss(party);
        } else {
            setTimeout(() => spawnWave(party), 3000);
        }
    }
}

function spawnBoss(party) {
    const d = party.dungeonData;
    const diffMult = party.difficulty === 'gold' ? 4 : (party.difficulty === 'silver' ? 2 : 1);
    const hpMax = Math.floor((150 + 70 * d.mult) * 2.3 * 10 * diffMult);
    
    party.enemies = [{
        id: Date.now() + Math.random(), name: d.boss, icon: d.bicon,
        hp: hpMax, maxHp: hpMax, atk: Math.floor((12 + 5.5 * d.mult) * 1.55 * 2 * diffMult),
        def: Math.floor((4 + 2.5 * d.mult) * 1.3 * diffMult), lvl: party.members[0].lvl + 3,
        dead: false, boss: true
    }];

    broadcastToParty(party, 'boss_spawned', { boss: party.enemies[0] });
}

function startEnemyTurnLoop(partyId) {
    const party = parties[partyId];
    if (!party) return;

    const interval = setInterval(() => {
        if (party.status !== 'in_progress') { clearInterval(interval); return; }

        const aliveEnemies = party.enemies.filter(e => e.hp > 0);
        const alivePlayers = party.members.filter(m => !m.dead && m.hp > 0);

        if (aliveEnemies.length === 0 || alivePlayers.length === 0) return;

        // Враг атакует
        const enemy = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
        const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];

        let dmg = Math.max(1, Math.round(enemy.atk * (0.8 + Math.random() * 0.4) - (target.def || 0) * 0.5));
        target.hp = Math.max(0, target.hp - dmg);
        
        if (target.hp === 0) target.dead = true;

        broadcastToParty(party, 'player_hit', { 
            targetId: target.id, newHp: target.hp, isDead: target.dead, attackerName: enemy.name, dmg: dmg 
        });

        // Проверки на конец боя
        if (party.members.every(p => p.dead)) {
            party.status = 'finished';
            broadcastToParty(party, 'party_failed');
            clearInterval(interval);
        } else if (party.enemies.every(e => e.hp <= 0) && party.enemies.some(e => e.boss)) {
            party.status = 'finished';
            
            // ⚡ ГЕНЕРАЦИЯ ЛУТА КАК В ОФФЛАЙНЕ
            const loot = generateBossLoot(party.dungeonData, party.difficulty, party.currentStage || 0);
            const skullRange = party.dungeonData.skullRange || [2, 15];
            const skulls = Math.floor(Math.random() * (skullRange[1] - skullRange[0] + 1)) + skullRange[0];

            broadcastToParty(party, 'dungeon_finished', { loot: loot, skulls: skulls });
            clearInterval(interval);
        }
    }, 4000);
}

function broadcastToParty(party, event, data) {
    party.members.forEach(m => {
        const s = Array.from(io.sockets.sockets.values()).find(x => x.data.charId === m.id);
        if (s) io.to(s.id).emit(event, data);
    });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Сервер запущен на порту ${PORT}`));
// dungeon.js (СЕРВЕРНЫЙ — для Node.js / Render)
const DUNGEONS = [
    { id: 1, name: 'Тёмные катакомбы', img:'dungeon_1.jpg', icon:'⚰️', reqLvl: 1, mult: 1, count: 10,
      bg:'img/arena.jpg',
      mobImages:{
        'Скелет-разведчик':'img/mob_skeleton_scout.png',
        'Скелет-жрец':'img/mob_skeleton_priest.png',
        'Зомби':'img/mob_zombie.png',
        'Гниющий паук':'img/mob_spider.png',
        'Пещерная жаба':'img/mob_toad.png'
      },
      bossImage:'img/boss_rat.png',
      bossMobImages:{'Крыса':'img/mob_rat.png'},
      mobs: ['Скелет-разведчик', 'Скелет-жрец', 'Зомби', 'Гниющий паук', 'Пещерная жаба'],
      micons: ['💀', '🧙', '🧟', '🕷️', '🐸'],
      waves: [{count:2,note:'Разминка.'}, {count:3,note:'Скелет-жрец лечит.'}, {count:3,note:'Пауки и жабы.'}],
      boss: 'Жироклык, вожак крыс', bicon: '🐀', skullRange:[2,15], cd: 15*60*1000,
      blurb:'Крысы размером с волка.', lore:'Под городом — старые катакомбы.',
      abilities:{'Скелет-разведчик':'Быстрый, хрупкий.','Скелет-жрец':'Лечит союзников.','Зомби':'Медленный, живучий.','Гниющий паук':'Накладывает яд.','Пещерная жаба':'Защита от магии.'},
      bossNote:'Призывает крыс каждые 3 хода.'
    },
    { id: 2, name: 'Забытые шахты', img:'dungeon_2.jpg', icon:'⛏️', reqLvl: 5, mult: 1.7, count: 12,
      bg:'img/arena.jpg',
      mobImages:{
        'Гоблин-вор':'img/mob_d2_goblin.png',
        'Каменный голем':'img/mob_d2_golem.png',
        'Паук-ядерник':'img/mob_d2_spider.png',
        'Гнолл':'img/mob_d2_gnoll.png',
        'Теневой змей':'img/mob_d2_snake.png'
      },
      bossImage:'img/boss_d2_goblin_king.png',
      bossMobImages:{},
      mobs: ['Гоблин-вор', 'Каменный голем', 'Паук-ядерник', 'Гнолл', 'Теневой змей'],
      micons: ['👺', '🗿', '🕷️', '👹', '🐍'],
      waves: [{count:2,note:'Воры и гноллы.'}, {count:3,note:'Голем.'}, {count:4,note:'Змей.'}],
      boss: 'Король гоблинов Крибл', bicon: '👑', skullRange:[6,30], cd: 20*60*1000,
      blurb:'Шахты полны ловушек.', lore:'Шахтёры сбежали от гоблинов.',
      abilities:{'Гоблин-вор':'Крадёт серебро.','Каменный голем':'Высокая броня.','Паук-ядерник':'Накладывает яд.','Гнолл':'Слабый.','Теневой змей':'Уклоняется.'},
      bossNote:'Прячется за големами.'
    },
    { id: 3, name: 'Логово разбойников', img:'dungeon_3.jpg', icon:'🏴‍☠️', reqLvl: 15, mult: 2.5, count: 14,
      bg:'img/arena.jpg',
      mobImages:{
        'Разбойник':'img/mob_d3_bandit.png',
        'Наёмник':'img/mob_d3_mercenary.png',
        'Бандит-лучник':'img/mob_d3_archer.png',
        'Головорез':'img/mob_d3_thug.png',
        'Плут':'img/mob_d3_rogue.png'
      },
      bossImage:'img/boss_d3_ataman.png',
      bossMobImages:{},
      mobs: ['Разбойник', 'Наёмник', 'Бандит-лучник', 'Головорез', 'Плут'],
      micons: ['🗡️', '⚔️', '🏹', '🔨', '🎭'],
      waves: [{count:3,note:'Плуты.'}, {count:3,note:'Лучники!'}, {count:4,note:'Головорезы.'}],
      boss: 'Атаман Кровавый Рожок', bicon: '🪝', skullRange:[12,45], cd: 30*60*1000,
      blurb:'Бандиты действуют умно.', lore:'Шайка грабителей.',
      abilities:{'Разбойник':'Обычный.','Наёмник':'Высокое HP.','Бандит-лучник':'Высокий урон.','Головорез':'Медленный, живучий.','Плут':'Крадёт зелья.'},
      bossNote:'Кровотечение.'
    },
    { id: 4, name: 'Расколотый храм', img:'dungeon_4.jpg', icon:'🕍', reqLvl: 18, mult: 3.5, count: 16,
      bg:'img/arena.jpg',
      mobImages:{
        'Тёмный жрец':'img/mob_d4_dark_priest.png',
        'Ослеплённый паладин':'img/mob_d4_paladin.png',
        'Служитель тьмы':'img/mob_d4_cultist.png',
        'Светлый элементаль':'img/mob_d4_elemental.png',
        'Еретик':'img/mob_d4_heretic.png'
      },
      bossImage:'img/boss_d4_bishop.png',
      bossMobImages:{},
      mobs: ['Тёмный жрец', 'Ослеплённый паладин', 'Служитель тьмы', 'Светлый элементаль', 'Еретик'],
      micons: ['🧙', '🛡️', '👤', '✨', '🔥'],
      waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}],
      boss: 'Падший епископ', bicon: '⛪', skullRange:[15,35], cd: 45*60*1000,
      blurb:'Здесь свет и тьма слились в битве.', lore:'Осквернённый храм.',
      abilities:{'Тёмный жрец':'Лечит тьму.','Ослеплённый паладин':'Высокая защита.','Служитель тьмы':'Высокий урон.','Светлый элементаль':'Взрывается.','Еретик':'Проклинает.'},
      stages: [
        {name:'Этап 1: Врата Света', mult:3.5, boss:'Падший епископ', bicon:'⛪', bossImage:'img/boss_d4_bishop.png', note:'Осквернитель света.'},
        {name:'Этап 2: Логово Тьмы', mult:4.0, boss:'Владыка Бездны', bicon:'👁️', bossImage:'img/boss_d4_abyss_lord.png', note:'Сама тьма.'}
      ]
    },
    { id: 5, name: 'Огненные глубины', img:'dungeon_5.jpg', icon:'🌋', reqLvl: 20, mult: 4.0, count: 16,
      bg:'img/arena.jpg',
      mobImages:{
        'Лавовый элементаль':'img/mob_d5_lava_elemental.png',
        'Ифрит':'img/mob_d5_efreet.png',
        'Огненный змей':'img/mob_d5_fire_snake.png',
        'Демон':'img/mob_d5_demon.png',
        'Пепельный голем':'img/mob_d5_ash_golem.png'
      },
      bossImage:'img/boss_d5_flame_lord.png',
      bossMobImages:{},
      mobs: ['Лавовый элементаль', 'Ифрит', 'Огненный змей', 'Демон', 'Пепельный голем'],
      micons: ['🔥', '👺', '🐍', '😈', '🗿'],
      waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}],
      boss: 'Повелитель Пламени', bicon: '🐉', skullRange:[20,45], cd: 45*60*1000,
      blurb:'Всё горит.', lore:'Дыхание древнего дракона.',
      abilities:{'Лавовый элементаль':'Взрывается.','Ифрит':'Ожоги.','Огненный змей':'Быстрый.','Демон':'Высокий урон.','Пепельный голем':'Очень живучий.'},
      stages: [
        {name:'Этап 1: Пламя', mult:4.0, boss:'Повелитель Пламени', bicon:'🐉', bossImage:'img/boss_d5_flame_lord.png', note:'Призывает элементалей.'},
        {name:'Этап 2: Вечная мерзлота', mult:4.5, boss:'Ледяная Королева', bicon:'❄️', bossImage:'img/boss_d5_ice_queen.png', note:'Замораживает.'},
        {name:'Этап 3: Гнев Небес', mult:5.0, boss:'Повелитель Грозы', bicon:'⚡', bossImage:'img/boss_d5_storm_lord.png', note:'Бьёт молниями.'}
      ]
    },
    { id: 6, name: 'Руины цивилизации', img:'dungeon_6.jpg', icon:'🏛️', reqLvl: 23, mult: 4.5, count: 18,
      bg:'img/arena.jpg',
      mobImages:{
        'Древний страж':'img/mob_d6_guardian.png',
        'Мумия':'img/mob_d6_mummy.png',
        'Проклятый идол':'img/mob_d6_idol.png',
        'Каменная горгулья':'img/mob_d6_gargoyle.png',
        'Дух-хранитель':'img/mob_d6_spirit.png'
      },
      bossImage:'img/boss_d6_emperor.png',
      bossMobImages:{},
      mobs: ['Древний страж', 'Мумия', 'Проклятый идол', 'Каменная горгулья', 'Дух-хранитель'],
      micons: ['🗿', '🧟', '🗿', '🦇', '👻'],
      waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}],
      boss: 'Первый Император', bicon: '👑', skullRange:[25,55], cd: 50*60*1000,
      blurb:'Забытые залы.', lore:'Здесь спали древние цари.',
      abilities:{'Древний страж':'Высокая броня.','Мумия':'Яд.','Проклятый идол':'Отражает урон.','Каменная горгулья':'Медленный.','Дух-хранитель':'Уклоняется.'},
      stages: [
        {name:'Этап 1: Залы', mult:4.5, boss:'Каменный Колосс', bicon:'🗿', bossImage:'img/boss_d6_stone_colossus.png', note:'Огромное HP.'},
        {name:'Этап 2: Усыпальница', mult:5.0, boss:'Жрец-Мумия', bicon:'🧟', bossImage:'img/boss_d6_mummy_priest.png', note:'Проклинает.'},
        {name:'Этап 3: Трон', mult:5.5, boss:'Первый Император', bicon:'👑', bossImage:'img/boss_d6_emperor.png', note:'Воскрешает стражей.'}
      ]
    },
    { id: 7, name: 'Замок вампиров', img:'dungeon_7.jpg', icon:'🏰', reqLvl: 26, mult: 5.0, count: 20,
      bg:'img/arena.jpg',
      mobImages:{
        'Вампир-слуга':'img/mob_d7_vampire_servant.png',
        'Кровавая дева':'img/mob_d7_blood_maiden.png',
        'Призрак замка':'img/mob_d7_ghost.png',
        'Гарпия':'img/mob_d7_harpy.png',
        'Упырь':'img/mob_d7_ghoul.png'
      },
      bossImage:'img/boss_d7_nosferatu.png',
      bossMobImages:{},
      mobs: ['Вампир-слуга', 'Кровавая дева', 'Призрак замка', 'Гарпия', 'Упырь'],
      micons: ['🧛', '👩‍🦰', '👻', '🦅', '🧟'],
      waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}],
      boss: 'Граф Носферату', bicon: '🧛‍♂️', skullRange:[30,65], cd: 60*60*1000,
      blurb:'Кровавые пиры.', lore:'Вечный мрак окутал эти стены.',
      abilities:{'Вампир-слуга':'Крадёт HP.','Кровавая дева':'Очаровывает.','Призрак замка':'Уклоняется.','Гарпия':'Быстрая.','Упырь':'Яд.'},
      stages: [
        {name:'Этап 1: Врата', mult:5.0, boss:'Мажордом-Упырь', bicon:'🧟', bossImage:'img/boss_d7_ghoul_butler.png', note:'Отравляет.'},
        {name:'Этап 2: Бальный зал', mult:5.5, boss:'Граф Носферату', bicon:'🧛‍♂️', bossImage:'img/boss_d7_nosferatu.png', note:'Хилится каждый ход!', healBoss:true}
      ]
    },
    { id: 8, name: 'Сердце Теней', img:'dungeon_8.jpg', icon:'💀', reqLvl: 30, mult: 5.5, count: 22,
      bg:'img/arena.jpg',
      mobImages:{
        'Теневой охотник':'img/mob_d8_shadow_hunter.png',
        'Призрак':'img/mob_d8_wraith.png',
        'Лич':'img/mob_d8_lich.png',
        'Страж бездны':'img/mob_d8_abyss_guard.png',
        'Некромант':'img/mob_d8_necromancer.png'
      },
      bossImage:'img/boss_d8_shadow_lord.png',
      bossMobImages:{},
      mobs: ['Теневой охотник', 'Призрак', 'Лич', 'Страж бездны', 'Некромант'],
      micons: ['👤', '👻', '💀', '🛡️', '🧙'],
      waves: [{count:2,note:'Волна 1'}, {count:3,note:'Волна 2'}],
      boss: 'Владыка Теней', bicon: '💀', skullRange:[40,80], cd: 70*60*1000,
      blurb:'Финальное испытание.', lore:'Источник нечисти.',
      abilities:{'Теневой охотник':'Отражает урон.','Призрак':'Уклоняется.','Лич':'Проклинает.','Страж бездны':'Огромное HP.','Некромант':'Воскрешает.'},
      stages: [
        {name:'Этап 1: Преддверие', mult:5.5, boss:'Страж Бездны', bicon:'🛡️', bossImage:'img/boss_d8_abyss_guard.png', note:'Высокая защита.'},
        {name:'Этап 2: Костяной трон', mult:6.0, boss:'Король-Лич', bicon:'☠️', bossImage:'img/boss_d8_lich_king.png', note:'Призывает скелетов.'},
        {name:'Этап 3: Бездна', mult:6.5, boss:'Владыка Теней', bicon:'💀', bossImage:'img/boss_d8_shadow_lord.png', note:'Разделяется на 3 копии.'}
      ]
    }
];

module.exports = { DUNGEONS };
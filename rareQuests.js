// rareQuests.js — Редкие задания для таверны
// Выкатываются всем игрокам готовым списком.
// Упорядочены по уровню (reqLvl), от простых к сложным.

const RARE_QUESTS = [
    // ===== УРОВЕНЬ 8–10 =====
    {
        id: 'rare_bats',
        title: 'Стая летучих мышей',
        type: 'hunt',
        rare: true,
        reqLvl: 8,
        m: { n: 'Летучая мышь', i: '🦇', hp: 500, atk: 60, def: 10, lvl: 8 },
        need: 5,
        gold: 125,
        xp: 500,
        skull: 10,
        desc: 'Небольшие, но многочисленные. Главное — не дать им окружить себя.'
    },
    {
        id: 'rare_plague_zombie',
        title: 'Чумной зомби',
        type: 'hunt',
        rare: true,
        reqLvl: 10,
        m: { n: 'Чумной зомби', i: '🧟', hp: 900, atk: 85, def: 20, lvl: 10 },
        need: 3,
        gold: 140,
        xp: 560,
        skull: 20,
        desc: 'Медленные, но заразные. Одно касание — и вы уже в списке.'
    },
    {
        id: 'rare_goblin_shaman',
        title: 'Гоблин-шаман',
        type: 'hunt',
        rare: true,
        reqLvl: 11,
        m: { n: 'Гоблин-шаман', i: '🐗', hp: 1100, atk: 120, def: 25, lvl: 11 },
        need: 2,
        gold: 170,
        xp: 680,
        skull: 20,
        desc: 'Лечит своих сородичей и призывает духов. Сначала убейте шамана.'
    },

    // ===== УРОВЕНЬ 12–14 =====
    {
        id: 'rare_alpha_wolf',
        title: 'Вожак стаи',
        type: 'hunt',
        rare: true,
        reqLvl: 12,
        m: { n: 'Дикий волк (вожак)', i: '🐺', hp: 1200, atk: 110, def: 25, lvl: 12 },
        need: 3,
        gold: 175,
        xp: 700,
        skull: 20,
        desc: 'Обычные волки — лишь тени. Настоящая угроза — их вожак, который ведёт стаю.'
    },
    {
        id: 'rare_witch',
        title: 'Ведьма-отшельница',
        type: 'hunt',
        rare: true,
        reqLvl: 13,
        m: { n: 'Ведьма', i: '🧙‍♀️', hp: 1800, atk: 170, def: 35, lvl: 13 },
        need: 1,
        gold: 190,
        xp: 760,
        skull: 20,
        desc: 'Живёт в лесу и варит зелья. Её проклятия могут свести с ума.'
    },
    {
        id: 'rare_giant_snake',
        title: 'Гигантская змея',
        type: 'hunt',
        rare: true,
        reqLvl: 14,
        m: { n: 'Гигантская змея', i: '🐍', hp: 1400, atk: 130, def: 30, lvl: 14 },
        need: 2,
        gold: 150,
        xp: 650,
        skull: 20,
        desc: 'Ядовитая тварь, чей укус парализует. Осторожнее с её кольцами.'
    },

    // ===== УРОВЕНЬ 15–17 =====
    {
        id: 'rare_scorpion',
        title: 'Гигантский скорпион',
        type: 'hunt',
        rare: true,
        reqLvl: 15,
        m: { n: 'Гигантский скорпион', i: '🦂', hp: 1600, atk: 150, def: 40, lvl: 15 },
        need: 2,
        gold: 160,
        xp: 640,
        skull: 20,
        desc: 'Его хвост бьёт быстрее, чем вы успеете увернуться.'
    },
    {
        id: 'rare_bone_knight',
        title: 'Костяной рыцарь',
        type: 'hunt',
        rare: true,
        reqLvl: 16,
        m: { n: 'Костяной рыцарь', i: '💀', hp: 2500, atk: 200, def: 80, lvl: 16 },
        need: 1,
        gold: 190,
        xp: 750,
        skull: 20,
        desc: 'Павший воин, восставший из мёртвых. Его доспехи всё ещё хранят силу.'
    },
    {
        id: 'rare_wyvern',
        title: 'Виверна',
        type: 'hunt',
        rare: true,
        reqLvl: 16,
        m: { n: 'Виверна', i: '🐉', hp: 2200, atk: 190, def: 50, lvl: 16 },
        need: 1,
        gold: 220,
        xp: 880,
        skull: 30,
        desc: 'Летающий ящер, дышащий ядом. Быстрая и опасная.'
    },
    {
        id: 'rare_troll',
        title: 'Тролль-мостостроитель',
        type: 'hunt',
        rare: true,
        reqLvl: 17,
        m: { n: 'Тролль', i: '🧌', hp: 3000, atk: 220, def: 70, lvl: 17 },
        need: 1,
        gold: 180,
        xp: 720,
        skull: 20,
        desc: 'Огромный тролль, который требует плату за проход по мосту. Плата — ваша жизнь.'
    },
    {
        id: 'rare_manticore',
        title: 'Мантикора',
        type: 'hunt',
        rare: true,
        reqLvl: 17,
        m: { n: 'Мантикора', i: '🦁', hp: 2600, atk: 210, def: 65, lvl: 17 },
        need: 1,
        gold: 230,
        xp: 920,
        skull: 30,
        desc: 'Лев с человеческим лицом и хвостом скорпиона. Загадывает загадки, но не ждёт ответа.'
    },

    // ===== УРОВЕНЬ 18–20 =====
    {
        id: 'rare_ogre',
        title: 'Огр-людоед',
        type: 'hunt',
        rare: true,
        reqLvl: 18,
        m: { n: 'Огр-людоед', i: '👹', hp: 3200, atk: 240, def: 60, lvl: 18 },
        need: 1,
        gold: 210,
        xp: 820,
        skull: 30,
        desc: 'Огромный и тупой, но очень сильный. Один удар может отправить в нокаут.'
    },
    {
        id: 'rare_ghost_general',
        title: 'Призрак-полководец',
        type: 'hunt',
        rare: true,
        reqLvl: 18,
        m: { n: 'Призрак-полководец', i: '👻', hp: 2400, atk: 230, def: 45, lvl: 18 },
        need: 1,
        gold: 240,
        xp: 960,
        skull: 30,
        desc: 'Дух павшего полководца, который ведёт свою армию даже после смерти.'
    },
    {
        id: 'rare_zombie_king',
        title: 'Король зомби',
        type: 'hunt',
        rare: true,
        reqLvl: 19,
        m: { n: 'Король зомби', i: '🧟‍♂️', hp: 4200, atk: 300, def: 85, lvl: 19 },
        need: 1,
        gold: 260,
        xp: 1040,
        skull: 40,
        desc: 'Правитель всех зомби. Его смерть развеет армию, но он не сдастся без боя.'
    },
    {
        id: 'rare_spider_queen',
        title: 'Королева пауков',
        type: 'hunt',
        rare: true,
        reqLvl: 20,
        m: { n: 'Королева пауков', i: '🕷️', hp: 5000, atk: 320, def: 70, lvl: 20 },
        need: 1,
        gold: 200,
        xp: 800,
        skull: 20,
        desc: 'Огромная паучиха, плетущая сети в тёмных пещерах. Её яд смертелен.'
    },

    // ===== УРОВЕНЬ 21–23 =====
    {
        id: 'rare_vampire_lord',
        title: 'Вампир-лорд',
        type: 'hunt',
        rare: true,
        reqLvl: 21,
        m: { n: 'Вампир-лорд', i: '🧛', hp: 5500, atk: 380, def: 100, lvl: 21 },
        need: 1,
        gold: 275,
        xp: 1100,
        skull: 30,
        desc: 'Правитель ночных кланов. Пьёт кровь и не боится солнца.'
    },
    {
        id: 'rare_treasure_guardian',
        title: 'Хранитель сокровищницы',
        type: 'hunt',
        rare: true,
        reqLvl: 22,
        m: { n: 'Хранитель сокровищницы', i: '💎', hp: 7000, atk: 400, def: 110, lvl: 22 },
        need: 1,
        gold: 350,
        xp: 1400,
        skull: 50,
        desc: 'Древний страж, охраняющий несметные богатства. Победить его — значит получить доступ к сокровищам.'
    },
    {
        id: 'rare_archmage',
        title: 'Архимаг-отступник',
        type: 'hunt',
        rare: true,
        reqLvl: 23,
        m: { n: 'Архимаг-отступник', i: '🧙', hp: 6500, atk: 520, def: 90, lvl: 23 },
        need: 1,
        gold: 225,
        xp: 900,
        skull: 30,
        desc: 'Бывший член ордена магов, продавший душу тьме. Его заклинания опасны, но награда того стоит.'
    },

    // ===== УРОВЕНЬ 25–26 =====
    {
        id: 'rare_dragon',
        title: 'Древний дракон',
        type: 'hunt',
        rare: true,
        reqLvl: 25,
        m: { n: 'Древний дракон', i: '🐉', hp: 8000, atk: 450, def: 120, lvl: 25 },
        need: 1,
        gold: 250,
        xp: 1000,
        skull: 20,
        desc: 'Легендарное задание. Дракон спит в глубинах подземелья, но его пробуждение — лишь вопрос времени.'
    },
    {
        id: 'rare_lich_king',
        title: 'Король-лич',
        type: 'hunt',
        rare: true,
        reqLvl: 26,
        m: { n: 'Король-лич', i: '👑', hp: 9000, atk: 480, def: 140, lvl: 26 },
        need: 1,
        gold: 300,
        xp: 1200,
        skull: 40,
        desc: 'Повелитель нежити. Его армия бесконечна, но если убить его — орда рассыплется.'
    }
];

module.exports = { RARE_QUESTS };
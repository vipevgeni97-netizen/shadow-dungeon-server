// gameData.js
const DUNGEONS = [
 {id:1,name:'Тёмные катакомбы',icon:'⚰️',reqLvl:1,mult:1,
  mobs:['Скелет-разведчик','Скелет-жрец','Зомби','Гниющий паук','Пещерная жаба'],
  micons:['💀','🧙','🧟','🕷️','🐸'], boss:'Жироклык, вожак крыс',bicon:'🐀',
  waves:[{count:2,note:'Разминка.'},{count:3,note:'Скелет-жрец лечит.'},{count:3,note:'Пауки и жабы.'}]},
 {id:2,name:'Забытые шахты',icon:'⛏️',reqLvl:3,mult:1.7,
  mobs:['Гоблин-вор','Каменный голем','Паук-ядерник','Гнолл','Теневой змей'],
  micons:['👺','🗿','🕷️','👹','🐍'], boss:'Король гоблинов Крибл',bicon:'👑',
  waves:[{count:2,note:'Воры и гноллы.'},{count:3,note:'Голем.'},{count:4,note:'Змей.'}]},
 {id:3,name:'Логово разбойников',icon:'🏴‍☠️',reqLvl:6,mult:2.5,
  mobs:['Разбойник','Наёмник','Бандит-лучник','Головорез','Плут'],
  micons:['🗡️','⚔️','🏹','🔨','🎭'], boss:'Атаман Кровавый Рожок',bicon:'🪝',
  waves:[{count:3,note:'Плуты.'},{count:3,note:'Лучники!'},{count:4,note:'Головорезы.'}]}
];

// Упрощенный генератор предметов для лута
function getRandomItem(dungeonId, diffKey) {
    // В реальном проекте здесь должна быть логика как в data.js
    // Пока возвращаем заглушку-предмет, но с рандомными статами
    const rarities = ['common', 'improved', 'rare', 'unique'];
    const rar = diffKey === 'gold' ? rarities[Math.floor(Math.random()*2)+2] : rarities[Math.floor(Math.random()*2)];
    
    return {
        id: Date.now() + Math.random(),
        name: `Трофей из подземелья ${dungeonId} (${rar})`,
        icon: '🎁',
        rar: rar,
        slot: 'misc', // Пока просто положим в рюкзак
        price: Math.floor(Math.random() * 500) + 100,
        atk: Math.floor(Math.random() * 20),
        def: Math.floor(Math.random() * 15),
        hp: Math.floor(Math.random() * 50)
    };
}

module.exports = { DUNGEONS, getRandomItem };
import { ArtifactType, BaseSide, CellType, Direction, RotationAngle, TeamColor } from './types';

export interface CellMeta {
  type: CellType;
  name: string;
  category: 'empty' | 'trap' | 'move' | 'monster' | 'helper' | 'artifact';
  isGold: boolean;
  count: number;
  image: string; // relative path ./assets/cells/...
  description: string;
  trialSteps?: number;
  blockedSidesBase?: Direction[]; // sides blocked at rotation 0°
  arrowDirsBase?: Direction[]; // sign/boulder dirs at rotation 0°
  doorSidesBase?: Direction[]; // locked door side at rotation 0°
  artifactType?: ArtifactType;
  monsterHp?: number;
}

export interface ArtifactMeta {
  type: ArtifactType;
  name: string;
  vp: number;
  image: string | null; // null -> Dragon Heart SVG
  description: string;
  canActivate: boolean;
  canGiveToGoblin: boolean;
  maxActivationTurns: number;
}

export const TEAM_META: Record<
  TeamColor,
  { name: string; nameGen: string; hex: string; light: string; border: string; text: string }
> = {
  red: {
    name: 'Красный',
    nameGen: 'Красные',
    hex: '#d62828',
    light: '#fcd5d2',
    border: '#941b1b',
    text: '#801313',
  },
  blue: {
    name: 'Синий',
    nameGen: 'Синие',
    hex: '#1d6fd6',
    light: '#d0e6fc',
    border: '#144c94',
    text: '#0f3d7a',
  },
  yellow: {
    name: 'Жёлтый',
    nameGen: 'Жёлтые',
    hex: '#d99b06',
    light: '#fceab0',
    border: '#996c00',
    text: '#755300',
  },
  green: {
    name: 'Зелёный',
    nameGen: 'Зелёные',
    hex: '#1b8a44',
    light: '#ccefd8',
    border: '#115e2d',
    text: '#0d4a23',
  },
};

export const ROLE_META = {
  wizard: { name: 'Волшебник', hp: 1, speed: 1, desc: 'Дальняя атака (вместо движения): 1–2 клетки по прямой или 1 по диагонали через открытые клетки.' },
  warrior: { name: 'Воин', hp: 2, speed: 1, desc: 'Ближняя атака при заходе на клетку врага или прямо на своей клетке без перемещения. Имеет 2 ХП.' },
  rogue: { name: 'Плут', hp: 1, speed: 2, desc: 'Скорость 2 клетки за ход. Может открыть несколько клеток подряд и атаковать врага на своей клетке. Само скольжение по льду не тратит скорость (шаг на лёд стоит 1).' },
  goblin: { name: 'Гоблин', hp: 1, speed: 1, desc: 'Нанятый помощник. Ходит и атакует на 1 клетку (без диагоналей). При гибели возвращается на базу.' },
  rat: { name: 'Крыса', hp: 1, speed: 2, desc: 'Призвана Крысиным посохом на 3 хода. Скорость 2, носит артефакты, проходит ловушки, но не дерётся.' },
};

export const BASE_SIDES_BY_COUNT: Record<number, BaseSide[]> = {
  2: ['N', 'S'],
  3: ['N', 'E', 'S'],
  4: ['N', 'E', 'S', 'W'],
};

export const SIDE_LABEL: Record<BaseSide, string> = {
  N: 'Север (верх)',
  S: 'Юг (низ)',
  W: 'Запад (лево)',
  E: 'Восток (право)',
};

export const DIR_DELTA: Record<Direction, { dr: number; dc: number }> = {
  N: { dr: -1, dc: 0 },
  E: { dr: 0, dc: 1 },
  S: { dr: 1, dc: 0 },
  W: { dr: 0, dc: -1 },
};

const DIR_ORDER: Direction[] = ['N', 'E', 'S', 'W'];

export function rotateDirection(dir: Direction, rotation: RotationAngle): Direction {
  const idx = DIR_ORDER.indexOf(dir);
  const steps = (rotation / 90) % 4;
  return DIR_ORDER[(idx + steps) % 4];
}

export function oppositeDirection(dir: Direction): Direction {
  const idx = DIR_ORDER.indexOf(dir);
  return DIR_ORDER[(idx + 2) % 4];
}

export const ARTIFACT_CATALOG: Record<ArtifactType, ArtifactMeta> = {
  art_map: {
    type: 'art_map',
    name: 'Карта подземелья',
    vp: 2,
    image: './assets/items/art_map.png',
    description: 'Позволяет открыть 3 любые закрытые клетки подземелья, после чего исчезает. Гоблину отдавать нельзя.',
    canActivate: true,
    canGiveToGoblin: false,
    maxActivationTurns: 3,
  },
  art_crown: {
    type: 'art_crown',
    name: 'Корона разума',
    vp: 3,
    image: './assets/items/art_crown.png',
    description: 'Полноценный ход за любого героя на карте (со всей его скоростью, атакой и эффектами) ИЛИ уничтожение артефакта, который находится в руках вражеского приключенца.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_tapok: {
    type: 'art_tapok',
    name: 'Тапок бесконечности',
    vp: 2,
    image: './assets/items/art_tapok.png',
    description: 'Урон в ближнем бою (кроме волшебника) = 2 вместо 1. Также позволяет уничтожить троллей-громил, но только в упор: на своей или соседней клетке.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_hourglass: {
    type: 'art_hourglass',
    name: 'Маховик времени',
    vp: 3,
    image: './assets/items/art_hourglass.png',
    description: 'Откатывает последний ход соперника (позиция, атаки, артефакты) и даёт вам дополнительный ход любым героем.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_chest: {
    type: 'art_chest',
    name: 'Сундук с золотой монетой',
    vp: 1,
    image: './assets/items/art_chest.png',
    description: 'Переманивает вражеского гоблина на вашу сторону на расстоянии до 2 клеток.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_potion: {
    type: 'art_potion',
    name: 'Зелье силы',
    vp: 1,
    image: './assets/items/art_potion.png',
    description: 'Мгновенно проходит текущую полосу испытаний, игнорируя оставшиеся шаги.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_ratstaff: {
    type: 'art_ratstaff',
    name: 'Крысиный посох',
    vp: 2,
    image: './assets/items/art_ratstaff.png',
    description: 'На 3 хода призывает крысу (скорость 2, носит предметы, проходит ловушки, не дерётся). Ходит доп. ходом.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_armor: {
    type: 'art_armor',
    name: 'Броня древнего воина',
    vp: 2,
    image: './assets/items/art_armor.png',
    description: 'Даёт +1 к максимальному ХП героя. Снять нельзя. Броня одноразовая: когда герой гибнет и возвращается на базу, бонус пропадает.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_medusa: {
    type: 'art_medusa',
    name: 'Портрет Медузы',
    vp: 2,
    image: './assets/items/art_medusa.png',
    description: 'Окаменяет вражеского героя на соседней клетке на 3 хода соперника (не может ходить).',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_poison: {
    type: 'art_poison',
    name: 'Отравляющий посох',
    vp: 3,
    image: './assets/items/art_poison.png',
    description: 'Отравляет врага на расстоянии ≤ 2 клеток. Владелец может нанести 1 урон в любой момент (снимается на базе).',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_save: {
    type: 'art_save',
    name: 'Место сохранения',
    vp: 2,
    image: './assets/items/art_save.png',
    description: 'Ставит метку в любой открытой комнате; через 4 хода герой вернётся туда со всем, что несёт.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_cloak: {
    type: 'art_cloak',
    name: 'Плащ-невидимка',
    vp: 2,
    image: './assets/items/art_cloak.png',
    description: 'На 5 ходов делает невидимым для врагов и монстров; позволяет проходить троллей и стоять с врагом. Спадает при атаке.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  art_bag: {
    type: 'art_bag',
    name: 'Сумка хранения',
    vp: 1,
    image: './assets/items/art_bag.png',
    description: 'Позволяет нести неограниченное число артефактов. При гибели героя падает со всем содержимым.',
    canActivate: false,
    canGiveToGoblin: true,
    maxActivationTurns: 0,
  },
  art_book: {
    type: 'art_book',
    name: 'Древняя книга заклинаний',
    vp: 2,
    image: './assets/items/art_book.png',
    description: 'Бросок 1к6: 1–2 телепорт в соседнюю комнату; 3–4 урон 2 на 2 хода; 5–6 скорость +1 на 3 хода.',
    canActivate: true,
    canGiveToGoblin: true,
    maxActivationTurns: 3,
  },
  dragon_heart: {
    type: 'dragon_heart',
    name: 'Драконье сердце',
    vp: 5,
    image: null,
    description: 'Трофей за победу над драконом. Использовать нельзя — принесите на базу за 5 победных очков.',
    canActivate: false,
    canGiveToGoblin: false,
    maxActivationTurns: 0,
  },
};

export const CELL_CATALOG: Record<CellType, CellMeta> = {
  empty: {
    type: 'empty',
    name: 'Пустая комната',
    category: 'empty',
    isGold: false,
    count: 37,
    image: './assets/cells/empty.png',
    description: 'Ничего подозрительного не происходит.',
  },
  empty_skulls: {
    type: 'empty_skulls',
    name: 'Комната с черепами',
    category: 'empty',
    isGold: true,
    count: 2,
    image: './assets/cells/empty_skulls.png',
    description: 'Золотая клетка. Пустая комната, предупреждающая, что дракон близко.',
  },
  walls: {
    type: 'walls',
    name: 'Сужающиеся стены',
    category: 'trap',
    isGold: false,
    count: 4,
    image: './assets/cells/walls.png',
    description: 'В следующем ходу героя обязательно покиньте клетку, иначе герой вернётся на базу.',
  },
  boulder: {
    type: 'boulder',
    name: 'Катящийся валун',
    category: 'trap',
    isGold: false,
    count: 2,
    image: './assets/cells/boulder.png',
    description: 'Немедленно переместитесь в одном из двух направлений стрелок (поворачиваются с клеткой).',
    arrowDirsBase: ['N', 'S'],
  },
  ice: {
    type: 'ice',
    name: 'Магический лёд',
    category: 'trap',
    isGold: false,
    count: 4,
    image: './assets/cells/ice.png',
    description: 'Герой скользит на следующую клетку по направлению движения. От края поля или преграды — отскок назад.',
  },
  trolls: {
    type: 'trolls',
    name: 'Тролли-громилы',
    category: 'trap',
    isGold: false,
    count: 4,
    image: './assets/cells/trolls.png',
    description: 'Блокируют сторону клетки, на которую смотрят (учитывая поворот). Плащ-невидимка позволяет пройти.',
    blockedSidesBase: ['N'],
  },
  trial_a: {
    type: 'trial_a',
    name: 'Полоса испытаний (II)',
    category: 'trap',
    isGold: false,
    count: 4,
    image: './assets/cells/trial_a.png',
    description: 'Нужно пройти I → II за 2 единицы скорости (можно за несколько ходов). С последней цифры можно сойти в любую сторону.',
    trialSteps: 2,
  },
  trial_b: {
    type: 'trial_b',
    name: 'Полоса испытаний (III)',
    category: 'trap',
    isGold: false,
    count: 4,
    image: './assets/cells/trial_b.png',
    description: 'Нужно пройти I → II → III за 3 единицы скорости (можно за несколько ходов).',
    trialSteps: 3,
  },
  trial_lava: {
    type: 'trial_lava',
    name: 'Полоса испытаний: лава (IV)',
    category: 'trap',
    isGold: true,
    count: 1,
    image: './assets/cells/trial_lava.png',
    description: 'Золотая клетка. Пройдите I → II → III → IV за 4 единицы скорости.',
    trialSteps: 4,
  },
  door: {
    type: 'door',
    name: 'Закрытая дверь и тысяча ключей',
    category: 'trap',
    isGold: true,
    count: 1,
    image: './assets/cells/door.png',
    description: 'Золотая клетка. Чтобы пройти через сторону с дверью, бросьте 1к6 и потратьте столько ходов. При уходе прогресс сбрасывается.',
    doorSidesBase: ['N'],
  },
  runes: {
    type: 'runes',
    name: 'Возвращающие руны',
    category: 'trap',
    isGold: false,
    count: 3,
    image: './assets/cells/runes.png',
    description: 'Если простоять в круге больше 1 хода, герой вернётся на базу вместе с артефактами.',
  },
  wine: {
    type: 'wine',
    name: 'Винный погреб',
    category: 'trap',
    isGold: false,
    count: 3,
    image: './assets/cells/wine.png',
    description: 'Герой обязан остаться здесь и пропускает свой следующий ход.',
  },
  crystal: {
    type: 'crystal',
    name: 'Кристальная комната',
    category: 'trap',
    isGold: false,
    count: 3,
    image: './assets/cells/crystal.png',
    description: 'Сразу запускает раунд обмена: все игроки по очереди ходят героями соседа справа (без активации артефактов). Плут ждёт окончания раунда и затем продолжает свой ход.',
  },
  bridge_broken: {
    type: 'bridge_broken',
    name: 'Сломанный мост',
    category: 'trap',
    isGold: false,
    count: 0, // spare only
    image: './assets/cells/bridge_broken.png',
    description: 'Запасная клетка. Непроходима; наступивший или съехавший по льду герой возвращается на базу, а артефакт остаётся на ближайшей безопасной клетке.',
  },
  portal: {
    type: 'portal',
    name: 'Портал',
    category: 'move',
    isGold: false,
    count: 8,
    image: './assets/cells/portal.png',
    description: 'Перемещение строго по желанию: наступив на портал, можно телепортироваться в другой открытый свободный портал или остаться. Чтобы телепортироваться снова, нужно сначала сойти с портала и зайти на него заново.',
  },
  sign_1: {
    type: 'sign_1',
    name: 'Указатель (1 направление)',
    category: 'move',
    isGold: false,
    count: 3,
    image: './assets/cells/sign_1.png',
    description: 'Немедленно перемещает в сторону стрелки (поворачивается вместе с клеткой).',
    arrowDirsBase: ['E'],
  },
  sign_2: {
    type: 'sign_2',
    name: 'Указатель (2 направления)',
    category: 'move',
    isGold: false,
    count: 3,
    image: './assets/cells/sign_2.png',
    description: 'Немедленно перемещает по одной из двух стрелок на выбор (вправо/вниз при 0°).',
    arrowDirsBase: ['E', 'S'],
  },
  sign_3: {
    type: 'sign_3',
    name: 'Указатель (3 направления)',
    category: 'move',
    isGold: false,
    count: 1,
    image: './assets/cells/sign_3.png',
    description: 'Немедленно перемещает по одной из трёх стрелок на выбор (вверх/вниз/вправо при 0°).',
    arrowDirsBase: ['N', 'S', 'E'],
  },
  time_good: {
    type: 'time_good',
    name: 'Сломанное время (+ход)',
    category: 'move',
    isGold: false,
    count: 3,
    image: './assets/cells/time_good.png',
    description: 'Вы получаете ещё 1 дополнительный ход тем же героем.',
  },
  time_bad: {
    type: 'time_bad',
    name: 'Сломанное время (пропуск)',
    category: 'move',
    isGold: false,
    count: 3,
    image: './assets/cells/time_bad.png',
    description: 'Вы пропускаете свой следующий ход за всех героев.',
  },
  control: {
    type: 'control',
    name: 'Центр управления',
    category: 'move',
    isGold: false,
    count: 1,
    image: './assets/cells/control.png',
    description: 'Поменяйте местами любые 2 открытые пустые клетки (без героев, вещей, лошади, телеги и логова дракона). Если таких клеток меньше 2 — эффект автоматически пропускается.',
  },
  bridge: {
    type: 'bridge',
    name: 'Мост',
    category: 'move',
    isGold: true,
    count: 1,
    image: './assets/cells/bridge.png',
    description: 'Золотая клетка. Обычный проход, но если по нему пройдёт дракон — мост сломается.',
  },
  ghost: {
    type: 'ghost',
    name: 'Привидение (минибосс)',
    category: 'monster',
    isGold: false,
    count: 1,
    image: './assets/cells/ghost.png',
    description: 'ХП: 2. При открытии закрытой клетки сразу получает урон от героя. Стоит на месте, атакует на 1 клетку по прямой (и на своей клетке) после хода врага.',
    monsterHp: 2,
  },
  fire_elemental: {
    type: 'fire_elemental',
    name: 'Огненный элементаль',
    category: 'monster',
    isGold: true,
    count: 1,
    image: './assets/cells/fire_elemental.png',
    description: 'Золотая клетка. ХП: 3. При открытии закрытой клетки сразу получает урон от героя. Атакует на 1 клетку по прямой (и на своей клетке) после хода врага.',
    monsterHp: 3,
  },
  dragon_lair: {
    type: 'dragon_lair',
    name: 'Логово дракона',
    category: 'monster',
    isGold: true,
    count: 1,
    image: './assets/cells/dragon_lair.png',
    description: 'Золотая клетка. При открытии появляется дракон (4 ХП). Им управляют ваши соперники!',
  },
  goblin: {
    type: 'goblin',
    name: 'Гоблин',
    category: 'helper',
    isGold: false,
    count: 1,
    image: './assets/cells/goblin.png',
    description: 'Можно нанять за любой артефакт (кроме карты). Нанятый предмет выводится из игры.',
  },
  horse: {
    type: 'horse',
    name: 'Призрачная лошадь «Валькирия»',
    category: 'helper',
    isGold: false,
    count: 1,
    image: './assets/cells/horse.png',
    description: 'Даёт +1 к скорости, но с лошади нельзя открывать новые клетки и проходить полосу испытаний.',
  },
  cart: {
    type: 'cart',
    name: 'Телега',
    category: 'helper',
    isGold: false,
    count: 1,
    image: './assets/cells/cart.png',
    description: 'Работает только с лошадью: увеличивает вместимость до 2 героев и 1 артефакта или 1 героя и 2 артефактов.',
  },
  tent: {
    type: 'tent',
    name: 'Палатка с защитным куполом',
    category: 'helper',
    isGold: false,
    count: 3,
    image: './assets/cells/tent.png',
    description: 'Враги не могут подойти и атаковать вас внутри. Дракон теряет вас из виду (дистанция 4).',
  },
  devil: {
    type: 'devil',
    name: 'Дьявол',
    category: 'helper',
    isGold: true,
    count: 1,
    image: './assets/cells/devil.png',
    description: 'Золотая клетка. Предлагает продать душу героя за +3 ПО. Герой выбывает навсегда, предмет остаётся на клетке.',
  },
  art_map: {
    type: 'art_map',
    name: 'Карта подземелья',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_map.png',
    description: ARTIFACT_CATALOG.art_map.description,
    artifactType: 'art_map',
  },
  art_crown: {
    type: 'art_crown',
    name: 'Корона разума',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_crown.png',
    description: ARTIFACT_CATALOG.art_crown.description,
    artifactType: 'art_crown',
  },
  art_tapok: {
    type: 'art_tapok',
    name: 'Тапок бесконечности',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_tapok.png',
    description: ARTIFACT_CATALOG.art_tapok.description,
    artifactType: 'art_tapok',
  },
  art_hourglass: {
    type: 'art_hourglass',
    name: 'Маховик времени',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_hourglass.png',
    description: ARTIFACT_CATALOG.art_hourglass.description,
    artifactType: 'art_hourglass',
  },
  art_chest: {
    type: 'art_chest',
    name: 'Сундук с золотой монетой',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_chest.png',
    description: ARTIFACT_CATALOG.art_chest.description,
    artifactType: 'art_chest',
  },
  art_potion: {
    type: 'art_potion',
    name: 'Зелье силы',
    category: 'artifact',
    isGold: false,
    count: 3,
    image: './assets/cells/art_potion.png',
    description: ARTIFACT_CATALOG.art_potion.description,
    artifactType: 'art_potion',
  },
  art_ratstaff: {
    type: 'art_ratstaff',
    name: 'Крысиный посох',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_ratstaff.png',
    description: ARTIFACT_CATALOG.art_ratstaff.description,
    artifactType: 'art_ratstaff',
  },
  art_armor: {
    type: 'art_armor',
    name: 'Броня древнего воина',
    category: 'artifact',
    isGold: true,
    count: 1,
    image: './assets/cells/art_armor.png',
    description: ARTIFACT_CATALOG.art_armor.description,
    artifactType: 'art_armor',
  },
  art_medusa: {
    type: 'art_medusa',
    name: 'Портрет Медузы',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_medusa.png',
    description: ARTIFACT_CATALOG.art_medusa.description,
    artifactType: 'art_medusa',
  },
  art_poison: {
    type: 'art_poison',
    name: 'Отравляющий посох',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_poison.png',
    description: ARTIFACT_CATALOG.art_poison.description,
    artifactType: 'art_poison',
  },
  art_save: {
    type: 'art_save',
    name: 'Место сохранения',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_save.png',
    description: ARTIFACT_CATALOG.art_save.description,
    artifactType: 'art_save',
  },
  art_cloak: {
    type: 'art_cloak',
    name: 'Плащ-невидимка',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_cloak.png',
    description: ARTIFACT_CATALOG.art_cloak.description,
    artifactType: 'art_cloak',
  },
  art_bag: {
    type: 'art_bag',
    name: 'Сумка хранения',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_bag.png',
    description: ARTIFACT_CATALOG.art_bag.description,
    artifactType: 'art_bag',
  },
  art_book: {
    type: 'art_book',
    name: 'Древняя книга заклинаний',
    category: 'artifact',
    isGold: false,
    count: 1,
    image: './assets/cells/art_book.png',
    description: ARTIFACT_CATALOG.art_book.description,
    artifactType: 'art_book',
  },
};

export function buildGoldDeck(): CellType[] {
  const deck: CellType[] = [];
  for (const meta of Object.values(CELL_CATALOG)) {
    if (meta.isGold && meta.count > 0) {
      for (let i = 0; i < meta.count; i++) deck.push(meta.type);
    }
  }
  return deck; // exactly 9
}

export function buildBlackDeck(): CellType[] {
  const deck: CellType[] = [];
  for (const meta of Object.values(CELL_CATALOG)) {
    if (!meta.isGold && meta.count > 0) {
      for (let i = 0; i < meta.count; i++) deck.push(meta.type);
    }
  }
  return deck; // exactly 112
}

export function getTokenImage(kind: string, color?: TeamColor): string {
  if (kind === 'goblin') return './assets/tokens/goblin_token.png';
  if (kind === 'dragon') return './assets/tokens/dragon_token.png';
  if (kind === 'horse') return './assets/tokens/horse_token.png';
  if (kind === 'cart') return './assets/tokens/cart_token.png';
  if (kind === 'rat') return './assets/tokens/rat_token.png';
  return `./assets/tokens/${kind}_${color || 'red'}.png`;
}

export const ASSUMPTIONS_LIST = [
  { title: 'Отскок на магическом льду', text: 'При скольжении за край поля, через стену троллей, закрытую дверь или в сломанный мост герой отскакивает на 1 клетку назад. При цикле между льдом и стеной скольжение останавливается.' },
  { title: 'Поворот клеток со сторонами', text: 'Стрелки знаков и валуна, заблокированная сторона троллей и закрытая дверь вращаются синхронно с картинкой клетки в момент переворота (0°, 90°, 180°, 270°).' },
  { title: 'Стопка артефактов на клетке', text: 'Если герой с Сумкой хранения погибает, предметы падают стопкой. При нажатии «Взять» открывается выбор нужного предмета.' },
  { title: 'Активация и потеря артефакта', text: 'Активация бесплатна (1 раз за ход), эффект работает со следующего хода до 3 ходов. При гибели владельца неиспользованный активированный предмет становится обычным, если его подберёт враг.' },
  { title: 'Дракон и ничья расстояний', text: 'Видимость: 3 клетки по прямой или 2 при диагонали. При равной дистанции до двух целей автоматически бросается честный 1к6. Палатка даёт для дракона дистанцию 4.' },
  { title: 'Минибоссы', text: 'Привидение (2 ХП) и огненный элементаль (3 ХП) блокируют проход до победы. Атакуют на 1 клетку по прямой сразу после хода ближайшего врага.' },
  { title: 'Управление драконом', text: 'После хода игрока, чей герой ближе всех к дракону, драконом по очереди управляют соперники (текущий оппонент дракона им не управляет).' },
  { title: 'Маховик времени', text: 'Реализован через откат к полному снимку состояния до последнего хода соперника с выдачей вам дополнительного хода любым героем.' },
  { title: 'Кристальная комната', text: 'В следующий ход вы двигаете героев соседа справа (вдвоём — соперника) без возможности активировать артефакты.' },
  { title: 'Отмена хода и честность', text: 'Хранится кольцевой буфер снимков последних 4 ходов для отмены мискликов. Вся тасовка, повороты и броски 1к6 выполняются через crypto.getRandomValues.' },
];

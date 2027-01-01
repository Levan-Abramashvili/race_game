import type {
  Difficulty,
  DifficultyConfig,
  EnemyKind,
  EnemyTypeConfig,
  LevelConfig,
  LocationConfig,
} from './types';

// Дорога (центрируется по ширине поля).
// ROAD_W кратно LANES, поэтому границы полос ложатся на целые пиксели — разметка ровная.
export const LANES = 3;
export const ROAD_W = 330;

// Разметка: общий сдвиг + постоянный период — полосы всегда ровные.
export const DASH_H = 34; // длина штриха
export const DASH_PERIOD = 68; // штрих + промежуток

// Игрок
export const PLAYER_W = 40;
export const PLAYER_H = 70;
export const PLAYER_MAX_VX = 6.5; // максимальная скорость перестроения (px за кадр)
export const PLAYER_ACCEL = 1.12; // разгон руля: скорость набирается плавно
export const PLAYER_FRICTION = 0.68; // затухание скорости, когда руль отпущен
export const PLAYER_TILT_MAX = 0.16; // максимальный наклон кузова при повороте (рад)
export const PLAYER_COLOR = '#ff3b3b';

// Полиция далеко позади: красно-синие вспышки мигалки у нижнего края экрана
export const POLICE_LIGHT_CYCLE = 24; // кадров на полный цикл «красный → синий»
export const POLICE_LIGHT_RADIUS = 170; // радиус пятна света от мигалки

// Враги: разные типы машин — размеры, скорость и частота появления.
// Вес задаёт, насколько часто тип выпадает при спавне.
export const ENEMY_TYPES: Record<EnemyKind, EnemyTypeConfig> = {
  car: { w: 40, h: 70, own: 1.4, weight: 38 }, // легковая — основа потока
  truck: { w: 46, h: 110, own: 1.1, weight: 12 }, // грузовик — длинный и медленный
  bike: { w: 22, h: 46, own: 1.8, weight: 14 }, // мотоцикл — узкий и быстрый
  van: { w: 44, h: 86, own: 1.25, weight: 12 }, // фургон — шире и выше
  bus: { w: 48, h: 124, own: 1.0, weight: 8 }, // автобус — самый длинный и медленный
  sport: { w: 38, h: 62, own: 1.75, weight: 8 }, // спорткар — низкий и быстрый
  pickup: { w: 42, h: 82, own: 1.3, weight: 8 }, // пикап — кабина и открытый кузов
};
export const ENEMY_GAP = 30; // минимальный зазор между машинами
export const ENEMY_COLORS = [
  '#3b82f6',
  '#f59e0b',
  '#10b981',
  '#a855f7',
  '#ec4899',
  '#fbbf24',
  '#ef4444',
  '#14b8a6',
  '#f97316',
  '#6366f1',
];
// Дополнительные цвета деталей (полосы, крыши, кузова) — случайно у каждой машины
export const ENEMY_ACCENTS = ['#ffffff', '#111827', '#f8fafc', '#fde68a', '#93c5fd', '#fca5a5'];

// Скорость дороги
export const BASE_SPEED = 4;
export const SPEED_STEP = 0.5;
export const SPEED_UP_EVERY = 300; // кадров между ускорениями

// Сложность: меняет максимальную скорость и плотность потока машин.
export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard'];
// Максимальная скорость подобрана так, чтобы машина на экране оставалась
// не меньше ~0.8 с даже в фазе 3 (иначе объехать её не успеть).
export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  easy: '#5be59a', medium: '#ffb64e', hard: '#ff737b',
};

export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: { label: 'Лёгкий', hint: 'машин меньше', maxSpeed: 10, spawnMult: 1.2 },
  medium: { label: 'Средний', hint: 'обычный поток', maxSpeed: 11.5, spawnMult: 1.05 },
  hard: { label: 'Тяжёлый', hint: 'машин больше', maxSpeed: 13, spawnMult: 0.9 },
};

// Жизни: столкновение отнимает одну, сердце на дороге добавляет одну
export const START_LIVES = 3;
export const MAX_LIVES = 5;
export const INVULN_FRAMES = 90; // ~1.5 с неуязвимости после удара (игрок мигает)
export const LIFE_BONUS_SIZE = 28;
export const LIFE_BONUS_CHANCE = 0.0022; // шанс спавна сердца за кадр
export const RAM_BONUS_CHANCE = 0.004; // шанс спавна бонуса-тарана за кадр

// Спавн врагов привязан к пройденной дистанции, а не к кадрам:
// на высокой скорости враг быстрее уходит за экран, и если считать спавн по кадрам,
// машин на дороге становится в разы меньше. Дистанция держит плотность постоянной.
export const SPAWN_GAP_MIN = 135; // густая волна: машины идут часто
export const SPAWN_GAP_MAX = 405; // редкая волна: машины идут редко
export const SPAWN_GAP_JITTER = 0.15; // случайный разброс интервала (±15%)

// Волны плотности: интервал спавна плавно колеблется между SPAWN_GAP_MIN и SPAWN_GAP_MAX,
// поэтому густые участки чередуются с редкими.
export const WAVE_PERIOD_FRAMES = 600; // полный цикл волны, ~10 секунд при 60 FPS

// Бонус-таран
export const RAM_DURATION = 300; // ~5 секунд при 60 FPS
export const RAM_HINT_FRAMES = 90; // ~1.5 с подсказка «ТАРАН! Сбивай машины» при включении
export const BONUS_SIZE = 32;

// Монеты: линии из нескольких монет в одной полосе, дают очки и копятся как валюта
export const COIN_SIZE = 20;
export const RAM_HIT_SCORE = 25; // за каждую машину, сбитую тараном
export const COIN_CHANCE = 0.006; // шанс спавна линии монет за кадр (~раз в 3 с)
export const COIN_LINE_MIN = 3; // монет в линии минимум
export const COIN_LINE_MAX = 5; // монет в линии максимум
export const COIN_LINE_GAP = 42; // шаг между монетами в линии
export const COINS_KEY = 'racer_coins'; // общий банк монет в localStorage

// Три этапа сложности (фазы), запускаются по прогрессу (очкам).
// Счёт растёт ~20 очков/с, поэтому пороги примерно соответствуют времени:
// фаза 2 — ~1:30, фаза 3 — ~4:30.
// Множители фаз подобраны так, чтобы временной интервал между машинами
// не падал в разы: интервал спавна задан в дистанции, поэтому при росте
// скорости он сам сокращается по времени. Большое уменьшение gap (как ×0.5)
// вместе с ростом скорости давало тройное сжатие — играть становилось нельзя.
export const PHASE2_SCORE = 1800; // порог очков для перехода в фазу 2 (~1:30 игры)
export const PHASE2_SPEED_MULT = 1.1; // фаза 2: дорога и враги быстрее на 10%
export const PHASE2_SPAWN_MULT = 0.95; // фаза 2: интервал спавна чуть короче (машин немного чаще)
export const PHASE3_SCORE = 5400; // порог очков для перехода в фазу 3 (~4:30 игры)
export const PHASE3_SPEED_MULT = 1.25; // фаза 3: дорога и враги быстрее на 25%
export const PHASE3_SPAWN_MULT = 0.9; // фаза 3: интервал спавна короче на 10%
export const PHASE3_PAIR_CHANCE = 0.2; // фаза 3: шанс, что машины появятся парой в соседних полосах
export const PHASE3_LIFE_CHANCE_MULT = 1.5; // фаза 3: сердца выпадают чаще — шанс прорваться
export const PHASE2_BANNER_FRAMES = 120; // сколько кадров видна надпись «ФАЗА 2/3» (~2 с)

// Бесконечный заезд: после фазы 3 сложность больше не растёт, зато каждые
// LOCATION_CHANGE_SCORE очков автоматически меняется локация.
export const LOCATION_CHANGE_SCORE = 2400;

// Локации: оформление дороги и обочины. В режиме уровней задаются уровнем,
// в бесконечном режиме меняются по кругу.
export const LOCATIONS: LocationConfig[] = [
  {
    id: 'city',
    label: 'Город',
    bg: '#1f2933',
    shoulder: '#4a4a4a',
    road: '#3a3a3a',
    lane: '#ffffff',
    decor: '#5b6b7c',
    decor2: '#93a5b8',
    decorShape: 'building',
  },
  {
    id: 'forest',
    label: 'Лес',
    bg: '#2d5a2d',
    shoulder: '#4a4a4a',
    road: '#3a3a3a',
    lane: '#ffffff',
    decor: '#1e4d1e',
    decor2: '#2d7a2d',
    decorShape: 'tree',
  },
  {
    id: 'desert',
    label: 'Пустыня',
    bg: '#d9b26f',
    shoulder: '#b89a62',
    road: '#4a4035',
    lane: '#ffffff',
    decor: '#3f7d3f',
    decor2: '#5aa35a',
    decorShape: 'cactus',
  },
  {
    id: 'sunset',
    label: 'Закат',
    bg: '#7a3b2e',
    shoulder: '#5a3a32',
    road: '#3a3030',
    lane: '#ffe9c7',
    decor: '#4a2c2a',
    decor2: '#ffb347',
    decorShape: 'palm',
  },
  {
    id: 'snow',
    label: 'Снег',
    bg: '#cfe3f5',
    shoulder: '#aebfce',
    road: '#4a5560',
    lane: '#ffffff',
    decor: '#e8f4ff',
    decor2: '#2f6b4f',
    decorShape: 'pine',
  },
  {
    id: 'night',
    label: 'Ночной город',
    bg: '#0b1220',
    shoulder: '#1a2233',
    road: '#20293a',
    lane: '#8fb7ff',
    decor: '#1f2a44',
    decor2: '#ffd700',
    decorShape: 'building',
  },
];

// Режим «Уровни»: первые три уровня — две фазы, следующие три — три фазы.
// Прогресс (открытый уровень) сохраняется в localStorage.
export const LEVELS: LevelConfig[] = [
  { location: 'city', difficulty: 'easy', targetScore: 1200, phases: 2, maxSpeed: 9, spawnMult: 1.15 },
  { location: 'forest', difficulty: 'easy', targetScore: 1600, phases: 2, maxSpeed: 9.5, spawnMult: 1.1 },
  { location: 'desert', difficulty: 'medium', targetScore: 2000, phases: 2, maxSpeed: 10, spawnMult: 1.05 },
  { location: 'sunset', difficulty: 'medium', targetScore: 2400, phases: 3, maxSpeed: 10.5, spawnMult: 1.0 },
  { location: 'snow', difficulty: 'hard', targetScore: 2800, phases: 3, maxSpeed: 11, spawnMult: 0.95 },
  { location: 'night', difficulty: 'hard', targetScore: 3200, phases: 3, maxSpeed: 11.5, spawnMult: 0.9 },
];
export const LEVEL_KEY = 'racer_level'; // открытый уровень в localStorage
// Доли цели уровня, на которых наступают фазы
export const LEVEL_PHASE2_SHARE_TWO = 0.5; // уровень из 2 фаз: фаза 2 на середине
export const LEVEL_PHASE2_SHARE = 0.4; // уровень из 3 фаз: фаза 2 в начале
export const LEVEL_PHASE3_SHARE = 0.75; // уровень из 3 фаз: фаза 3 ближе к финишу

// Отклик на события: вспышка экрана, всплывающие числа, подсветка скорости
export const FLOATER_LIFE = 45; // кадров жизни всплывающего «+N» (~0.75 с)
export const FLASH_DECAY = 0.035; // на сколько гаснет вспышка экрана за кадр
export const SPEED_FLASH_FRAMES = 30; // подсветка индикатора скорости при ускорении
export const MAX_FLOATERS = 20; // предохранитель от накопления чисел в длинной сессии

// Рекорд в localStorage
export const BEST_KEY = 'racer_best';

// Гараж. Идентификаторы сохраняются между версиями игры.
export const GARAGE_KEY = 'racer_garage_v1';
export const CARS = [
  { id: 'flash', handling: 100, ramBonus: 0, guardBonus: 0, name: 'Искра', price: 0, color: PLAYER_COLOR, trim: '#ffcb75' },
  { id: 'rally', handling: 115, ramBonus: -1, guardBonus: 0, name: 'Ралли', price: 100, color: '#357aff', trim: '#ffe266' },
  { id: 'turbo', handling: 105, ramBonus: 1, guardBonus: -0.3, name: 'Турбо', price: 250, color: '#16d9b0', trim: '#153045' },
  { id: 'comet', handling: 110, ramBonus: 0, guardBonus: 0.4, name: 'Комета', price: 450, color: '#eaeaff', trim: '#ae39ff' },
  { id: 'ridge', handling: 85, ramBonus: 1, guardBonus: 1, name: 'Бастион', price: 650, color: '#607a61', trim: '#ffd073' },
  { id: 'prism', handling: 95, ramBonus: 2, guardBonus: 0.2, name: 'Призма', price: 900, color: '#b7c5d6', trim: '#86ffff' },
  { id: 'vortex', handling: 125, ramBonus: 0.5, guardBonus: -0.2, name: 'Вихрь GT', price: 1200, color: '#ff711e', trim: '#1a1b30' },
];
export const TURN_BRAKE = 2.2;
export const TOUCH_RESPONSE = 0.32;

export const RAM_WARNING = 120; // последние две секунды при 60 Гц

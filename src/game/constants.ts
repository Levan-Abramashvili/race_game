import type { Difficulty, DifficultyConfig } from './types';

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
export const PLAYER_MAX_SPEED = 6;
export const PLAYER_COLOR = '#ff3b3b';

// Полиция далеко позади: красно-синие вспышки мигалки у нижнего края экрана
export const POLICE_LIGHT_CYCLE = 24; // кадров на полный цикл «красный → синий»
export const POLICE_LIGHT_RADIUS = 170; // радиус пятна света от мигалки

// Враги
export const ENEMY_W = 40;
export const ENEMY_H = 70;
// Собственная скорость всех машин одинакова: они не сближаются со временем,
// поэтому достаточно проверить перекрытие полос при спавне.
export const ENEMY_OWN = 1.4;
export const ENEMY_GAP = 30; // минимальный зазор между машинами
export const ENEMY_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#a855f7', '#ec4899', '#fbbf24'];

// Скорость дороги
export const BASE_SPEED = 4;
export const SPEED_STEP = 0.5;
export const SPEED_UP_EVERY = 300; // кадров между ускорениями

// Сложность: меняет максимальную скорость и плотность потока машин.
export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard'];
export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: { label: 'Лёгкий', hint: 'машин меньше', maxSpeed: 11, spawnMult: 1.25 },
  medium: { label: 'Средний', hint: 'обычный поток', maxSpeed: 14, spawnMult: 1 },
  hard: { label: 'Тяжёлый', hint: 'машин больше', maxSpeed: 17, spawnMult: 0.75 },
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

// Фаза 2: запускается по прогрессу (очкам) и меняет два игровых параметра.
// Все настройки фазы собраны здесь — порог легко подкрутить.
export const PHASE2_SCORE = 300; // порог очков для перехода в фазу 2 (~15 с игры)
export const PHASE2_SPEED_MULT = 1.25; // фаза 2: дорога и враги быстрее на 25%
export const PHASE2_SPAWN_MULT = 0.7; // фаза 2: интервал спавна короче на 30% (машин чаще)
export const PHASE2_BANNER_FRAMES = 120; // сколько кадров видна надпись «ФАЗА 2» (~2 с)

// Отклик на события: вспышка экрана, всплывающие числа, подсветка скорости
export const FLOATER_LIFE = 45; // кадров жизни всплывающего «+N» (~0.75 с)
export const FLASH_DECAY = 0.035; // на сколько гаснет вспышка экрана за кадр
export const SPEED_FLASH_FRAMES = 30; // подсветка индикатора скорости при ускорении

// Рекорд в localStorage
export const BEST_KEY = 'racer_best';

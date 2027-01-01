/** Прямоугольник с позицией и размерами — основа для всех объектов на дороге. */
export interface Car {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Машина игрока: ею управляет игрок. */
export interface PlayerCar extends Car {
  maxSpeed: number;
  color: string;
}

/** Тип машины-препятствия: легковая, грузовик, мотоцикл, фургон, автобус, спорткар, пикап. */
export type EnemyKind = 'car' | 'truck' | 'bike' | 'van' | 'bus' | 'sport' | 'pickup';

/** Параметры типа машины. */
export interface EnemyTypeConfig {
  w: number;
  h: number;
  /** Собственная скорость машины (вперёд по экрану). */
  own: number;
  /** Вес при случайном выборе типа (чем больше, тем чаще). */
  weight: number;
}

/** Машина-препятствие на дороге. */
export interface EnemyCar extends Car {
  /** Полоса, в которой едет машина (0..LANES-1). */
  lane: number;
  /** Собственная скорость машины (вперёд по экрану). */
  own: number;
  /** Тип машины — влияет на размеры и отрисовку. */
  kind: EnemyKind;
  color: string;
  /** Дополнительный цвет деталей (полоса, крыша, кузов) — чтобы машины не были одинаковыми. */
  accent: string;
  /** true — машина разбита тараном и её нужно убрать. */
  destroyed?: boolean;
  passed?: boolean;
  touched?: boolean;
  close?: boolean;
  pair?: { passed: number };
}

/** Декоративное дерево за обочиной. */
export interface Tree {
  y: number;
  side: 'left' | 'right';
}

/** Уровень сложности: меняет плотность потока и максимальную скорость. */
export type Difficulty = 'easy' | 'medium' | 'hard';

/** Параметры уровня сложности. */
export interface DifficultyConfig {
  label: string;
  hint: string;
  maxSpeed: number;
  /** Множитель интервала спавна: >1 — машины реже, <1 — чаще. */
  spawnMult: number;
}

/** Бонус на дороге: таран, дополнительная жизнь или монета. */
export interface Bonus {
  kind: 'ram' | 'life' | 'coin';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Фаза пульсации для анимации свечения. */
  pulse: number;
}

/** Режим игры: последовательные уровни или бесконечный заезд со сменой локаций. */
export type GameMode = 'levels' | 'endless';

/** Идентификатор локации (меняет оформление дороги и обочины). */
export type LocationId = 'city' | 'forest' | 'desert' | 'sunset' | 'snow' | 'night';

/** Оформление локации: цвета и форма декора за обочиной. */
export interface LocationConfig {
  id: LocationId;
  label: string;
  /** Фон за обочиной (земля, тротуар, песок). */
  bg: string;
  /** Обочина вдоль дороги. */
  shoulder: string;
  /** Асфальт. */
  road: string;
  /** Разметка полос. */
  lane: string;
  /** Основной цвет декора. */
  decor: string;
  /** Светлый акцент декора. */
  decor2: string;
  /** Форма декора за обочиной. */
  decorShape: 'building' | 'tree' | 'cactus' | 'palm' | 'pine';
}

/** Параметры уровня в режиме «Уровни». */
export interface LevelConfig {
  difficulty: Difficulty;
  /** Локация уровня. */
  location: LocationId;
  /** Порог трёх звёзд. */
  targetScore: number;
  /** Сколько фаз на уровне: 2 или 3. */
  phases: 2 | 3;
  /** Максимальная скорость дороги на уровне. */
  maxSpeed: number;
  /** Множитель интервала спавна машин (>1 — реже). */
  spawnMult: number;
}

/** Всплывающее число («+5», «+10») — отклик на игровое событие. */
export interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  /** Остаток кадров жизни. */
  life: number;
}

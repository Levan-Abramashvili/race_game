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

/** Машина-препятствие на дороге. */
export interface EnemyCar extends Car {
  /** Полоса, в которой едет машина (0..LANES-1). */
  lane: number;
  /** Собственная скорость машины (вперёд по экрану). */
  own: number;
  color: string;
  /** true — машина разбита тараном и её нужно убрать. */
  destroyed?: boolean;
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

/** Бонус на дороге: таран или дополнительная жизнь. */
export interface Bonus {
  kind: 'ram' | 'life';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Фаза пульсации для анимации свечения. */
  pulse: number;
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

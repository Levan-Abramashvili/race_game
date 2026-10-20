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

/** Бонус-таран на дороге. */
export interface Bonus {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Фаза пульсации для анимации свечения. */
  pulse: number;
}

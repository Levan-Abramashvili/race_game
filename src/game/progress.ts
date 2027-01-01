import { LEVELS } from './constants';

export const POINTS = { pass: 5, close: 15, split: 50, streak: 100, perfect: 500 };
export const CLOSE_GAP = 14;
export const CLEAN_FRAMES = 30 * 60;
// Скорость на спидометре равна 20 км/ч на каждый пиксель за кадр при 60 Гц.
export const PIXELS_PER_METER = 10.8;

export function course(index: number) {
  const target = LEVELS[index].targetScore;
  return { meters: target * 2, silver: target / 2, gold: target };
}

export function rating(index: number, score: number) {
  const { silver, gold } = course(index);
  return 1 + Number(score >= silver) + Number(score >= gold);
}

const tasks = [
  { key: 'pass', label: 'Обгони 40 машин', goal: 40, reward: 30 },
  { key: 'ram', label: 'Протарань 5 машин', goal: 5, reward: 45 },
  { key: 'close', label: 'Обгони 8 машин впритирку', goal: 8, reward: 50 },
  { key: 'coins', label: 'Собери 25 монет', goal: 25, reward: 30 },
  { key: 'finish', label: 'Заверши 2 трассы', goal: 2, reward: 45 },
  { key: 'streak', label: 'Проедь 30 секунд без удара', goal: 1, reward: 35 },
] as const;
export type TaskKey = typeof tasks[number]['key'];
export function today(date = new Date()) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}
export function missions(day: number) {
  return [0, 1, 3].map(i => tasks[(day + i) % tasks.length]);
}

// За пропущенный день серия начинается заново. После седьмого дня цикл повторяется.
export const LOGIN_REWARDS = [25, 35, 50, 65, 80, 100, 150];

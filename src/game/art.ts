import { CARS, ROAD_W, LANES, RAM_WARNING } from './constants';
import type { LocationConfig } from './types';

type Pen = CanvasRenderingContext2D;

function box(c: Pen, color: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function oval(c: Pen, color: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  c.fill();
}

function path(c: Pen, color: string, d: string) {
  c.fillStyle = color;
  c.fill(new Path2D(d));
}

// Общий масштаб 40×70 для превью, игрока и легковых машин потока.
export function coupe(c: Pen, car: Pick<typeof CARS[number], 'id' | 'color' | 'trim'>) {
  const { id, color, trim } = car;
  const rally = id === 'rally';
  const wing = id === 'turbo' || id === 'comet';
  const dark = '#111829';
  oval(c, '#07102077', 22, 38, 22, 35);
  for (const x of [0, 35]) {
    for (const y of [10, 48]) box(c, '#090d19', x, y, 5, 13);
  }
  if (id === 'ridge') {
    // Короткий капот, расширители арок, багажник на крыше и запаска.
    box(c, dark, 2, 1, 36, 65);
    box(c, color, 3, 3, 34, 60);
    box(c, '#95a797', 6, 6, 28, 12);
    box(c, color, 8, 7, 24, 11);
    box(c, dark, 4, 19, 32, 38);
    box(c, '#60889e', 6, 20, 28, 7);
    box(c, color, 7, 29, 26, 25);
    for (let y = 31; y < 54; y += 5) box(c, '#273632', 9, y, 22, 3);
    for (const x of [0, 35]) {
      for (const y of [8, 46]) box(c, '#202732', x, y, 5, 14);
      oval(c, '#fff8cb', x ? 32 : 8, 5, 3, 3);
      box(c, '#ff523c', x ? 30 : 5, 59, 5, 5);
      box(c, trim, x ? 31 : 7, 29, 2, 25);
    }
    oval(c, '#0f1219', 20, 63, 9, 7);
    oval(c, '#75817d', 20, 63, 5, 4);
    oval(c, dark, 20, 63, 3, 2);
    return;
  }
  if (id === 'prism') {
    // Гранёные борта и закрытая грузовая платформа.
    path(c, color, 'M2 12L9 1H31L38 12V62L34 69H6L2 62Z');
    path(c, '#f4fcff', 'M2 12L9 2 8 39 3 62Z');
    path(c, '#64748d', 'M38 12L31 2 32 39 37 62Z');
    path(c, dark, 'M6 15L20 11 34 15 31 36H9Z');
    path(c, '#497596', 'M7 16L20 12 33 16 31 25H9Z');
    path(c, '#a2d8ea', 'M7 16L20 12 13 25H9Z');
    box(c, dark, 7, 39, 26, 25);
    for (let y = 41; y < 64; y += 4) box(c, '#46536a', 8, y, 24, 2);
    box(c, dark, 6, 4, 28, 4);
    box(c, trim, 6, 4, 28, 2);
    box(c, '#ff344c', 5, 65, 30, 3);
    return;
  }
  if (id === 'vortex') {
    // Длинный капот, округлая кабина и широкое антикрыло.
    path(c, color, 'M3 19Q2 1 20 1T37 19L34 39Q46 66 31 69H9Q-6 66 6 39Z');
    path(c, '#ffcb78', 'M5 24Q4 6 17 4L9 14 7 28ZM5 48L9 43 4 60Z');
    path(c, dark, 'M6 30Q20 18 34 30L30 42 35 56Q20 64 5 56L10 42Z');
    path(c, '#486b88', 'M8 30Q20 22 32 30L29 37H11Z');
    path(c, color, 'M12 38H28L30 49Q20 46 10 49Z');
    path(c, '#fffbd6', 'M6 12L9 6 16 7ZM34 12L31 6 24 7Z');
    for (const x of [10, 24]) {
      box(c, dark, x, 16, 6, 3);
      box(c, dark, x, 56, 6, 9);
      oval(c, '#b00c2d', x, 66, 3, 2);
      oval(c, '#b00c2d', x + 6, 66, 2, 2);
    }
    path(c, trim, 'M0 57L20 60 40 57V62L20 64 0 62Z');
    return;
  }
  path(c, color, rally
    ? 'M2 5L7 1H33L38 5V66L34 69H6L2 66Z'
    : 'M2 17Q2 0 20 0T38 17L36 39Q43 68 34 69H6Q-3 68 4 39Z');
  path(c, '#ffffff55', 'M4 20Q4 4 14 3L8 16V52L4 62Z');
  path(c, '#00042d55', 'M33 5L36 15V57L31 66Z');
  if (id === 'comet') path(c, trim, 'M7 6L20 14 33 6 20 34Z');
  else if (rally || wing) {
    box(c, trim, 13, 2, 5, 65);
    box(c, trim, 21, 2, 5, 65);
  } else box(c, dark, 13, 9, 14, 3);
  path(c, dark, 'M5 24Q20 16 35 24L31 35H9ZM9 48H31L35 58Q20 62 5 58ZM5 28L8 37V46L5 51ZM35 28L32 37V46L35 51Z');
  path(c, '#6199b7', 'M6 24Q20 18 34 24L32 30Q20 25 8 31Z');
  path(c, '#ffffff66', 'M8 24L16 22 10 32H8ZM13 55L18 49H22L17 55Z');
  if (id === 'traffic') box(c, trim, 9, 38, 22, 4);
  if (rally) {
    oval(c, '#fff', 20, 41, 7, 7);
    path(c, dark, 'M17 37H24L20 45H17L21 39H17Z');
  }
  if (wing) {
    box(c, dark, 0, 60, 40, 5);
    box(c, trim, 2, 60, 36, 1);
  }
  for (const x of [5, 27]) {
    box(c, '#fffbd6', x, 5, 8, 3);
    box(c, '#750d30', x, 65, 8, 4);
    box(c, '#ff776b', x, 65, 8, 2);
    box(c, color, x === 5 ? -1 : 36, 28, 5, 4);
  }
  box(c, dark, 14, 65, 12, 5);
  box(c, '#e9e9ff', 16, 66, 8, 2);
}

// Один повторяющийся участок трассы. Текстура не меняется между кадрами.
export function scenery(loc: LocationConfig, width: number) {
  const tile = document.createElement('canvas');
  tile.width = width;
  tile.height = 960;
  const c = tile.getContext('2d')!;
  const edge = (width - ROAD_W) / 2;
  const h = tile.height;
  const night = loc.id === 'night';
  const snow = loc.id === 'snow';
  const coast = loc.id === 'sunset';
  box(c, coast ? '#af6184' : loc.bg, 0, 0, width, h);
  box(c, loc.shoulder, edge - 10, 0, ROAD_W + 20, h);
  box(c, loc.road, edge, 0, ROAD_W, h);
  const shade = c.createLinearGradient(edge, 0, width - edge, 0);
  shade.addColorStop(0, '#06092180');
  shade.addColorStop(.5, '#a7bfff10');
  shade.addColorStop(1, '#06092180');
  c.fillStyle = shade;
  c.fillRect(edge, 0, ROAD_W, h);
  for (let lane = 0; lane < LANES; lane++) {
    const center = edge + (lane + .5) * ROAD_W / LANES;
    for (const dx of [-17, 17]) box(c, snow ? '#cceeff26' : '#00000013', center + dx - 6, 0, 12, h);
  }
  for (let i = 0; i < 3600; i++) {
    box(c, i % 2 ? '#ffffff12' : '#00000017', (i * 197.3) % width, (i * i * 1.37) % h, 2, 3);
  }
  for (const side of [0, 1]) {
    c.save();
    if (side) { c.translate(width, 0); c.scale(-1, 1); }
    for (let y = 0; y < h; y += 48) {
      box(c, night ? '#66dcff' : coast ? '#ffb483' : '#ece5d9', edge - 8, y, 6, 23);
      box(c, night ? '#bb53f9' : '#ae4543', edge - 8, y + 23, 6, 25);
    }
    for (let i = 0; i < 8; i++) {
      const y = 60 + i * 120;
      const k = (i + side * 3) % 4;
      c.save();
      c.translate(31 + k * 4, y);
      if (loc.id !== 'desert') oval(c, '#0f14394d', 4, 8, 28, 31);
      if (loc.decorShape === 'building') {
        box(c, '#101629', -38, -46, 63, 96);
        box(c, loc.decor, -38, -48, 60, 87);
        box(c, '#ffffff25', -38, -48, 60, 4);
        for (let row = 0; row < 7; row++) {
          box(c, row % 3 === k ? '#1e2644' : loc.decor2, 13, row * 11 - 40, 6, 7);
        }
        box(c, '#0003', -22, -30, 26, 38);
        for (let j = 0; j < 5; j++) box(c, '#ffffff45', -20, -27 + j * 7, 20, 2);
        if (night) {
          const neon = k % 2 ? '#ff5abc' : '#63efff';
          c.shadowBlur = 14;
          c.shadowColor = neon;
          box(c, neon, 22, -42, 3, 70);
          oval(c, neon, 0, 23, 5, 5);
        } else box(c, '#ffb863', -27, 21, 36, 9);
      } else if (coast) {
        box(c, '#ffb67c', -48, -60, 58, 120);
        box(c, '#456b99', -48, -60, 33, 120);
        for (let j = 0; j < 6; j++) oval(c, '#ffe2bd99', -17, j * 20 - 50, 5 + j % 3, 11);
        box(c, '#713552', 5, -12, 5, 47);
        c.translate(7, -13);
        for (let j = 0; j < 8; j++) {
          c.rotate(Math.PI / 4);
          path(c, j % 2 ? '#293458' : '#544066', 'M0 0Q12 -14 30 5Q17 0 0 5Z');
        }
      } else if (loc.id === 'desert') {
        if (k === 1) {
          path(c, '#a55036', 'M-29 1L-14 -25 12 -20 25 8 8 26 -20 20Z');
          path(c, '#ea955b', 'M-29 1L-14 -25 12 -20 7 3 -12 10Z');
        } else {
          cactus(c, k);
        }
      } else if (snow) {
        oval(c, '#f7fbff', -9, 15, 32, 32);
        for (let j = 0; j < 3; j++) {
          c.translate(0, -13);
          path(c, '#255364', 'M0 -10L-27 37 0 30 27 37Z');
          path(c, '#effbff', 'M0 -10L-24 29 0 21 24 29Z');
          c.scale(.83, .91);
        }
      } else {
        for (const [x, dy, r] of [[-18, -24, 21], [11, -9, 24], [-6, 18, 29]]) {
          oval(c, '#113f39', x, dy, r, r);
          oval(c, k === 2 ? '#a58c38' : '#348553', x - 3, dy - 4, r - 4, r - 4);
          oval(c, '#d7e76b65', x - 7, dy - 9, r / 2, r / 2);
        }
      }
      c.restore();
      box(c, '#172035', 66, y + 42, 6, 14);
      box(c, night ? '#67edff' : '#ffcc66', 66, y + 43, 6, 5);
    }
    c.restore();
  }
  if (night) {
    box(c, '#03062166', edge, 0, ROAD_W, h);
    // Дублируем крайние ореолы для бесшовной прокрутки.
    for (let i = -1; i <= 8; i++) {
      c.save();
      if (i % 2) { c.translate(width, 0); c.scale(-1, 1); }
      c.translate(edge, 60 + i * 120);
      c.save();
      c.scale(1.45, 1);
      const light = c.createRadialGradient(18, 0, 0, 56, 0, 132);
      light.addColorStop(0, '#fff3ba99');
      light.addColorStop(.45, '#ffc97851');
      light.addColorStop(1, '#ffb45200');
      c.fillStyle = light;
      c.fillRect(-18, -135, 210, 270);
      c.restore();
      oval(c, '#091226', -14, 0, 6, 6);
      box(c, '#8495ae', -15, -2, 31, 4);
      c.shadowColor = '#ffe58b';
      c.shadowBlur = 12;
      oval(c, '#fff8d2', 17, 0, 9, 4);
      c.restore();
    }
  }
  return tile;
}

// Рёбра повторяют изгиб ветви. Рисуем только при создании участка пустыни.
function cactus(c: Pen, variant: number) {
  c.save();
  c.translate(-3, 5);
  const scale = variant === 0 ? .85 : variant === 2 ? 1 : .73;
  c.scale(scale, scale);
  oval(c, '#90492455', 6, 28, 19, 5);
  oval(c, '#aa622f', -14, 26, 4, 3);
  oval(c, '#ffe4a0', -15, 25, 3, 1);
  c.lineCap = 'round';
  function stem(d: string, width: number) {
    const curve = new Path2D(d);
    for (const [shift, color, size] of [
      [0, '#214938', width], [-1, '#367453', width - 2],
      [-2, '#76a64d', width * .5], [-3, '#bdd573', 1.4], [1, '#214938', 1],
    ] as const) {
      c.save();
      c.translate(shift, 0);
      c.strokeStyle = color;
      c.lineWidth = size;
      c.stroke(curve);
      c.restore();
    }
  }
  function bloom(x: number, y: number) {
    for (let j = 0; j < 5; j++) {
      oval(c, j % 2 ? '#f84451' : '#ff8060', x + 3 * Math.cos(j * 1.257), y + 3 * Math.sin(j * 1.257), 2.5, 2.5);
    }
    oval(c, '#ffdc73', x, y, 2, 2);
  }
  const left = variant === 2 ? -25 : -11;
  const right = variant === 0 ? -23 : -9;
  stem('M0 6Q-20 7 -20 -6V' + left, 10);
  stem('M0 15Q19 15 19 2V' + right, 10);
  if (variant === 3) stem('M0 -10Q12 -9 12 -23V-32', 8);
  stem('M0 22V-34', 16);
  for (const [x, top, end] of [[0,-34,22],[-20,left,-4],[19,right,2]]) {
    for (let y = top; y < end; y += 6) {
      oval(c, '#e1df96', x - 2, y, .8, 1);
      oval(c, '#aac679', x + 2, y + 3, .7, .9);
      const edge = x + (x < 0 ? -4 : x > 0 ? 4 : 7);
      box(c, '#f4e3ac', edge, y, x < 0 ? -3 : 3, .8);
    }
  }
  if (variant === 0) bloom(19, right - 5);
  if (variant === 2) bloom(0, -42);
  c.restore();
}

// Координаты относительно центра кузова, угол поворота уже задан.
export function ramShield(c: Pen, frame: number) {
  c.save();
  // Все части анимации замыкаются через 120 шагов без скачка в кэше.
  const phase = (frame % 120) / 120 * Math.PI * 2;
  const pulse = Math.sin(phase * 4);
  c.scale(1, 1.45);
  const aura = c.createRadialGradient(0, 0, 14, 0, 0, 48);
  aura.addColorStop(0, '#ffdf76cc');
  aura.addColorStop(.55, '#ff650966');
  aura.addColorStop(1, '#ff420000');
  c.fillStyle = aura;
  c.fillRect(-48, -48, 96, 96);
  c.scale(1, 1 / 1.45);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    const length = 88 + 10 * Math.sin(phase * 13 + side);
    const flame = c.createLinearGradient(0, 29, 0, length);
    flame.addColorStop(0, '#fffce1');
    flame.addColorStop(.28, '#ffcb36');
    flame.addColorStop(.66, '#ff5b12cc');
    flame.addColorStop(1, '#ff300000');
    c.fillStyle = flame;
    c.fill(new Path2D('M7 29L21 28Q24 47 15 ' + length + 'Z'));
    path(c, '#fff9bd', 'M10 31H18L14 56Z');
    for (let i = 0; i < 10; i++) {
      const t = (frame / 120 * 5 + i * 17 / 79) % 1;
      box(c, i % 2 ? '#ffb522' : '#fff3a7', 22 + (i % 4) * 3 + t * 9, -15 + 100 * t, 1.6, 9 * (1 - t));
    }
    c.restore();
  }
  c.translate(0, pulse * 2);
  const arc = new Path2D('M-29 12Q-35 -38 0 -52Q35 -38 29 12');
  c.lineJoin = 'round';
  c.shadowColor = '#ff7900';
  c.shadowBlur = 10;
  c.strokeStyle = '#ff8020';
  c.lineWidth = 6;
  c.stroke(arc);
  c.shadowBlur = 0;
  c.strokeStyle = '#fff8c7';
  c.lineWidth = 2;
  c.stroke(arc);
  path(c, '#ffcd55', 'M-17 -49L0 -60 17 -49 0 -55Z');
  c.restore();
}

export function ramImpact(c: Pen, age: number) {
  c.save();
  const t = age / 18;
  c.globalAlpha *= 1 - t;
  c.translate(0, -32);
  c.strokeStyle = '#ffe08b';
  c.lineWidth = 3 * (1 - t);
  c.beginPath();
  c.arc(0, 0, 21 + 54 * t, 0, Math.PI * 2);
  c.stroke();
  for (let i = 0; i < 22; i++) {
    c.rotate(2.4);
    box(c, i % 2 ? '#ff9929' : '#fff6ad', 23 + t * (44 + i % 5 * 10), 0, 15 * (1 - t), 2);
  }
  c.restore();
}

// Четыре плавные вспышки за последние две секунды.
export function ramOpacity(remaining: number): number {
  if (remaining > RAM_WARNING) return 1;
  const phase = (RAM_WARNING - remaining) / RAM_WARNING;
  return .5 + .5 * Math.cos(phase * 8 * Math.PI);
}

export function ramPickup(c: Pen, x: number, y: number, size: number, pulse: number) {
  c.save();
  c.translate(x, y);
  c.scale(size / 32, size / 32);
  const shield = new Path2D('M0 -18L16 -12V-2Q16 10 0 19Q-16 10 -16 -2V-12Z');
  const paint = c.createLinearGradient(0, -18, 0, 19);
  paint.addColorStop(0, '#278cff');
  paint.addColorStop(1, '#241581');
  c.shadowBlur = 12 + pulse * 5;
  c.shadowColor = '#00dcff';
  c.fillStyle = paint;
  c.fill(shield);
  c.lineWidth = 2.5;
  c.strokeStyle = '#71faff';
  c.stroke(shield);
  c.shadowBlur = 0;
  path(c, '#ffffff', 'M0 -12H8L2 -3H9L-5 13L-2 2H-9Z');
  c.restore();
}

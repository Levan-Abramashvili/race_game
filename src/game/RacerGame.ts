import {
  BASE_SPEED,
  BEST_KEY,
  BONUS_SIZE,
  DASH_H,
  DASH_PERIOD,
  ENEMY_COLORS,
  ENEMY_GAP,
  ENEMY_H,
  ENEMY_OWN,
  ENEMY_W,
  LANES,
  MAX_SPEED,
  PLAYER_COLOR,
  PLAYER_H,
  PLAYER_MAX_SPEED,
  PHASE2_BANNER_FRAMES,
  PHASE2_SCORE,
  PHASE2_SPAWN_MULT,
  PHASE2_SPEED_MULT,
  PLAYER_W,
  POLICE_H,
  POLICE_W,
  RAM_DURATION,
  ROAD_W,
  SPEED_STEP,
  SPEED_UP_EVERY,
  SPAWN_GAP_JITTER,
  SPAWN_GAP_MAX,
  SPAWN_GAP_MIN,
  WAVE_PERIOD_FRAMES,
} from './constants';
import type { Bonus, Car, EnemyCar, PlayerCar, Tree } from './types';

/**
 * Игра «Гонщик»: игрок объезжает машины и набирает очки.
 * Логика перенесена 1:1 из canvas-версии, состояние инкапсулировано в классе.
 */
export class RacerGame {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly width: number;
  private readonly height: number;
  private readonly roadX: number;
  private readonly laneW: number;

  private readonly player: PlayerCar;
  private readonly police: Car;

  private enemies: EnemyCar[] = [];
  private readonly trees: Tree[] = [];
  private score = 0;
  private best = 0;
  private speed = BASE_SPEED;
  private gameOver = false;
  private paused = false;
  private started = false;
  private frame = 0;
  private shake = 0;

  private bonus: Bonus | null = null;
  private ramFrames = 0;
  private roadOffset = 0;
  /** Остаток дистанции дороги до следующего спавна врага. */
  private spawnDistance = 0;
  /** Текущая фаза игры: 1 — обычная, 2 — запускается по прогрессу (очкам). */
  private phase: 1 | 2 = 1;
  /** Остаток кадров показа баннера «ФАЗА 2». */
  private phase2BannerFrames = 0;

  private readonly keys = { left: false, right: false };
  private touchX: number | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Не удалось получить 2D контекст!');
    }
    this.ctx = ctx;

    this.width = canvas.width;
    this.height = canvas.height;

    this.roadX = (this.width - ROAD_W) / 2;
    this.laneW = ROAD_W / LANES;

    this.player = {
      w: PLAYER_W,
      h: PLAYER_H,
      x: this.roadX + ROAD_W / 2 - PLAYER_W / 2,
      y: this.height - 170,
      maxSpeed: PLAYER_MAX_SPEED,
      color: PLAYER_COLOR,
    };

    this.police = {
      w: POLICE_W,
      h: POLICE_H,
      x: this.player.x,
      y: this.player.y + PLAYER_H + 12,
    };

    this.best = Number(localStorage.getItem(BEST_KEY)) || 0;

    // Инициализация деревьев
    for (let y = 0; y < this.height; y += 80) {
      this.trees.push({ y, side: 'left' });
      this.trees.push({ y: y + 40, side: 'right' });
    }
  }

  /** Подключает ввод и запускает игровой цикл. */
  start(): void {
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd);
    this.loop();
  }

  // Ввод. Используем e.code (физическая клавиша), а не e.key —
  // так управление работает в любой раскладке, включая русскую.
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') {
      this.keys.left = true;
      e.preventDefault();
    }
    if (code === 'ArrowRight' || code === 'KeyD') {
      this.keys.right = true;
      e.preventDefault();
    }
    // Пауза — только в идущей игре: на старте и после аварии Esc не нужен
    if (code === 'Escape' && this.started && !this.gameOver) {
      this.paused = !this.paused;
      e.preventDefault();
    }
    if (code === 'Enter' && this.gameOver) this.restart();
    if (!this.started && !this.gameOver) this.started = true;
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') this.keys.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') this.keys.right = false;
  };

  // Сенсорное управление
  private readonly onTouchStart = (e: TouchEvent): void => {
    this.touchX = e.touches[0].clientX;
    if (!this.started) this.started = true;
    if (this.gameOver) this.restart();
    e.preventDefault();
  };

  private readonly onTouchMove = (e: TouchEvent): void => {
    const x = e.touches[0].clientX;
    if (this.touchX !== null) {
      const dx = x - this.touchX;
      // Canvas масштабируется под экран, поэтому переводим пиксели экрана
      // во внутренние пиксели canvas, чтобы движение пальца было точным.
      const scale = this.canvas.width / this.canvas.getBoundingClientRect().width;
      this.player.x += dx * 0.5 * scale;
      this.touchX = x;
    }
    e.preventDefault();
  };

  private readonly onTouchEnd = (): void => {
    this.touchX = null;
  };

  private spawnEnemy(): void {
    const spawnY = -80;

    // Ищем полосу, где сверху достаточно места, чтобы машины не появлялись друг в друге
    const freeLanes: number[] = [];
    for (let lane = 0; lane < LANES; lane++) {
      const blocked = this.enemies.some((e) => e.lane === lane && e.y < ENEMY_H + ENEMY_GAP * 2);
      if (!blocked) freeLanes.push(lane);
    }
    if (freeLanes.length === 0) return;

    // Перемешиваем свободные полосы, чтобы выбор оставался случайным
    for (let i = freeLanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [freeLanes[i], freeLanes[j]] = [freeLanes[j], freeLanes[i]];
    }

    for (const lane of freeLanes) {
      // Не спавним, если это создаст «стену» из машин во всех полосах:
      // тогда игроку не останется свободной полосы, чтобы объехать
      let busyOtherLanes = 0;
      for (let l = 0; l < LANES; l++) {
        if (l === lane) continue;
        const overlaps = this.enemies.some(
          (e) =>
            e.lane === l &&
            e.y < spawnY + ENEMY_H + ENEMY_GAP &&
            e.y + e.h > spawnY - ENEMY_GAP,
        );
        if (overlaps) busyOtherLanes++;
      }
      if (busyOtherLanes >= LANES - 1) continue; // все другие полосы заняты

      // Случайное смещение внутри полосы: машина может встать чуть левее/правее центра,
      // чтобы нельзя было проскользнуть между полосами, ничего не делая
      const maxOff = this.laneW / 2 - ENEMY_W / 2 - 2;
      const offset = (Math.random() * 2 - 1) * maxOff;
      const laneLeft = this.roadX + lane * this.laneW;
      this.enemies.push({
        x: laneLeft + this.laneW / 2 - ENEMY_W / 2 + offset,
        y: spawnY,
        lane,
        w: ENEMY_W,
        h: ENEMY_H,
        // Собственная скорость: машины не стоят, а едут вперёд
        own: ENEMY_OWN,
        color: ENEMY_COLORS[Math.floor(Math.random() * ENEMY_COLORS.length)],
      });
      return;
    }
  }

  private spawnBonus(): void {
    const lane = Math.floor(Math.random() * LANES);
    this.bonus = {
      x: this.roadX + lane * this.laneW + this.laneW / 2 - BONUS_SIZE / 2,
      y: -60,
      w: BONUS_SIZE,
      h: BONUS_SIZE,
      pulse: 0,
    };
  }

  private drawCar(x: number, y: number, w: number, h: number, color: string, isPlayer = false): void {
    const ctx = this.ctx;

    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 3, y + 5, w, h);

    // Кузов
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);

    // Крыша/стёкла
    ctx.fillStyle = 'rgba(20, 30, 50, 0.85)';
    ctx.fillRect(x + 5, y + 15, w - 10, 18);
    ctx.fillRect(x + 5, y + h - 28, w - 10, 14);

    // Фары
    ctx.fillStyle = isPlayer ? '#fff59d' : '#ffeb3b';
    if (isPlayer) {
      ctx.fillRect(x + 4, y + 2, 8, 4);
      ctx.fillRect(x + w - 12, y + 2, 8, 4);
    } else {
      ctx.fillRect(x + 4, y + h - 6, 8, 4);
      ctx.fillRect(x + w - 12, y + h - 6, 8, 4);
    }

    // Задние огни
    ctx.fillStyle = isPlayer ? '#b71c1c' : '#d32f2f';
    if (isPlayer) {
      ctx.fillRect(x + 4, y + h - 5, 8, 3);
      ctx.fillRect(x + w - 12, y + h - 5, 8, 3);
    } else {
      ctx.fillRect(x + 4, y + 2, 8, 3);
      ctx.fillRect(x + w - 12, y + 2, 8, 3);
    }

    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 3, y + 10, 4, 14);
    ctx.fillRect(x + w - 1, y + 10, 4, 14);
    ctx.fillRect(x - 3, y + h - 24, 4, 14);
    ctx.fillRect(x + w - 1, y + h - 24, 4, 14);
  }

  private drawPolice(x: number, y: number, w: number, h: number): void {
    const ctx = this.ctx;

    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 3, y + 5, w, h);

    // Кузов (тёмно-синий с белой полосой)
    ctx.fillStyle = '#1a2b6b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(x, y + h * 0.4, w, h * 0.22);

    // Стёкла
    ctx.fillStyle = 'rgba(20, 30, 50, 0.85)';
    ctx.fillRect(x + 5, y + 15, w - 10, 16);
    ctx.fillRect(x + 5, y + h - 26, w - 10, 12);

    // Мигалка на крыше: попеременно красная и синяя
    const flash = Math.floor(this.frame / 12) % 2;
    ctx.fillStyle = flash === 0 ? '#ff1a1a' : '#222';
    ctx.fillRect(x + 6, y - 5, w / 2 - 8, 6);
    ctx.fillStyle = flash === 1 ? '#1a6bff' : '#222';
    ctx.fillRect(x + w / 2 + 2, y - 5, w / 2 - 8, 6);

    // Свечение мигалки
    ctx.fillStyle = flash === 0 ? 'rgba(255,26,26,0.35)' : 'rgba(26,107,255,0.35)';
    ctx.beginPath();
    ctx.arc(x + w / 2, y - 2, 16, 0, Math.PI * 2);
    ctx.fill();

    // Фары (спереди, сверху — едем вверх)
    ctx.fillStyle = '#fff59d';
    ctx.fillRect(x + 4, y + 2, 8, 4);
    ctx.fillRect(x + w - 12, y + 2, 8, 4);

    // Задние огни
    ctx.fillStyle = '#b71c1c';
    ctx.fillRect(x + 4, y + h - 5, 8, 3);
    ctx.fillRect(x + w - 12, y + h - 5, 8, 3);

    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 3, y + 10, 4, 14);
    ctx.fillRect(x + w - 1, y + 10, 4, 14);
    ctx.fillRect(x - 3, y + h - 24, 4, 14);
    ctx.fillRect(x + w - 1, y + h - 24, 4, 14);
  }

  private drawBonus(b: Bonus): void {
    const ctx = this.ctx;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const r = b.w / 2 + Math.sin(b.pulse) * 3;

    // Свечение
    ctx.fillStyle = 'rgba(255, 215, 0, 0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
    ctx.fill();

    // Круг
    ctx.fillStyle = '#ffd700';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Молния
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.moveTo(cx + 3, cy - r * 0.6);
    ctx.lineTo(cx - r * 0.35, cy + 2);
    ctx.lineTo(cx + 1, cy + 2);
    ctx.lineTo(cx - 3, cy + r * 0.6);
    ctx.lineTo(cx + r * 0.4, cy - 3);
    ctx.lineTo(cx - 1, cy - 3);
    ctx.closePath();
    ctx.fill();
  }

  private drawRoad(): void {
    const ctx = this.ctx;

    // Трава
    ctx.fillStyle = '#2d5a2d';
    ctx.fillRect(0, 0, this.width, this.height);

    // Обочина
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(this.roadX - 8, 0, ROAD_W + 16, this.height);

    // Дорога
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(this.roadX, 0, ROAD_W, this.height);

    // Крайние линии (сплошные)
    ctx.fillStyle = '#fff';
    ctx.fillRect(this.roadX, 0, 3, this.height);
    ctx.fillRect(this.roadX + ROAD_W - 3, 0, 3, this.height);

    // Разделительные полосы (равномерные, с постоянным периодом)
    ctx.fillStyle = '#fff';
    for (let y = this.roadOffset - DASH_PERIOD; y < this.height; y += DASH_PERIOD) {
      for (let i = 1; i < LANES; i++) {
        ctx.fillRect(this.roadX + i * this.laneW - 2, y, 4, DASH_H);
      }
    }
  }

  private drawTrees(): void {
    const ctx = this.ctx;
    for (const t of this.trees) {
      const x = t.side === 'left' ? 25 : this.width - 25;

      // Тень
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(x + 3, t.y + 3, 18, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      // Крона
      ctx.fillStyle = '#1e4d1e';
      ctx.beginPath();
      ctx.arc(x, t.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2d7a2d';
      ctx.beginPath();
      ctx.arc(x - 4, t.y - 4, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Эффективная скорость дороги: в фазе 2 она выше, чем в первой. */
  private get roadSpeed(): number {
    return this.speed * (this.phase === 2 ? PHASE2_SPEED_MULT : 1);
  }

  private drawHUD(): void {
    const ctx = this.ctx;

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(10, 10, 140, 60);
    ctx.strokeStyle = '#4cc9f0';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 140, 60);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px Segoe UI';
    ctx.fillText('Очки: ' + this.score, 20, 32);
    ctx.font = '13px Segoe UI';
    ctx.fillStyle = '#ffd700';
    ctx.fillText('Рекорд: ' + this.best, 20, 52);

    // Скорость
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(this.width - 100, 10, 90, 30);
    ctx.strokeStyle = '#4cc9f0';
    ctx.strokeRect(this.width - 100, 10, 90, 30);
    ctx.fillStyle = '#4cc9f0';
    ctx.font = 'bold 13px Segoe UI';
    ctx.fillText('⚡ ' + Math.floor(this.roadSpeed * 20) + ' км/ч', this.width - 92, 30);

    // Индикатор фазы 2
    if (this.phase === 2) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(this.width - 100, 46, 90, 24);
      ctx.strokeStyle = '#fbbf24';
      ctx.strokeRect(this.width - 100, 46, 90, 24);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 13px Segoe UI';
      ctx.fillText('ФАЗА 2', this.width - 92, 63);
    }

    // Индикатор тарана
    if (this.ramFrames > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(10, 78, 140, 26);
      ctx.strokeStyle = '#ffd700';
      ctx.strokeRect(10, 78, 140, 26);
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 13px Segoe UI';
      ctx.fillText('💥 ТАРАН: ' + Math.ceil(this.ramFrames / 60) + 'с', 20, 96);
    }
  }

  private drawOverlay(title: string, subtitle: string, color: string): void {
    const ctx = this.ctx;

    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.fillStyle = color;
    ctx.font = 'bold 42px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText(title, this.width / 2, this.height / 2 - 30);
    ctx.fillStyle = '#fff';
    ctx.font = '18px Segoe UI';
    ctx.fillText(subtitle, this.width / 2, this.height / 2 + 10);
    ctx.fillStyle = '#4cc9f0';
    ctx.font = '14px Segoe UI';
    ctx.fillText(
      'Очки: ' + this.score + '  ·  Рекорд: ' + this.best,
      this.width / 2,
      this.height / 2 + 40,
    );
    ctx.textAlign = 'left';
  }

  private collide(a: Car, b: Car): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  private restart(): void {
    this.enemies = [];
    this.score = 0;
    this.speed = BASE_SPEED;
    this.gameOver = false;
    this.paused = false;
    this.started = true;
    this.player.x = this.roadX + ROAD_W / 2 - PLAYER_W / 2;
    this.shake = 0;
    this.bonus = null;
    this.ramFrames = 0;
    this.spawnDistance = SPAWN_GAP_MIN;
    this.phase = 1;
    this.phase2BannerFrames = 0;
    this.police.x = this.player.x;
  }

  /** Переход в фазу 2: единственное место, где она включается. */
  private enterPhase2(): void {
    this.phase = 2;
    this.phase2BannerFrames = PHASE2_BANNER_FRAMES;
  }

  private update(): void {
    if (!this.started || this.paused || this.gameOver) return;
    this.frame++;

    // Движение игрока
    if (this.keys.left) this.player.x -= this.player.maxSpeed;
    if (this.keys.right) this.player.x += this.player.maxSpeed;

    // Границы дороги
    if (this.player.x < this.roadX + 5) this.player.x = this.roadX + 5;
    if (this.player.x + this.player.w > this.roadX + ROAD_W - 5) {
      this.player.x = this.roadX + ROAD_W - 5 - this.player.w;
    }

    // Полицейская машина плавно следует за игроком (декорация)
    this.police.x += (this.player.x + (this.player.w - this.police.w) / 2 - this.police.x) * 0.12;
    this.police.y = this.player.y + this.player.h + 12;

    // Эффективная скорость дороги: в фазе 2 она выше
    const roadSpeed = this.roadSpeed;

    // Движение разметки
    this.roadOffset = (this.roadOffset + roadSpeed) % DASH_PERIOD;

    // Деревья
    for (const t of this.trees) {
      t.y += roadSpeed;
      if (t.y > this.height + 20) t.y -= this.height + 100;
    }

    // Спавн врагов: уменьшаем остаток дистанции до следующего спавна,
    // поэтому плотность машин не зависит от текущей скорости.
    this.spawnDistance -= roadSpeed;
    if (this.spawnDistance <= 0) {
      this.spawnEnemy();
      // Волны плотности: интервал плавно ходит между густым и редким,
      // плюс небольшой случайный разброс, чтобы спавн не был механическим.
      const wave = (Math.sin((this.frame / WAVE_PERIOD_FRAMES) * Math.PI * 2) + 1) / 2;
      const spawnMult = this.phase === 2 ? PHASE2_SPAWN_MULT : 1;
      const gap = (SPAWN_GAP_MIN + (SPAWN_GAP_MAX - SPAWN_GAP_MIN) * wave) * spawnMult;
      this.spawnDistance = gap * (1 + (Math.random() * 2 - 1) * SPAWN_GAP_JITTER);
    }

    // Движение врагов: скролл дороги минус собственная скорость (едут вперёд)
    for (const e of this.enemies) {
      e.y += roadSpeed - e.own;
    }

    // Разводим машины в одной полосе, чтобы они не проваливались друг в друга
    for (let lane = 0; lane < LANES; lane++) {
      // Сортируем по y: впереди (выше) — меньший y
      const inLane = this.enemies.filter((e) => e.lane === lane).sort((a, b) => a.y - b.y);
      for (let i = 1; i < inLane.length; i++) {
        const front = inLane[i - 1];
        const back = inLane[i];
        const minY = front.y + front.h + ENEMY_GAP;
        if (back.y < minY) {
          // Задняя не должна наезжать на переднюю
          back.y = minY;
          // Подстраиваем скорость под переднюю, чтобы не «толкать» её
          back.own = Math.min(back.own, front.own);
        }
      }
    }

    this.enemies = this.enemies.filter((e) => e.y < this.height + 100);

    // Спавн и движение бонуса
    if (!this.bonus && this.ramFrames === 0 && Math.random() < 0.004) this.spawnBonus();
    if (this.bonus) {
      this.bonus.y += roadSpeed;
      this.bonus.pulse += 0.15;
      if (this.bonus.y > this.height + 60) this.bonus = null;

      // Подбор бонуса
      if (this.bonus && this.collide(this.player, this.bonus)) {
        this.ramFrames = RAM_DURATION;
        this.bonus = null;
        this.score += 10;
      }
    }

    // Таймер режима тарана
    if (this.ramFrames > 0) this.ramFrames--;

    // Столкновения
    for (const e of this.enemies) {
      if (this.collide(this.player, e)) {
        if (this.ramFrames > 0) {
          // Таран: враг разбивается, начисляются доп. очки
          e.destroyed = true;
          this.score += 5;
          this.shake = 8;
        } else {
          this.gameOver = true;
          this.shake = 20;
          if (this.score > this.best) {
            this.best = this.score;
            localStorage.setItem(BEST_KEY, String(this.best));
          }
        }
      }
    }
    this.enemies = this.enemies.filter((e) => !e.destroyed);

    // Очки и ускорение
    if (this.frame % 3 === 0) this.score++;
    if (this.frame % SPEED_UP_EVERY === 0 && this.speed < MAX_SPEED) this.speed += SPEED_STEP;
    if (this.shake > 0) this.shake--;
    if (this.phase2BannerFrames > 0) this.phase2BannerFrames--;

    // Фаза 2 запускается по прогрессу игрока (очкам), а не по времени.
    // Проверка стоит после начисления очков, поэтому срабатывает сразу при пороге.
    if (this.phase === 1 && this.score >= PHASE2_SCORE) this.enterPhase2();
  }

  private draw(): void {
    const ctx = this.ctx;

    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    this.drawRoad();
    this.drawTrees();

    // Бонус
    if (this.bonus) this.drawBonus(this.bonus);

    // Враги
    for (const e of this.enemies) {
      this.drawCar(e.x, e.y, e.w, e.h, e.color, false);
    }

    // Аура тарана вокруг игрока
    if (this.ramFrames > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 215, 0, 0.9)';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffd700';
      ctx.shadowBlur = 18;
      ctx.strokeRect(this.player.x - 4, this.player.y - 4, this.player.w + 8, this.player.h + 8);
      ctx.restore();
    }

    // Игрок
    this.drawCar(this.player.x, this.player.y, this.player.w, this.player.h, this.player.color, true);

    // Полицейская машина (декорация, едет за игроком)
    this.drawPolice(this.police.x, this.police.y, this.police.w, this.police.h);

    this.drawHUD();
    ctx.restore();

    if (!this.started && !this.gameOver) {
      this.drawOverlay('🚗 ГОНЩИК', 'Нажми любую клавишу', '#4cc9f0');
    } else if (this.paused) {
      this.drawOverlay('⏸ ПАУЗА', 'Esc — продолжить', '#fbbf24');
    } else if (this.gameOver) {
      this.drawOverlay('💥 АВАРИЯ!', 'Enter — заново', '#ff3b3b');
    } else if (this.phase2BannerFrames > 0) {
      this.drawPhaseBanner();
    }
  }

  /** Всплывающая надпись «ФАЗА 2» в момент перехода: сигнал игроку. */
  private drawPhaseBanner(): void {
    const ctx = this.ctx;
    // Плавно гаснет к концу показа
    const alpha = Math.min(1, this.phase2BannerFrames / 40);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, this.height / 2 - 62, this.width, 96);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 42px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText('ФАЗА 2', this.width / 2, this.height / 2 - 6);
    ctx.fillStyle = '#fff';
    ctx.font = '15px Segoe UI';
    ctx.fillText('Машины быстрее и едут чаще!', this.width / 2, this.height / 2 + 22);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  private readonly loop = (): void => {
    this.update();
    this.draw();
    requestAnimationFrame(this.loop);
  };
}

import {
  BASE_SPEED,
  BEST_KEY,
  BONUS_SIZE,
  DASH_H,
  DASH_PERIOD,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  ENEMY_COLORS,
  ENEMY_GAP,
  ENEMY_H,
  ENEMY_OWN,
  ENEMY_W,
  FLASH_DECAY,
  FLOATER_LIFE,
  INVULN_FRAMES,
  LANES,
  LIFE_BONUS_CHANCE,
  LIFE_BONUS_SIZE,
  MAX_LIVES,
  PLAYER_COLOR,
  PLAYER_H,
  PLAYER_MAX_SPEED,
  PHASE2_BANNER_FRAMES,
  PHASE2_SCORE,
  PHASE2_SPAWN_MULT,
  PHASE2_SPEED_MULT,
  PLAYER_W,
  POLICE_LIGHT_CYCLE,
  POLICE_LIGHT_RADIUS,
  RAM_BONUS_CHANCE,
  RAM_DURATION,
  RAM_HINT_FRAMES,
  ROAD_W,
  SPEED_FLASH_FRAMES,
  SPEED_STEP,
  SPEED_UP_EVERY,
  SPAWN_GAP_JITTER,
  SPAWN_GAP_MAX,
  SPAWN_GAP_MIN,
  START_LIVES,
  WAVE_PERIOD_FRAMES,
} from './constants';
import type { Bonus, Car, Difficulty, EnemyCar, Floater, PlayerCar, Tree } from './types';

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

  /** Выбранная в меню сложность: влияет на maxSpeed и плотность потока. */
  private difficulty: Difficulty = 'medium';
  /** Жизни игрока: столкновение отнимает одну, сердце добавляет одну. */
  private lives = START_LIVES;
  /** Остаток кадров неуязвимости после удара (игрок мигает). */
  private invulnFrames = 0;

  private bonuses: Bonus[] = [];
  private ramFrames = 0;
  private roadOffset = 0;
  /** Остаток дистанции дороги до следующего спавна врага. */
  private spawnDistance = 0;
  /** Текущая фаза игры: 1 — обычная, 2 — запускается по прогрессу (очкам). */
  private phase: 1 | 2 = 1;
  /** Остаток кадров показа баннера «ФАЗА 2». */
  private phase2BannerFrames = 0;
  /** Вспышка экрана на событие: цвет и текущая прозрачность (0 — не показывать). */
  private flashColor = '#ffffff';
  private flashAlpha = 0;
  /** Всплывающие числа «+5» / «+10» для отклика на события. */
  private floaters: Floater[] = [];
  /** Подсветка индикатора скорости после ускорения. */
  private speedFlashFrames = 0;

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
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd);
    this.loop();
  }

  // Ввод. Используем e.code (физическая клавиша), а не e.key —
  // так управление работает в любой раскладке, включая русскую.
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;

    // Меню: стрелки выбирают сложность, любая клавиша кроме Esc — старт
    if (!this.started && !this.gameOver) {
      if (code === 'ArrowLeft' || code === 'KeyA') {
        this.changeDifficulty(-1);
        e.preventDefault();
        return;
      }
      if (code === 'ArrowRight' || code === 'KeyD') {
        this.changeDifficulty(1);
        e.preventDefault();
        return;
      }
      if (code !== 'Escape') this.startGame();
      return;
    }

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
    if (code === 'Enter' && this.gameOver) this.startGame();
    if ((code === 'KeyM' || code === 'Escape') && this.gameOver) this.returnToMenu();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') this.keys.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') this.keys.right = false;
  };

  // Клик мышью: меню, старт, рестарт, возврат в меню
  private readonly onMouseDown = (e: MouseEvent): void => {
    this.handleTap(e.clientX, e.clientY);
  };

  // Сенсорное управление
  private readonly onTouchStart = (e: TouchEvent): void => {
    this.touchX = e.touches[0].clientX;
    this.handleTap(e.touches[0].clientX, e.touches[0].clientY);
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

  private spawnBonus(kind: Bonus['kind']): void {
    const lane = Math.floor(Math.random() * LANES);
    const size = kind === 'life' ? LIFE_BONUS_SIZE : BONUS_SIZE;
    this.bonuses.push({
      kind,
      x: this.roadX + lane * this.laneW + this.laneW / 2 - size / 2,
      y: -60,
      w: size,
      h: size,
      pulse: 0,
    });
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

  /**
   * Полиция далеко позади (как в GTA): у нижнего края экрана попеременно
   * вспыхивают красное и синее пятна света — машины самой не видно.
   */
  private drawPoliceLights(): void {
    const ctx = this.ctx;
    const cycle = this.frame % POLICE_LIGHT_CYCLE;
    const half = POLICE_LIGHT_CYCLE / 2;
    const redPhase = cycle < half;
    // Плавная вспышка: 0 → 1 → 0 внутри своей половины цикла
    const pulse = Math.sin(((cycle % half) / half) * Math.PI);
    const dim = 0.15;

    const drawGlow = (cx: number, color: [number, number, number], alpha: number): void => {
      const cy = this.height + 40;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, POLICE_LIGHT_RADIUS);
      g.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},${alpha})`);
      g.addColorStop(1, `rgba(${color[0]},${color[1]},${color[2]},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, this.height - POLICE_LIGHT_RADIUS, this.width, POLICE_LIGHT_RADIUS);
    };

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(this.width * 0.28, [255, 26, 26], redPhase ? pulse * 0.55 : dim);
    drawGlow(this.width * 0.72, [26, 107, 255], redPhase ? dim : pulse * 0.55);
    ctx.restore();
  }

  /** Сердце из двух дуг Безье — для HUD и бонуса-жизни. */
  private drawHeart(cx: number, cy: number, r: number, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.85);
    ctx.bezierCurveTo(cx - r * 1.5, cy - r * 0.25, cx - r * 0.65, cy - r * 1.15, cx, cy - r * 0.35);
    ctx.bezierCurveTo(cx + r * 0.65, cy - r * 1.15, cx + r * 1.5, cy - r * 0.25, cx, cy + r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawBonus(b: Bonus): void {
    const ctx = this.ctx;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const pulse = Math.sin(b.pulse);

    // Бонус-жизнь: розовое сердце со свечением
    if (b.kind === 'life') {
      ctx.fillStyle = 'rgba(255, 92, 138, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, cy, b.w / 2 + 6 + pulse * 2, 0, Math.PI * 2);
      ctx.fill();
      this.drawHeart(cx, cy, b.w * 0.34 + pulse * 1.5, '#ff5c8a');
      return;
    }

    // Бонус-таран: золотой круг с молнией
    const r = b.w / 2 + pulse * 3;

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

    // Крайние линии (сплошные): в фазе 2 — оранжевые, чтобы смена фазы читалась
    ctx.fillStyle = this.phase === 2 ? '#fbbf24' : '#fff';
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

  /** Единый стиль панелей HUD: полупрозрачный фон + рамка. */
  private drawPanel(x: number, y: number, w: number, h: number, border: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }

  private drawHUD(): void {
    const ctx = this.ctx;

    // Очки и рекорд
    this.drawPanel(10, 10, 140, 60, '#4cc9f0');
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px Segoe UI';
    ctx.fillText('Очки: ' + this.score, 20, 32);
    ctx.font = '13px Segoe UI';
    ctx.fillStyle = '#ffd700';
    ctx.fillText('Рекорд: ' + this.best, 20, 52);

    // Скорость (подсвечивается белым при каждом ускорении)
    const speedBorder = this.speedFlashFrames > 0 ? '#ffffff' : '#4cc9f0';
    this.drawPanel(this.width - 100, 10, 90, 30, speedBorder);
    ctx.fillStyle = speedBorder;
    ctx.font = 'bold 13px Segoe UI';
    ctx.fillText('⚡ ' + Math.floor(this.roadSpeed * 20) + ' км/ч', this.width - 92, 30);

    // Индикатор фазы 2
    if (this.phase === 2) {
      this.drawPanel(this.width - 100, 46, 90, 24, '#fbbf24');
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 13px Segoe UI';
      ctx.fillText('ФАЗА 2', this.width - 92, 63);
    }

    // Жизни: заполненные сердца — текущие, тёмные — потерянные
    this.drawPanel(10, 78, 140, 28, '#ff5c8a');
    for (let i = 0; i < MAX_LIVES; i++) {
      const alive = i < this.lives;
      this.drawHeart(26 + i * 24, 92, 8, alive ? '#ff5c8a' : 'rgba(255,255,255,0.15)');
    }

    // Индикатор тарана
    if (this.ramFrames > 0) {
      this.drawPanel(10, 112, 140, 26, '#ffd700');
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 13px Segoe UI';
      ctx.fillText('💥 ТАРАН: ' + Math.ceil(this.ramFrames / 60) + 'с', 20, 130);
    }
  }

  /** Всплывающие числа «+5» / «+10», поднимаются и гаснут. */
  private drawFloaters(): void {
    const ctx = this.ctx;
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life / (FLOATER_LIFE * 0.6));
      ctx.fillStyle = f.color;
      ctx.font = 'bold 22px Segoe UI';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  /** Кнопка с закруглёнными углами; pulse — лёгкая пульсация призыва к действию. */
  private drawButton(
    r: { x: number; y: number; w: number; h: number },
    text: string,
    fill: string,
    pulse = false,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    if (pulse) ctx.globalAlpha = 0.75 + Math.sin(performance.now() / 300) * 0.25;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 12);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0b1020';
    ctx.font = 'bold 22px Segoe UI';
    ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 8);
    ctx.restore();
  }

  /** Расположение карточек сложности и кнопки «СТАРТ» в меню (общее для отрисовки и кликов). */
  private getMenuLayout(): {
    cards: { key: Difficulty; x: number; y: number; w: number; h: number }[];
    start: { x: number; y: number; w: number; h: number };
  } {
    const cardW = 140;
    const cardH = 88;
    const gap = 10;
    const totalW = cardW * DIFFICULTY_ORDER.length + gap * (DIFFICULTY_ORDER.length - 1);
    const x0 = (this.width - totalW) / 2;
    const y = 420;
    const cards = DIFFICULTY_ORDER.map((key, i) => ({
      key,
      x: x0 + i * (cardW + gap),
      y,
      w: cardW,
      h: cardH,
    }));
    return { cards, start: { x: this.width / 2 - 110, y: 546, w: 220, h: 58 } };
  }

  /** Расположение кнопок на экране аварии. */
  private getOverLayout(): {
    restart: { x: number; y: number; w: number; h: number };
    menu: { x: number; y: number; w: number; h: number };
  } {
    const y = this.height / 2 + 76;
    return {
      restart: { x: this.width / 2 - 170, y, w: 160, h: 52 },
      menu: { x: this.width / 2 + 10, y, w: 160, h: 52 },
    };
  }

  /** Переводит координаты клика/тапа в пиксели canvas (он масштабируется через CSS). */
  private pointerPos(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (this.canvas.width / rect.width),
      y: (clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  private inRect(
    pos: { x: number; y: number },
    r: { x: number; y: number; w: number; h: number },
  ): boolean {
    return pos.x >= r.x && pos.x <= r.x + r.w && pos.y >= r.y && pos.y <= r.y + r.h;
  }

  /** Клик/тап: в меню — выбор сложности и старт, после аварии — рестарт или меню. */
  private handleTap(clientX: number, clientY: number): void {
    if (!this.started && !this.gameOver) {
      const pos = this.pointerPos(clientX, clientY);
      const { cards, start } = this.getMenuLayout();
      const card = cards.find((c) => this.inRect(pos, c));
      if (card) {
        this.difficulty = card.key;
        return;
      }
      if (this.inRect(pos, start)) this.startGame();
      return;
    }
    if (this.gameOver) {
      const pos = this.pointerPos(clientX, clientY);
      const { menu } = this.getOverLayout();
      if (this.inRect(pos, menu)) this.returnToMenu();
      else this.startGame();
    }
  }

  /** Меню в начале игры: об игре, управление, выбор сложности и кнопка «СТАРТ». */
  private drawMenu(): void {
    const ctx = this.ctx;
    const layout = this.getMenuLayout();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.fillRect(0, 0, this.width, this.height);

    // Заголовок
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4cc9f0';
    ctx.font = 'bold 44px Segoe UI';
    ctx.fillText('🚗 ГОНЩИК', this.width / 2, 92);
    ctx.fillStyle = '#fff';
    ctx.font = '15px Segoe UI';
    ctx.fillText('Объезжай машины и набирай очки', this.width / 2, 122);

    // Управление
    this.drawPanel(40, 146, 420, 110, '#4cc9f0');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#4cc9f0';
    ctx.font = 'bold 13px Segoe UI';
    ctx.fillText('УПРАВЛЕНИЕ', 58, 170);
    ctx.fillStyle = '#fff';
    ctx.font = '14px Segoe UI';
    ctx.fillText('← → или A / D — движение', 58, 196);
    ctx.fillText('Esc — пауза · Enter — старт и рестарт', 58, 218);
    ctx.fillText('На телефоне — свайп по экрану', 58, 240);

    // Правила и бонусы
    this.drawPanel(40, 268, 420, 112, '#4cc9f0');
    ctx.fillStyle = '#4cc9f0';
    ctx.font = 'bold 13px Segoe UI';
    ctx.fillText('ПРАВИЛА И БОНУСЫ', 58, 292);
    ctx.fillStyle = '#fff';
    ctx.font = '14px Segoe UI';
    ctx.fillText('❤ ' + START_LIVES + ' жизни: столкновение отнимает одну', 58, 318);
    ctx.fillText('⚡ Таран: сбивай машины и получай очки', 58, 340);
    ctx.fillText('❤ Сердце на дороге даёт +1 жизнь', 58, 362);

    // Сложность
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4cc9f0';
    ctx.font = 'bold 13px Segoe UI';
    ctx.fillText('СЛОЖНОСТЬ', this.width / 2, 408);

    for (const c of layout.cards) {
      const cfg = DIFFICULTIES[c.key];
      const selected = c.key === this.difficulty;
      ctx.fillStyle = selected ? 'rgba(76, 201, 240, 0.18)' : 'rgba(0, 0, 0, 0.5)';
      ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = selected ? '#4cc9f0' : '#555';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.fillStyle = selected ? '#4cc9f0' : '#fff';
      ctx.font = 'bold 15px Segoe UI';
      ctx.fillText(cfg.label.toUpperCase(), c.x + c.w / 2, c.y + 28);
      ctx.fillStyle = selected ? '#fff' : 'rgba(255,255,255,0.65)';
      ctx.font = '12px Segoe UI';
      ctx.fillText(cfg.hint, c.x + c.w / 2, c.y + 52);
      ctx.fillText('скорость до ' + cfg.maxSpeed, c.x + c.w / 2, c.y + 72);
    }

    // Кнопка «СТАРТ» и рекорд
    this.drawButton(layout.start, 'СТАРТ', '#4cc9f0', true);
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 14px Segoe UI';
    ctx.fillText('Рекорд: ' + this.best, this.width / 2, 634);
    ctx.textAlign = 'left';
  }

  /** Экран аварии: причина, очки и кнопки «ЗАНОВО» / «МЕНЮ». */
  private drawGameOverOverlay(): void {
    const ctx = this.ctx;
    const layout = this.getOverLayout();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff3b3b';
    ctx.font = 'bold 42px Segoe UI';
    ctx.fillText('💥 АВАРИЯ!', this.width / 2, this.height / 2 - 40);
    ctx.fillStyle = '#fff';
    ctx.font = '18px Segoe UI';
    ctx.fillText('Жизни кончились — ты врезался в машину', this.width / 2, this.height / 2);
    ctx.fillStyle = '#4cc9f0';
    ctx.font = '14px Segoe UI';
    ctx.fillText(
      'Очки: ' + this.score + '  ·  Рекорд: ' + this.best,
      this.width / 2,
      this.height / 2 + 30,
    );

    this.drawButton(layout.restart, 'ЗАНОВО', '#4cc9f0', true);
    this.drawButton(layout.menu, 'МЕНЮ', '#8b93a7');
    ctx.textAlign = 'left';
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

  /** Запуск заезда из меню или заново после аварии (сложность сохраняется). */
  private startGame(): void {
    this.enemies = [];
    this.bonuses = [];
    this.score = 0;
    this.lives = START_LIVES;
    this.speed = BASE_SPEED;
    this.gameOver = false;
    this.paused = false;
    this.started = true;
    this.player.x = this.roadX + ROAD_W / 2 - PLAYER_W / 2;
    this.shake = 0;
    this.ramFrames = 0;
    this.invulnFrames = 0;
    this.spawnDistance = SPAWN_GAP_MIN;
    this.phase = 1;
    this.phase2BannerFrames = 0;
    this.flashAlpha = 0;
    this.floaters = [];
    this.speedFlashFrames = 0;
  }

  /** Возврат в меню (выбор сложности) с экрана аварии. */
  private returnToMenu(): void {
    this.started = false;
    this.gameOver = false;
    this.paused = false;
    this.enemies = [];
    this.bonuses = [];
    this.ramFrames = 0;
    this.invulnFrames = 0;
    this.shake = 0;
    this.flashAlpha = 0;
    this.floaters = [];
    this.player.x = this.roadX + ROAD_W / 2 - PLAYER_W / 2;
  }

  /** Переключение сложности в меню по кругу (стрелки влево/вправо). */
  private changeDifficulty(delta: number): void {
    const idx = DIFFICULTY_ORDER.indexOf(this.difficulty);
    const next = (idx + delta + DIFFICULTY_ORDER.length) % DIFFICULTY_ORDER.length;
    this.difficulty = DIFFICULTY_ORDER[next];
  }

  /** Максимальная скорость дороги для выбранной сложности. */
  private get maxSpeed(): number {
    return DIFFICULTIES[this.difficulty].maxSpeed;
  }

  /** Переход в фазу 2: единственное место, где она включается. */
  private enterPhase2(): void {
    this.phase = 2;
    this.phase2BannerFrames = PHASE2_BANNER_FRAMES;
    this.flashScreen('#fbbf24', 0.3);
  }

  /** Вспышка экрана: цвет и прозрачность (гаснет в updateEffects). */
  private flashScreen(color: string, alpha: number): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  /** Добавляет всплывающее число «+N» в точке события. */
  private addFloater(x: number, y: number, text: string, color: string): void {
    this.floaters.push({ x, y, text, color, life: FLOATER_LIFE });
  }

  /** Отклик на события: гаснут вспышки, живут и поднимаются числа. */
  private updateEffects(): void {
    if (this.paused) return;
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - FLASH_DECAY);
    }
    for (const f of this.floaters) {
      f.life--;
      f.y -= 0.9;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    if (this.speedFlashFrames > 0) this.speedFlashFrames--;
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
      // Множитель фазы 2 умножается на множитель сложности (лёгкий — реже, тяжёлый — чаще)
      const spawnMult =
        (this.phase === 2 ? PHASE2_SPAWN_MULT : 1) * DIFFICULTIES[this.difficulty].spawnMult;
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

    // Спавн бонусов: таран (золотой круг с молнией) и жизнь (сердце)
    const hasRam = this.bonuses.some((b) => b.kind === 'ram');
    const hasLife = this.bonuses.some((b) => b.kind === 'life');
    if (!hasRam && this.ramFrames === 0 && Math.random() < RAM_BONUS_CHANCE) {
      this.spawnBonus('ram');
    }
    if (!hasLife && this.lives < MAX_LIVES && Math.random() < LIFE_BONUS_CHANCE) {
      this.spawnBonus('life');
    }

    // Движение и подбор бонусов
    const aliveBonuses: Bonus[] = [];
    for (const b of this.bonuses) {
      b.y += roadSpeed;
      b.pulse += 0.15;
      if (b.y > this.height + 60) continue;
      if (this.collide(this.player, b)) {
        if (b.kind === 'ram') {
          // Таран: отклик — вспышка, число и таймер в HUD
          this.ramFrames = RAM_DURATION;
          this.addFloater(b.x + b.w / 2, b.y, '+10', '#ffd700');
          this.flashScreen('#ffd700', 0.35);
          this.score += 10;
        } else {
          // Жизнь: +1 сердце (не больше максимума)
          this.lives = Math.min(MAX_LIVES, this.lives + 1);
          this.addFloater(b.x + b.w / 2, b.y, '+1 ❤', '#ff5c8a');
          this.flashScreen('#ff5c8a', 0.3);
        }
        continue;
      }
      aliveBonuses.push(b);
    }
    this.bonuses = aliveBonuses;

    // Таймеры: таран и неуязвимость после удара
    if (this.ramFrames > 0) this.ramFrames--;
    if (this.invulnFrames > 0) this.invulnFrames--;

    // Столкновения
    for (const e of this.enemies) {
      if (this.collide(this.player, e)) {
        if (this.ramFrames > 0) {
          // Таран: враг разбивается, начисляются доп. очки
          e.destroyed = true;
          this.score += 5;
          this.shake = 8;
          this.addFloater(e.x + e.w / 2, e.y, '+5', '#ffd700');
          this.flashScreen('#ffffff', 0.2);
        } else if (this.invulnFrames === 0) {
          // Столкновение отнимает жизнь; враг разбивается, игрок на время неуязвим
          e.destroyed = true;
          this.lives--;
          this.shake = 16;
          this.flashScreen('#ff3b3b', 0.45);
          this.addFloater(this.player.x + this.player.w / 2, this.player.y - 10, '-1 ❤', '#ff3b3b');
          this.invulnFrames = INVULN_FRAMES;
          if (this.lives <= 0) {
            this.gameOver = true;
            this.shake = 20;
            if (this.score > this.best) {
              this.best = this.score;
              localStorage.setItem(BEST_KEY, String(this.best));
            }
          }
        }
      }
    }
    this.enemies = this.enemies.filter((e) => !e.destroyed);

    // Очки и ускорение (предел скорости зависит от сложности)
    if (this.frame % 3 === 0) this.score++;
    if (this.frame % SPEED_UP_EVERY === 0 && this.speed < this.maxSpeed) {
      this.speed += SPEED_STEP;
      this.speedFlashFrames = SPEED_FLASH_FRAMES;
    }
    if (this.shake > 0) this.shake--;
    if (this.phase2BannerFrames > 0) this.phase2BannerFrames--;

    // Фаза 2 запускается по прогрессу игрока (очкам), а не по времени.
    // Проверка стоит после начисления очков, поэтому срабатывает сразу при пороге.
    if (this.phase === 1 && this.score >= PHASE2_SCORE) this.enterPhase2();
  }

  private draw(): void {
    const ctx = this.ctx;

    // Меню в начале игры: рисуем только фон и меню, без HUD
    if (!this.started && !this.gameOver) {
      this.drawRoad();
      this.drawTrees();
      this.drawPoliceLights();
      this.drawMenu();
      return;
    }

    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    this.drawRoad();
    this.drawTrees();

    // Бонусы (таран и жизни)
    for (const b of this.bonuses) this.drawBonus(b);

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

    // Игрок: при неуязвимости после удара мигает
    ctx.save();
    if (this.invulnFrames > 0 && Math.floor(this.frame / 4) % 2 === 0) ctx.globalAlpha = 0.4;
    this.drawCar(this.player.x, this.player.y, this.player.w, this.player.h, this.player.color, true);
    ctx.restore();

    // Подсказка при включении тарана: что делать с бонусом
    if (this.ramFrames > RAM_DURATION - RAM_HINT_FRAMES) {
      ctx.save();
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 15px Segoe UI';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 6;
      ctx.fillText('💥 ТАРАН! Сбивай машины', this.player.x + this.player.w / 2, this.player.y - 14);
      ctx.restore();
    }

    this.drawFloaters();
    this.drawHUD();
    ctx.restore();

    // Вспышки мигалки полиции далеко позади (поверх дороги, под оверлеями)
    this.drawPoliceLights();

    // Вспышка экрана на событие (бонус, таран, авария, фаза 2)
    if (this.flashAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    if (this.paused) {
      this.drawOverlay('⏸ ПАУЗА', 'Esc — продолжить', '#fbbf24');
    } else if (this.gameOver) {
      this.drawGameOverOverlay();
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
    this.updateEffects();
    this.draw();
    requestAnimationFrame(this.loop);
  };
}

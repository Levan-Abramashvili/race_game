import { track } from '../analytics';
import { RunTelemetry } from './telemetry';
import { profileEnabled, recordFrame } from './performance';
import { GameSound } from './sound';
import { LOGIN_REWARDS, CLEAN_FRAMES, CLOSE_GAP, POINTS, PIXELS_PER_METER, course, rating, missions, today, type TaskKey } from './progress';
import { coupe, scenery, ramShield, ramImpact, ramOpacity, ramPickup } from './art';
import { CARS, GARAGE_KEY, TURN_BRAKE, TOUCH_RESPONSE } from './constants';
import {
  BASE_SPEED,
  BEST_KEY,
  BONUS_SIZE,
  COIN_CHANCE,
  COIN_LINE_GAP,
  COIN_LINE_MAX,
  COIN_LINE_MIN,
  COIN_SIZE,
  RAM_HIT_SCORE,
  COINS_KEY,
  DASH_H,
  DASH_PERIOD,
  DIFFICULTIES,
  DIFFICULTY_COLORS,
  DIFFICULTY_ORDER,
  ENEMY_ACCENTS,
  ENEMY_COLORS,
  ENEMY_GAP,
  ENEMY_TYPES,
  FLASH_DECAY,
  FLOATER_LIFE,
  INVULN_FRAMES,
  LANES,
  LEVELS,
  LEVEL_KEY,
  LEVEL_PHASE2_SHARE,
  LEVEL_PHASE2_SHARE_TWO,
  LEVEL_PHASE3_SHARE,
  LIFE_BONUS_CHANCE,
  LIFE_BONUS_SIZE,
  LOCATIONS,
  LOCATION_CHANGE_SCORE,
  MAX_FLOATERS,
  MAX_LIVES,
  PLAYER_ACCEL,
  PLAYER_COLOR,
  PLAYER_FRICTION,
  PLAYER_H,
  PLAYER_MAX_VX,
  PLAYER_TILT_MAX,
  PHASE2_BANNER_FRAMES,
  PHASE2_SCORE,
  PHASE2_SPAWN_MULT,
  PHASE2_SPEED_MULT,
  PHASE3_LIFE_CHANCE_MULT,
  PHASE3_PAIR_CHANCE,
  PHASE3_SCORE,
  PHASE3_SPAWN_MULT,
  PHASE3_SPEED_MULT,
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
import type {
  Bonus,
  Car,
  Difficulty,
  EnemyCar,
  EnemyKind,
  Floater,
  GameMode,
  LocationConfig,
  PlayerCar,
} from './types';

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
  private landscape?: HTMLCanvasElement;
  private landscapeId = "";
  private readonly landscapes = new Map<string, HTMLCanvasElement>();
  private distance = 0;
  private score = 0;
  private best = 0;
  private speed = BASE_SPEED;
  private gameOver = false;
  private readonly sound = new GameSound();
  private readonly telemetry = new RunTelemetry();
  private paused = false;
  private confirmingExit = false;
  private readonly pauseTop = { x: 60, y: 501, w: 380, h: 56 };
  private readonly pauseBottom = { x: 60, y: 573, w: 380, h: 56 };
  private started = false;
  private frame = 0;
  private shake = 0;

  /** Сложность бесконечного режима: влияет на maxSpeed и плотность потока. */
  private difficulty: Difficulty = 'medium';
  /** Жизни игрока: столкновение отнимает одну, сердце добавляет одну. */
  private lives = START_LIVES;
  /** Остаток кадров неуязвимости после удара (игрок мигает). */
  private invulnFrames = 0;

  private bonuses: Bonus[] = [];
  private ramFrames = 0;
  private impactFrame = -Infinity;
  private roadOffset = 0;
  /** Остаток дистанции дороги до следующего спавна врага. */
  private spawnDistance = 0;
  /** Текущая фаза игры: 1 — освоение, 2 — давление, 3 — кульминация (по очкам). */
  private phase: 1 | 2 | 3 = 1;
  /** Режим: уровни (с финишем уровня) или бесконечный заезд со сменой локаций. */
  private mode: GameMode = 'levels';
  /** Текущий уровень в режиме «Уровни» (0..LEVELS.length-1). */
  private levelIndex = 0;
  /** Самый дальний открытый уровень (сохраняется в localStorage). */
  private savedLevel = 0;
  /** Уровень пройден: показываем экран победы и выбор «дальше» / «меню». */
  private levelComplete = false;
  /** Индекс текущей локации в LOCATIONS. */
  private locationIndex = 0;
  /** Номер этапа смены локации в бесконечном режиме. */
  private locationStage = 0;
  /** Порог очков для фазы 2 и фазы 3 (зависит от режима/уровня). */
  private phase2At = PHASE2_SCORE;
  private phase3At = PHASE3_SCORE;
  /** Максимальная фаза: в первых уровнях 2, в остальных и в бесконечном — 3. */
  private maxPhase: 2 | 3 = 3;
  /** Цель уровня по очкам (0 в бесконечном режиме). */
  private levelTarget = 0;
  /** Боковая скорость игрока: разгоняется и тормозит плавно (реалистичное управление). */
  private playerVx = 0;
  /** Наклон кузова игрока при повороте (рад). */
  private playerTilt = 0;
  /** Остаток кадров показа баннера «ФАЗА 2/3» или новой локации. */
  private phase2BannerFrames = 0;
  /** Текст и цвет текущего баннера (фаза или локация). */
  private bannerTitle = '';
  private bannerSub = '';
  private bannerColor = '#fbbf24';
  /** Монеты, собранные в текущем заезде. */
  private coins = 0;
  /** Общий банк монет (хранится в localStorage). */
  private totalCoins = 0;
  /** Вспышка экрана на событие: цвет и текущая прозрачность (0 — не показывать). */
  private flashColor = '#ffffff';
  private flashAlpha = 0;
  /** Всплывающие подписи для отклика на события. */
  private floaters: Floater[] = [];
  private coinLabel?: Floater;
  private coinStreak = 0;
  private static readonly COIN_STREAK_FRAMES = 60; // секунда игрового времени
  /** Подсветка индикатора скорости после ускорения. */
  private speedFlashFrames = 0;

  private readonly keys = { left: false, right: false };
  private touchTarget: number | null = null;
  private touchX: number | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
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
      maxSpeed: PLAYER_MAX_VX,
      color: PLAYER_COLOR,
    };

    // localStorage может быть недоступен (приватный режим Safari, отключённое хранилище)
    try {
      this.best = Number(localStorage.getItem(BEST_KEY)) || 0;
      const legacy = Number(localStorage.getItem(COINS_KEY));
      this.totalCoins = Number.isSafeInteger(legacy) && legacy > 0 ? legacy : 0;
      this.savedLevel = Number(localStorage.getItem(LEVEL_KEY)) || 0;
    } catch {
      this.best = 0;
      this.totalCoins = 0;
      this.savedLevel = 0;
    }
    this.levelIndex = Math.max(0, Math.min(this.savedLevel, LEVELS.length - 1));

    this.stars = LEVELS.map((_, i) => Number(i < this.savedLevel));
    this.loadGarage();
    this.rewardLogin();
  }

  /** Подключает ввод и запускает игровой цикл. */
  start(): void {
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('click', () => this.sound.unlock());
    window.addEventListener('mousemove', e => {
      if (this.dragging) this.volumeAt(e.clientX);
    });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd);
    this.canvas.addEventListener('touchcancel', this.cancelTouch);
    window.addEventListener('blur', () => {
      this.keys.left = this.keys.right = false;
      this.cancelTouch();
    });
    window.addEventListener('pagehide', () => this.saveCoins());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.saveCoins();
      this.lastTick = undefined;
      this.redraw = true;
      this.sound.setHidden(document.hidden);
      if (document.hidden) this.telemetry.pause();
      else if (this.started && !this.paused && !this.gameOver && !this.levelComplete) this.telemetry.resume();
    });
    requestAnimationFrame(this.loop);
    this.warmGraphics();
  }

  // Ввод. Используем e.code (физическая клавиша), а не e.key —
  // так управление работает в любой раскладке, включая русскую.
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    this.redraw = true;
    const code = e.code;
    if (code === 'KeyB' && !e.repeat && !e.metaKey && !e.ctrlKey) {
      this.sound.toggleMusic();
      return;
    }
    if (code === 'KeyS' && !e.repeat && !e.metaKey && !e.ctrlKey) {
      this.sound.toggle();
      return;
    }
    if (!e.repeat) this.sound.unlock();
    if (this.audioVisible && !e.ctrlKey && !e.metaKey) {
      const arrows = this.paused || this.board === 'sound' || e.shiftKey;
      const down = code === 'Minus' || (arrows && code === 'ArrowLeft');
      const up = code === 'Equal' || (arrows && code === 'ArrowRight');
      if (down || up) {
        this.sound.setVolume(this.sound.volume + (up ? 5 : -5));
        return;
      }
    }
    if (this.board) {
      if (code === 'Escape' || (this.board === 'sound' && code === 'Enter')) this.board = null;
      else if (this.board === 'levels') {
        if (code === 'ArrowDown') this.cursor = Math.min(this.cursor + 1, this.savedLevel, LEVELS.length - 1);
        if (code === 'ArrowUp') this.cursor = Math.max(0, this.cursor - 1);
        if (code === 'Enter' && !e.repeat) this.playLevel(this.cursor);
      }
      return;
    }

    if (this.garageOpen) {
      if (!['Escape', 'KeyG', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(code)) return;
      e.preventDefault();
      if (code === 'Escape' || code === 'KeyG') this.garageOpen = false;
      if (code === 'ArrowDown' || code === 'ArrowRight') this.slide(1);
      if (code === 'ArrowUp' || code === 'ArrowLeft') this.slide(-1);
      if (code === 'Enter' && !e.repeat) this.chooseCar(this.preview);
      return;
    }
    // Меню
    if (!this.started && !this.gameOver && !this.levelComplete) {
      if (code === 'KeyO') return this.openBoard('sound');
      if (code === 'KeyL' || code === 'KeyT') {
        this.openBoard(code === 'KeyL' ? 'levels' : 'tasks');
        return;
      }
      if (code === 'KeyG' && !e.repeat) {
        this.garageOpen = true;
        this.preview = CARS.indexOf(this.selected);
        return;
      }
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
      if (code === 'ArrowUp' || code === 'ArrowDown') {
        this.mode = this.mode === 'levels' ? 'endless' : 'levels';
        e.preventDefault();
        return;
      }
      if ((code === 'Enter' || code === 'Space') && !e.repeat) this.startGame();
      return;
    }

    // Экран победы на уровне: Enter — дальше, M/Esc — в меню
    if (this.levelComplete) {
      if (code === 'Enter') this.nextLevel();
      if (code === 'KeyM' || code === 'Escape') this.returnToMenu();
      return;
    }

    if (this.paused) {
      if (e.repeat) return;
      if (code === 'Escape') this.pauseAction(false);
      if (code === 'KeyM' && !this.confirmingExit) this.pauseAction(true);
      if (code === 'Enter') this.pauseAction(this.confirmingExit);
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
      if (!e.repeat) this.pauseGame();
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
    this.sound.unlock();
    this.handleTap(e.clientX, e.clientY);
  };

  // Сенсорное управление
  private readonly onTouchStart = (e: TouchEvent): void => {
    this.touchTarget = null;
    this.sound.unlock();
    this.touchX = e.touches[0].clientX;
    if (this.garageOpen) this.garageTouch = this.pointerPos(this.touchX, e.touches[0].clientY);
    else this.handleTap(e.touches[0].clientX, e.touches[0].clientY);
    e.preventDefault();
  };

  private readonly onTouchMove = (e: TouchEvent): void => {
    const x = e.touches[0].clientX;
    if (this.dragging) this.volumeAt(x);
    if (this.touchX !== null && this.started && !this.gameOver && !this.paused) {
      const dx = x - this.touchX;
      // Canvas масштабируется под экран, поэтому переводим пиксели экрана
      // во внутренние пиксели canvas, чтобы движение пальца было точным.
      const scale = this.canvas.width / this.canvas.getBoundingClientRect().width;
      const target = (this.touchTarget ?? this.player.x) + dx * scale;
      this.touchTarget = Math.max(this.roadX + 5, Math.min(this.roadX + ROAD_W - PLAYER_W - 5, target));
      this.touchX = x;
    }
    e.preventDefault();
  };

  private garageTouch?: { x: number; y: number };

  private readonly onTouchEnd = (e: TouchEvent): void => {
    this.sound.unlock();
    const start = this.garageTouch;
    this.dragging = false;
    this.garageTouch = undefined;
    if (start && this.garageOpen) {
      const touch = e.changedTouches[0];
      const end = this.pointerPos(touch.clientX, touch.clientY);
      const dx = end.x - start.x;
      if (Math.abs(dx) > 40) this.slide(dx < 0 ? 1 : -1);
      else if (Math.hypot(dx, end.y - start.y) < 16) this.handleTap(touch.clientX, touch.clientY);
    }
    this.touchX = null;
  };

  private readonly cancelTouch = (): void => {
    this.dragging = false;
    this.garageTouch = undefined;
    this.touchX = null;
    this.touchTarget = null;
  };

  /** Случайный тип машины по весам из ENEMY_TYPES. */
  private pickEnemyKind(): EnemyKind {
    const kinds = Object.keys(ENEMY_TYPES) as EnemyKind[];
    const total = kinds.reduce((sum, k) => sum + ENEMY_TYPES[k].weight, 0);
    let r = Math.random() * total;
    for (const k of kinds) {
      r -= ENEMY_TYPES[k].weight;
      if (r <= 0) return k;
    }
    return 'car';
  }

  private spawnEnemy(allowPair = true): void {
    const spawnY = -80;
    const kind = this.pickEnemyKind();
    const cfg = ENEMY_TYPES[kind];

    // Ищем полосу, где сверху достаточно места, чтобы машины не появлялись друг в друге
    const freeLanes: number[] = [];
    for (let lane = 0; lane < LANES; lane++) {
      const blocked = this.enemies.some(
        (e) => e.lane === lane && e.y < cfg.h + ENEMY_GAP * 2,
      );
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
            e.y < spawnY + cfg.h + ENEMY_GAP &&
            e.y + e.h > spawnY - ENEMY_GAP,
        );
        if (overlaps) busyOtherLanes++;
      }
      if (busyOtherLanes >= LANES - 1) continue; // все другие полосы заняты

      // Случайное смещение внутри полосы: машина может встать чуть левее/правее центра,
      // чтобы нельзя было проскользнуть между полосами, ничего не делая
      const maxOff = Math.max(0, this.laneW / 2 - cfg.w / 2 - 2);
      const offset = (Math.random() * 2 - 1) * maxOff;
      const laneLeft = this.roadX + lane * this.laneW;
      this.enemies.push({
        x: laneLeft + this.laneW / 2 - cfg.w / 2 + offset,
        y: spawnY,
        lane,
        w: cfg.w,
        h: cfg.h,
        // Собственная скорость: машины не стоят, а едут вперёд
        own: cfg.own,
        kind,
        color: ENEMY_COLORS[Math.floor(Math.random() * ENEMY_COLORS.length)],
        accent: ENEMY_ACCENTS[Math.floor(Math.random() * ENEMY_ACCENTS.length)],
      });
      if (allowPair && this.phase === 3 && Math.random() < PHASE3_PAIR_CHANCE) {
        this.spawnEnemy(false);
      }
      return;
    }
  }

  private spawnBonus(kind: Bonus['kind']): void {
    const lane = Math.floor(Math.random() * LANES);
    const size = kind === 'life' ? LIFE_BONUS_SIZE : kind === 'coin' ? COIN_SIZE : BONUS_SIZE;
    this.bonuses.push({
      kind, x: this.roadX + (lane + .5) * this.laneW - size / 2,
      y: -60, w: size, h: size, pulse: 0,
    });
  }

  private spawnCoinLine(): void {
    const count = COIN_LINE_MIN + Math.floor(Math.random() * (COIN_LINE_MAX - COIN_LINE_MIN + 1));
    let lane = Math.floor(Math.random() * LANES);
    for (let i = 0; i < LANES && this.enemies.some(e => e.lane === lane && e.y < 320); i++) {
      lane = (lane + 1) % LANES;
    }
    const x = this.roadX + (lane + .5) * this.laneW - COIN_SIZE / 2;
    for (let i = 0; i < count; i++) {
      this.bonuses.push({
        kind: 'coin', x, y: -60 - i * COIN_LINE_GAP, w: COIN_SIZE, h: COIN_SIZE, pulse: i * .6,
      });
    }
  }

  // Кэшируем векторные кузова, сохраняя плавный наклон машины игрока.
  private readonly carImages = new Map<string, HTMLCanvasElement>();

  private drawCar(
    x: number, y: number, w: number, h: number, color: string,
    isPlayer = false, kind: EnemyKind = 'car', accent = '#ffffff',
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    if (this.location.id === 'night' || this.location.id === 'sunset') {
      ctx.drawImage(this.headlightImage(w), -14, -68);
    }
    ctx.drawImage(this.carImage(w, h, color, isPlayer, kind, accent), -6, -6);
    ctx.restore();
  }

  private readonly headlights = new Map<number, HTMLCanvasElement>();

  private headlightImage(w: number): HTMLCanvasElement {
    let image = this.headlights.get(w);
    if (image) return image;
    image = document.createElement('canvas');
    image.width = w + 28;
    image.height = 72;
    const pen = image.getContext('2d')!;
    pen.translate(14, 68);
    const beam = pen.createLinearGradient(0, 0, 0, -68);
    beam.addColorStop(0, '#fff3ae55');
    beam.addColorStop(1, '#fff3ae00');
    pen.fillStyle = beam;
    pen.beginPath();
    pen.moveTo(4, 3);
    pen.lineTo(-14, -68);
    pen.lineTo(w + 14, -68);
    pen.lineTo(w - 4, 3);
    pen.fill();
    this.headlights.set(w, image);
    return image;
  }

  private carImage(w: number, h: number, color: string, isPlayer: boolean, kind: EnemyKind, accent: string): HTMLCanvasElement {
    const key = isPlayer ? this.selected.id : `${kind}:${w}:${h}:${color}:${accent}`;
    let image = this.carImages.get(key);
    if (image) return image;
    image = document.createElement('canvas');
    image.width = w + 12;
    image.height = h + 12;
    const pen = image.getContext('2d')!;
    pen.translate(6, 6);
    if (isPlayer || kind === 'car') {
      coupe(pen, isPlayer ? this.selected : { id: 'traffic', color, trim: accent });
    } else {
      pen.save();
      pen.translate(w, h);
      pen.rotate(Math.PI);
      this.drawCarBody(0, 0, w, h, color, kind, accent, pen);
      pen.restore();
      const gloss = pen.createLinearGradient(0, 0, w, 0);
      gloss.addColorStop(0, '#070c2744');
      gloss.addColorStop(.2, '#ffffff40');
      gloss.addColorStop(.48, '#ffffff00');
      gloss.addColorStop(1, '#05081d66');
      pen.fillStyle = gloss;
      pen.fillRect(3, 5, w - 6, h - 10);
      if (kind !== 'bike') {
        pen.fillStyle = '#151d2b';
        for (const dx of [-2, w - 3]) pen.fillRect(dx, 17, 5, 5);
      }
    }
    this.carImages.set(key, image);
    return image;
  }

  private drawCarBody(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    kind: EnemyKind,
    accent: string,
    ctx = this.ctx,
  ): void {

    // Особые типы врагов рисуем отдельно — у них другая форма
    if (kind === 'bike') {
      this.drawBike(x, y, w, h, color, accent, ctx);
      return;
    }
    if (kind === 'truck') {
      this.drawTruck(x, y, w, h, color, accent, ctx);
      return;
    }
    if (kind === 'van') {
      this.drawVan(x, y, w, h, color, accent, ctx);
      return;
    }
    if (kind === 'bus') {
      this.drawBus(x, y, w, h, color, accent, ctx);
      return;
    }
    if (kind === 'sport') {
      this.drawSport(x, y, w, h, color, accent, ctx);
      return;
    }
    if (kind === 'pickup') {
      this.drawPickup(x, y, w, h, color, accent, ctx);
      return;
    }

  }

  /** Мотоцикл: узкий корпус, седло, руль и два колеса. */
  private drawBike(x: number, y: number, w: number, h: number, color: string, accent: string, ctx = this.ctx): void {
    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 2, y + 4, w, h);
    // Рама
    ctx.fillStyle = color;
    ctx.fillRect(x + w * 0.25, y + h * 0.18, w * 0.5, h * 0.64);
    // Бак-акцент
    ctx.fillStyle = accent;
    ctx.fillRect(x + w * 0.3, y + h * 0.58, w * 0.4, h * 0.12);
    // Седло
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(x + w * 0.2, y + h * 0.36, w * 0.6, h * 0.14);
    // Руль
    ctx.fillStyle = '#111';
    ctx.fillRect(x + w * 0.05, y + h * 0.78, w * 0.9, 4);
    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x + w * 0.3, y + 2, w * 0.4, h * 0.14);
    ctx.fillRect(x + w * 0.3, y + h - h * 0.16, w * 0.4, h * 0.14);
    // Фара (до поворота кузова)
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(x + w * 0.35, y + h - 6, w * 0.3, 3);
    // Задний огонь
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(x + w * 0.35, y + 2, w * 0.3, 2);
  }

  /** Грузовик: длинный кузов сверху, кабина снизу. */
  private drawTruck(x: number, y: number, w: number, h: number, color: string, accent: string, ctx = this.ctx): void {
    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 3, y + 5, w, h);
    // Кузов
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h * 0.68);
    // Кабина
    ctx.fillRect(x + w * 0.08, y + h * 0.7, w * 0.84, h * 0.3);
    // Окно кабины
    ctx.fillStyle = 'rgba(20, 30, 50, 0.85)';
    ctx.fillRect(x + w * 0.16, y + h * 0.76, w * 0.68, h * 0.14);
    // Полоса на кузове
    ctx.fillStyle = accent;
    ctx.fillRect(x + 4, y + h * 0.44, w - 8, h * 0.08);
    // Фары (снизу)
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(x + w * 0.12, y + h - 6, w * 0.18, 4);
    ctx.fillRect(x + w * 0.7, y + h - 6, w * 0.18, 4);
    // Задние огни (сверху)
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(x + w * 0.12, y + 2, w * 0.18, 3);
    ctx.fillRect(x + w * 0.7, y + 2, w * 0.18, 3);
    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 3, y + h * 0.16, 4, h * 0.16);
    ctx.fillRect(x + w - 1, y + h * 0.16, 4, h * 0.16);
    ctx.fillRect(x - 3, y + h * 0.76, 4, h * 0.16);
    ctx.fillRect(x + w - 1, y + h * 0.76, 4, h * 0.16);
  }

  /** Фургон: высокий кузов с большим окном. */
  private drawVan(x: number, y: number, w: number, h: number, color: string, accent: string, ctx = this.ctx): void {
    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 3, y + 5, w, h);
    // Кузов
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    // Окно
    ctx.fillStyle = 'rgba(20, 30, 50, 0.85)';
    ctx.fillRect(x + w * 0.12, y + h * 0.7, w * 0.76, h * 0.2);
    // Полоса
    ctx.fillStyle = accent;
    ctx.fillRect(x + 4, y + h * 0.55, w - 8, h * 0.1);
    // Фары (снизу)
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(x + w * 0.12, y + h - 6, w * 0.18, 4);
    ctx.fillRect(x + w * 0.7, y + h - 6, w * 0.18, 4);
    // Задние огни (сверху)
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(x + w * 0.12, y + 2, w * 0.18, 3);
    ctx.fillRect(x + w * 0.7, y + 2, w * 0.18, 3);
    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 3, y + h * 0.18, 4, h * 0.16);
    ctx.fillRect(x + w - 1, y + h * 0.18, 4, h * 0.16);
    ctx.fillRect(x - 3, y + h * 0.7, 4, h * 0.16);
    ctx.fillRect(x + w - 1, y + h * 0.7, 4, h * 0.16);
  }

  /** Автобус: самый длинный, с рядом окон и полосой по борту. */
  private drawBus(x: number, y: number, w: number, h: number, color: string, accent: string, ctx = this.ctx): void {
    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 3, y + 5, w, h);
    // Кузов
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    // Полоса по борту
    ctx.fillStyle = accent;
    ctx.fillRect(x + 3, y + h * 0.36, w - 6, h * 0.06);
    // Ряд окон (пассажирский салон)
    ctx.fillStyle = 'rgba(20, 30, 50, 0.85)';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(x + w * 0.12, y + h * (0.08 + i * 0.09), w * 0.76, h * 0.07);
    }
    // Лобовое окно (снизу до поворота)
    ctx.fillRect(x + w * 0.12, y + h * 0.84, w * 0.76, h * 0.1);
    // Фары (снизу)
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(x + w * 0.1, y + h - 6, w * 0.18, 4);
    ctx.fillRect(x + w * 0.72, y + h - 6, w * 0.18, 4);
    // Задние огни (сверху)
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(x + w * 0.1, y + 2, w * 0.18, 3);
    ctx.fillRect(x + w * 0.72, y + 2, w * 0.18, 3);
    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 3, y + h * 0.14, 4, h * 0.12);
    ctx.fillRect(x + w - 1, y + h * 0.14, 4, h * 0.12);
    ctx.fillRect(x - 3, y + h * 0.78, 4, h * 0.12);
    ctx.fillRect(x + w - 1, y + h * 0.78, 4, h * 0.12);
  }

  /** Спорткар: низкий, с двумя полосами по центру и спойлером. */
  private drawSport(x: number, y: number, w: number, h: number, color: string, accent: string, ctx = this.ctx): void {
    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 3, y + 5, w, h);
    // Кузов
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    // Две продольные полосы
    ctx.fillStyle = accent;
    ctx.fillRect(x + w * 0.36, y + 4, w * 0.1, h - 8);
    ctx.fillRect(x + w * 0.54, y + 4, w * 0.1, h - 8);
    // Узкие стёкла
    ctx.fillStyle = 'rgba(20, 30, 50, 0.85)';
    ctx.fillRect(x + w * 0.12, y + h * 0.2, w * 0.76, h * 0.14);
    ctx.fillRect(x + w * 0.12, y + h * 0.62, w * 0.76, h * 0.12);
    // Спойлер
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 2, y + 2, w + 4, 4);
    // Фары (снизу)
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(x + w * 0.1, y + h - 5, w * 0.2, 3);
    ctx.fillRect(x + w * 0.7, y + h - 5, w * 0.2, 3);
    // Задние огни (сверху)
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(x + w * 0.1, y + 6, w * 0.2, 3);
    ctx.fillRect(x + w * 0.7, y + 6, w * 0.2, 3);
    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 3, y + h * 0.12, 4, h * 0.16);
    ctx.fillRect(x + w - 1, y + h * 0.12, 4, h * 0.16);
    ctx.fillRect(x - 3, y + h * 0.72, 4, h * 0.16);
    ctx.fillRect(x + w - 1, y + h * 0.72, 4, h * 0.16);
  }

  /** Пикап: кабина снизу, открытый кузов с бортами сверху. */
  private drawPickup(x: number, y: number, w: number, h: number, color: string, accent: string, ctx = this.ctx): void {
    // Тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x + 3, y + 5, w, h);
    // Кузов (открытая платформа)
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h * 0.5);
    // Внутренность кузова
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + 5, y + 6, w - 10, h * 0.42);
    // Кабина
    ctx.fillStyle = color;
    ctx.fillRect(x + w * 0.06, y + h * 0.54, w * 0.88, h * 0.46);
    // Окно кабины
    ctx.fillStyle = 'rgba(20, 30, 50, 0.85)';
    ctx.fillRect(x + w * 0.14, y + h * 0.6, w * 0.72, h * 0.14);
    // Полоса-акцент на кабине
    ctx.fillStyle = accent;
    ctx.fillRect(x + w * 0.06, y + h * 0.8, w * 0.88, h * 0.04);
    // Фары (снизу)
    ctx.fillStyle = '#ffeb3b';
    ctx.fillRect(x + w * 0.1, y + h - 6, w * 0.18, 4);
    ctx.fillRect(x + w * 0.72, y + h - 6, w * 0.18, 4);
    // Задние огни (сверху)
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(x + w * 0.1, y + 2, w * 0.18, 3);
    ctx.fillRect(x + w * 0.72, y + 2, w * 0.18, 3);
    // Колёса
    ctx.fillStyle = '#111';
    ctx.fillRect(x - 3, y + h * 0.14, 4, h * 0.14);
    ctx.fillRect(x + w - 1, y + h * 0.14, 4, h * 0.14);
    ctx.fillRect(x - 3, y + h * 0.72, 4, h * 0.14);
    ctx.fillRect(x + w - 1, y + h * 0.72, 4, h * 0.14);
  }

  /**
   * Полиция далеко позади (как в GTA): у нижнего края экрана попеременно
   * вспыхивают красное и синее пятна света — машины самой не видно.
   */
  private readonly policeGlows = new Map<string, HTMLCanvasElement>();

  private drawPoliceLights(): void {
    const ctx = this.ctx;
    const pulse = Math.sin(this.renderFrame / POLICE_LIGHT_CYCLE * Math.PI * 2);
    const dim = 0.15;

    const drawGlow = (cx: number, color: [number, number, number], alpha: number): void => {
      const key = color.join(',');
      let image = this.policeGlows.get(key);
      if (!image) {
        image = document.createElement('canvas');
        image.width = this.width;
        image.height = POLICE_LIGHT_RADIUS;
        const pen = image.getContext('2d')!;
        const cy = POLICE_LIGHT_RADIUS + 40;
        const glow = pen.createRadialGradient(cx, cy, 0, cx, cy, POLICE_LIGHT_RADIUS);
        glow.addColorStop(0, `rgba(${key},1)`);
        glow.addColorStop(1, `rgba(${key},0)`);
        pen.fillStyle = glow;
        pen.fillRect(0, 0, image.width, image.height);
        this.policeGlows.set(key, image);
      }
      ctx.globalAlpha = alpha;
      ctx.drawImage(image, 0, this.height - POLICE_LIGHT_RADIUS);
    };

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(this.width * 0.28, [255, 26, 26], dim + Math.max(0, pulse) * .4);
    drawGlow(this.width * 0.72, [26, 107, 255], dim + Math.max(0, -pulse) * .4);
    ctx.restore();
  }

  /** Сердце из двух дуг Безье — для HUD и бонуса-жизни. */
  private drawHeart(cx: number, cy: number, r: number, color: string, ctx = this.ctx): void {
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

  private readonly bonusImages = new Map<string, HTMLCanvasElement>();
  private readonly bonusAnimationSteps = 16;

  private bonusImage(b: Bonus): HTMLCanvasElement {
    const phase = Math.round((Math.sin(b.pulse) + 1) * (this.bonusAnimationSteps - 1) / 2);
    const key = `${b.kind}:${b.w}:${phase}`;
    let image = this.bonusImages.get(key);
    if (image) return image;
    image = document.createElement('canvas');
    image.width = image.height = b.w + 64;
    const pen = image.getContext('2d')!;
    const pulse = Math.asin(phase * 2 / (this.bonusAnimationSteps - 1) - 1);
    this.paintBonus({ ...b, x: 32, y: 32, pulse }, pen);
    this.bonusImages.set(key, image);
    return image;
  }

  private drawBonus(b: Bonus): void {
    this.ctx.drawImage(this.bonusImage(b), this.renderCoordinate(b, 'x') - 32, this.renderCoordinate(b, 'y') - 32);
  }

  private paintBonus(b: Bonus, ctx: CanvasRenderingContext2D): void {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const pulse = Math.sin(b.pulse);

    // Бонус-жизнь: розовое сердце со свечением
    if (b.kind === 'life') {
      ctx.fillStyle = 'rgba(255, 92, 138, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, cy, b.w / 2 + 6 + pulse * 2, 0, Math.PI * 2);
      ctx.fill();
      this.drawHeart(cx, cy, b.w * 0.34 + pulse * 1.5, '#ff5c8a', ctx);
      return;
    }

    // Монета: золотой кружок со знаком $
    if (b.kind === 'coin') {
      const r = b.w / 2 + pulse * 1.5;
      ctx.fillStyle = 'rgba(255, 215, 0, 0.3)';
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd700';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.save();
      ctx.fillStyle = '#b8860b';
      ctx.font = 'bold ' + Math.floor(r * 1.3) + 'px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', cx, cy + 1);
      ctx.restore();
      return;
    }

    ramPickup(ctx, cx, cy, b.w, pulse);
  }

  // Готовые кадры сохраняют свечение без shadowBlur и новых Path2D в игровом цикле.
  private readonly shieldImages = new Map<number, HTMLCanvasElement>();
  private readonly shieldAnimationFrames = 60;

  private shieldImage(index: number): HTMLCanvasElement {
    let image = this.shieldImages.get(index);
    if (image) return image;
    image = document.createElement('canvas');
    image.width = 128;
    image.height = 192;
    const pen = image.getContext('2d')!;
    pen.translate(64, 80);
    ramShield(pen, index * 2);
    this.shieldImages.set(index, image);
    return image;
  }

  private shieldBlend?: CanvasRenderingContext2D;

  private drawShield(): void {
    const frame = this.renderFrame / 2;
    const index = Math.floor(frame) % this.shieldAnimationFrames;
    const blend = frame - Math.floor(frame);
    if (!this.shieldBlend) {
      const image = document.createElement('canvas');
      image.width = 128;
      image.height = 192;
      this.shieldBlend = image.getContext('2d')!;
    }
    const pen = this.shieldBlend;
    pen.clearRect(0, 0, 128, 192);
    pen.globalCompositeOperation = 'source-over';
    pen.globalAlpha = 1 - blend;
    pen.drawImage(this.shieldImage(index), 0, 0);
    // Суммирование взвешенных цветов сохраняет яркость перекрывающихся деталей.
    pen.globalCompositeOperation = 'lighter';
    pen.globalAlpha = blend;
    pen.drawImage(this.shieldImage((index + 1) % this.shieldAnimationFrames), 0, 0);
    this.ctx.save();
    this.ctx.globalAlpha *= ramOpacity(this.renderRamFrames);
    this.ctx.drawImage(pen.canvas, -64, -80);
    this.ctx.restore();
  }

  private landscapeImage(loc: LocationConfig): HTMLCanvasElement {
    let image = this.landscapes.get(loc.id);
    if (!image) {
      image = scenery(loc, this.width);
      this.landscapes.set(loc.id, image);
    }
    return image;
  }

  // Подготовка по одной задаче в свободное время; нет большого синхронного цикла.
  private warmGraphics(): void {
    const tasks: Array<() => void> = [() => { this.landscapeImage(this.location); }];
    for (let i = 0; i < this.shieldAnimationFrames; i++) tasks.push(() => { this.shieldImage(i); });
    for (const kind of ['coin', 'ram', 'life'] as const) {
      const w = kind === 'coin' ? COIN_SIZE : kind === 'life' ? LIFE_BONUS_SIZE : BONUS_SIZE;
      for (let i = 0; i < this.bonusAnimationSteps; i++) {
        tasks.push(() => { this.bonusImage({ kind, x: 0, y: 0, w, h: w, pulse: Math.asin(i * 2 / (this.bonusAnimationSteps - 1) - 1) }); });
      }
    }
    const sceneryStart = tasks.length;
    for (const loc of LOCATIONS) tasks.push(() => { this.landscapeImage(loc); });
    let index = 0;
    const idleBudgetMs = 8;
    const retryMs = 150;
    const next = () => {
      if (index >= tasks.length) return;
      const run = (deadline?: IdleDeadline) => {
        const racing = this.started && !this.paused && !this.gameOver && !this.levelComplete;
        // В браузере без idle-callback необязательную подготовку откладываем до меню/паузы.
        if (document.hidden || (racing && (index >= sceneryStart || !deadline || deadline.timeRemaining() < idleBudgetMs))) {
          setTimeout(next, retryMs);
          return;
        }
        tasks[index++]();
        next();
      };
      if ('requestIdleCallback' in window) window.requestIdleCallback(run);
      else setTimeout(run, 32);
    };
    next();
  }

  /** Текущая локация: оформление дороги и декора за обочиной. */
  private get location(): LocationConfig {
    return LOCATIONS[this.locationIndex % LOCATIONS.length];
  }

  private drawRoad(): void {
    const ctx = this.ctx;
    const loc = this.location;

    if (!this.landscape || this.landscapeId !== loc.id) {
      this.landscape = this.landscapeImage(loc);
      this.landscapeId = loc.id;
    }
    const offset = this.renderDistance % this.landscape.height;
    const top = Math.min(offset, this.height);
    if (top > 0) ctx.drawImage(this.landscape, 0, this.landscape.height - offset, this.width, top, 0, 0, this.width, top);
    if (offset < this.height) {
      const bottom = this.height - offset;
      ctx.drawImage(this.landscape, 0, 0, this.width, bottom, 0, offset, this.width, bottom);
    }

    // Крайние линии (сплошные): фаза 2 — оранжевые, фаза 3 — красные
    ctx.fillStyle = this.phase === 3 ? '#ff3b3b' : this.phase === 2 ? '#fbbf24' : '#fff';
    ctx.fillRect(this.roadX, 0, 3, this.height);
    ctx.fillRect(this.roadX + ROAD_W - 3, 0, 3, this.height);

    // Разделительные полосы (равномерные, с постоянным периодом)
    ctx.fillStyle = loc.lane;
    for (let y = this.renderDistance % DASH_PERIOD - DASH_PERIOD; y < this.height; y += DASH_PERIOD) {
      for (let i = 1; i < LANES; i++) {
        ctx.fillRect(this.roadX + i * this.laneW - 2, y, 4, DASH_H);
      }
    }
  }

  /** Эффективная скорость дороги: фаза ускоряет её. */
  private get roadSpeed(): number {
    const phaseMult = this.phase === 3 ? PHASE3_SPEED_MULT : this.phase === 2 ? PHASE2_SPEED_MULT : 1;
    return this.speed * phaseMult;
  }

  /** Множитель плотности потока: уровень (в режиме уровней) и сложность. */
  private get spawnMult(): number {
    if (this.mode === 'endless') return DIFFICULTIES[this.difficulty].spawnMult;
    const level = LEVELS[this.levelIndex];
    return level.spawnMult * DIFFICULTIES[level.difficulty].spawnMult;
  }

  /** Единый стиль панелей HUD: полупрозрачный фон + рамка. */
  private drawPanel(x: number, y: number, w: number, h: number, border: string, ctx = this.ctx): void {
    ctx.fillStyle = 'rgba(17,19,38,0.91)';
    this.roundRectPath(x, y, w, h, 9, ctx);
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private stars = LEVELS.map(() => 0);
  private cleanFrames = 0;
  private damaged = false;
  private day = today();
  private lastLogin = 0;
  private loginIndex = 0;

  private rewardLogin(): void {
    if (this.lastLogin >= this.day) return;
    this.loginIndex = this.lastLogin === this.day - 1 ? (this.loginIndex + 1) % LOGIN_REWARDS.length : 0;
    this.lastLogin = this.day;
    const reward = LOGIN_REWARDS[this.loginIndex];
    this.totalCoins += reward;
    this.notice = 'Вход · день ' + (this.loginIndex + 1) + '   +' + reward + ' монет';
    this.noticeUntil = performance.now() + 3500;
    this.saveCoins();
  }

  private counts: Partial<Record<TaskKey, number>> = {};
  private notice = '';
  private noticeUntil = 0;

  private refreshDay(): void {
    const day = today();
    if (day !== this.day) {
      this.day = day;
      this.counts = {};
      this.rewardLogin();
    }
  }

  private advanceTask(key: TaskKey): void {
    this.refreshDay();
    const task = missions(this.day).find(t => t.key === key);
    const count = this.counts[key] ?? 0;
    if (!task || count >= task.goal) return;
    this.counts[key] = count + 1;
    if (count + 1 === task.goal) {
      this.totalCoins += task.reward;
      this.notice = 'Задание выполнено  +' + task.reward + ' монет';
      this.noticeUntil = performance.now() + 2600;
    }
    if (key !== 'coins' && key !== 'finish') this.queueSaveCoins();
  }

  private award(points: number, label: string): void {
    this.score += points;
    this.addFloater(250, this.player.y - 42, label + '  +' + points, '#ffffff');
  }

  private checkPasses(): void {
    const p = this.player;
    const bottom = p.y + p.h;
    const alongside = this.enemies.filter(e => !e.destroyed && e.y < bottom && e.y + e.h > p.y);
    for (const e of alongside) {
      const gap = Math.max(e.x - p.x - p.w, p.x - e.x - e.w);
      if (gap < 0) e.touched = true;
      else if (gap <= CLOSE_GAP) e.close = true;
    }
    // Связываем пару один раз. Бонус выдаётся после полного обгона обеих машин.
    const left = alongside.find(e => !e.pair && e.x + e.w <= p.x && p.x - e.x - e.w <= 45);
    const right = alongside.find(e => !e.pair && e.x >= p.x + p.w && e.x - p.x - p.w <= 45);
    if (left && right) left.pair = right.pair = { passed: 0 };
    for (const e of this.enemies) {
      if (e.destroyed || e.touched || e.passed || e.y < bottom) continue;
      e.passed = true;
      this.advanceTask('pass');
      if (e.close) this.advanceTask('close');
      if (e.pair && ++e.pair.passed === 2) this.award(POINTS.split, 'Между машин');
      else if (e.close) this.award(POINTS.close, 'Впритирку');
      else this.score += POINTS.pass;
    }
  }

  private hudImage?: HTMLCanvasElement;
  private hudKey = '';
  private readonly hudRefreshFrames = 6; // Дистанция 10 Гц; очки и жизни — сразу.

  private drawHUD(): void {
    const key = [this.mode, this.levelIndex, this.locationIndex, this.phase,
      this.lives, this.score, this.best, this.coins, Math.floor(this.roadSpeed * 20),
      this.speedFlashFrames > 0, Math.floor(this.frame / this.hudRefreshFrames)].join(':');
    if (!this.hudImage) {
      this.hudImage = document.createElement('canvas');
      this.hudImage.width = this.width;
      this.hudImage.height = 112;
    }
    if (key !== this.hudKey) {
      const pen = this.hudImage.getContext('2d')!;
      pen.clearRect(0, 0, this.width, 112);
      this.paintHUD(pen);
      this.hudKey = key;
    }
    const c = this.ctx;
    c.drawImage(this.hudImage, 0, 0);
    this.drawProgressBar();
    if (this.ramFrames > 0) {
      c.save();
      c.globalAlpha = .45 + .55 * ramOpacity(this.renderRamFrames);
      this.drawPanel(172, 115, 156, 31, '#ffcb79');
      c.textAlign = 'center';
      c.font = 'bold 16px Arial, sans-serif';
      c.fillStyle = '#ffcb79';
      c.fillText('ТАРАН   ' + Math.ceil(this.ramFrames / 60) + ' с', 250, 136);
      c.restore();
    }
  }

  private progressPaint?: CanvasGradient;

  private drawProgressBar(): void {
    const c = this.ctx;
    if (!this.progressPaint) {
      this.progressPaint = c.createLinearGradient(24, 0, 476, 0);
      this.progressPaint.addColorStop(0, '#ff7452');
      this.progressPaint.addColorStop(1, '#ffdb72');
    }
    const progress = this.mode === 'levels' ? this.renderDistance / PIXELS_PER_METER / this.levelTarget :
      (this.score - this.locationStage * LOCATION_CHANGE_SCORE) / LOCATION_CHANGE_SCORE;
    const ratio = Math.min(1, Math.max(0, progress));
    c.save();
    this.roundRectPath(24, 41, 452, 8, 4);
    c.fillStyle = '#373954';
    c.fill();
    c.fillStyle = this.progressPaint;
    this.roundRectPath(24, 41, ratio * 452, 8, 4);
    c.fill();
    c.restore();
  }

  private paintHUD(c: CanvasRenderingContext2D): void {
    c.save();
    const levels = this.mode === 'levels';
    const progress = levels ? this.meters / this.levelTarget :
      (this.score - this.locationStage * LOCATION_CHANGE_SCORE) / LOCATION_CHANGE_SCORE;
    const ratio = Math.min(1, Math.max(0, progress));
    const label = (text: string, x: number, y: number, size: number, color = '#fff') => {
      c.font = 'bold ' + size + 'px Arial, sans-serif';
      c.fillStyle = color;
      c.fillText(text, x, y);
    };
    this.drawPanel(9, 8, 482, 100, '#414459', c);
    c.textAlign = 'left';
    label((levels ? '0' + (this.levelIndex + 1) : '∞') + '   ' + this.location.label, 24, 32, 16);
    c.textAlign = 'right';
    label(Math.floor(ratio * 100) + '%', 475, 32, 17, '#ffcb79');
    c.textAlign = 'center';
    label(levels ? Math.min(this.meters, this.levelTarget) + ' / ' + this.levelTarget + ' м' :
      'До смены трассы', 286, 31, 13, '#c2c8e0');
    for (let i = 0; i < MAX_LIVES; i++) {
      this.drawHeart(34 + i * 19, 71, 7, i < this.lives ? '#ff597c' : '#414359', c);
    }
    const muted = '#aeb7d1';
    label('Фаза ' + this.phase, 72, 96, 13, muted);
    label(String(this.score), 185, 78, 23);
    label('ОЧКИ', 185, 96, 12, muted);
    label(String(this.best), 274, 77, 18);
    label('РЕКОРД', 274, 96, 12, muted);
    label(String(this.coins), 356, 78, 21, '#ffcf68');
    label('МОНЕТЫ', 356, 96, 12, muted);
    label(String(Math.floor(this.roadSpeed * 20)), 443, 78, 22, this.speedFlashFrames ? '#ffcb79' : '#fff');
    label('КМ/Ч', 443, 96, 12, muted);
    c.restore();
  }

  private get meters(): number {
    return Math.floor(this.distance / PIXELS_PER_METER);
  }

  /** Прямоугольник кнопки паузы на обочине внизу справа (удобно для пальца на телефоне). */
  private getPauseButton(): { x: number; y: number; w: number; h: number } {
    return { x: this.width - 66, y: this.height - 70, w: 52, h: 52 };
  }

  /** Кнопка паузы на экране — работает и мышью, и тапом на телефоне. */
  private drawPauseButton(): void {
    const ctx = this.ctx;
    const r = this.getPauseButton();
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    this.roundRectPath(r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    ctx.strokeStyle = '#ffbc65';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffbc65';
    ctx.fillRect(r.x + 16, r.y + 14, 7, 24);
    ctx.fillRect(r.x + 29, r.y + 14, 7, 24);
    ctx.restore();
  }

  /** Всплывающие подписи, поднимаются и гаснут. */
  private drawFloaters(): void {
    const ctx = this.ctx;
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life / (FLOATER_LIFE * 0.6));
      ctx.fillStyle = f.color;
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, this.renderCoordinate(f, 'x'), this.renderCoordinate(f, 'y'));
      ctx.restore();
    }
  }

  /** Основная и вторичная кнопки. */
  private drawButton(
    r: { x: number; y: number; w: number; h: number },
    text: string,
    fill: string,
    primary = false,
    fontSize?: number,
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';

    ctx.fillStyle = fill;
    this.roundRectPath(r.x, r.y, r.w, r.h, 12);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = primary ? '#171426' : '#fff';
    ctx.font = 'bold ' + (fontSize ?? (r.w > 300 ? 27 : text.length > 8 ? 17 : 20)) + 'px Arial, sans-serif';
    ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 8);
    ctx.restore();
  }

  /**
   * Скруглённый прямоугольник. В старых браузерах (Safari < 16) нет ctx.roundRect,
   * поэтому там рисуем обычный прямоугольник — меню и кнопки не ломаются.
   */
  private roundRectPath(x: number, y: number, w: number, h: number, r: number, ctx = this.ctx): void {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.rect(x, y, w, h);
    }
  }

  /** Расположение карточек режима, сложности и кнопки «СТАРТ» в меню. */
  private readonly startButton = { x: 30, y: 370, w: 440, h: 78 };
  private readonly levelsButton = { x: 30, y: 474, w: 215, h: 58 };
  private readonly endlessButton = { x: 255, y: 474, w: 215, h: 58 };
  private readonly difficultyButton = { x: 30, y: 546, w: 440, h: 56 };

  /** Расположение кнопок на экранах аварии и победы уровня. */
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

  /** Клик/тап: меню (режим, сложность, старт), пауза, экраны аварии и победы. */
  private handleTap(clientX: number, clientY: number): void {
    this.redraw = true;
    const pos = this.pointerPos(clientX, clientY);
    if (this.audioVisible) {
      const { music, effects, track } = this.audioLayout();
      if (this.inRect(pos, music)) return this.sound.toggleMusic();
      if (this.inRect(pos, effects)) return this.sound.toggle();
      if (this.inRect(pos, { ...track, x: track.x - 14, w: track.w + 28 })) {
        this.dragging = true;
        this.volumeAt(clientX);
        return;
      }
    }

    // Идущая игра: кнопка паузы работает и мышью, и тапом на телефоне
    if (this.started && !this.gameOver && !this.levelComplete) {
      if (!this.paused && this.inRect(pos, this.getPauseButton())) {
        this.pauseGame();
      } else if (this.paused) {
        if (this.inRect(pos, this.pauseTop)) this.pauseAction(this.confirmingExit);
        if (this.inRect(pos, this.pauseBottom)) this.pauseAction(!this.confirmingExit);
      }
      return;
    }

    // Экран победы уровня: «дальше» / «меню»
    if (this.levelComplete) {
      const { restart, menu } = this.getOverLayout();
      if (this.inRect(pos, restart)) this.nextLevel();
      else if (this.inRect(pos, menu)) this.returnToMenu();
      return;
    }

    if (!this.started && !this.gameOver) {
      if (this.board) {
        if (this.inRect(pos, this.board === 'sound' ? this.soundBack : this.garageBack)) this.board = null;
        else if (this.board === 'levels') {
          const i = LEVELS.findIndex((_, i) => this.inRect(pos, this.levelRow(i)));
          if (i >= 0) this.playLevel(i);
        }
        return;
      }
      if (this.garageOpen) {
        if (this.inRect(pos, this.garageBack)) this.garageOpen = false;
        else if (this.inRect(pos, this.prevCar)) this.slide(-1);
        else if (this.inRect(pos, this.nextCar)) this.slide(1);
        else if (this.inRect(pos, this.buyCar)) this.chooseCar(this.preview);
        return;
      }
      if (this.inRect(pos, this.soundButton)) return this.openBoard('sound');
      if (this.inRect(pos, this.tasksButton)) {
        this.openBoard('tasks');
        return;
      }
      if (this.inRect(pos, this.garageButton)) {
        this.preview = CARS.indexOf(this.selected);
        this.garageOpen = true;
        return;
      }
      if (this.inRect(pos, this.levelsButton)) {
        this.mode = 'levels';
        this.openBoard('levels');
      } else if (this.inRect(pos, this.endlessButton)) this.mode = 'endless';
      else if (this.inRect(pos, this.difficultyButton)) this.changeDifficulty(pos.x < 105 ? -1 : 1);
      else if (this.inRect(pos, this.startButton)) this.startGame();
      return;
    }
    if (this.gameOver) {
      const { menu } = this.getOverLayout();
      if (this.inRect(pos, menu)) this.returnToMenu();
      else this.startGame();
    }
  }

  /** Дополнительные экраны главного меню. */
  private board: 'levels' | 'tasks' | 'sound' | null = null;
  private cursor = 0;
  private readonly tasksButton = { x: 30, y: 626, w: 209, h: 55 };

  private levelRow(i: number) {
    return { x: 25, y: 118 + i * 93, w: 450, h: 82 };
  }

  private openBoard(page: 'levels' | 'tasks' | 'sound'): void {
    this.board = page;
    this.cursor = this.levelIndex;
    this.refreshDay();
  }

  private playLevel(i: number): void {
    if (i > this.savedLevel) return;
    this.levelIndex = i;
    this.mode = 'levels';
    this.board = null;
    this.startGame();
  }

  private drawStars(x: number, y: number, count: number, size: number): void {
    const c = this.ctx;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      for (let j = 0; j < 10; j++) {
        const a = j * Math.PI / 5;
        const r = j % 2 ? size * .5 : size;
        c.lineTo(x + (i - 1) * size * 2.45 + Math.sin(a) * r, y - Math.cos(a) * r);
      }
      c.fillStyle = i < count ? '#ffcf68' : '#474c67';
      c.fill();
    }
  }

  private drawBoard(): void {
    const c = this.ctx;
    c.save();
    c.fillStyle = '#111326';
    c.fillRect(0, 0, 500, 820);
    const levels = this.board === 'levels';
    c.fillStyle = '#fff6e6';
    c.font = 'italic 900 35px Arial';
    c.textAlign = 'left';
    c.fillText(levels ? 'УРОВНИ' : 'ЗАДАНИЯ ДНЯ', 28, 57);
    c.fillStyle = '#ffcb75';
    c.font = 'bold 19px Arial';
    c.textAlign = 'right';
    c.fillText(levels ? this.stars.reduce((a,b) => a+b, 0) + ' / ' + LEVELS.length * 3 : this.totalCoins + ' монет', 470, 55);
    c.fillStyle = '#bdc4dd';
    c.font = '16px Arial';
    c.textAlign = 'left';
    c.fillText(levels ? 'Первая звезда за финиш, ещё две за очки' : 'Награды приходят в гараж автоматически', 30, 93);
    if (levels) {
      LEVELS.forEach((level, i) => {
        const r = this.levelRow(i);
        const locked = i > this.savedLevel;
        c.globalAlpha = locked ? .58 : 1;
        this.drawPanel(r.x, r.y, r.w, r.h, i === this.cursor ? '#ffbc65' : '#404661');
        c.font = 'bold 21px Arial';
        c.fillStyle = '#fff';
        c.fillText('0' + (i+1) + '   ' + LOCATIONS.find(l => l.id === level.location)?.label, 43, r.y + 32);
        const {meters, silver, gold} = course(i);
        c.font = '15px Arial';
        c.fillStyle = '#c1c8df';
        c.fillText(meters / 1000 + ' км     2★ ' + silver + '     3★ ' + gold, 43, r.y + 60);
        c.save();
        c.textAlign = 'center';
        if (locked) c.fillText('Закрыто', 405, r.y + 62);
        else this.drawStars(405, r.y + 56, this.stars[i], 11);
        c.globalAlpha = 1;
        c.fillStyle = DIFFICULTY_COLORS[level.difficulty];
        c.font = 'bold 16px Arial';
        c.fillText(DIFFICULTIES[level.difficulty].label, 405, r.y + 29);
        c.restore();
      });
      c.globalAlpha = 1;
    } else {
      c.font = 'bold 16px Arial';
      c.fillStyle = '#ffcb75';
      c.fillText('Вход · день ' + (this.loginIndex + 1) + ' из 7    +' + LOGIN_REWARDS[this.loginIndex] + ' монет', 30, 128);
      c.textAlign = 'center';
      LOGIN_REWARDS.forEach((value, i) => {
        const color = i <= this.loginIndex ? '#56dcb4' : '#858ba9';
        this.drawPanel(27 + i * 65, 142, 56, 35, color);
        c.fillStyle = color;
        c.fillText('+' + value, 55 + i * 65, 165);
      });
      c.textAlign = 'left';
      missions(this.day).forEach((t, i) => {
        const y = 195 + i * 160;
        const count = this.counts[t.key] ?? 0;
        const done = count === t.goal;
        this.drawPanel(26, y, 448, 149, done ? '#56dcb4' : '#434864');
        c.fillStyle = '#fff';
        c.font = 'bold 21px Arial';
        c.fillText(t.label, 46, y + 40);
        c.fillStyle = '#383e57';
        c.fillRect(46, y + 66, 408, 9);
        c.fillStyle = '#56dcb4';
        c.fillRect(46, y + 66, 408 * count / t.goal, 9);
        c.font = 'bold 17px Arial';
        c.fillText(done ? 'Выполнено' : count + ' / ' + t.goal, 46, y + 116);
        c.fillStyle = '#ffcb75';
        c.fillText('+' + t.reward + ' монет', 338, y + 116);
      });
    }
    c.fillStyle = '#bcc3dd';
    c.textAlign = 'center';
    c.font = '16px Arial';
    c.fillText(levels ? 'Выбери трассу для старта' : 'Новые задания в полночь по местному времени', 250, 697);
    this.drawButton(this.garageBack, 'В МЕНЮ', '#ffbc65', true);
    c.restore();
  }

  private readonly garageButton = { x: 261, y: 626, w: 209, h: 55 };
  private readonly garageBack = { x: 30, y: 716, w: 440, h: 66 };
  private garageOpen = false;
  private preview = 0;
  private selected = CARS[0];
  private owned = new Set([CARS[0].id]);
  private storageWarning = false;

  private loadGarage(): void {
    try {
      const data = JSON.parse(localStorage.getItem(GARAGE_KEY) ?? 'null');
      if (!data || !Number.isSafeInteger(data.balance) || data.balance < 0 ||
          !Array.isArray(data.owned)) return;
      this.totalCoins = data.balance;
      if (Number.isInteger(data.lastLogin) && LOGIN_REWARDS[data.loginIndex] !== undefined &&
          Number.isInteger(data.loginIndex)) {
        this.lastLogin = data.lastLogin;
        this.loginIndex = data.loginIndex;
      }
      this.stars = this.stars.map((prev, i) => {
        const value = data.stars?.[i];
        return Number.isInteger(value) && value <= 3 ? Math.max(prev, value) : prev;
      });
      if (data.day === this.day) {
        for (const t of missions(this.day)) {
          const value = data.counts?.[t.key];
          if (Number.isInteger(value) && value >= 0 && value <= t.goal) this.counts[t.key] = value;
        }
      }
      for (const car of CARS) if (data.owned.includes(car.id)) this.owned.add(car.id);
      this.selected = CARS.find(car => car.id === data.selected && this.owned.has(car.id)) ?? CARS[0];
      this.player.color = this.selected.color;
    } catch {
      // Если запись повреждена, оставляем исходный банк и бесплатную машину.
    }
  }

  private readonly prevCar = { x: 30, y: 218, w: 62, h: 62 };
  private readonly nextCar = { x: 408, y: 218, w: 62, h: 62 };
  private readonly buyCar = { x: 30, y: 625, w: 440, h: 70 };

  private slide(step: number): void {
    this.redraw = true;
    this.preview = (this.preview + step + CARS.length) % CARS.length;
  }

  private ramTime(car = this.selected): number {
    return RAM_DURATION + car.ramBonus * 60;
  }

  private guardTime(car = this.selected): number {
    return INVULN_FRAMES + car.guardBonus * 60;
  }

  private chooseCar(i: number): void {
    const car = CARS[i];
    this.preview = i;
    const purchased = !this.owned.has(car.id);
    const changed = this.selected.id !== car.id;
    if (purchased) {
      if (this.totalCoins < car.price) return;
      this.totalCoins -= car.price;
      this.owned.add(car.id);
    }
    this.selected = car;
    void this.sound.play('coin', .23, .85);
    this.player.color = car.color;
    this.saveCoins();
    if (purchased || changed) track('upgrade_selected', {
      screen: 'garage', phase: 0, upgrade_id: car.id, car_id: car.id,
      purchased, spent_coins: purchased ? car.price : 0,
    });
  }

  private drawGarage(): void {
    const c = this.ctx;
    c.save();
    c.fillStyle = '#111326';
    c.fillRect(0, 0, this.width, this.height);
    c.textAlign = 'left';
    c.fillStyle = '#fff6e6';
    c.font = 'italic 900 42px Arial';
    c.fillText('ГАРАЖ', 30, 71);
    c.textAlign = 'right';
    c.font = 'bold 20px Arial';
    c.fillStyle = '#ffcb75';
    c.fillText('Монеты  ' + this.totalCoins, 470, 68);
    c.font = '16px Arial';
    c.textAlign = 'center';
    c.fillStyle = '#c2c6de';
    const car = CARS[this.preview];
    const owned = this.owned.has(car.id);
    const short = car.price - this.totalCoins;
    c.fillText((this.preview + 1) + ' / ' + CARS.length, 250, 108);
    const glow = c.createRadialGradient(250, 254, 24, 250, 254, 158);
    glow.addColorStop(0, car.color);
    glow.addColorStop(1, '#111326');
    c.save();
    c.globalAlpha = .35;
    c.fillStyle = glow;
    c.fillRect(85, 110, 330, 290);
    c.restore();
    c.save();
    c.translate(250, 246);
    c.rotate(.45);
    c.scale(3.1, 3.1);
    c.translate(-20, -35);
    coupe(c, car);
    c.restore();
    this.drawButton(this.prevCar, '←', '#34364e');
    this.drawButton(this.nextCar, '→', '#34364e');
    c.font = 'italic 900 34px Arial';
    c.fillStyle = '#fff6e6';
    c.fillText(car.name, 250, 407);
    const stats = [
      ['Управляемость', car.handling + '%', car.handling / 125],
      ['Таран', this.ramTime(car) / 60 + ' с', this.ramTime(car) / 420],
      ['Защита после удара', this.guardTime(car) / 60 + ' с', this.guardTime(car) / 150],
    ] as const;
    stats.forEach(([title, value, fraction], i) => {
      const y = 450 + i * 49;
      c.font = 'bold 17px Arial';
      c.textAlign = 'left';
      c.fillStyle = '#eceefb';
      c.fillText(title, 44, y);
      c.textAlign = 'right';
      c.fillStyle = '#ffcb75';
      c.fillText(value, 456, y);
      c.fillStyle = '#333752';
      c.fillRect(44, y + 10, 412, 6);
      c.fillStyle = '#ffbc65';
      c.fillRect(44, y + 10, 412 * fraction, 6);
    });
    c.textAlign = 'center';
    c.font = '16px Arial';
    c.fillStyle = '#bcc3dd';
    c.fillText(this.storageWarning ? 'Изменения не сохранены' :
      !owned && short > 0 ? 'Не хватает монет: ' + short :
      window.matchMedia('(pointer: coarse)').matches ? 'Листай свайпом или стрелками' : '← →  Листать    ·    Enter  Подтвердить', 250, 603);
    const label = car === this.selected ? 'Выбрано' : owned ? 'Выбрать' : 'Купить · ' + car.price;
    const enabled = car !== this.selected && (owned || short <= 0);
    this.drawButton(this.buyCar, label, enabled ? '#ffbc65' : '#383b56', enabled);
    this.drawButton(this.garageBack, 'В МЕНЮ', '#30334c');
    c.restore();
  }

  private cover?: HTMLCanvasElement;

  /** Закат, дорога и задний вид спорткара на заставке. */
  private createCover(): HTMLCanvasElement {
    const cover = document.createElement('canvas');
    cover.width = this.width;
    cover.height = 376;
    const ctx = cover.getContext('2d')!;
    const shape = (color: string, path: string) => {
      ctx.fillStyle = color;
      ctx.fill(new Path2D(path));
    };
    const sky = ctx.createLinearGradient(0, 0, 0, 240);
    sky.addColorStop(0, '#13132f');
    sky.addColorStop(.47, '#633379');
    sky.addColorStop(.8, '#ff6470');
    sky.addColorStop(1, '#ffb454');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 500, 245);
    ctx.fillStyle = '#ffdb83';
    ctx.beginPath();
    ctx.arc(250, 222, 84, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = '#ff8763';
      ctx.fillRect(166, 162 + i * 15, 168, i + 1);
    }
    shape('#743358', 'M0 148L60 188 93 177 180 215 240 235 355 192 381 201 467 147 500 162V245H0Z');
    shape('#301e48', 'M0 181L85 215 113 209 220 238H290L415 204 432 210 500 177V245H0Z');
    shape('#111326', 'M0 234H500V400H0Z');
    shape('#312942', 'M210 234H290L600 371H-100Z');
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(250, 0);
      ctx.scale(side, 1);
      shape('#ff865d', 'M41 234L250 313V322Z');
      shape('#eaafaa', 'M66 265L70 265 193 355H168Z');
      shape('#111326', 'M126 238L132 176 136 238ZM132 179Q93 190 96 205Q98 178 132 179Q105 159 84 179Q94 151 132 175Q124 146 102 143Q129 139 135 175Q150 139 177 153Q154 153 136 178Q170 161 181 192Q158 176 136 180Q158 188 155 209Q146 186 132 179Z');
      ctx.restore();
    }
    const fade = ctx.createLinearGradient(0, 300, 0, 375);
    fade.addColorStop(0, '#11132600');
    fade.addColorStop(1, '#111326');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 300, 500, 76);

    shape('#090a18', 'M125 291H375V330Q375 337 365 337H332V323H168V337H134Q125 337 125 330Z');
    shape('#ff493e', 'M121 276L141 258 174 214Q250 200 326 214L359 258 379 276 374 318H126Z');
    shape('#ff9867', 'M141 258L174 214Q250 200 326 214L359 258 318 220Q250 211 182 220Z');
    shape('#1a1933', 'M154 255L182 220Q250 211 318 220L346 255Z');
    shape('#47345d', 'M161 251L184 222 251 218 198 251ZM215 251L266 218H280L230 251Z');
    shape('#ae193a', 'M121 276L250 266 379 276 374 318H126Z');
    shape('#141329', 'M126 279H374L364 300H136ZM132 313H368L355 327H145Z');
    ctx.shadowColor = '#ff302f';
    ctx.shadowBlur = 12;
    shape('#ff7956', 'M133 283H220L207 294H141ZM367 283H280L293 294H359Z');
    ctx.shadowBlur = 0;
    shape('#ffe8b6', 'M139 285H212L207 288H141ZM361 285H288L293 288H359Z');
    ctx.fillStyle = '#eee5d9';
    ctx.fillRect(228, 299, 44, 13);
    return cover;
  }

  private dragging = false;

  private readonly soundButton = { x: 30, y: 697, w: 440, h: 52 };
  private readonly soundBack = { x: 60, y: 493, w: 380, h: 60 };

  private get audioVisible(): boolean {
    return this.board === 'sound' || (this.paused && !this.confirmingExit);
  }

  private audioLayout() {
    return {
      track: { x: 73, y: 359, w: 354, h: 46 },
      music: { x: 60, y: 417, w: 184, h: 52 },
      effects: { x: 256, y: 417, w: 184, h: 52 },
    };
  }

  private drawSoundWindow(): void {
    this.drawMenu();
    const c = this.ctx;
    c.save();
    c.fillStyle = '#07091bdb';
    c.fillRect(0, 0, this.width, this.height);
    this.drawPanel(30, 218, 440, 366, '#ffbc65');
    c.textAlign = 'center';
    c.font = 'bold 29px Arial';
    c.fillStyle = '#ffcb75';
    c.fillText('Настройки звука', 250, 278);
    this.drawAudioControls();
    this.drawButton(this.soundBack, 'Готово', '#ffbc65', true, 20);
    c.restore();
  }

  private volumeAt(clientX: number): void {
    if (!this.audioVisible) return;
    const { track } = this.audioLayout();
    const x = this.pointerPos(clientX, 0).x;
    const value = Math.round(100 * (x - track.x) / track.w);
    if (value !== this.sound.volume) this.sound.setVolume(value);
    this.redraw = true;
  }

  private drawAudioControls(): void {
    const c = this.ctx;
    const { track, music, effects } = this.audioLayout();
    const { x, y, w, h } = track;
    const cy = y + h / 2;
    const width = w * this.sound.volume / 100;
    c.save();
    c.font = 'bold 20px Arial';
    c.textAlign = 'left';
    c.fillStyle = '#e0e4fa';
    c.fillText('Громкость', x - 8, y - 4);
    c.textAlign = 'right';
    c.fillStyle = '#ffcb75';
    c.fillText(this.sound.volume + '%', x + w + 8, y - 4);
    this.roundRectPath(x, cy - 4, w, 8, 4);
    c.fillStyle = '#41465f';
    c.fill();
    c.fillStyle = '#ffbc65';
    this.roundRectPath(x, cy - 4, width, 8, 4);
    c.fill();
    c.beginPath();
    c.arc(x + width, cy, 11, 0, Math.PI * 2);
    c.fill();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const [r, title, muted] of [
      [music, 'Музыка', this.sound.musicMuted],
      [effects, 'Эффекты', this.sound.muted],
    ] as const) {
      this.roundRectPath(r.x, r.y, r.w, r.h, 12);
      c.fillStyle = muted ? '#303149' : '#203e40';
      c.fill();
      c.fillStyle = muted ? '#c2c6de' : '#87efce';
      const center = r.x + r.w / 2;
      const state = muted ? 'Выкл' : 'Вкл';
      c.fillText(title + ' · ' + state, center, r.y + r.h / 2);
    }
    c.restore();
  }

  private drawMenu(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#111326';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px Arial';
    this.cover ??= this.createCover();
    ctx.drawImage(this.cover, 0, 0);
    ctx.fillStyle = '#16152b';
    ctx.fillText('01', 250, 310);
    ctx.font = 'italic 900 84px Arial, sans-serif';
    ctx.fillStyle = '#ff5044';
    ctx.fillText('ГОНЩИК', 248, 111);
    ctx.fillStyle = '#fff6e6';
    ctx.fillText('ГОНЩИК', 250, 106);

    this.drawButton(this.startButton, 'ИГРАТЬ', '#ffbc65', true);
    const levels = this.mode === 'levels';
    for (const [rect, active, text] of [
      [this.levelsButton, levels, 'Уровни'],
      [this.endlessButton, !levels, 'Без конца'],
    ] as const) {
      this.drawButton(rect, '', active ? '#493233' : '#242740');
      ctx.save();
      ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
      ctx.font = 'bold 19px Arial';
      ctx.fillStyle = '#fff';
      ctx.fillText(text, 19, 7);
      ctx.translate(-ctx.measureText(text).width / 2 - 6, 0);
      const ink = active ? '#ffcb75' : '#b5c5ff';
      if (rect === this.levelsButton) {
        ctx.rotate(.13);
        ctx.fillStyle = ink;
        ctx.fillRect(-10, -11, 2, 24);
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 4; col++) {
            ctx.fillStyle = (row + col) % 2 ? '#12162b' : ink;
            ctx.fillRect(-8 + col * 5, -10 + row * 5, 5, 5);
          }
        }
      } else {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3.5;
        ctx.stroke(new Path2D('M0 0C-5 -9 -14 -9 -14 0S-5 9 0 0S14 -9 14 0S5 9 0 0Z'));
      }
      ctx.restore();
      if (active) {
        ctx.strokeStyle = '#ffbc65';
        ctx.lineWidth = 2;
        this.roundRectPath(rect.x, rect.y, rect.w, rect.h, 12);
        ctx.stroke();
      }
    }
    if (levels) {
      const level = LEVELS[this.levelIndex];
      const name = LOCATIONS.find(loc => loc.id === level.location)?.label;
      ctx.fillStyle = DIFFICULTY_COLORS[level.difficulty];
      ctx.font = 'bold 18px Arial';
      ctx.fillText(name + '   ·   ' + DIFFICULTIES[level.difficulty].label, 250, 580);
    } else {
      this.drawButton(this.difficultyButton, 'Сложность   ·   ' + DIFFICULTIES[this.difficulty].label, '#242740');
      ctx.fillStyle = '#ffcb75';
      ctx.font = 'bold 30px Arial';
      ctx.fillText('‹', 64, 583);
      ctx.fillText('›', 436, 583);
    }
    this.drawButton(this.tasksButton, 'Задания дня', '#34304a');
    const garage = this.garageButton;
    this.drawButton(garage, '', '#34304a');
    ctx.save();
    ctx.translate(garage.x + garage.w / 2, garage.y + garage.h / 2);
    ctx.font = 'bold 18px Arial';
    const balance = String(this.totalCoins);
    const digits = Math.min(87, ctx.measureText(balance).width);
    ctx.fillStyle = '#fff';
    ctx.fillText('Гараж', -digits / 2 - 22, 6);
    ctx.fillStyle = '#ffdb78';
    ctx.fillText(balance, 49, 6, 87);
    ctx.translate(27 - digits / 2, 0);
    for (const offset of [4, -3]) {
      ctx.beginPath();
      ctx.arc(offset, -offset * .6, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#ffbd27';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#bd7119';
      ctx.stroke();
    }
    ctx.fillStyle = '#fff1aa';
    ctx.font = 'bold 14px Arial';
    ctx.fillText('$', -3, 7);
    ctx.restore();
    this.drawButton(this.soundButton, 'Настройки звука', '#242740', false, 19);
    ctx.fillStyle = '#adb5ce';
    ctx.font = '16px Arial';
    const touch = window.matchMedia('(pointer: coarse)').matches;
    ctx.fillText(touch ? 'Рули свайпом  ←  →' : '← → — Рулить      G — Гараж      Enter — Старт', 250, 783);
    ctx.restore();
  }

  /** Экран аварии: причина, очки и кнопки «ЗАНОВО» / «МЕНЮ». */
  private drawGameOverOverlay(): void {
    const ctx = this.ctx;
    const layout = this.getOverLayout();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff3b3b';
    ctx.font = 'bold 42px Arial, sans-serif';
    ctx.fillText('💥 АВАРИЯ!', this.width / 2, this.height / 2 - 40);
    ctx.fillStyle = '#fff';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText('Жизни кончились — ты врезался в машину', this.width / 2, this.height / 2);
    ctx.fillStyle = '#ffbc65';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText(
      'Очки: ' + this.score + '  ·  Рекорд: ' + this.best,
      this.width / 2,
      this.height / 2 + 30,
    );
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(
      'Собрано монет: ' + this.coins + '  ·  Всего: ' + this.totalCoins,
      this.width / 2,
      this.height / 2 + 54,
    );

    this.drawButton(layout.restart, 'ЗАНОВО', '#ffbc65', true);
    this.drawButton(layout.menu, 'МЕНЮ', '#363952');
    ctx.textAlign = 'left';
  }

  private pauseGame(): void {
    this.telemetry.pause();
    this.sound.stop();
    this.paused = true;
    this.sound.setRacing(false);
    this.keys.left = this.keys.right = false;
    this.cancelTouch();
  }

  private pauseAction(exit: boolean): void {
    if (this.confirmingExit) {
      this.confirmingExit = false;
      if (exit) this.returnToMenu();
    } else if (exit) {
      this.confirmingExit = true;
    } else {
      this.paused = false;
      if (!document.hidden) this.telemetry.resume();
      this.sound.setRacing(true);
      this.cancelTouch();
    }
  }

  private drawPauseMenu(): void {
    const c = this.ctx;
    const confirm = this.confirmingExit;
    c.save();
    c.fillStyle = '#08091bbb';
    c.fillRect(0, 0, this.width, this.height);
    this.drawPanel(30, confirm ? 298 : 190, 440, confirm ? 362 : 470, confirm ? '#ff897c' : '#ffbc65');
    c.textAlign = 'center';
    c.font = 'bold 30px Arial, sans-serif';
    c.fillStyle = confirm ? '#ff9988' : '#ffcb75';
    c.fillText(confirm ? 'Завершить заезд?' : 'Пауза', 250, confirm ? 360 : 240);
    c.font = '17px Arial, sans-serif';
    c.fillStyle = '#fff';
    if (confirm) {
      c.fillText('Очки и пройденная дистанция этого заезда', 250, 411);
      c.fillText('не сохранятся. Начать придётся заново.', 250, 440);
    } else {
      c.fillText('Очки: ' + this.score + '    ·    Рекорд: ' + this.best, 250, 280);
      c.fillStyle = '#373b56';
      c.fillRect(60, 310, 380, 1);
      this.drawAudioControls();
    }
    // Подтверждение в другом месте защищает от случайного двойного тапа.
    this.drawButton(this.pauseTop, confirm ? 'Выйти в меню' : 'Продолжить', confirm ? '#ff897c' : '#ffbc65', true, 20);
    this.drawButton(this.pauseBottom, confirm ? 'Отмена' : 'Завершить заезд', '#363952', false, 20);
    c.restore();
  }

  private collide(a: Car, b: Car): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  /** Запуск заезда из меню или заново после аварии (режим и уровень сохраняются). */
  private startGame(): void {
    this.pendingTime = 0;
    this.lastTick = undefined;
    this.renderAlpha = 1;
    this.previousDistance = 0;
    this.previousTilt = 0;
    this.previousPositions = new WeakMap();
    this.hudKey = '';
    void this.sound.play('start', .32);
    this.enemies = [];
    this.bonuses = [];
    this.score = 0;
    this.cleanFrames = 0;
    this.damaged = false;
    this.coins = 0;
    this.lives = START_LIVES;
    this.speed = BASE_SPEED;
    this.gameOver = false;
    this.paused = false;
    this.levelComplete = false;
    this.started = true;
    this.sound.setRacing(true);
    // Сбрасываем кадр и разметку: иначе после длинной сессии таймеры
    // (ускорение, волны, мигалка) продолжали бы идти с прошлого значения
    this.frame = 0;
    this.impactFrame = -Infinity;
    this.roadOffset = 0;
    this.distance = 0;
    this.player.x = this.roadX + ROAD_W / 2 - PLAYER_W / 2;
    this.playerVx = 0;
    this.playerTilt = 0;
    this.touchTarget = null;
    this.shake = 0;
    this.ramFrames = 0;
    this.invulnFrames = 0;
    this.spawnDistance = SPAWN_GAP_MIN;
    this.phase = 1;
    this.phase2BannerFrames = 0;
    this.bannerTitle = '';
    this.bannerSub = '';
    this.flashAlpha = 0;
    this.floaters = [];
    this.coinLabel = undefined;
    this.speedFlashFrames = 0;

    // Параметры режима: уровни задают локацию, фазы, цель и скорость;
    // бесконечный режим стартует в первой локации и меняется по очкам
    if (this.mode === 'levels') {
      const level = LEVELS[this.levelIndex];
      this.locationIndex = LOCATIONS.findIndex((l) => l.id === level.location);
      this.maxPhase = level.phases;
      this.levelTarget = course(this.levelIndex).meters;
      this.phase2At = Math.floor(this.levelTarget * (level.phases === 2 ? LEVEL_PHASE2_SHARE_TWO : LEVEL_PHASE2_SHARE));
      this.phase3At = Math.floor(this.levelTarget * LEVEL_PHASE3_SHARE);
      this.locationStage = 0;
    } else {
      this.locationIndex = 0;
      this.maxPhase = 3;
      this.levelTarget = 0;
      this.phase2At = PHASE2_SCORE;
      this.phase3At = PHASE3_SCORE;
      this.locationStage = 0;
    }

    this.telemetry.begin({
      mode: this.mode, level: this.mode === 'levels' ? this.levelIndex + 1 : 0,
      difficulty: this.mode === 'levels' ? LEVELS[this.levelIndex].difficulty : this.difficulty,
      location: this.location.id, car_id: this.selected.id,
    });
    // Баннер начала: локация и режим
    this.bannerTitle = this.mode === 'levels' ? 'УРОВЕНЬ ' + (this.levelIndex + 1) : 'БЕСКОНЕЧНЫЙ ЗАЕЗД';
    this.bannerSub = this.location.label + (this.mode === 'levels' ? '  ·  ' + this.levelTarget + ' м' : '');
    this.bannerColor = '#ffbc65';
    this.phase2BannerFrames = PHASE2_BANNER_FRAMES;
  }

  private telemetryResult() {
    return {
      score: this.score, phase: this.phase,
      coins: this.coins, distance_m: this.meters, location: this.location.id,
    };
  }

  /** Возврат в меню (выбор режима и сложности) с экрана аварии или победы. */
  private returnToMenu(): void {
    if (this.started && !this.gameOver && !this.levelComplete) {
      this.telemetry.finish('abandoned', this.telemetryResult());
    }
    if (this.levelComplete) this.levelIndex = Math.min(this.savedLevel, LEVELS.length - 1);
    this.started = false;
    this.sound.stopEnding();
    this.sound.setRacing(false);
    this.gameOver = false;
    this.levelComplete = false;
    this.paused = false;
    this.enemies = [];
    this.bonuses = [];
    this.ramFrames = 0;
    this.invulnFrames = 0;
    this.shake = 0;
    this.flashAlpha = 0;
    this.floaters = [];
    this.coinLabel = undefined;
    this.player.x = this.roadX + ROAD_W / 2 - PLAYER_W / 2;
    this.playerVx = 0;
    this.playerTilt = 0;
    this.touchTarget = null;
  }

  /** Победа в уровне: сохраняем прогресс и показываем экран уровня. */
  private completeLevel(): void {
    this.levelComplete = true;
    void this.sound.finish('victory');
    if (!this.damaged) this.score += POINTS.perfect;
    this.telemetry.finish('victory', { ...this.telemetryResult(), stars: rating(this.levelIndex, this.score) });
    this.stars[this.levelIndex] = Math.max(this.stars[this.levelIndex], rating(this.levelIndex, this.score));
    this.advanceTask('finish');
    this.saveCoins();
    this.playerVx = 0;
    this.saveBest();
    if (this.levelIndex + 1 > this.savedLevel) {
      this.savedLevel = this.levelIndex + 1;
      try {
        localStorage.setItem(LEVEL_KEY, String(this.savedLevel));
      } catch {
        // localStorage недоступен — прогресс уровня останется только в памяти
      }
    }
  }

  /** Следующий уровень после победы (после последнего — бесконечный режим). */
  private nextLevel(): void {
    if (this.levelIndex + 1 < LEVELS.length) {
      this.levelIndex++;
      this.startGame();
    } else {
      this.mode = 'endless';
      this.startGame();
    }
  }

  /** Переключение сложности в меню по кругу (стрелки влево/вправо). */
  private changeDifficulty(delta: number): void {
    if (this.mode !== 'endless') return;
    const idx = DIFFICULTY_ORDER.indexOf(this.difficulty);
    const next = (idx + delta + DIFFICULTY_ORDER.length) % DIFFICULTY_ORDER.length;
    this.difficulty = DIFFICULTY_ORDER[next];
  }

  /** Максимальная скорость дороги: уровень задаёт её сам, иначе — сложность. */
  private get maxSpeed(): number {
    if (this.mode === 'levels') return LEVELS[this.levelIndex].maxSpeed;
    return DIFFICULTIES[this.difficulty].maxSpeed;
  }

  /** Переход в следующую фазу: единственное место, где фазы включаются. */
  private enterPhase(next: 2 | 3): void {
    this.phase = next;
    this.telemetry.phase(next, {
      score: this.score, location: this.location.id,
    });
    this.bannerTitle = next === 3 ? 'ФАЗА 3' : 'ФАЗА 2';
    this.bannerSub = next === 3 ? 'Кульминация: скорость +25%, машины парами!' : 'Скорость +10%, машин больше!';
    this.bannerColor = next === 3 ? '#ff3b3b' : '#fbbf24';
    this.phase2BannerFrames = PHASE2_BANNER_FRAMES;
    this.flashScreen(this.bannerColor, 0.3);
  }

  /** Смена локации в бесконечном режиме: баннер и вспышка. */
  private enterLocation(): void {
    this.locationIndex++;
    this.locationStage++;
    this.bannerTitle = 'ЛОКАЦИЯ: ' + this.location.label.toUpperCase();
    this.bannerSub = 'Новая дорога впереди!';
    this.bannerColor = '#ffbc65';
    this.phase2BannerFrames = PHASE2_BANNER_FRAMES;
    this.flashScreen('#ffbc65', 0.25);
  }

  /** Сохраняет рекорд, если он побит (хранилище может быть недоступно). */
  private saveBest(): void {
    if (this.score <= this.best) return;
    this.best = this.score;
    try {
      localStorage.setItem(BEST_KEY, String(this.best));
    } catch {
      // localStorage недоступен — рекорд останется только в памяти
    }
  }

  /** Сохраняет банк монет (хранилище может быть недоступно). */
  private coinSaveTimer?: ReturnType<typeof setTimeout>;

  private queueSaveCoins(): void {
    if (this.coinSaveTimer !== undefined) return;
    this.coinSaveTimer = setTimeout(() => this.saveCoins(), 500);
  }

  private saveCoins(): void {
    clearTimeout(this.coinSaveTimer);
    this.coinSaveTimer = undefined;
    try {
      // Баланс и покупки записываем вместе. Старый ключ нужен только для миграции.
      localStorage.setItem(GARAGE_KEY, JSON.stringify({
        lastLogin: this.lastLogin, loginIndex: this.loginIndex,
        stars: this.stars, day: this.day, counts: this.counts,
        balance: this.totalCoins, owned: [...this.owned], selected: this.selected.id,
      }));
      this.storageWarning = false;
    } catch {
      this.storageWarning = true;
    }
  }

  /** Вспышка экрана: цвет и прозрачность (гаснет в updateEffects). */
  private flashScreen(color: string, alpha: number): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  private showCoinStreak(x: number, y: number): void {
    if (!this.coinLabel || !this.floaters.includes(this.coinLabel)) {
      this.coinStreak = 0;
      this.coinLabel = this.addFloater(x, y, '', '#ffd700');
    }
    this.coinLabel.x = x;
    this.coinLabel.y = y;
    this.coinLabel.text = '+' + ++this.coinStreak;
    this.coinLabel.life = RacerGame.COIN_STREAK_FRAMES;
  }

  /** Добавляет всплывающее число «+N» в точке события (с лимитом на длинную сессию). */
  private addFloater(x: number, y: number, text: string, color: string): Floater {
    if (this.floaters.length >= MAX_FLOATERS) this.floaters.shift();
    const label = { x, y, text, color, life: FLOATER_LIFE };
    this.floaters.push(label);
    return label;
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
    if (!this.started || this.paused || this.gameOver || this.levelComplete) return;
    this.frame++;
    this.cleanFrames++;

    // Реалистичное движение игрока: руль набирает скорость плавно,
    // отпущенный руль тормозит по инерции; кузов наклоняется в повороте
    const handling = this.selected.handling / 100;
    this.player.maxSpeed = PLAYER_MAX_VX * handling;
    const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (dir !== 0) {
      this.touchTarget = null;
      const reversing = this.playerVx * dir < 0;
      this.playerVx += dir * PLAYER_ACCEL * handling * (reversing ? TURN_BRAKE : 1);
      if (this.playerVx > this.player.maxSpeed) this.playerVx = this.player.maxSpeed;
      if (this.playerVx < -this.player.maxSpeed) this.playerVx = -this.player.maxSpeed;
    } else {
      if (this.touchTarget !== null) {
        const delta = this.touchTarget - this.player.x;
        this.playerVx = Math.max(-this.player.maxSpeed, Math.min(this.player.maxSpeed, delta * TOUCH_RESPONSE * handling));
        if (Math.abs(delta) < .2 && this.touchX === null) {
          this.touchTarget = null;
          this.playerVx = 0;
        }
      } else {
        this.playerVx *= PLAYER_FRICTION;
      }
      if (Math.abs(this.playerVx) < 0.05) this.playerVx = 0;
    }
    this.player.x += this.playerVx;

    // Наклон кузова следует за боковой скоростью
    const targetTilt = (this.playerVx / this.player.maxSpeed) * PLAYER_TILT_MAX;
    this.playerTilt += (targetTilt - this.playerTilt) * 0.25;

    // Границы дороги: упёрся в обочину — скорость гаснет
    if (this.player.x < this.roadX + 5) {
      this.player.x = this.roadX + 5;
      this.playerVx = 0;
    }
    if (this.player.x + this.player.w > this.roadX + ROAD_W - 5) {
      this.player.x = this.roadX + ROAD_W - 5 - this.player.w;
      this.playerVx = 0;
    }

    // Эффективная скорость дороги: в фазе 2 она выше
    const roadSpeed = this.roadSpeed;

    // Движение разметки
    this.roadOffset = (this.roadOffset + roadSpeed) % DASH_PERIOD;

    this.distance += roadSpeed;

    // Спавн врагов: уменьшаем остаток дистанции до следующего спавна,
    // поэтому плотность машин не зависит от текущей скорости.
    this.spawnDistance -= roadSpeed;
    if (this.spawnDistance <= 0) {
      this.spawnEnemy();
      // Волны плотности: интервал плавно ходит между густым и редким,
      // плюс небольшой случайный разброс, чтобы спавн не был механическим.
      const wave = (Math.sin((this.frame / WAVE_PERIOD_FRAMES) * Math.PI * 2) + 1) / 2;
      // Множитель фазы (2 — давление, 3 — кульминация) умножается на сложность
      // и на параметры уровня (в режиме уровней)
      const phaseMult =
        this.phase === 3 ? PHASE3_SPAWN_MULT : this.phase === 2 ? PHASE2_SPAWN_MULT : 1;
      const spawnMult = phaseMult * this.spawnMult;
      const gap = (SPAWN_GAP_MIN + (SPAWN_GAP_MAX - SPAWN_GAP_MIN) * wave) * spawnMult;
      this.spawnDistance = gap * (1 + (Math.random() * 2 - 1) * SPAWN_GAP_JITTER);
    }

    // Игрок обгоняет поток. Относительно асфальта все едут вверх.
    for (const e of this.enemies) {
      e.y += roadSpeed - e.own;
    }

    // Разводим машины в одной полосе, чтобы они не проваливались друг в друга
    for (let lane = 0; lane < LANES; lane++) {
      // Впереди машина с меньшим y.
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

    // Спавн бонусов: таран (синий щит с молнией) и жизнь (сердце)
    const hasRam = this.bonuses.some((b) => b.kind === 'ram');
    const hasLife = this.bonuses.some((b) => b.kind === 'life');
    // В фазе 3 тараны появляются чаще: это шанс прорваться через плотный поток
    const ramChance = RAM_BONUS_CHANCE * (this.phase === 3 ? 1.5 : 1);
    if (!hasRam && this.ramFrames === 0 && Math.random() < ramChance) {
      this.spawnBonus('ram');
    }
    // В фазе 3 сердца выпадают чаще: это шанс прорваться через плотный поток
    const lifeChance = LIFE_BONUS_CHANCE * (this.phase === 3 ? PHASE3_LIFE_CHANCE_MULT : 1);
    if (!hasLife && this.lives < MAX_LIVES && Math.random() < lifeChance) {
      this.spawnBonus('life');
    }
    // Монеты: линия из 3–5 штук в свободной полосе
    if (Math.random() < COIN_CHANCE) {
      this.spawnCoinLine();
    }

    // Движение и подбор бонусов
    const aliveBonuses: Bonus[] = [];
    for (const b of this.bonuses) {
      b.y += roadSpeed;
      b.pulse += 0.15;
      if (b.y > this.height + 60) continue;
      if (this.collide(this.player, b)) {
        if (b.kind === 'ram') {
          // Таран: отклик — вспышка, подпись и таймер в HUD
          this.ramFrames = this.ramTime();
          void this.sound.play('boost', .31);
          this.addFloater(b.x + b.w / 2, b.y, 'ТАРАН', '#ffd700');
          this.flashScreen('#ffd700', 0.35);
        } else if (b.kind === 'coin') {
          // Монета: +1 в банк; частые записи объединяются, при уходе сохраняем сразу.
          this.coins++;
          this.totalCoins++;
          void this.sound.play('coin', .65);
          this.advanceTask('coins');
          this.queueSaveCoins();
          this.showCoinStreak(b.x + b.w / 2, b.y);
          this.flashScreen('#ffd700', 0.15);
        } else {
          // Жизнь: +1 сердце (не больше максимума)
          this.lives = Math.min(MAX_LIVES, this.lives + 1);
          void this.sound.play('coin', .23, 1.35);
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
          this.impactFrame = this.frame;
          void this.sound.play('crash', .26, 1.25);
          this.score += RAM_HIT_SCORE;
          this.advanceTask('ram');
          this.shake = 8;
          this.addFloater(this.player.x + this.player.w / 2, this.player.y - 72, '+' + RAM_HIT_SCORE, '#ffffff');
          this.flashScreen('#ffffff', 0.2);
        } else if (this.invulnFrames === 0) {
          // Столкновение отнимает жизнь; враг разбивается, игрок на время неуязвим
          e.destroyed = true;
          this.lives--;
          void this.sound.play('crash', .36);
          this.damaged = true;
          this.cleanFrames = 0;
          this.shake = 16;
          this.flashScreen('#ff3b3b', 0.45);
          this.addFloater(this.player.x + this.player.w / 2, this.player.y - 10, '-1 ❤', '#ff3b3b');
          this.invulnFrames = this.guardTime();
          if (this.lives <= 0) {
            this.gameOver = true;
            this.telemetry.finish('defeat', this.telemetryResult());
            void this.sound.finish('defeat');
            this.shake = 20;
            this.saveBest();
          }
        }
      }
    }
    if (!this.gameOver) this.checkPasses();
    this.enemies = this.enemies.filter((e) => !e.destroyed);
    if (this.gameOver) return;

    // Очки и ускорение (предел скорости зависит от сложности)
    if (this.cleanFrames >= CLEAN_FRAMES) {
      this.cleanFrames = 0;
      this.award(POINTS.streak, 'Без ударов');
      this.advanceTask('streak');
    }
    if (this.frame % SPEED_UP_EVERY === 0 && this.speed < this.maxSpeed) {
      this.speed += SPEED_STEP;
      this.speedFlashFrames = SPEED_FLASH_FRAMES;
    }
    if (this.shake > 0) this.shake--;
    if (this.phase2BannerFrames > 0) this.phase2BannerFrames--;

    const progress = this.mode === 'levels' ? this.meters : this.score;
    if (this.phase === 1 && progress >= this.phase2At) this.enterPhase(2);
    else if (this.phase === 2 && this.maxPhase === 3 && progress >= this.phase3At) this.enterPhase(3);
    if (this.mode === 'levels' && progress >= this.levelTarget) {
      this.completeLevel();
      return;
    }
    // Бесконечный режим: каждые LOCATION_CHANGE_SCORE очков — новая локация
    if (this.mode === 'endless' && this.score >= (this.locationStage + 1) * LOCATION_CHANGE_SCORE) {
      this.enterLocation();
    }
  }

  private draw(): void {
    const ctx = this.ctx;

    // Меню в начале игры: рисуем только фон и меню, без HUD
    if (!this.started && !this.gameOver && !this.levelComplete) {
      if (this.board === 'sound') this.drawSoundWindow();
      else if (this.board) this.drawBoard();
      else if (this.garageOpen) this.drawGarage();
      else this.drawMenu();
      return;
    }

    ctx.save();
    if (this.shake > 0) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    this.drawRoad();

    // Бонусы (таран и жизни)
    for (const b of this.bonuses) {
      if (b.y + b.h >= -24 && b.y <= this.height + 24) this.drawBonus(b);
    }

    // Попутный транспорт ориентирован так же, как игрок.
    for (const e of this.enemies) {
      if (e.y + e.h < 0 || e.y > this.height + 68) continue;
      this.drawCar(this.renderCoordinate(e, 'x'), this.renderCoordinate(e, 'y'), e.w, e.h, e.color, false, e.kind, e.accent);
    }

    // Игрок: при неуязвимости после удара мигает; кузов наклоняется в повороте
    ctx.save();
    if (this.invulnFrames > 0 && Math.floor(this.frame / 4) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.translate(this.renderCoordinate(this.player, 'x') + this.player.w / 2, this.renderCoordinate(this.player, 'y') + this.player.h / 2);
    ctx.rotate(this.previousTilt + (this.playerTilt - this.previousTilt) * this.renderAlpha);
    if (this.ramFrames > 0) this.drawShield();
    this.drawCar(
      -this.player.w / 2,
      -this.player.h / 2,
      this.player.w,
      this.player.h,
      this.player.color,
      true,
    );
    const impactAge = Math.max(0, this.renderFrame - this.impactFrame);
    if (impactAge < 18) ramImpact(ctx, impactAge);
    ctx.restore();

    // Подсказка при включении тарана: что делать с бонусом
    if (this.ramFrames > this.ramTime() - RAM_HINT_FRAMES) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 6;
      ctx.fillText('Сбивай машины  +25', 250, 169);
      ctx.restore();
    }

    this.drawFloaters();
    ctx.restore();
    this.drawHUD();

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
      this.drawPauseMenu();
    } else if (this.levelComplete) {
      this.drawLevelCompleteOverlay();
    } else if (this.gameOver) {
      this.drawGameOverOverlay();
    } else if (this.phase2BannerFrames > 0) {
      this.drawPhaseBanner();
    }

    if (!this.gameOver && !this.levelComplete && !this.paused) this.drawPauseButton();
  }

  /** Экран победы уровня: итог и выбор «дальше» / «меню». */
  private drawLevelCompleteOverlay(): void {
    const ctx = this.ctx;
    const layout = this.getOverLayout();
    const isLast = this.levelIndex + 1 >= LEVELS.length;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffbc65';
    ctx.font = 'bold 42px Arial, sans-serif';
    this.drawStars(250, 262, rating(this.levelIndex, this.score), 30);
    ctx.font = 'bold 34px Arial';
    ctx.fillStyle = '#fff';
    ctx.fillText('УРОВЕНЬ ПРОЙДЕН', 250, 338);
    ctx.fillStyle = '#fff';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText('Локация: ' + this.location.label, this.width / 2, this.height / 2 - 34);
    ctx.fillStyle = '#ffd700';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText('Очки: ' + this.score + (this.damaged ? '' : '   ·   Без ударов +500'), 250, 412);
    ctx.fillStyle = '#ffbc65';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText(
      'Собрано монет: ' + this.coins + '  ·  Рекорд: ' + this.best,
      this.width / 2,
      this.height / 2 + 28,
    );

    const nextLabel = isLast ? 'ЗАЕЗД ∞' : 'ДАЛЬШЕ';
    this.drawButton(layout.restart, nextLabel, '#ffbc65', true);
    this.drawButton(layout.menu, 'МЕНЮ', '#363952');
    ctx.textAlign = 'left';
  }

  /** Всплывающая надпись о новой фазе в момент перехода: сигнал игроку. */
  private drawPhaseBanner(): void {
    const ctx = this.ctx;
    // Плавно гаснет к концу показа
    const alpha = Math.min(1, this.phase2BannerFrames / 40);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, this.height / 2 - 62, this.width, 96);
    ctx.fillStyle = this.bannerColor;
    ctx.font = 'bold 42px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(this.bannerTitle, this.width / 2, this.height / 2 - 6);
    ctx.fillStyle = '#fff';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText(this.bannerSub, this.width / 2, this.height / 2 + 22);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  private lastTick?: number;
  private pendingTime = 0;
  private renderAlpha = 1;
  private previousDistance = 0;
  private previousTilt = 0;
  private previousPositions = new WeakMap<object, { x: number; y: number }>();

  private captureMotion(): void {
    const remember = (item: { x: number; y: number }) => {
      let previous = this.previousPositions.get(item);
      if (!previous) {
        previous = { x: item.x, y: item.y };
        this.previousPositions.set(item, previous);
      }
      previous.x = item.x;
      previous.y = item.y;
    };
    remember(this.player);
    for (const item of this.enemies) remember(item);
    for (const item of this.bonuses) remember(item);
    for (const item of this.floaters) remember(item);
    this.previousDistance = this.distance;
    this.previousTilt = this.playerTilt;
  }

  private renderCoordinate(item: { x: number; y: number }, axis: 'x' | 'y'): number {
    const previous = this.previousPositions.get(item);
    return previous ? previous[axis] + (item[axis] - previous[axis]) * this.renderAlpha : item[axis];
  }

  private get renderFrame(): number {
    return Math.max(0, this.frame - 1 + this.renderAlpha);
  }

  private get renderRamFrames(): number {
    return this.ramFrames > 0 ? this.ramFrames + 1 - this.renderAlpha : 0;
  }

  private get renderDistance(): number {
    return this.previousDistance + (this.distance - this.previousDistance) * this.renderAlpha;
  }

  private redraw = true;
  private showingNotice = false;
  private nextDayCheck = 0;

  private readonly loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    if (document.hidden) return;
    if (!this.started && now >= this.nextDayCheck) {
      const previous = this.day;
      this.refreshDay();
      if (previous !== this.day) this.redraw = true;
      this.nextDayCheck = now + 1000;
    }
    // Физика работает с шагом 60 Гц. После долгой задержки не догоняем всю паузу.
    const step = 1000 / 60;
    const elapsed = this.lastTick === undefined ? 0 : now - this.lastTick;
    this.lastTick = now;
    const moving = this.started && !this.paused && !this.gameOver && !this.levelComplete;
    const updateStart = profileEnabled ? performance.now() : 0;
    const fading = !this.paused && (this.flashAlpha > 0 || this.floaters.length > 0);
    if (moving || fading) {
      this.pendingTime += Math.min(elapsed, step * 4);
      while (this.pendingTime + .001 >= step) {
        this.pendingTime -= step;
        this.captureMotion();
        this.update();
        this.updateEffects();
        this.redraw = true;
      }
    } else this.pendingTime = 0;
    // Расчёт — 60 Гц; рисуем каждый кадр дисплея, включая промежуточные
    // позиции на 90/120/144 Гц и при небольшом дрожании таймера Safari.
    this.renderAlpha = moving && !this.gameOver && !this.levelComplete
      ? Math.max(0, Math.min(1, this.pendingTime / step)) : 1;
    if (moving) this.redraw = true;
    const notice = now < this.noticeUntil;
    const updateEnd = profileEnabled ? performance.now() : 0;
    if (!this.redraw && notice === this.showingNotice) {
      if (profileEnabled) recordFrame(elapsed, updateEnd - updateStart, 0, false, moving);
      return;
    }
    this.redraw = false;
    this.showingNotice = notice;
    this.draw();
    if (notice) {
      this.ctx.save();
      this.drawPanel(87, 153, 326, 38, '#56dcb4');
      this.ctx.textAlign = 'center';
      this.ctx.font = 'bold 17px Arial';
      this.ctx.fillStyle = '#56dcb4';
      this.ctx.fillText(this.notice, 250, 178);
      this.ctx.restore();
    }
    if (profileEnabled) recordFrame(elapsed, updateEnd - updateStart, performance.now() - updateEnd, true, moving);
  };
}

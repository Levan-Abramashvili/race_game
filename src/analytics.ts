import { ANALYTICS_CONFIG } from './analytics-config';

declare const __ANALYTICS_DEV__: boolean;
const DEV = typeof __ANALYTICS_DEV__ !== 'undefined' && __ANALYTICS_DEV__;
const CONSENT_KEY = 'racer_analytics_consent_v1';
const QUEUE_LIMIT = 64;
export const GOALS = ['game_start', 'phase_2_reached', 'phase_3_reached', 'upgrade_selected', 'game_over', 'restart'] as const;
export type Goal = typeof GOALS[number];
export type Params = Record<string, string | number | boolean>;
type Metrika = ((id: number, method: string, ...args: unknown[]) => void) & { a?: unknown[][]; l?: number };
declare global { interface Window { ym?: Metrika } }
const allowedParams = new Set([
  'run_id', 'next_run_id', 'mode', 'level', 'location', 'difficulty', 'car_id', 'score', 'phase',
  'duration_sec', 'elapsed_sec', 'outcome', 'coins', 'distance_m', 'stars',
  'upgrade_id', 'purchased', 'spent_coins', 'screen', 'previous_outcome',
]);
let consent: 'granted' | 'denied' | null = null;
let initialized = false;
let failed = false;
let uiBound = false;

function localOnly(): boolean {
  const host = window.location.hostname;
  return DEV || host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '';
}
function configured(): boolean {
  return Number.isSafeInteger(ANALYTICS_CONFIG.counterId) && ANALYTICS_CONFIG.counterId > 0;
}

function startCounter(): void {
  if (initialized || failed || consent === 'denied' || !configured() || localOnly()) return;
  try {
    // Асинхронная очередь официального API ym; ограничена на случай блокировщика.
    if (typeof window.ym !== 'function') {
      const queue: Metrika = (...args) => {
        const pending = queue.a ??= [];
        if (pending.length < QUEUE_LIMIT) pending.push(args);
      };
      queue.l = Date.now();
      window.ym = queue;
      const script = document.createElement('script');
      script.id = 'racer-metrika';
      script.async = true;
      script.src = 'https://mc.yandex.ru/metrika/tag.js';
      script.onerror = () => { failed = true; if (window.ym?.a) window.ym.a.length = 0; };
      document.head.appendChild(script);
    }
    window.ym(ANALYTICS_CONFIG.counterId, 'init', {
      clickmap: false, trackLinks: false, accurateTrackBounce: true, webvisor: false,
      trackHash: false, sendTitle: false, params: { game_version: ANALYTICS_CONFIG.gameVersion },
    });
    initialized = true;
  } catch {
    failed = true;
  }
}

export function setAnalyticsConsent(value: 'granted' | 'denied'): void {
  consent = value;
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* Выбор действует в текущей вкладке. */ }
  if (value === 'granted') startCounter();
  else if (initialized) {
    try {
      // Если библиотека ещё не загрузилась, удаляем неотправленные события.
      if (window.ym?.a) window.ym.a.length = 0;
      window.ym?.(ANALYTICS_CONFIG.counterId, 'destruct');
    } catch { /* Сбой аналитики не влияет на игру. */ }
    initialized = false;
  }
  const notice = document.getElementById('analytics-notice');
  if (notice) notice.hidden = true;
}

// Вызывается из исходного index.html. В dist ничего не правим вручную.
export function initAnalytics(): void {
  if (uiBound || typeof window === 'undefined') return;
  uiBound = true;
  try {
    const saved = localStorage.getItem(CONSENT_KEY);
    if (saved === 'granted' || saved === 'denied') consent = saved;
  } catch { /* Можно играть без хранилища и без статистики. */ }
  const notice = document.getElementById('analytics-notice');
  if (!configured() || localOnly()) return;
  const openPreferences = () => {
    if (notice && window.location.hash === '#privacy') {
      notice.hidden = false;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };
  if (notice) notice.hidden = true;
  openPreferences();
  window.addEventListener('hashchange', openPreferences);
  document.getElementById('analytics-allow')?.addEventListener('click', () => setAnalyticsConsent('granted'));
  document.getElementById('analytics-deny')?.addEventListener('click', () => setAnalyticsConsent('denied'));
  if (!notice || notice.hidden) startCounter();
}

/** true означает принятие вызова, а не подтверждение доставки в отчёты. */
export function track(event: Goal, params: Params = {}): boolean {
  try {
    if (!GOALS.includes(event)) return false;
    const data: Params = { game_version: ANALYTICS_CONFIG.gameVersion };
    for (const [key, value] of Object.entries(params)) {
      if (!allowedParams.has(key)) continue;
      if (typeof value === 'string') data[key] = value.slice(0, 128);
      else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) data[key] = value;
    }
    if (DEV) console.debug('[analytics]', event, data);
    if (typeof window === 'undefined' || localOnly()) return DEV;
    if (consent === 'denied' || !initialized || failed || typeof window.ym !== 'function') return false;
    window.ym(ANALYTICS_CONFIG.counterId, 'reachGoal', event, data);
    return true;
  } catch {
    return false;
  }
}

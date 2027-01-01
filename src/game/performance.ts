// Локальная диагностика; Vite вырезает её из production-сборки.
declare const __RACER_PROFILE__: boolean;
export const profileEnabled = typeof __RACER_PROFILE__ !== 'undefined' && __RACER_PROFILE__;
const intervalMs = 5000;
const sampleLimit = 1200;
let windowStart = 0;
let uploading = false;
const gaps: number[] = [];
const updates: number[] = [];
const renders: number[] = [];
let draws = 0;
let audioRequests = 0;
let audioFailures = 0;
let audioMaxDelay = 0;
let audioState: { mode: string; context: string; outputReady: boolean; loaded: number; activeEffects: number } | undefined;

export function recordAudioState(state: NonNullable<typeof audioState>): void {
  if (profileEnabled) audioState = state;
}

export function recordAudio(delay: number, success: boolean): void {
  if (!profileEnabled) return;
  audioRequests++;
  if (!success) audioFailures++;
  audioMaxDelay = Math.max(audioMaxDelay, delay);
}

function summary(values: number[]) {
  if (!values.length) return { median: 0, p95: 0, max: 0 };
  const sorted = values.slice().sort((a, b) => a - b);
  const rounded = (x: number) => Math.round(x * 100) / 100;
  return {
    median: rounded(sorted[Math.floor(sorted.length / 2)]),
    p95: rounded(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .95))]),
    max: rounded(sorted[sorted.length - 1]),
  };
}

export function recordFrame(gap: number, update: number, render: number, drawn: boolean, active: boolean): void {
  if (!profileEnabled) return;
  const now = performance.now();
  if (!active) {
    windowStart = 0;
    gaps.length = updates.length = renders.length = 0;
    draws = 0;
    return;
  }
  if (!windowStart) windowStart = now;
  if (gap > 0 && gaps.length < sampleLimit) gaps.push(gap);
  if (updates.length < sampleLimit) updates.push(update);
  if (drawn) {
    draws++;
    if (renders.length < sampleLimit) renders.push(render);
  }
  const duration = now - windowStart;
  if (duration < intervalMs || uploading) return;
  const report = {
    renderMode: 'interpolated',
    callbackFps: Math.round(gaps.length * 10000 / duration) / 10,
    durationMs: Math.round(duration),
    renderFps: Math.round(draws * 10000 / duration) / 10,
    frameGapMs: summary(gaps), updateMs: summary(updates), renderMs: summary(renders),
    audioRequests, audioFailures, audioMaxDelayMs: Math.round(audioMaxDelay), audioState,
  };
  gaps.length = updates.length = renders.length = 0;
  draws = audioRequests = audioFailures = audioMaxDelay = 0;
  windowStart = now;
  uploading = true;
  void fetch('/__racer_performance', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report),
  }).catch(() => {}).finally(() => { uploading = false; });
}

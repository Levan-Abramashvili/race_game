import { profileEnabled, recordAudio, recordAudioState } from './performance';

const clips = ['arcade', 'start', 'coin', 'boost', 'crash', 'victory', 'defeat'] as const;
type AudioName = typeof clips[number];
type Clip = Exclude<AudioName, 'arcade'>;
type Voice = { source: AudioBufferSourceNode; gain: GainNode };
const MAX_EFFECT_VOICES = 16;
const VOLUME_PREVIEW_INTERVAL = 150;

// В сборке Vite передаёт встроенные дорожки. WAV остаётся запасным форматом.
const audioData = new Map<AudioName, string>();

export function prepareAudio(files: Record<string, string>): void {
  for (const name of clips) {
    const url = files['./audio/' + name + '.mp3'];
    if (url) audioData.set(name, url);
  }
}

export class GameSound {
  muted = false;
  musicMuted = false;
  volume = 50;
  private context?: AudioContext;
  private master?: GainNode;
  private output?: HTMLAudioElement;
  private stream?: MediaStreamAudioDestinationNode;
  private silence?: AudioBufferSourceNode;
  private outputReady = false;
  private outputPending = false;
  private resumePending = false;
  private buffers = new Map<AudioName, AudioBuffer>();
  private loading = new Set<AudioName>();
  private active = new Set<Voice>();
  private music?: Voice;
  private ending?: Voice;
  private offset = 0;
  private startedAt = 0;
  private hidden = false;
  private racing = false;
  private lastVolumePreview = -Infinity;

  constructor() {
    try {
      const saved = localStorage.getItem('racer_volume');
      if (saved !== null && +saved >= 0 && +saved <= 100) this.volume = +saved;
      this.muted = localStorage.getItem('racer_muted') === '1';
      this.musicMuted = localStorage.getItem('racer_music_muted') === '1';
    } catch { /* Настройки доступны в памяти, даже если хранилище закрыто. */ }
  }

  private reportState(): void {
    if (!profileEnabled) return;
    recordAudioState({
      mode: 'buffer-stream', context: this.context?.state ?? 'uninitialized',
      outputReady: this.outputReady, loaded: this.buffers.size, activeEffects: this.active.size,
    });
  }

  // Единственный нативный плеер выводит непрерывный поток. Его не перематываем
  // и не запускаем заново при каждой монете: это вызывало зависания Safari.
  unlock(): void {
    if (this.hidden) return;
    const Context = globalThis.AudioContext ??
      (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    try {
      if (!this.context) {
        const context = new Context({ latencyHint: 'interactive' });
        this.context = context;
        this.master = context.createGain();
        this.master.gain.value = this.volume / 50;
        const ios = typeof navigator !== 'undefined' &&
          (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
        if (ios) {
          // На iOS не зависим от разрешения на запуск второго медиаплеера.
          try {
            const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
            if (session) session.type = 'playback';
          } catch { /* Старые версии Safari используют стандартный аудиорежим. */ }
          this.master.connect(context.destination);
        } else {
          this.stream = context.createMediaStreamDestination();
          this.master.connect(this.stream);
          const output = new Audio();
          output.setAttribute('playsinline', '');
          output.srcObject = this.stream.stream;
          // Громкость управляется GainNode, в том числе на iPhone.
          output.volume = 1;
          this.output = output;
          output.onpause = () => { this.outputReady = false; this.reportState(); };
          output.onerror = () => { this.outputReady = false; this.reportState(); };
        }
        context.onstatechange = () => { this.reportState(); this.playMusic(); };
        // Нулевой буфер поддерживает поток между эффектами; звука в меню нет.
        this.silence = context.createBufferSource();
        this.silence.buffer = context.createBuffer(1, 128, context.sampleRate);
        this.silence.loop = true;
        this.silence.connect(this.master);
        this.silence.start();
      }
      const context = this.context;
      // Оба вызова выполняются непосредственно внутри пользовательского жеста.
      if (context.state !== 'running' && !this.resumePending) {
        this.resumePending = true;
        void context.resume().then(() => this.playMusic())
          .catch(error => console.warn('Не удалось возобновить звук', error))
          .finally(() => { this.resumePending = false; this.reportState(); });
      }
      if (!this.output) {
        this.outputReady = true;
      } else if (!this.outputReady && !this.outputPending) {
        const output = this.output;
        this.outputPending = true;
        void output.play().then(() => {
          this.outputReady = !this.hidden && !output.paused;
          this.playMusic();
        }).catch(error => {
          this.outputReady = false;
          console.warn('Не удалось включить аудиопоток', error);
        }).finally(() => { this.outputPending = false; this.reportState(); });
      }
      for (const clip of clips) {
        if (!this.buffers.has(clip) && !this.loading.has(clip)) void this.load(context, clip);
      }
      this.playMusic();
      this.reportState();
    } catch (error) {
      console.warn('Не удалось подготовить звук', error);
    }
  }

  private async load(context: AudioContext, name: AudioName): Promise<void> {
    this.loading.add(name);
    try {
      const decode = async (url: string) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(name + ': HTTP ' + response.status);
        const bytes = await response.arrayBuffer();
        return new Promise<AudioBuffer>((resolve, reject) => {
          context.decodeAudioData(bytes, resolve, reject)?.then(resolve, reject);
        });
      };
      const wav = './audio/' + name + '.wav';
      const mp3 = audioData.get(name);
      const buffer = await (mp3 ? decode(mp3).catch(() => decode(wav)) : decode(wav));
      this.buffers.set(name, buffer);
      if (name === 'arcade') this.playMusic();
    } catch (error) {
      console.warn('Не удалось загрузить звук', name, error);
    } finally {
      this.loading.delete(name);
      this.reportState();
    }
  }

  private startVoice(buffer: AudioBuffer, level: number, rate = 1, loop = false, offset = 0, delay = 0): Voice {
    const context = this.context!;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(this.master!);
    const voice = { source, gain };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.active.delete(voice);
      if (this.ending === voice) this.ending = undefined;
      if (this.music === voice) this.music = undefined;
    };
    source.start(context.currentTime + delay, offset);
    return voice;
  }

  private stopVoice(voice: Voice | undefined): void {
    if (!voice) return;
    voice.source.onended = null;
    voice.source.stop();
    voice.source.disconnect();
    voice.gain.disconnect();
    this.active.delete(voice);
  }

  play(clip: Clip, level: number, rate = 1): void {
    if (this.muted || this.hidden || this.volume === 0) return;
    const requestedAt = profileEnabled ? performance.now() : 0;
    const buffer = this.buffers.get(clip);
    // Не копим очередь устаревших монет, пока звук ещё загружается/приостановлен.
    if (!buffer || this.context?.state !== 'running' || !this.outputReady || this.active.size >= MAX_EFFECT_VOICES) {
      if (profileEnabled) recordAudio(0, false);
      return;
    }
    this.active.add(this.startVoice(buffer, level, rate));
    if (profileEnabled) {
      recordAudio(performance.now() - requestedAt, true);
      this.reportState();
    }
  }

  setRacing(active: boolean): void {
    this.racing = active;
    if (active) { this.stopEnding(); this.playMusic(); }
    else this.pauseMusic();
  }

  private playMusic(): void {
    const context = this.context;
    const track = this.buffers.get('arcade');
    if (!context || context.state !== 'running' || !this.outputReady || !track ||
        !this.racing || this.hidden || this.musicMuted || this.music) return;
    this.startedAt = context.currentTime;
    this.music = this.startVoice(track, .18, 1, true, this.offset % track.duration);
  }

  private pauseMusic(): void {
    if (!this.music || !this.context) return;
    const duration = this.music.source.buffer!.duration;
    this.offset = (this.offset + this.context.currentTime - this.startedAt) % duration;
    this.stopVoice(this.music);
    this.music = undefined;
  }

  stopEnding(): void {
    this.stopVoice(this.ending);
    this.ending = undefined;
  }

  finish(result: 'victory' | 'defeat'): void {
    this.setRacing(false);
    this.stopEnding();
    const buffer = this.buffers.get(result);
    if (!buffer || this.context?.state !== 'running' || !this.outputReady || this.hidden || this.musicMuted) return;
    this.ending = this.startVoice(buffer, .32, 1, false, 0, result === 'defeat' ? .28 : 0);
  }

  stop(): void {
    for (const voice of this.active) this.stopVoice(voice);
    this.active.clear();
  }

  setVolume(value: number): void {
    const level = Math.max(0, Math.min(100, Math.round(value)));
    if (level === this.volume) return;
    this.volume = level;
    if (this.context) this.master?.gain.setTargetAtTime(level / 50, this.context.currentTime, .02);
    try { localStorage.setItem('racer_volume', String(level)); } catch { /* Настройка остаётся в памяти. */ }
    const now = performance.now();
    if (level > 0 && !this.muted && now - this.lastVolumePreview >= VOLUME_PREVIEW_INTERVAL) {
      this.lastVolumePreview = now;
      this.play('coin', .8);
    }
  }

  toggle(): void {
    this.muted = !this.muted;
    if (this.muted) this.stop();
    else this.unlock();
    try { localStorage.setItem('racer_muted', this.muted ? '1' : '0'); } catch { /* Настройка остаётся в памяти. */ }
  }

  toggleMusic(): void {
    this.musicMuted = !this.musicMuted;
    if (this.musicMuted) { this.stopEnding(); this.pauseMusic(); }
    else this.unlock();
    try { localStorage.setItem('racer_music_muted', this.musicMuted ? '1' : '0'); } catch { /* Настройка остаётся в памяти. */ }
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.stop();
      this.stopEnding();
      this.pauseMusic();
      this.outputReady = false;
      this.output?.pause();
      void this.context?.suspend().catch(() => {});
    } else if (this.context) this.unlock();
  }
}

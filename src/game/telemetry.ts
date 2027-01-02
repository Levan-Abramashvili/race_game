import { track, type Params, type Goal } from '../analytics';

type Outcome = 'victory' | 'defeat' | 'abandoned';
type Run = { id: string; context: Params; tracked: boolean; finished: boolean; outcome?: Outcome };
type Sender = (event: Goal, params: Params) => boolean;

function runId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Только связка событий попытки: не идентификатор пользователя и не секрет.
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

export class RunTelemetry {
  private run?: Run;
  private reached = new Set<number>();
  private activeSince?: number;
  private elapsedMs = 0;

  constructor(
    private readonly send: Sender = track,
    private readonly newId = runId,
    private readonly clock = () => performance.now(),
  ) {}

  private get elapsedSeconds(): number {
    const running = this.activeSince === undefined ? 0 : Math.max(0, this.clock() - this.activeSince);
    return Math.round((this.elapsedMs + running) / 100) / 10;
  }

  pause(): void {
    if (this.activeSince === undefined) return;
    this.elapsedMs += Math.max(0, this.clock() - this.activeSince);
    this.activeSince = undefined;
  }

  resume(): void {
    if (this.run && !this.run.finished && this.activeSince === undefined) this.activeSince = this.clock();
  }

  begin(context: Params): void {
    const previous = this.run;
    const id = this.newId();
    if (previous?.finished && previous.outcome === 'defeat' && previous.tracked) {
      this.send('restart', { ...previous.context, run_id: previous.id, next_run_id: id, previous_outcome: 'defeat' });
    }
    this.reached.clear();
    this.elapsedMs = 0;
    this.activeSince = this.clock();
    this.run = {
      id, context: { ...context }, finished: false,
      tracked: this.send('game_start', { ...context, run_id: id }),
    };
  }

  phase(phase: 2 | 3, params: Params): void {
    if (!this.run || this.run.finished || this.reached.has(phase)) return;
    this.reached.add(phase);
    if (this.run.tracked) this.send(phase === 2 ? 'phase_2_reached' : 'phase_3_reached', {
      ...this.run.context, ...params, phase, elapsed_sec: this.elapsedSeconds, run_id: this.run.id,
    });
  }

  finish(outcome: Outcome, params: Params): void {
    if (!this.run || this.run.finished) return;
    this.pause();
    this.run.finished = true;
    this.run.outcome = outcome;
    if (this.run.tracked) this.send('game_over', {
      ...this.run.context, ...params, outcome, duration_sec: this.elapsedSeconds, run_id: this.run.id,
    });
  }
}

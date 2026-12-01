/**
 * Ordonnanceur léger des tâches périodiques de M6 (repli, rapprochement, veille). La logique
 * métier vit dans l'API de M6 (services `OutageService`, `ReconciliationService`,
 * `WatchService`) : le travailleur n'appelle que des ports étroits, ce qui garde ces tâches
 * testables sans Redis. Chaque tâche a une période ; une erreur est signalée sans arrêter les
 * autres. Aucune tâche ne s'exécute avant `start()`.
 *
 * @packageDocumentation
 */

/** Tâche périodique. */
export interface M6PeriodicJob {
  readonly name: string;
  readonly everyMs: number;
  run(): Promise<unknown>;
}

/** Options de l'ordonnanceur. */
export interface M6SchedulerOptions {
  onError?: (error: unknown, jobName: string) => void;
  /** Injectables pour les essais. */
  setIntervalFn?: (fn: () => void, ms: number) => unknown;
  clearIntervalFn?: (handle: unknown) => void;
}

/** Ordonnanceur des tâches périodiques de M6. */
export class M6JobScheduler {
  private readonly handles: unknown[] = [];

  constructor(
    private readonly jobs: readonly M6PeriodicJob[],
    private readonly opts: M6SchedulerOptions = {},
  ) {}

  /** Exécute une tâche une fois (sans propager l'erreur). */
  async runOnce(name: string): Promise<boolean> {
    const job = this.jobs.find((j) => j.name === name);
    if (!job) return false;
    try {
      await job.run();
      return true;
    } catch (error) {
      this.opts.onError?.(error, name);
      return false;
    }
  }

  start(): void {
    const set = this.opts.setIntervalFn ?? ((fn, ms) => setInterval(fn, ms).unref());
    for (const job of this.jobs) {
      this.handles.push(set(() => void this.runOnce(job.name), job.everyMs));
    }
  }

  close(): void {
    const clear = this.opts.clearIntervalFn ?? ((h) => clearInterval(h as NodeJS.Timeout));
    for (const h of this.handles.splice(0)) clear(h);
  }
}

/**
 * File de rendu en processus (développement et API sans travailleur) : une version approuvée est
 * rendue (PDF/A, WORM) puis passe à `signed`. Le travailleur BullMQ (`apps/worker`, à créer)
 * reprendra la même interface ; la file en processus sert aussi de filet par balayage
 * ({@link InProcessRenditionQueue.sweep}).
 *
 * - `enqueue` est appelé par le crochet `onApproved` **pendant** la transaction de signature :
 *   tant que la version n'apparaît pas `approved` (transaction non validée), l'essai est reporté ;
 * - un échec de rendu est réessayé (`attempts`, 2 par défaut, M0 §11) ; ensuite la version reste
 *   `approved` (`onFailure` : tâche à `admin_system`, incident au 3e échec — à brancher sur les
 *   services de tâches et d'incidents).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import type { FinalizeResult, PdfRenditionService } from './rendition.js';

/** Options de la file. */
export interface RenditionQueueOptions {
  /** Essais de rendu par version (défaut 2). */
  attempts?: number;
  /** Reports tant que la version n'est pas visible comme approuvée (défaut 20). */
  visibilityRetries?: number;
  /** Délai entre deux essais, en ms (défaut 100). */
  delayMs?: number;
  onSuccess?: (result: FinalizeResult) => void;
  /** Échec définitif (aucun contenu du document : code et message de l'erreur seulement). */
  onFailure?: (versionId: UUID, error: unknown) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** File de rendu en processus. */
export class InProcessRenditionQueue {
  private readonly pending = new Map<UUID, Promise<void>>();
  private readonly failures = new Map<UUID, number>();

  constructor(
    private readonly service: () => PdfRenditionService,
    private readonly options: RenditionQueueOptions = {},
  ) {}

  /** Ajoute une version à rendre (sans effet si elle est déjà en cours). */
  enqueue(versionId: UUID): void {
    if (this.pending.has(versionId)) return;
    const job = this.process(versionId).finally(() => this.pending.delete(versionId));
    this.pending.set(versionId, job);
  }

  /** Échecs de rendu consécutifs d'une version. */
  failureCount(versionId: UUID): number {
    return this.failures.get(versionId) ?? 0;
  }

  private async process(versionId: UUID): Promise<void> {
    const attempts = Math.max(1, this.options.attempts ?? 2);
    const visibility = this.options.visibilityRetries ?? 20;
    const delay = this.options.delayMs ?? 100;
    await sleep(0);
    let waits = 0;
    let failures = 0;
    for (;;) {
      try {
        const result = await this.service().finalize(versionId);
        if (result) {
          this.failures.delete(versionId);
          this.options.onSuccess?.(result);
          return;
        }
        // Pas (encore) approuvée : transaction de signature en cours, ou déjà signée.
        if (++waits > visibility) return;
      } catch (error) {
        failures++;
        this.failures.set(versionId, (this.failures.get(versionId) ?? 0) + 1);
        if (failures >= attempts) {
          this.options.onFailure?.(versionId, error);
          return;
        }
      }
      await sleep(delay);
    }
  }

  /** Rend toutes les versions approuvées en attente (filet de sécurité, tâche planifiée). */
  async sweep(list: () => Promise<UUID[]>): Promise<void> {
    for (const id of await list()) this.enqueue(id);
    await this.whenIdle();
  }

  /** Attend la fin des rendus en cours. */
  async whenIdle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending.values()]);
  }
}

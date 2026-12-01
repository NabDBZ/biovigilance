/**
 * Dépôt du mode dégradé (épisodes, saisies a posteriori, envois CIOMS consignés) : port et version
 * en mémoire.
 *
 * @packageDocumentation
 */
import type { IsoInstant, TxRequestContext, UUID } from '@biovigil/contracts';

/** Épisode d'indisponibilité du système (§12 point 10 : exercice trimestriel, M7). */
export interface DegradedEpisode {
  id: UUID;
  startedAt: IsoInstant;
  endedAt?: IsoInstant;
  reason: string;
  /** Exercice simulé (aucun incident réel). */
  drill: boolean;
  declaredById: UUID;
}

/** Entrée d'un épisode. */
export type DegradedEntry =
  | {
      id: UUID;
      episodeId: UUID;
      kind: 'paper_intake';
      intakeId: UUID;
      /** Date réelle de réception (conservée : jour 0, REQ-M1-006). */
      receivedAt: IsoInstant;
      /** Instant de la saisie a posteriori. */
      enteredAt: IsoInstant;
      channel: 'fax' | 'mail' | 'phone' | 'email';
    }
  | {
      id: UUID;
      episodeId: UUID;
      kind: 'cioms_sent';
      caseId: UUID;
      sentAt: IsoInstant;
      enteredAt: IsoInstant;
      channel: 'fax' | 'mail' | 'email';
      /** Référence de la confirmation d'envoi (télécopie, accusé postal). */
      trackingRef?: string;
      taskId?: UUID;
    };

/** Dépôt du mode dégradé. */
export interface FallbackStore {
  getEpisode(id: UUID): Promise<DegradedEpisode | undefined>;
  openEpisode(): Promise<DegradedEpisode | undefined>;
  saveEpisode(tctx: TxRequestContext, e: DegradedEpisode): Promise<void>;
  listEpisodes(): Promise<DegradedEpisode[]>;
  saveEntry(tctx: TxRequestContext, e: DegradedEntry): Promise<void>;
  listEntries(episodeId: UUID): Promise<DegradedEntry[]>;
}

/** Dépôt en mémoire (tests et banc d'essai). */
export class InMemoryFallbackStore implements FallbackStore {
  private readonly episodes = new Map<UUID, DegradedEpisode>();
  private readonly entries: DegradedEntry[] = [];
  async getEpisode(id: UUID) {
    const e = this.episodes.get(id);
    return e && structuredClone(e);
  }
  async openEpisode() {
    const e = [...this.episodes.values()].find((x) => !x.endedAt);
    return e && structuredClone(e);
  }
  async saveEpisode(_t: TxRequestContext, e: DegradedEpisode) {
    this.episodes.set(e.id, structuredClone(e));
  }
  async listEpisodes() {
    return [...this.episodes.values()]
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((e) => structuredClone(e));
  }
  async saveEntry(_t: TxRequestContext, e: DegradedEntry) {
    this.entries.push(structuredClone(e));
  }
  async listEntries(episodeId: UUID) {
    return this.entries.filter((e) => e.episodeId === episodeId).map((e) => structuredClone(e));
  }
}

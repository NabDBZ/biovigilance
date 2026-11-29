/**
 * Relances des destinataires d'un rappel (lot M4-08 ; REQ-M4-009, GUI-0039) : chaque heure, la
 * tâche demande à M4 la liste des destinataires avisés sans accusé dont la relance est due
 * (défaut SOP : 2 j, 5 j, 10 j après l'avis) et crée la relance (tâche de M0 ; aucun envoi réel).
 *
 * @packageDocumentation
 */
import type { M4JobDef, M4JobProcessor } from '../jobs.js';

/** Paramètre SOP des relances (jours après l'avis). */
export const M4_FOLLOW_UP_DAYS = [2, 5, 10] as const;

/** Destinataire avisé sans accusé (identifiants seulement). */
export interface M4PendingConsignee {
  recallId: string;
  consigneeId: string;
  notifiedAt: string;
  followUpCount: number;
}

/** Port vers M4 : lecture des destinataires et création d'une relance. */
export interface M4RecallNoticePort {
  pendingConsignees(): Promise<M4PendingConsignee[]>;
  recordFollowUp(recallId: string, consigneeId: string, at: string): Promise<void>;
}

/** Relances dues à `now` : la n-ième relance est due à avis + `M4_FOLLOW_UP_DAYS[n]` jours. */
export function dueFollowUps(pending: readonly M4PendingConsignee[], now: Date) {
  return pending.filter((c) => {
    const days = M4_FOLLOW_UP_DAYS[c.followUpCount];
    if (days === undefined) return false;
    return Date.parse(c.notifiedAt) + days * 86_400_000 <= now.getTime();
  });
}

/** Traitement : crée chaque relance due. */
export function recallNoticeProcessor(port: M4RecallNoticePort): M4JobProcessor {
  return {
    async run(now) {
      const due = dueFollowUps(await port.pendingConsignees(), now);
      for (const c of due) await port.recordFollowUp(c.recallId, c.consigneeId, now.toISOString());
      return { followUps: due.length };
    },
  };
}

/** Tâche répétée (chaque heure). */
export function recallNoticeJob(port: M4RecallNoticePort): M4JobDef {
  return { name: 'recall-follow-ups', every: 3_600_000, processor: recallNoticeProcessor(port) };
}

/**
 * Règles d'échéance techniques de M6 (lot M6-22 ; §6). Les règles sont déclarées dans le
 * manifeste (`packages/contracts/src/deadlines/m6.ts`) ; ce service les **planifie** et les
 * **clôt** au bon moment :
 *
 * - `M6_CUTOFF_RISK` : planifiée dès `POST /submissions` à partir de l'échéance amont (jour 0 =
 *   date HE de `dueAt`, `day0At` = minuit HE : échéance à 16 h HE, rappels J-1 16 h et J0 12 h).
 *   Réévaluée à chaque rappel ou escalade de l'échéance amont (`core.deadline.reminder_sent`,
 *   `core.deadline.escalated`) : une soumission pas encore en file déclenche une tâche
 *   `m6.fallback.switch` (une par niveau). Respectée quand le jour réputé de réception
 *   (`deemedReceiptDate`, 17 h HE, jours ouvrables `CA_FED` + `ON`) est au plus la date de
 *   l'échéance amont.
 * - `M6_PORTAL_PROOF` : respectée au dépôt de la preuve (envoi manuel).
 * - `M6_SHORTAGES_PASSWORD` : planifiée à chaque réinitialisation consignée (90 jours).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { M6_CUTOFF_RISK, M6_PORTAL_PROOF, M6_SHORTAGES_PASSWORD } from '@biovigil/contracts/m6';
import { audit, m6Fail, m6Ref, write, type M6Platform } from '../common/platform.js';
import type { SubmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

const TZ = 'America/Toronto';

/** Date civile (AAAA-MM-JJ) de `d` en heure de l'Est. */
export function torontoDate(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: TZ });
}

/** Instant du minuit (heure de l'Est) d'une date civile. */
export function torontoMidnightOf(date: string): Date {
  for (const h of [5, 4]) {
    const c = new Date(`${date}T0${h}:00:00Z`);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ,
      hour12: false,
      hour: '2-digit',
    }).format(c);
    if (torontoDate(c) === date && Number(parts) % 24 === 0) return c;
  }
  return new Date(`${date}T05:00:00Z`);
}

/** Heure limite d'alerte (16 h HE le jour de l'échéance amont ; valeur prudente > 5 Go aussi). */
export function cutoffInstant(upstreamDueAt: string): Date {
  return new Date(
    torontoMidnightOf(torontoDate(new Date(upstreamDueAt))).getTime() + 16 * 3600_000,
  );
}

/** Crochets appelés par les autres services de M6 dans leur transaction. */
export interface M6DeadlineHooks {
  scheduleCutoffRisk(tctx: TxRequestContext, s: SubmissionRow): Promise<void>;
  onReceipt(tctx: TxRequestContext, s: SubmissionRow, deemedReceiptDate: string): Promise<void>;
  onProofRecorded(tctx: TxRequestContext, transmissionId: UUID, proofFileId: string): Promise<void>;
}

/** Planification et clôture des règles d'échéance de M6. */
export class M6DeadlineService implements M6DeadlineHooks {
  /** Réévaluations déjà traitées (soumission:niveau). */
  private readonly handled = new Set<string>();

  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
  ) {}

  /** Planifie `M6_CUTOFF_RISK` pour la soumission, à partir de son échéance amont. */
  async scheduleCutoffRisk(tctx: TxRequestContext, s: SubmissionRow): Promise<void> {
    if (!s.deadlineId || !this.p.deadlines?.schedule) return;
    const upstream = await this.p.deadlines.get(tctx, s.deadlineId);
    if (!upstream) return;
    const day0 = torontoDate(new Date(upstream.dueAt));
    await this.p.deadlines.schedule(tctx, {
      rule: M6_CUTOFF_RISK.code,
      entity: m6Ref('submission', s.id),
      day0,
      day0At: torontoMidnightOf(day0).toISOString(),
      owner: { role: 'pv_head' },
    });
  }

  /** `M6_CUTOFF_RISK` ouverte d'une soumission. */
  private async openCutoff(s: SubmissionRow) {
    return (await this.p.deadlines?.listForEntity?.(m6Ref('submission', s.id)))?.find(
      (d) => d.rule === M6_CUTOFF_RISK.code && d.status === 'open',
    );
  }

  /** Respect de `M6_CUTOFF_RISK` : jour réputé de réception ≤ date de l'échéance amont. */
  async onReceipt(tctx: TxRequestContext, s: SubmissionRow, deemed: string): Promise<void> {
    if (!this.p.deadlines?.markMet) return;
    const open = await this.openCutoff(s);
    // Jour 0 de la règle = date HE de l'échéance amont : pas de lecture de l'échéance d'un autre module.
    if (!open || deemed > open.day0) return;
    try {
      await this.p.deadlines.markMet(tctx, open.id, {
        kind: 'entity_state',
        ref: `submission:${s.id}:deemed_receipt:${deemed}`,
      });
    } catch (error) {
      // Le moteur de M0 refuse un respect antérieur au jour 0 (date de l'échéance amont) : la
      // réception de l'accusé ne doit pas échouer pour autant (pile réelle, INT-FINAL ; demande de
      // contrat `2026-12-01-int-m6-preuve-envoi-manuel` §2). L'échéance reste ouverte.
      if (
        !(error instanceof BiovigilError) ||
        error.i18nKey !== 'errors.deadlines.met_at_before_day0'
      ) {
        throw error;
      }
    }
  }

  /** Respect de `M6_PORTAL_PROOF` au dépôt de la preuve. */
  async onProofRecorded(
    tctx: TxRequestContext,
    transmissionId: UUID,
    proofFileId: string,
  ): Promise<void> {
    if (!this.p.deadlines?.markMet) return;
    const open = (
      await this.p.deadlines.listForEntity?.(m6Ref('transmission', transmissionId))
    )?.find((d) => d.rule === M6_PORTAL_PROOF.code && d.status === 'open');
    if (!open) return;
    await this.p.deadlines.markMet(tctx, open.id, {
      kind: 'manual_with_document',
      ref: `delivery_proof:${proofFileId}`,
      documentId: proofFileId as UUID,
    });
  }

  /**
   * Réévaluation de `M6_CUTOFF_RISK` à un rappel ou une escalade de l'échéance amont : si la
   * soumission n'est pas encore en file, tâche « repli / alerte » pour `pv_head` ou `qp_rsd`
   * (une par niveau d'alerte).
   */
  async reevaluateCutoff(
    tctx: TxRequestContext,
    upstreamDeadlineId: UUID,
    level: string,
  ): Promise<UUID[]> {
    const alerted: UUID[] = [];
    for (const s of await this.store.listSubmissions()) {
      if (s.deadlineId !== upstreamDeadlineId) continue;
      if (!['draft', 'packaging', 'ready'].includes(s.status)) continue;
      const key = `${s.id}:${level}`;
      if (this.handled.has(key)) continue;
      this.handled.add(key);
      const cutoff = await this.openCutoff(s);
      await this.p.tasks.create(tctx, {
        type: 'm6.fallback.switch',
        entity: m6Ref('submission', s.id),
        assigneeRole: s.sourceModule === 'm4' || s.authority === 'HC_OCS' ? 'qp_rsd' : 'pv_head',
        ...(cutoff ? { deadlineId: cutoff.id, dueAt: cutoff.dueAt } : {}),
        titleParams: { code: 'cutoff_risk', level },
      });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m6Ref('submission', s.id),
        after: { alert: 'cutoff_risk', level, status: s.status },
      });
      alerted.push(s.id);
    }
    return alerted;
  }

  /** Réinitialisation du mot de passe des pénuries consignée : nouvelle échéance de 90 jours. */
  async recordShortagesPasswordReset(
    ctx: RequestContext,
    input: { resetAt: Date; documentId?: UUID },
  ): Promise<UUID> {
    return write(this.p, ctx, 'm6.enrollment.manage', undefined, async (tctx) => {
      const enrollment = await this.store.getEnrollment('shortages_site', undefined);
      if (!enrollment) m6Fail('ENROLLMENT_NOT_FOUND', { kind: 'shortages_site' });
      const entity = m6Ref('external_enrollment', enrollment.id);
      for (const d of (await this.p.deadlines?.listForEntity?.(entity)) ?? []) {
        if (
          d.rule === M6_SHORTAGES_PASSWORD.code &&
          d.status === 'open' &&
          this.p.deadlines?.markMet
        ) {
          await this.p.deadlines.markMet(tctx, d.id, {
            kind: 'manual_with_document',
            ref: `shortages_password_reset:${input.resetAt.toISOString()}`,
            ...(input.documentId ? { documentId: input.documentId } : {}),
          });
        }
      }
      const next = await this.p.deadlines?.schedule?.(tctx, {
        rule: M6_SHORTAGES_PASSWORD.code,
        entity,
        day0: torontoDate(input.resetAt),
        day0At: input.resetAt.toISOString(),
        owner: { role: 'regulatory_affairs' },
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity,
        after: { shortagesPasswordResetAt: input.resetAt.toISOString() },
        reason: 'Réinitialisation du mot de passe du site des pénuries (REQ-M6-032)',
      });
      return next?.id as UUID;
    });
  }
}

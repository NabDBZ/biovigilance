/**
 * Échéances de M1 (lot M1-26) : branchement sur le moteur `@biovigil/deadlines` par l'interface
 * `DeadlineService` des contrats (vue « m1 » : M1 ne planifie et ne marque `met` que ses règles,
 * INT-03). En production : `PrismaDeadlineService.forModule('m1')` ; en test : le simulacre de
 * `@biovigil/testing` (même code de calcul pur).
 *
 * Règles §6 (`M1_DEADLINE_RULES` du manifeste, `RULE_CODE` du registre 04 §2) :
 * - déclarations à Santé Canada (15 j : grave canadien, grave et imprévu étranger, manque
 *   d'efficacité inhabituel, suivi important ; internes : annulation 15 j, amendement 30 j) ;
 * - échanges avec le concédant : délai de l'entente, **jamais plus long** que la valeur prudente du
 *   manifeste (2 j civils pour un cas grave, 30 j sinon ; plafond `notAfter`, décision M0 du
 *   2026-11-28) ; jours ouvrables comptés en jours civils (prudent) ;
 * - ponctualité d'un partenaire (indicateur), ACK attendu, nouvel envoi après rejet (plafonné par
 *   l'échéance d'origine), tentatives de suivi, issue de grossesse, alerte RSD vers M4 ;
 * - jalons internes d'un cas de 15 j (triage J+1, revue médicale J+10, prêt à soumettre J+13) sous
 *   forme de tâches datées ;
 * - dérogation `M1_HC_DOWNGRADE_STOP` : un cas grave reclassé non grave avant soumission ferme
 *   l'échéance d'origine au statut `waived`, justification signée par `pv_head`.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type DeadlineView,
  type EsignProof,
  type IsoInstant,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  M1_DEFAULT_PARTNER_INBOUND_DAYS,
  M1_DEFAULT_PARTNER_OUTBOUND_NONSERIOUS_DAYS,
  M1_DEFAULT_PARTNER_OUTBOUND_SERIOUS_DAYS,
  M1_FOLLOWUP_ATTEMPT_DAYS,
  M1_INTERNAL_MILESTONE_DAYS,
  m1DeadlineRule,
} from '@biovigil/contracts/m1';
import { endOfTorontoDay, formatInstant } from '@biovigil/deadlines';
import { audit, fail, m1Ref, write, type M1Platform } from '../common/platform.js';
import { addIsoDays, toMs, torontoCalendarDaysBetween, torontoIsoDate } from '../common/time.js';
import type { CaseVersionState } from '../cases/case.service.js';
import { signedTargetHash, toCanonicalValue } from '../cases/snapshot.js';
import type { DecisionRecord, SdeaTermsRecord } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import { versionDay0At, type ReportabilityScheduler } from '../triage/scheduler.js';

/** Règles de déclaration de 15 jours à Santé Canada (jalons internes et dérogation). */
export const HC_15D_RULES = [
  'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
  'M1_HC_SERIOUS_UNEXPECTED_FOREIGN_ADR_15D',
  'M1_HC_DOMESTIC_UNUSUAL_LOE_15D',
  'M1_HC_SIGNIFICANT_FOLLOWUP_15D',
] as const;

/** Types de tâches des jalons internes et de la dérogation. */
export const M1_DEADLINE_TASK_TYPES = {
  triage: 'm1.milestone.triage',
  medicalReview: 'm1.milestone.medical_review',
  readyToSubmit: 'm1.milestone.ready_to_submit',
  downgradeWaiver: 'm1.deadline.downgrade_waiver',
} as const;

/** Fin de journée HE (23:59:59) de `date + n` jours, en ISO UTC. */
export function endOfDayPlus(date: string, n: number): IsoInstant {
  const [year = NaN, month = NaN, day = NaN] = addIsoDays(date, n).split('-').map(Number);
  return formatInstant(endOfTorontoDay({ year, month, day }));
}

/** Jalons internes d'un cas de 15 jours (fin de journée HE de J+1, J+10, J+13). */
export function internalMilestones(
  day0At: IsoInstant,
): Record<keyof typeof M1_INTERNAL_MILESTONE_DAYS, IsoInstant> {
  const d0 = torontoIsoDate(day0At);
  return {
    triage: endOfDayPlus(d0, M1_INTERNAL_MILESTONE_DAYS.triage),
    medicalReview: endOfDayPlus(d0, M1_INTERNAL_MILESTONE_DAYS.medicalReview),
    readyToSubmit: endOfDayPlus(d0, M1_INTERNAL_MILESTONE_DAYS.readyToSubmit),
  };
}

/** Dates prévues des tentatives de suivi (J+3, J+14, J+28). */
export function followupAttemptDates(day0At: IsoInstant): IsoInstant[] {
  const d0 = torontoIsoDate(day0At);
  return M1_FOLLOWUP_ATTEMPT_DAYS.map((n) => endOfDayPlus(d0, n));
}

/** Entente en vigueur à une date (la plus récente). */
export function sdeaInForce(
  terms: readonly SdeaTermsRecord[],
  at: IsoInstant,
): SdeaTermsRecord | undefined {
  const t = toMs(at);
  return [...terms]
    .filter((x) => toMs(x.effectiveFrom) <= t && (!x.effectiveTo || t < toMs(x.effectiveTo)))
    .sort((a, b) => toMs(b.effectiveFrom) - toMs(a.effectiveFrom))[0];
}

/**
 * Délai prudent d'un échange avec le concédant : le plus court entre l'entente et la valeur par
 * défaut du manifeste (Q-08). Jours ouvrables comptés en jours civils.
 */
export function partnerDays(
  kind: 'outbound_serious' | 'outbound_nonserious' | 'inbound',
  terms: SdeaTermsRecord | undefined,
  serious: boolean,
): number {
  const fallback =
    kind === 'outbound_serious'
      ? M1_DEFAULT_PARTNER_OUTBOUND_SERIOUS_DAYS
      : kind === 'outbound_nonserious'
        ? M1_DEFAULT_PARTNER_OUTBOUND_NONSERIOUS_DAYS
        : M1_DEFAULT_PARTNER_INBOUND_DAYS;
  if (!terms) return fallback;
  const agreed =
    kind === 'outbound_serious'
      ? terms.outboundSeriousDays
      : kind === 'outbound_nonserious'
        ? terms.outboundNonSeriousDays
        : serious
          ? terms.inboundSeriousDays
          : terms.inboundNonSeriousDays;
  return Math.min(agreed, fallback);
}

const iso = (at: string) => formatInstant(toMs(at));

/** Programmation et suivi des échéances de M1. */
export class M1DeadlineScheduler implements ReportabilityScheduler {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
  ) {}

  private caseRef(caseId: UUID) {
    return m1Ref('icsr_case', caseId);
  }

  /** Planifie une règle de M1 (refuse un code absent du manifeste). */
  async scheduleRule(
    tctx: TxRequestContext,
    caseId: UUID,
    rule: string,
    day0At: IsoInstant,
    opts: { notAfter?: IsoInstant; owner?: { role: string } } = {},
  ): Promise<DeadlineView> {
    if (!m1DeadlineRule(rule)) fail('VALIDATION', 'unknown_m1_rule', { rule });
    return this.p.deadlines.schedule(tctx, {
      rule,
      entity: this.caseRef(caseId),
      day0: torontoIsoDate(day0At),
      day0At: iso(day0At),
      // Preuve du jour 0 (sans PII) : la règle et le cas (REQ-M1-005).
      day0Evidence: { note: `icsr_case:${caseId}:${rule}` },
      ...(opts.notAfter ? { notAfter: opts.notAfter } : {}),
      ...(opts.owner ? { owner: opts.owner } : {}),
    });
  }

  /** Implémente le port du triage : échéances des décisions exigées. */
  async schedule(
    tctx: TxRequestContext,
    st: CaseVersionState,
    decisions: DecisionRecord[],
    opts: { downgradeStop: boolean },
  ): Promise<DecisionRecord[]> {
    const day0At = versionDay0At(st);
    const out: DecisionRecord[] = [];
    for (const d of decisions) {
      if (!d.required || !d.ruleCode || !m1DeadlineRule(d.ruleCode)) {
        out.push(d);
        continue;
      }
      let notAfter: IsoInstant | undefined;
      if (d.destination === 'LICENSOR' && d.partnerId) {
        const terms = sdeaInForce(await this.repo.listSdeaTerms(d.partnerId), day0At);
        const kind =
          d.ruleCode === 'M1_PARTNER_OUTBOUND_SERIOUS' ? 'outbound_serious' : 'outbound_nonserious';
        const days = partnerDays(kind, terms, st.case.isSerious);
        const fallback =
          kind === 'outbound_serious'
            ? M1_DEFAULT_PARTNER_OUTBOUND_SERIOUS_DAYS
            : M1_DEFAULT_PARTNER_OUTBOUND_NONSERIOUS_DAYS;
        if (days < fallback) notAfter = endOfDayPlus(torontoIsoDate(day0At), days);
      }
      const view = await this.scheduleRule(tctx, st.case.id, d.ruleCode, day0At, {
        ...(notAfter ? { notAfter } : {}),
        owner: { role: 'pv_specialist' },
      });
      out.push({ ...d, deadlineId: view.id });
      if ((HC_15D_RULES as readonly string[]).includes(d.ruleCode)) {
        await this.createMilestones(tctx, st.case.id, view, day0At);
      }
    }
    if (opts.downgradeStop) {
      const open = await this.openHcDeadlines(st.case.id);
      for (const dl of open) {
        await this.p.tasks.create(tctx, {
          type: M1_DEADLINE_TASK_TYPES.downgradeWaiver,
          entity: this.caseRef(st.case.id),
          titleParams: { rule: dl.rule, caseNumber: st.case.caseNumber },
          assigneeRole: 'pv_head',
          deadlineId: dl.id,
          dueAt: dl.dueAt,
          priority: 'high',
        });
      }
    }
    return out;
  }

  private async createMilestones(
    tctx: TxRequestContext,
    caseId: UUID,
    deadline: DeadlineView,
    day0At: IsoInstant,
  ) {
    const m = internalMilestones(day0At);
    const entries: [keyof typeof m, string][] = [
      ['triage', 'pv_specialist'],
      ['medicalReview', 'medical_reviewer'],
      ['readyToSubmit', 'pv_head'],
    ];
    for (const [key, role] of entries) {
      // Un jalon ne dépasse jamais l'échéance réglementaire.
      const dueAt = toMs(m[key]) <= toMs(deadline.dueAt) ? m[key] : deadline.dueAt;
      await this.p.tasks.create(tctx, {
        type: M1_DEADLINE_TASK_TYPES[key],
        entity: this.caseRef(caseId),
        titleParams: { rule: deadline.rule },
        assigneeRole: role,
        deadlineId: deadline.id,
        dueAt,
        priority: 'high',
      });
    }
  }

  /** Échéances de 15 jours encore ouvertes d'un cas. */
  async openHcDeadlines(caseId: UUID): Promise<DeadlineView[]> {
    return (await this.p.deadlines.listForEntity(this.caseRef(caseId))).filter(
      (d) => d.status === 'open' && (HC_15D_RULES as readonly string[]).includes(d.rule),
    );
  }

  // ───────────────────── Dérogation M1_HC_DOWNGRADE_STOP ─────────────────────

  private waiverSnapshot(deadline: DeadlineView, justification: string) {
    return toCanonicalValue({
      action: 'M1_HC_DOWNGRADE_STOP',
      deadlineId: deadline.id,
      rule: deadline.rule,
      dueAt: deadline.dueAt,
      justification,
    });
  }

  private async requireDeadline(caseId: UUID, deadlineId: UUID): Promise<DeadlineView> {
    const d = (await this.p.deadlines.listForEntity(this.caseRef(caseId))).find(
      (x) => x.id === deadlineId,
    );
    if (!d) fail('NOT_FOUND', 'deadline_not_found', { deadlineId });
    if (!(HC_15D_RULES as readonly string[]).includes(d.rule))
      fail('VALIDATION', 'downgrade_stop_rule', { rule: d.rule });
    return d;
  }

  /** Défi de signature `approved` de la dérogation (instantané de l'échéance et du motif). */
  async downgradeWaiverChallenge(
    ctx: RequestContext,
    caseId: UUID,
    deadlineId: UUID,
    justification: string,
  ): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm1.case.approve', { entity: this.caseRef(caseId) });
    const d = await this.requireDeadline(caseId, deadlineId);
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: { module: 'm0', type: 'deadline', id: deadlineId },
        snapshot: this.waiverSnapshot(d, justification),
      },
      meaning: 'approved',
    });
  }

  /**
   * `M1_HC_DOWNGRADE_STOP` : le cas grave reclassé non grave avant soumission ferme l'échéance
   * d'origine (`waived`), avec la justification signée par `pv_head` (REQ-M1-014).
   */
  async waiveAfterDowngrade(
    ctx: RequestContext,
    caseId: UUID,
    deadlineId: UUID,
    justification: string,
    esign: EsignProof,
  ): Promise<DeadlineView> {
    if (!justification.trim()) fail('REASON_REQUIRED', 'justification_required');
    return write(this.p, ctx, 'm1.case.approve', { entity: this.caseRef(caseId) }, async (tctx) => {
      const c = await this.repo.getCase(caseId);
      if (!c) fail('NOT_FOUND', 'case_not_found', { caseId });
      if (c.isSerious) fail('INVALID_STATE', 'case_still_serious', { caseId });
      if (['submitted', 'acknowledged'].includes(c.status))
        fail('INVALID_STATE', 'already_submitted');
      const d = await this.requireDeadline(caseId, deadlineId);
      const sig = await this.p.esign.sign(tctx, esign);
      const entity = { module: 'm0' as const, type: 'deadline', id: deadlineId };
      if (
        sig.meaning !== 'approved' ||
        sig.signedHash !== signedTargetHash(entity, this.waiverSnapshot(d, justification))
      ) {
        throw new BiovigilError('HASH_MISMATCH', 'm1.errors.waiver_changed', { deadlineId });
      }
      const waived = await this.p.deadlines.waive(tctx, deadlineId, justification, sig.id);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: this.caseRef(caseId),
        before: { deadlineId, status: d.status },
        after: {
          deadlineId,
          status: waived.status,
          action: 'M1_HC_DOWNGRADE_STOP',
          signatureId: sig.id,
        },
        reason: justification,
      });
      return waived;
    });
  }

  // ───────────────────── Partenaires, ACK, suivis, grossesse, RSD ─────────────────────

  /**
   * Ponctualité d'un partenaire (`M1_PARTNER_INBOUND_TIMELINESS`, indicateur seulement) :
   * l'échéance part de `partnerReceivedAt` ; elle est marquée à la réception par Biomed. Renvoie le
   * retard en jours civils HE.
   */
  async recordPartnerInbound(
    tctx: TxRequestContext,
    input: {
      caseId: UUID;
      intakeId: UUID;
      partnerId?: UUID;
      partnerReceivedAt: IsoInstant;
      receivedAt: IsoInstant;
      serious: boolean;
    },
  ): Promise<{ deadline: DeadlineView; delayDays: number }> {
    const terms = input.partnerId
      ? sdeaInForce(await this.repo.listSdeaTerms(input.partnerId), input.partnerReceivedAt)
      : undefined;
    const days = partnerDays('inbound', terms, input.serious);
    const notAfter =
      days < M1_DEFAULT_PARTNER_INBOUND_DAYS
        ? endOfDayPlus(torontoIsoDate(input.partnerReceivedAt), days)
        : undefined;
    const view = await this.scheduleRule(
      tctx,
      input.caseId,
      'M1_PARTNER_INBOUND_TIMELINESS',
      input.partnerReceivedAt,
      {
        ...(notAfter ? { notAfter } : {}),
      },
    );
    const met = await this.p.deadlines.markMet(tctx, view.id, {
      kind: 'entity_state',
      ref: `icsr_intake:${input.intakeId}`,
    });
    return {
      deadline: met,
      delayDays: Math.max(0, torontoCalendarDaysBetween(input.partnerReceivedAt, input.receivedAt)),
    };
  }

  /** Message envoyé sans ACK : `M1_HC_ACK_EXPECTED_2BD` (jours ouvrables comptés civils). */
  scheduleAckExpected(
    tctx: TxRequestContext,
    caseId: UUID,
    sentAt: IsoInstant,
  ): Promise<DeadlineView> {
    return this.scheduleRule(tctx, caseId, 'M1_HC_ACK_EXPECTED_2BD', sentAt, {
      owner: { role: 'pv_head' },
    });
  }

  /** ACK AE/AR/CR : nouvel envoi en 1 jour ouvrable, au plus tard l'échéance d'origine. */
  scheduleAckRejectResubmit(
    tctx: TxRequestContext,
    caseId: UUID,
    ackReceivedAt: IsoInstant,
    originalDueAt: IsoInstant,
  ): Promise<DeadlineView> {
    return this.scheduleRule(tctx, caseId, 'M1_HC_ACK_REJECT_RESUBMIT_1BD', ackReceivedAt, {
      notAfter: iso(originalDueAt),
      owner: { role: 'pv_head' },
    });
  }

  /** ACK AA/CA rapproché : M1 marque lui-même l'échéance `met` (INT-03, preuve `submission_ack`). */
  markAcknowledged(
    tctx: TxRequestContext,
    deadlineId: UUID,
    ackRef: string,
    metAt?: IsoInstant,
  ): Promise<DeadlineView> {
    return this.p.deadlines.markMet(tctx, deadlineId, {
      kind: 'submission_ack',
      ref: ackRef,
      // INT-03 : instant de la preuve (réception officielle par Santé Canada), pas de l'appel.
      ...(metAt ? { metAt } : {}),
    });
  }

  /** Tentatives de suivi (`M1_INT_FOLLOWUP_ATTEMPTS` : 1re demande à J+3 ; relances J+14, J+28). */
  async scheduleFollowupAttempts(
    tctx: TxRequestContext,
    caseId: UUID,
    day0At: IsoInstant,
  ): Promise<{ deadline: DeadlineView; attempts: IsoInstant[] }> {
    const deadline = await this.scheduleRule(tctx, caseId, 'M1_INT_FOLLOWUP_ATTEMPTS', day0At, {
      owner: { role: 'pv_specialist' },
    });
    return { deadline, attempts: followupAttemptDates(day0At) };
  }

  /** Issue de grossesse : date prévue d'accouchement + 30 j (`M1_INT_PREGNANCY_OUTCOME`). */
  schedulePregnancyOutcome(
    tctx: TxRequestContext,
    caseId: UUID,
    expectedDeliveryDate: string,
  ): Promise<DeadlineView> {
    return this.scheduleRule(
      tctx,
      caseId,
      'M1_INT_PREGNANCY_OUTCOME',
      `${expectedDeliveryDate}T12:00:00Z`,
      {
        owner: { role: 'pv_specialist' },
      },
    );
  }

  /** Alerte RSD vers M4 : accusé attendu dans les 4 h (`M1_RSD_ALERT_TO_M4`, REQ-M1-041). */
  scheduleRsdAlert(
    tctx: TxRequestContext,
    caseId: UUID,
    flaggedAt: IsoInstant,
  ): Promise<DeadlineView> {
    return this.scheduleRule(tctx, caseId, 'M1_RSD_ALERT_TO_M4', flaggedAt, {
      owner: { role: 'qp_rsd' },
    });
  }
}

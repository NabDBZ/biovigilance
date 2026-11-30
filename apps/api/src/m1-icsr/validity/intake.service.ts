/**
 * Réception et contrôle de validité (lot M1-17 ; machine à états §3.2) : création d'un intake
 * (tout canal, numéro `BIO-INT-AAAA-NNNNNN`, texte libre chiffré), contrôle des 4 critères en
 * champs structurés, calcul et recalcul audités du jour 0, `incomplete` avec tâche de suivi,
 * `non_case_information`, exclusion hors produit Biomed. Chaque écriture est auditée et publie
 * son événement `icsr.intake.*` par l'outbox, dans la même transaction.
 *
 * @packageDocumentation
 */
import {
  type IsoInstant,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  icsrIntakeExcluded,
  icsrIntakeReceived,
  icsrIntakeValidated,
  type IntakeChannel,
  type IntakeStatus,
  type SourceNature,
  type SpecialSituation,
} from '@biovigil/contracts/m1';
import type { M1Flags } from '../common/flags.js';
import {
  audit,
  fail,
  m1Ref,
  newId,
  nowIso,
  publish,
  write,
  type M1Platform,
} from '../common/platform.js';
import { torontoYear } from '../common/time.js';
import type { IcsrPiiCodec } from '../crypto/pii-codec.js';
import type { NumberAllocator } from '../numbering/numbering.js';
import type { IntakeRecord } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import {
  evaluateCriteria,
  partnerDelayDays,
  type CriterionInput,
  type CriterionName,
  type StructuredDescriptors,
} from './criteria.js';

/** Type de tâche « obtenir un critère manquant » (REQ-M1-006). */
export const INTAKE_FOLLOWUP_TASK_TYPE = 'm1.intake_missing_criteria';

/** États ouverts d'un intake (exclusion possible, §3.2). */
export const OPEN_INTAKE_STATUSES: readonly IntakeStatus[] = ['received', 'incomplete', 'valid'];

/** Transitions permises (§3.2). */
export const INTAKE_TRANSITIONS: Readonly<Record<IntakeStatus, readonly IntakeStatus[]>> = {
  received: ['valid', 'incomplete', 'non_case_information', 'out_of_scope'],
  incomplete: ['valid', 'incomplete', 'out_of_scope'],
  valid: ['linked_new_case', 'linked_followup', 'duplicate', 'out_of_scope'],
  non_case_information: [],
  linked_new_case: [],
  linked_followup: [],
  duplicate: [],
  out_of_scope: [],
};

/** Entrée de création (forme de `IntakeCreateDto`). */
export interface IntakeSubmitInput {
  channel: IntakeChannel;
  sourceNature?: SourceNature;
  receivedAt: IsoInstant;
  awarenessPartyOrgId?: UUID;
  partnerReceivedAt?: IsoInstant;
  summaryFree: string;
  attachmentIds?: UUID[];
  specialSituations?: SpecialSituation[];
  externalRef?: string;
  externalRefType?: string;
}

/** Entrée du contrôle de validité (corps `POST /intakes/{id}/validity` + descripteurs structurés). */
export interface IntakeValidityInput {
  criteria: Record<CriterionName, CriterionInput>;
  descriptors: StructuredDescriptors;
  nonCaseInformation?: { category: SpecialSituation; rationale: string };
  reason?: string;
}

/** Résultat du contrôle de validité. */
export interface IntakeValidityResult {
  intakeId: UUID;
  status: IntakeStatus;
  day0At?: IsoInstant;
  day0?: string;
  missing: CriterionName[];
  /** Retard du partenaire en jours civils (canal `partner`), indicateur seulement. */
  partnerDelayDays?: number;
  taskId?: UUID;
}

/** Options du service. */
export interface IntakeServiceOptions {
  /** Organisation Biomed (partie qui prend connaissance par défaut). */
  biomedOrganizationId: UUID;
}

/** Crochet « situations spéciales » d'un intake (alerte M4, lot M1-33). */
export type IntakeSituationHook = (
  tctx: TxRequestContext,
  intake: IntakeRecord,
  situations: readonly SpecialSituation[],
) => Promise<void>;

/** Service de réception et de validité. */
export class IntakeService {
  private readonly situationHooks: IntakeSituationHook[] = [];

  /** Enregistre un crochet appelé à la création d'un intake et à son classement « non-cas ». */
  onSituations(hook: IntakeSituationHook): void {
    this.situationHooks.push(hook);
  }

  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly numbers: NumberAllocator,
    private readonly codec: IcsrPiiCodec,
    private readonly flags: M1Flags,
    private readonly options: IntakeServiceOptions,
  ) {}

  /** Lit un intake ou lève `NOT_FOUND`. */
  async require(id: UUID): Promise<IntakeRecord> {
    return (
      (await this.repo.getIntake(id)) ?? fail('NOT_FOUND', 'intake_not_found', { intakeId: id })
    );
  }

  /** `POST /intakes` (tout employé, REQ-M1-034) : crée l'intake et publie `icsr.intake.received`. */
  async submit(
    ctx: RequestContext,
    input: IntakeSubmitInput,
  ): Promise<{ id: UUID; intakeNumber: string }> {
    return write(this.p, ctx, 'm1.intake.submit', undefined, (tctx) => this.create(tctx, input));
  }

  /** Création dans une transaction ouverte (connecteurs M3, M4, partenaires). */
  async create(
    tctx: TxRequestContext,
    input: IntakeSubmitInput,
  ): Promise<{ id: UUID; intakeNumber: string }> {
    const now = nowIso(this.p.clock);
    if (Date.parse(input.receivedAt) > Date.parse(now)) {
      fail('VALIDATION', 'received_at_in_future');
    }
    if (
      input.partnerReceivedAt &&
      Date.parse(input.partnerReceivedAt) > Date.parse(input.receivedAt)
    ) {
      fail('VALIDATION', 'partner_received_after_biomed');
    }
    const id = newId(this.p.clock);
    const intakeNumber = await this.numbers.next(tctx, 'INT', torontoYear(input.receivedAt));
    const summary = await this.codec.encryptIntakeSummary(id, input.summaryFree);
    const rec: IntakeRecord = {
      id,
      intakeNumber,
      channel: input.channel,
      sourceNature: input.sourceNature ?? 'unsolicited',
      status: 'received',
      receivedAt: input.receivedAt,
      receivedByUserId: tctx.actor.kind === 'user' ? tctx.actor.id : undefined,
      awarenessPartyOrgId: input.awarenessPartyOrgId ?? this.options.biomedOrganizationId,
      partnerReceivedAt: input.partnerReceivedAt,
      minimumCriteria: {},
      externalRef: input.externalRef,
      externalRefType: input.externalRefType,
      rawAttachmentId: input.attachmentIds?.[0],
      summaryFree: summary ?? undefined,
      specialSituations: [...new Set(input.specialSituations ?? [])],
      createdAt: now,
      updatedAt: now,
    };
    await this.repo.insertIntake(tctx, rec);
    await audit(this.p, tctx, {
      action: 'create',
      entity: m1Ref('icsr_intake', id),
      after: auditView(rec),
      metadata: { channel: rec.channel },
    });
    await publish(this.p, tctx, icsrIntakeReceived, {
      intakeId: id,
      channel: rec.channel,
      receivedAt: rec.receivedAt,
      awarenessPartyOrgId: rec.awarenessPartyOrgId,
    });
    if (rec.specialSituations.length > 0) {
      for (const hook of this.situationHooks) await hook(tctx, rec, rec.specialSituations);
    }
    return { id, intakeNumber };
  }

  /** `POST /intakes/{id}/validity` : 4 critères, jour 0, `incomplete` ou `non_case_information`. */
  async checkValidity(
    ctx: RequestContext,
    intakeId: UUID,
    input: IntakeValidityInput,
  ): Promise<IntakeValidityResult> {
    const entity = m1Ref('icsr_intake', intakeId);
    return write(this.p, ctx, 'm1.intake.validate', { entity }, (tctx) =>
      this.checkValidityTx(tctx, intakeId, input),
    );
  }

  /** Contrôle de validité dans une transaction ouverte (sans garde : appelants de service). */
  async checkValidityTx(
    tctx: TxRequestContext,
    intakeId: UUID,
    input: IntakeValidityInput,
  ): Promise<IntakeValidityResult> {
    const entity = m1Ref('icsr_intake', intakeId);
    {
      const before = await this.require(intakeId);
      const now = nowIso(this.p.clock);

      if (input.nonCaseInformation) {
        assertTransition(before.status, 'non_case_information');
        const after: IntakeRecord = {
          ...before,
          status: 'non_case_information',
          statusReason: input.nonCaseInformation.rationale,
          specialSituations: [
            ...new Set([...before.specialSituations, input.nonCaseInformation.category]),
          ],
          updatedAt: now,
        };
        await this.repo.updateIntake(tctx, after);
        await audit(this.p, tctx, {
          action: 'status_change',
          entity,
          before: auditView(before),
          after: auditView(after),
          reason: input.nonCaseInformation.rationale,
          metadata: { category: input.nonCaseInformation.category },
        });
        for (const hook of this.situationHooks) {
          await hook(tctx, after, [input.nonCaseInformation.category]);
        }
        return { intakeId, status: after.status, missing: [] };
      }

      const evaluation = evaluateCriteria(input.criteria, input.descriptors, {
        receivedAt: before.receivedAt,
        partnerReceivedAt: before.partnerReceivedAt,
        now,
        partnerAwarenessStartsClock: await this.flags.bool('PARTNER_AWARENESS_STARTS_CLOCK'),
      });
      const target: IntakeStatus = evaluation.valid ? 'valid' : 'incomplete';
      assertTransition(before.status, target);
      const reason =
        input.reason ?? (evaluation.valid ? undefined : `missing:${evaluation.missing.join(',')}`);
      const after: IntakeRecord = {
        ...before,
        status: target,
        statusReason: reason,
        minimumCriteria: evaluation.criteria,
        day0At: evaluation.day0At,
        updatedAt: now,
      };
      await this.repo.updateIntake(tctx, after);
      // Calcul du jour 0 audité avec ses dates d'entrée (spec §12).
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: auditView(before),
        after: auditView(after),
        reason: reason ?? 'validity_check',
        metadata: {
          day0At: evaluation.day0At ?? null,
          receivedAt: before.receivedAt,
          partnerReceivedAt: before.partnerReceivedAt ?? null,
          missing: evaluation.missing,
        },
      });
      const result: IntakeValidityResult = {
        intakeId,
        status: target,
        missing: evaluation.missing,
        ...(evaluation.day0At ? { day0At: evaluation.day0At, day0: evaluation.day0 } : {}),
        ...(before.partnerReceivedAt
          ? { partnerDelayDays: partnerDelayDays(before.partnerReceivedAt, before.receivedAt) }
          : {}),
      };
      if (evaluation.valid) {
        await publish(this.p, tctx, icsrIntakeValidated, {
          intakeId,
          day0At: evaluation.day0At ?? fail('VALIDATION', 'day0_undetermined'),
        });
      } else if (before.status === 'received') {
        // Une tâche de suivi s'ouvre pour obtenir l'élément manquant (§3.1 étape 2).
        const task = await this.p.tasks.create(tctx, {
          type: INTAKE_FOLLOWUP_TASK_TYPE,
          entity,
          titleParams: { intakeNumber: before.intakeNumber, missing: evaluation.missing.join(',') },
          assigneeRole: 'pv_specialist',
          priority: 'high',
        });
        result.taskId = task.id;
      }
      return result;
    }
  }

  /** `POST /intakes/{id}/out-of-scope` (medical_reviewer, REQ-M1-011). */
  async exclude(
    ctx: RequestContext,
    intakeId: UUID,
    input: { exclusionCriterion: string; justification: string },
  ): Promise<IntakeRecord> {
    const entity = m1Ref('icsr_intake', intakeId);
    return write(this.p, ctx, 'm1.intake.exclude', { entity }, async (tctx) => {
      const before = await this.require(intakeId);
      assertTransition(before.status, 'out_of_scope');
      if (!input.justification.trim()) fail('REASON_REQUIRED', 'justification_required');
      const after: IntakeRecord = {
        ...before,
        status: 'out_of_scope',
        statusReason: input.exclusionCriterion,
        exclusionRationale: input.justification,
        updatedAt: nowIso(this.p.clock),
      };
      await this.repo.updateIntake(tctx, after);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: auditView(before),
        after: auditView(after),
        reason: input.justification,
        metadata: { exclusionCriterion: input.exclusionCriterion },
      });
      await publish(this.p, tctx, icsrIntakeExcluded, {
        intakeId,
        exclusionCriterion: input.exclusionCriterion,
      });
      return after;
    });
  }

  /** Rattache un intake valide à un cas (appelé par le service des cas, même transaction). */
  async link(
    tctx: TxRequestContext,
    intakeId: UUID,
    status: 'linked_new_case' | 'linked_followup' | 'duplicate',
    caseId: UUID,
    reason: string,
  ): Promise<IntakeRecord> {
    const before = await this.require(intakeId);
    assertTransition(before.status, status);
    const after: IntakeRecord = { ...before, status, caseId, updatedAt: nowIso(this.p.clock) };
    await this.repo.updateIntake(tctx, after);
    await audit(this.p, tctx, {
      action: 'link',
      entity: m1Ref('icsr_intake', intakeId),
      before: auditView(before),
      after: auditView(after),
      reason,
      metadata: { caseId },
    });
    return after;
  }
}

/** Refuse une transition absente du §3.2. */
export function assertTransition(from: IntakeStatus, to: IntakeStatus): void {
  if (!INTAKE_TRANSITIONS[from].includes(to)) {
    fail('INVALID_STATE', 'intake_transition', { from, to });
  }
}

/** Vue d'audit d'un intake : la PII n'apparaît jamais en clair (spec §12). */
export function auditView(r: IntakeRecord) {
  return {
    intakeNumber: r.intakeNumber,
    channel: r.channel,
    sourceNature: r.sourceNature,
    status: r.status,
    statusReason: r.statusReason ?? null,
    receivedAt: r.receivedAt,
    awarenessPartyOrgId: r.awarenessPartyOrgId,
    partnerReceivedAt: r.partnerReceivedAt ?? null,
    day0At: r.day0At ?? null,
    minimumCriteria: JSON.parse(JSON.stringify(r.minimumCriteria)),
    specialSituations: r.specialSituations,
    caseId: r.caseId ?? null,
    summaryFree: r.summaryFree ? '«pii:present»' : null,
  };
}

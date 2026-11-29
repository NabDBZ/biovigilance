/**
 * Engagements des PGR et CSO-tRMP (lot M2-19 ; M2 §3.6 étape 4, §6 ; REQ-M2-028, 030) :
 *
 * - chaque engagement (activité de PV ou d'atténuation, étude, jalon) porte une règle d'échéance
 *   facultative ; le jour 0 des règles `M2_HC_CSO_*` est la **lettre de conditions** du PGR,
 *   celui des autres règles l'acceptation du PGR (ou la création à défaut) ;
 * - **CSO-tRMP** (opioïdes de la partie B) : à la création avec une lettre de conditions, les
 *   engagements d'études sont créés d'office : PASS rétrospective (24 mois), rapport final de la
 *   PASS rétrospective (30 mois), rapport final de la PASS prospective (48 mois) et rapport annuel
 *   du système multisurveillance (12 mois) ; plan conjoint : partenaire délégué possible ;
 * - mise à jour par le propriétaire ou le pv_head ; « terminé » exige une preuve (document) et
 *   satisfait l'échéance ; tâche de fond `commitments_overdue` : passage à `overdue` et
 *   `safety.rmp_commitment.overdue`.
 *
 * @packageDocumentation
 */
import type { JsonValue, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  m2CommitmentCreateBodySchema,
  m2CommitmentPatchBodySchema,
  m2DeadlineRule,
  safetyRmpCommitmentCompleted,
  safetyRmpCommitmentOverdue,
} from '@biovigil/contracts/m2';
import {
  audit,
  easternDate,
  fail,
  m2Ref,
  newId,
  nowIso,
  paginate,
  parseInput,
  publish,
  write,
  type M2Platform,
} from '../../common/platform.js';
import type { CommitmentRecord, RmpRecord } from '../../store/model.js';
import type { M2Store } from '../../store/store.js';
import { evidenceKind, type RmpService } from '../rmp.service.js';

const cRef = (id: string) => m2Ref('m2_rmp_commitment', id);

/** Engagements d'études créés d'office pour un CSO-tRMP (REQ-M2-030). */
export const CSO_TRMP_STUDY_COMMITMENTS = [
  {
    kind: 'retrospective_pass',
    ruleCode: 'M2_HC_CSO_RETRO_PASS_24M',
    description: 'PASS rétrospective terminée (24 mois depuis la lettre de conditions).',
  },
  {
    kind: 'retrospective_pass',
    ruleCode: 'M2_HC_CSO_RETRO_PASS_REPORT_30M',
    description: 'Rapport final de la PASS rétrospective (30 mois).',
  },
  {
    kind: 'prospective_pass',
    ruleCode: 'M2_HC_CSO_PROSP_PASS_FINAL_48M',
    description:
      'Rapport final de la PASS prospective (48 mois ; rapport intermédiaire à mi-étude).',
  },
  {
    kind: 'multi_surveillance_report',
    ruleCode: 'M2_HC_CSO_MULTISURV_ANNUAL',
    description: 'Rapport annuel du système multisurveillance (dès 12 mois).',
  },
] as const;

/** Vue d'un engagement (contrat `m2RmpCommitmentSchema`). */
export function commitmentView(c: CommitmentRecord) {
  return {
    id: c.id,
    rmpId: c.rmpId,
    kind: c.kind,
    description: c.description,
    ruleCode: c.ruleCode,
    dueAt: c.dueAt,
    status: c.status,
    ownerId: c.ownerId,
    delegatedPartnerId: c.delegatedPartnerId,
    evidenceDocumentId: c.evidenceDocumentId,
    completedAt: c.completedAt,
  };
}

/** Service des engagements. */
export class CommitmentService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly rmps: RmpService,
  ) {
    rmps.onCreated(async (tctx, rmp) => {
      if ((rmp.type === 'cso_trmp' || rmp.type === 'joint_cso_trmp') && rmp.tcLetterDate) {
        for (const c of CSO_TRMP_STUDY_COMMITMENTS) {
          await this.insert(tctx, rmp, {
            kind: c.kind,
            description: c.description,
            ruleCode: c.ruleCode,
            ownerId: tctx.actor.id,
          });
        }
      }
    });
  }

  private async insert(
    tctx: TxRequestContext,
    rmp: RmpRecord,
    input: {
      kind: CommitmentRecord['kind'];
      description: string;
      ruleCode?: string;
      dueAt?: string;
      ownerId: string;
      delegatedPartnerId?: string;
    },
  ): Promise<CommitmentRecord> {
    const id = newId(this.p.clock);
    let dueAt = input.dueAt ?? null;
    if (input.ruleCode) {
      if (!m2DeadlineRule(input.ruleCode)) {
        fail('VALIDATION', 'commitment_rule_unknown', { ruleCode: input.ruleCode });
      }
      const cso = input.ruleCode.startsWith('M2_HC_CSO_');
      const day0 = cso ? rmp.tcLetterDate : (rmp.acceptedAt ?? easternDate(rmp.createdAt));
      if (!day0) fail('VALIDATION', 'commitment_day0_missing', { ruleCode: input.ruleCode });
      const d = await this.p.deadlines.schedule(tctx, {
        rule: input.ruleCode,
        entity: cRef(id),
        day0,
        owner: { userId: input.ownerId as UUID },
      });
      dueAt = easternDate(d.dueAt);
    }
    const rec: CommitmentRecord = {
      id,
      rmpId: rmp.id,
      kind: input.kind,
      description: input.description,
      ruleCode: input.ruleCode ?? null,
      dueAt,
      status: 'planned',
      ownerId: input.ownerId,
      delegatedPartnerId: input.delegatedPartnerId ?? null,
      evidenceDocumentId: null,
      completedAt: null,
      deletedAt: null,
      deletedReason: null,
    };
    await this.store.insert(tctx, 'commitment', rec);
    await audit(this.p, tctx, {
      action: 'create',
      entity: cRef(id),
      after: commitmentView(rec) as unknown as JsonValue,
    });
    return rec;
  }

  async list(ctx: RequestContext, rmpId: UUID) {
    await this.p.authz.assert(ctx, 'm2.rmp.read');
    await this.rmps.require(rmpId);
    const items = (await this.store.find('commitment', { rmpId })).sort((a, b) =>
      (a.dueAt ?? '9999') < (b.dueAt ?? '9999') ? -1 : 1,
    );
    return paginate(items.map(commitmentView), {});
  }

  /** `POST /rmps/:id/commitments`. */
  async create(ctx: RequestContext, rmpId: UUID, body: unknown) {
    const input = parseInput(m2CommitmentCreateBodySchema, body);
    return write(this.p, ctx, 'm2.commitment.edit', { entity: cRef(rmpId) }, async (tctx) => {
      const rmp = await this.rmps.require(rmpId);
      if (rmp.status === 'superseded' || rmp.status === 'withdrawn') {
        fail('INVALID_STATE', 'rmp_closed', { id: rmpId });
      }
      if (
        input.delegatedPartnerId &&
        rmp.type !== 'joint_cso_trmp' &&
        rmp.type !== 'licensor_reference_with_csa'
      ) {
        fail('VALIDATION', 'commitment_delegation_requires_agreement', { id: rmpId });
      }
      return commitmentView(
        await this.insert(tctx, rmp, {
          kind: input.kind,
          description: input.description,
          ownerId: input.ownerId,
          ...(input.ruleCode ? { ruleCode: input.ruleCode } : {}),
          ...(input.dueAt ? { dueAt: input.dueAt } : {}),
          ...(input.delegatedPartnerId ? { delegatedPartnerId: input.delegatedPartnerId } : {}),
        }),
      );
    });
  }

  /** `PATCH /commitments/:id` : propriétaire ou pv_head ; preuve si terminé. */
  async patch(ctx: RequestContext, id: UUID, body: unknown) {
    const input = parseInput(m2CommitmentPatchBodySchema, body);
    return write(this.p, ctx, 'm2.commitment.edit', { entity: cRef(id) }, async (tctx) => {
      const c = await this.store.get('commitment', id);
      if (!c || c.deletedAt) fail('NOT_FOUND', 'commitment_not_found', { id });
      if (ctx.actor.id !== c.ownerId && !ctx.actor.roles.includes('pv_head')) {
        fail('FORBIDDEN', 'commitment_owner_only', { id });
      }
      if (c.status === 'completed' || c.status === 'waived') {
        fail('INVALID_STATE', 'commitment_closed', { id, status: c.status });
      }
      if (input.status === 'overdue') fail('VALIDATION', 'commitment_overdue_is_system', { id });
      const now = nowIso(this.p.clock);
      const next: CommitmentRecord = {
        ...c,
        status: input.status,
        ...(input.evidenceDocumentId ? { evidenceDocumentId: input.evidenceDocumentId } : {}),
        ...(input.status === 'completed' ? { completedAt: now } : {}),
      };
      await this.store.update(tctx, 'commitment', next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: cRef(id),
        before: { status: c.status },
        after: { status: next.status, evidenceDocumentId: next.evidenceDocumentId },
        reason: `commitment_${input.status}`,
      });
      if (input.status === 'completed') {
        for (const d of await this.p.deadlines.listForEntity(cRef(id))) {
          if ((d.status === 'open' || d.status === 'missed') && !d.metAt) {
            await this.p.deadlines.markMet(tctx, d.id, {
              kind: evidenceKind(d.rule),
              ref: `m2_rmp_commitment:${id}:completed`,
              ...(input.evidenceDocumentId ? { documentId: input.evidenceDocumentId as UUID } : {}),
            });
          }
        }
        await publish(this.p, tctx, safetyRmpCommitmentCompleted, {
          commitmentId: id,
          rmpId: c.rmpId as UUID,
          kind: c.kind,
          ...(c.dueAt ? { dueAt: c.dueAt } : {}),
        });
      }
      return commitmentView(next);
    });
  }

  /** Tâche de fond `commitments_overdue` (alertes de retard). */
  async markOverdue(ctx: RequestContext): Promise<{ overdue: number }> {
    return this.p.transactions.run(ctx, async (tctx) => {
      const today = easternDate(this.p.clock.now());
      let overdue = 0;
      for (const c of await this.store.find('commitment')) {
        if (
          (c.status !== 'planned' && c.status !== 'in_progress') ||
          !c.dueAt ||
          c.dueAt >= today
        ) {
          continue;
        }
        await this.store.update(tctx, 'commitment', { ...c, status: 'overdue' });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: cRef(c.id),
          before: { status: c.status },
          after: { status: 'overdue' },
          reason: 'commitment_overdue',
        });
        await publish(this.p, tctx, safetyRmpCommitmentOverdue, {
          commitmentId: c.id as UUID,
          rmpId: c.rmpId as UUID,
          kind: c.kind,
          dueAt: c.dueAt,
        });
        overdue += 1;
      }
      return { overdue };
    });
  }
}

/**
 * Formation (M7-17, spec §3, §6 ; REQ-M7-026, REQ-M7-028).
 *
 * - Matrice rôle × PNF (`GET/PUT /training/matrix`, `training.matrix.updated`) ; une ligne
 *   retirée est désactivée (`mandatory = false`, sans blocage) et n'est plus listée : aucune
 *   suppression physique.
 * - Attribution automatique à la mise en vigueur d'une version de PNF : chaque utilisateur d'un
 *   rôle exigé reçoit une attribution due **au plus tard à la date d'effet**
 *   (`M7_TRAINING_BEFORE_EFFECTIVE`, forme `explicit`, `training.assignment.created`).
 * - Attestation (`POST /training/assignments/:id/complete`) : signature `acknowledged`
 *   (DC-M7-02) de la personne formée elle-même ; quiz noté (seuil de réussite 80 %, interne).
 * - Blocage optionnel (flag `m7.training.block_function`, prudent : actif) : après la date
 *   d'effet, une personne non formée ne peut pas exercer la permission liée
 *   (`blocksFunction`) ; {@link TrainingService.assertTrained} est appelé par les modules (M1…)
 *   par la garde ABAC de M0 (demande de contrat `2026-11-29-m7-blocage-formation`).
 *
 * @packageDocumentation
 */
import type {
  IsoDate,
  IsoInstant,
  RequestContext,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  m7TrainingCompleteBodySchema,
  m7TrainingMatrixSchema,
  trainingAssignmentCompleted,
  trainingAssignmentCreated,
  trainingAssignmentOverdue,
  trainingMatrixUpdated,
  type M7TrainingStatus,
} from '@biovigil/contracts/m7';
import {
  audit,
  iso,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../common/platform.js';
import { isoOrNull, meetRule, signWith, torontoIsoDate } from '../common/records.js';
import type { SopView, SopsService } from '../sops/sops.service.js';
import type { M7Store } from '../store/store.js';

/** Seuil de réussite d'un quiz (interne, prudent ; QO 4). */
export const M7_QUIZ_PASS_SCORE = 80;

/** Ligne `m7_training_requirement`. */
interface RequirementRow extends Record<string, unknown> {
  id: string;
  sopId: string;
  role: string;
  mandatory: boolean;
  blocksFunction: string | null;
}

/** Ligne `m7_training_assignment`. */
export interface AssignmentRow extends Record<string, unknown> {
  id: string;
  userId: string;
  sopId: string;
  sopVersionId: string;
  assignedAt: Date;
  dueAt: Date;
  completedAt: Date | null;
  method: string | null;
  score: number | null;
  signatureId: string | null;
  trainerId: string | null;
  status: M7TrainingStatus;
  waiverReason: string | null;
}

function view(r: AssignmentRow) {
  return {
    id: r.id,
    userId: r.userId,
    sopId: r.sopId,
    sopVersionId: r.sopVersionId,
    assignedAt: isoOrNull(r.assignedAt) as string,
    dueAt: isoOrNull(r.dueAt) as string,
    completedAt: isoOrNull(r.completedAt),
    method: r.method,
    score: r.score,
    signatureId: r.signatureId,
    trainerId: r.trainerId,
    status: r.status,
  };
}

/** Fin de la journée précédant la date d'effet, heure de l'Est (formation **avant** l'effet). */
export function dueBefore(effectiveDate: IsoDate): Date {
  // Minuit HE du jour d'effet = 05:00Z (HNE) ou 04:00Z (HAE) ; prudent : 04:00Z (plus tôt).
  return new Date(`${effectiveDate}T04:00:00Z`);
}

/** Service de la formation. */
export class TrainingService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    sops: SopsService,
  ) {
    sops.onEffective((tctx, sop, versionId, effectiveDate) =>
      this.assignForVersion(tctx, sop, versionId, effectiveDate).then(() => undefined),
    );
  }

  async getMatrix(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm7.training_matrix.manage');
    const rows = await this.store.list<RequirementRow>('m7TrainingRequirement');
    return {
      requirements: rows
        .filter((r) => r.mandatory || r.blocksFunction)
        .map((r) => ({
          sopId: r.sopId as UUID,
          role: r.role,
          mandatory: r.mandatory,
          ...(r.blocksFunction ? { blocksFunction: r.blocksFunction } : {}),
        }))
        .sort((a, b) => `${a.sopId}${a.role}`.localeCompare(`${b.sopId}${b.role}`)),
    };
  }

  /** `PUT /training/matrix` : remplace la matrice (lignes ajoutées, modifiées, retirées ; audité). */
  async putMatrix(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7TrainingMatrixSchema, raw);
    for (const r of body.requirements) {
      if (!(await this.store.get('m7Sop', r.sopId))) m7Fail('not_found', { entity: 'sop' });
    }
    return write(this.p, ctx, 'm7.training_matrix.manage', async (tctx) => {
      const cur = await this.store.list<RequirementRow>('m7TrainingRequirement');
      const key = (x: { sopId: string; role: string }) => `${x.sopId}|${x.role}`;
      const wanted = new Map(body.requirements.map((r) => [key(r), r]));
      for (const row of cur) {
        const w = wanted.get(key(row));
        if (!w) {
          // Aucune suppression physique : la ligne retirée est désactivée (sans effet).
          if (row.mandatory || row.blocksFunction) {
            await this.store.update(tctx, 'm7TrainingRequirement', row.id, {
              mandatory: false,
              blocksFunction: null,
            });
          }
        } else if (
          w.mandatory !== row.mandatory ||
          (w.blocksFunction ?? null) !== row.blocksFunction
        ) {
          await this.store.update(tctx, 'm7TrainingRequirement', row.id, {
            mandatory: w.mandatory,
            blocksFunction: w.blocksFunction ?? null,
          });
        }
        wanted.delete(key(row));
      }
      for (const w of wanted.values()) {
        await this.store.insert(tctx, 'm7TrainingRequirement', {
          id: newId(this.p.clock),
          sopId: w.sopId,
          role: w.role,
          mandatory: w.mandatory,
          blocksFunction: w.blocksFunction ?? null,
        });
      }
      const sopIds = [...new Set(body.requirements.map((r) => r.sopId))] as UUID[];
      await audit(this.p, tctx, {
        action: 'config_change',
        entity: m7Ref('training_matrix', newId(this.p.clock)),
        before: { rows: cur.length },
        after: { rows: body.requirements.length, sopIds },
        reason: 'mise à jour de la matrice de formation',
      });
      await publish(this.p, tctx, trainingMatrixUpdated, {
        sopIds,
        occurredAt: iso(this.p.clock.now()) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return this.getMatrix(ctx);
    });
  }

  /** Attributions d'une version mise en vigueur (une par utilisateur d'un rôle exigé). */
  async assignForVersion(
    tctx: TxRequestContext,
    sop: SopView,
    versionId: UUID,
    effectiveDate: IsoDate,
  ): Promise<string[]> {
    const reqs = (
      await this.store.list<RequirementRow>('m7TrainingRequirement', { sopId: sop.id })
    ).filter((r) => r.mandatory);
    const users = new Set<UUID>();
    for (const r of reqs)
      for (const u of await this.p.directory.usersWithRole(r.role)) users.add(u);
    const existing = await this.store.list<AssignmentRow>('m7TrainingAssignment', {
      sopVersionId: versionId,
    });
    const done = new Set(existing.map((a) => a.userId));
    const now = this.p.clock.now();
    const dueAt = dueBefore(effectiveDate);
    const out: string[] = [];
    for (const userId of [...users].sort()) {
      if (done.has(userId)) continue;
      const row = await this.store.insert<AssignmentRow>(tctx, 'm7TrainingAssignment', {
        id: newId(this.p.clock),
        userId,
        sopId: sop.id,
        sopVersionId: versionId,
        assignedAt: now,
        dueAt,
        completedAt: null,
        method: null,
        score: null,
        signatureId: null,
        trainerId: null,
        status: 'assigned',
        waiverReason: null,
      });
      const ref = m7Ref('training_assignment', row.id);
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref,
        after: { userId, sopId: sop.id, sopVersionId: versionId, dueAt: iso(dueAt) },
      });
      await this.p.deadlines.schedule(tctx, {
        rule: 'M7_TRAINING_BEFORE_EFFECTIVE',
        entity: ref,
        day0: torontoIsoDate(now),
        day0At: iso(now) as IsoInstant,
        dueAt: iso(dueAt) as IsoInstant,
        owner: { userId },
        day0Evidence: { note: `PNF ${sop.code} en vigueur le ${effectiveDate}` },
      });
      await publish(this.p, tctx, trainingAssignmentCreated, { userId, sopVersionId: versionId });
      out.push(row.id);
    }
    return out;
  }

  /** `GET /training/me`. */
  async mine(ctx: RequestContext) {
    await this.p.authz.assert(ctx, 'm7.training.attest');
    const rows = await this.store.list<AssignmentRow>('m7TrainingAssignment', {
      userId: ctx.actor.id,
    });
    return {
      items: rows.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime()).map(view),
      nextCursor: null,
    };
  }

  /** `POST /training/assignments/:id/complete` : attestation (signature `acknowledged`). */
  async complete(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7TrainingCompleteBodySchema, raw);
    const cur = await this.store.get<AssignmentRow>('m7TrainingAssignment', id);
    if (!cur) m7Fail('not_found', { entity: 'training_assignment' });
    if (cur.userId !== ctx.actor.id) m7Fail('forbidden');
    if (cur.status === 'completed' || cur.status === 'waived') {
      m7Fail('invalid_transition', { from: cur.status, to: 'completed' });
    }
    if (body.method === 'quiz' && (body.score ?? 0) < M7_QUIZ_PASS_SCORE) {
      m7Fail('invalid_input', { field: 'score', min: M7_QUIZ_PASS_SCORE });
    }
    return write(this.p, ctx, 'm7.training.attest', async (tctx) => {
      const sig = await signWith(this.p, tctx, body.esign, ['acknowledged', 'reviewed']);
      const now = this.p.clock.now();
      const next = await this.store.update<AssignmentRow>(tctx, 'm7TrainingAssignment', id, {
        completedAt: now,
        method: body.method,
        score: body.score ?? null,
        signatureId: sig.id,
        status: 'completed',
      });
      const ref = m7Ref('training_assignment', id);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: ref,
        before: { status: cur.status },
        after: { status: 'completed', method: body.method, signatureId: sig.id },
      });
      await meetRule(this.p, tctx, ref, 'M7_TRAINING_BEFORE_EFFECTIVE', {
        kind: 'document_signed',
        ref: sig.id,
      });
      await publish(this.p, tctx, trainingAssignmentCompleted, {
        userId: cur.userId as UUID,
        sopVersionId: cur.sopVersionId as UUID,
      });
      return view(next);
    });
  }

  /** Marque `overdue` les attributions échues (tâche quotidienne du travailleur). */
  async markOverdue(ctx: RequestContext): Promise<string[]> {
    const now = this.p.clock.now().getTime();
    const late = (
      await this.store.list<AssignmentRow>('m7TrainingAssignment', {
        status: 'assigned',
      })
    ).filter((a) => a.dueAt.getTime() < now);
    if (late.length === 0) return [];
    await write(this.p, ctx, null, async (tctx) => {
      for (const a of late) {
        await this.store.update(tctx, 'm7TrainingAssignment', a.id, { status: 'overdue' });
        await audit(this.p, tctx, {
          action: 'status_change',
          entity: m7Ref('training_assignment', a.id),
          before: { status: 'assigned' },
          after: { status: 'overdue' },
          reason: 'formation non faite avant la date d’effet',
        });
        await publish(this.p, tctx, trainingAssignmentOverdue, {
          userId: a.userId as UUID,
          sopVersionId: a.sopVersionId as UUID,
        });
      }
    });
    return late.map((a) => a.id);
  }

  /**
   * PNF en vigueur dont la formation manque pour exercer `permission` (blocage optionnel) :
   * liste vide si le flag est inactif ou si aucune ligne de la matrice ne bloque la fonction.
   */
  async missingTraining(
    ctx: RequestContext,
    userId: string,
    roles: readonly string[],
    permission: string,
  ): Promise<string[]> {
    if (!(await this.p.settings.flag('m7.training.block_function'))) return [];
    const reqs = (await this.store.list<RequirementRow>('m7TrainingRequirement')).filter(
      (r) => r.blocksFunction === permission && roles.includes(r.role),
    );
    const today = this.p.clock.now().getTime();
    const missing: string[] = [];
    for (const r of reqs) {
      const sop = await this.store.get<{
        code: string;
        currentVersionId: string | null;
        effectiveDate: Date | null;
        status: string;
      }>('m7Sop', r.sopId);
      if (!sop || sop.status !== 'effective' || !sop.currentVersionId || !sop.effectiveDate)
        continue;
      if (sop.effectiveDate.getTime() > today) continue;
      const a = await this.store.list<AssignmentRow>('m7TrainingAssignment', {
        userId,
        sopVersionId: sop.currentVersionId,
      });
      if (!a.some((x) => x.status === 'completed' || x.status === 'waived')) missing.push(sop.code);
    }
    return missing.sort();
  }

  /** Refuse l'action si une formation bloquante manque (`m7.errors.training_required`). */
  async assertTrained(ctx: RequestContext, permission: string): Promise<void> {
    const missing = await this.missingTraining(ctx, ctx.actor.id, ctx.actor.roles, permission);
    if (missing.length > 0) m7Fail('training_required', { sops: missing, permission });
  }
}

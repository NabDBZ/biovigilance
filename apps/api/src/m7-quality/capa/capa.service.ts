/**
 * CAPA (M7-15, spec §3.3 et §6 ; REQ-M7-018, REQ-M7-027, REQ-M7-030, REQ-M7-032).
 *
 * `planned` → `in_progress` (plan approuvé, signature `approved` : `M7_CAPA_PLAN` respectée) →
 * `implemented` (ouvre `M7_CAPA_EFFECTIVENESS`, 90 j) → `effectiveness_check` → `closed`
 * (efficace, AQ, signature ; `quality.capa.closed`) | `reopened` (inefficace) → `in_progress`.
 * `M7_CAPA_PLAN` : 30 j ; 5 j si l'observation est de risque 1 GVP (plafond `notAfter`, variante
 * `M7_RULE_VARIANTS`). Une CAPA issue d'une déviation exige que celle-ci soit `capa_required`.
 *
 * @packageDocumentation
 */
import type { IsoInstant, RequestContext, SignatureChallenge, UUID } from '@biovigil/contracts';
import {
  M7_CAPA_PLAN_DAYS,
  m7CapaCreateBodySchema,
  m7CapaPatchBodySchema,
  m7CapaSignChallengeBodySchema,
  qualityCapaClosed,
  qualityCapaDueSoon,
  type M7CapaSourceType,
  type M7CapaStatus,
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
import {
  addDays,
  assertNoPii,
  assertTransition,
  isoOrNull,
  meetRule,
  nextNumber,
  scheduleRule,
  signChallengeFor,
  signWith,
  type M7SignTarget,
  type StateMachine,
} from '../common/records.js';
import type { M7Store } from '../store/store.js';

/** Ligne `m7_capa`. */
export interface CapaRow extends Record<string, unknown> {
  id: string;
  number: string;
  sourceType: M7CapaSourceType;
  sourceId: string;
  gvpRiskLevel: number | null;
  actionType: 'corrective' | 'preventive';
  description: string;
  ownerId: string;
  dueAt: Date;
  implementedAt: Date | null;
  effectivenessCriteria: string;
  effectivenessCheckedAt: Date | null;
  effective: boolean | null;
  status: M7CapaStatus;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Transitions du §3.3. */
export const CAPA_MACHINE: StateMachine<M7CapaStatus> = {
  planned: ['in_progress'],
  in_progress: ['implemented'],
  implemented: ['effectiveness_check'],
  effectiveness_check: ['closed', 'reopened'],
  closed: [],
  reopened: ['in_progress'],
};

function view(r: CapaRow) {
  return {
    id: r.id,
    number: r.number,
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    gvpRiskLevel: r.gvpRiskLevel,
    actionType: r.actionType,
    description: r.description,
    ownerId: r.ownerId,
    dueAt: isoOrNull(r.dueAt) as string,
    implementedAt: isoOrNull(r.implementedAt),
    effectivenessCriteria: r.effectivenessCriteria,
    effectivenessCheckedAt: isoOrNull(r.effectivenessCheckedAt),
    effective: r.effective,
    status: r.status,
    createdAt: isoOrNull(r.createdAt),
    updatedAt: isoOrNull(r.updatedAt),
  };
}

/** Vue d'une CAPA. */
export type CapaView = ReturnType<typeof view>;

/**
 * Instantané signé d'une CAPA (REQ-M7-019) : plan (action, responsable, échéance, critères
 * d'efficacité), état de départ et décision (`in_progress` : approbation du plan ; `closed` :
 * efficacité vérifiée). Calculé côté serveur au défi puis à la transition.
 */
export function capaSignTarget(r: CapaRow, decision: 'in_progress' | 'closed'): M7SignTarget {
  return {
    entity: m7Ref('capa', r.id),
    snapshot: {
      number: r.number,
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      gvpRiskLevel: r.gvpRiskLevel,
      actionType: r.actionType,
      description: r.description,
      ownerId: r.ownerId,
      dueAt: isoOrNull(r.dueAt),
      effectivenessCriteria: r.effectivenessCriteria,
      implementedAt: isoOrNull(r.implementedAt),
      from: r.status,
      decision,
      effective: decision === 'closed' ? true : null,
    },
  };
}

/** Service des CAPA. */
export class CapaService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  private async require(id: string): Promise<CapaRow> {
    const r = await this.store.get<CapaRow>('m7Capa', id);
    if (!r) m7Fail('not_found', { entity: 'capa' });
    return r;
  }

  async list(ctx: RequestContext, filter: { status?: string; sourceId?: string } = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<CapaRow>('m7Capa');
    return {
      items: rows
        .filter(
          (r) =>
            (!filter.status || r.status === filter.status) &&
            (!filter.sourceId || r.sourceId === filter.sourceId),
        )
        .sort((a, b) => a.number.localeCompare(b.number))
        .map(view),
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    return view(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7CapaCreateBodySchema, raw);
    assertNoPii('description', body.description);
    if (body.sourceType === 'deviation') {
      const dev = await this.store.get<{ status: string }>('m7Deviation', body.sourceId);
      if (!dev) m7Fail('not_found', { entity: 'deviation' });
      if (dev.status !== 'capa_required') {
        m7Fail('invalid_transition', { deviation: dev.status, expected: 'capa_required' });
      }
    }
    return write(this.p, ctx, 'm7.capa.manage', async (tctx) => {
      const now = this.p.clock.now();
      const row = await this.store.insert<CapaRow>(tctx, 'm7Capa', {
        id: newId(this.p.clock),
        number: await nextNumber(this.store, 'm7Capa', 'CAPA', now),
        sourceType: body.sourceType,
        sourceId: body.sourceId,
        gvpRiskLevel: body.gvpRiskLevel ?? null,
        actionType: body.actionType,
        description: body.description,
        ownerId: body.ownerId,
        dueAt: new Date(body.dueAt),
        implementedAt: null,
        effectivenessCriteria: body.effectivenessCriteria,
        effectivenessCheckedAt: null,
        effective: null,
        status: 'planned',
      });
      const ref = m7Ref('capa', row.id);
      await audit(this.p, tctx, {
        action: 'create',
        entity: ref,
        after: { number: row.number, sourceType: row.sourceType, status: row.status },
      });
      // Jour 0 : ouverture de la CAPA (registre 04 §2) ; preuve du jour 0 exigée par le moteur
      // (`errors.deadlines.day0_evidence_required`), comme pour toute autre règle de M7. Variante
      // « risque 1 GVP » : plafond de `M7_RULE_VARIANTS` (M7_CAPA_PLAN_DAYS), jamais codé en dur.
      const risk1 = body.gvpRiskLevel === 1;
      await scheduleRule(this.p, tctx, 'M7_CAPA_PLAN', ref, now, {
        ...(risk1 ? { notAfter: addDays(now, M7_CAPA_PLAN_DAYS.gvpRisk1) } : {}),
        owner: { userId: body.ownerId as UUID },
        note: `jour 0 : ouverture de la CAPA ${row.number} (source ${row.sourceType}${
          risk1 ? ', risque 1 GVP' : ''
        })`,
      });
      return view(row);
    });
  }

  /**
   * `POST /capas/:id/sign-challenge` : défi de la signature `approved` de l'approbation du plan
   * (`in_progress` depuis `planned`) ou de la clôture (`closed`, efficacité vérifiée) ; convention
   * DC-M0-ESIGN, instantané calculé côté serveur.
   */
  async signChallenge(ctx: RequestContext, id: string, raw: unknown): Promise<SignatureChallenge> {
    const body = parseM7Input(m7CapaSignChallengeBodySchema, raw ?? {});
    const cur = await this.require(id);
    assertTransition(CAPA_MACHINE, cur.status, body.decision);
    if (body.decision === 'in_progress' && cur.status !== 'planned') {
      m7Fail('invalid_transition', { from: cur.status, to: body.decision });
    }
    await this.p.authz.assert(
      ctx,
      body.decision === 'closed' ? 'm7.quality.close' : 'm7.capa.manage',
    );
    return signChallengeFor(this.p, ctx, capaSignTarget(cur, body.decision), 'approved');
  }

  /** `PATCH /capas/:id` : transitions (§3.3). */
  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7CapaPatchBodySchema, raw);
    const cur = await this.require(id);
    const to = body.status ?? cur.status;
    if (to === cur.status) m7Fail('invalid_transition', { from: cur.status, to });
    assertTransition(CAPA_MACHINE, cur.status, to);
    if (to === 'closed' && body.effective !== true) m7Fail('effectiveness_not_verified');
    if (to === 'reopened' && body.effective !== false) m7Fail('effectiveness_not_verified');
    const permission = to === 'closed' ? 'm7.quality.close' : 'm7.capa.manage';
    return write(this.p, ctx, permission, async (tctx) => {
      const now = this.p.clock.now();
      const ref = m7Ref('capa', id);
      let signatureId: string | undefined;
      if ((to === 'in_progress' && cur.status === 'planned') || to === 'closed') {
        const target = capaSignTarget(cur, to === 'closed' ? 'closed' : 'in_progress');
        signatureId = (await signWith(this.p, tctx, body.esign, 'approved', target)).id;
      }
      const patch: Partial<CapaRow> = { status: to };
      if (to === 'implemented') {
        patch.implementedAt = body.implementedAt ? new Date(body.implementedAt) : now;
      }
      if (to === 'closed' || to === 'reopened') {
        patch.effective = body.effective ?? null;
        patch.effectivenessCheckedAt = body.effectivenessCheckedAt
          ? new Date(body.effectivenessCheckedAt)
          : now;
      }
      if (to === 'in_progress' && cur.status === 'reopened') {
        patch.implementedAt = null;
        patch.effective = null;
        patch.effectivenessCheckedAt = null;
      }
      const next = await this.store.update<CapaRow>(tctx, 'm7Capa', id, patch);
      await audit(this.p, tctx, {
        action: signatureId ? 'sign' : 'status_change',
        entity: ref,
        before: { status: cur.status },
        after: { status: to, ...(signatureId ? { signatureId } : {}) },
        reason: body.reason ?? `transition ${cur.status} → ${to}`,
      });
      if (to === 'in_progress' && cur.status === 'planned' && signatureId) {
        await meetRule(this.p, tctx, ref, 'M7_CAPA_PLAN', {
          kind: 'document_signed',
          ref: signatureId,
        });
      }
      if (to === 'implemented') {
        await scheduleRule(this.p, tctx, 'M7_CAPA_EFFECTIVENESS', ref, next.implementedAt as Date, {
          owner: { role: 'qa' },
        });
      }
      if (to === 'closed' && signatureId) {
        await meetRule(this.p, tctx, ref, 'M7_CAPA_EFFECTIVENESS', {
          kind: 'document_signed',
          ref: signatureId,
        });
        await publish(this.p, tctx, qualityCapaClosed, {
          capaId: id as UUID,
          occurredAt: iso(now) as IsoInstant,
          actorId: ctx.actor.id,
        });
      }
      return view(next);
    });
  }

  /**
   * Annonce les CAPA ouvertes dont l'échéance tombe dans `withinDays` jours
   * (`quality.capa.due_soon`) ; appelé par la tâche quotidienne du travailleur.
   */
  async announceDueSoon(ctx: RequestContext, withinDays = 7): Promise<string[]> {
    const now = this.p.clock.now();
    const limit = addDays(now, withinDays).getTime();
    const due = (await this.store.list<CapaRow>('m7Capa')).filter(
      (c) => c.status !== 'closed' && new Date(c.dueAt).getTime() <= limit,
    );
    if (due.length === 0) return [];
    await write(this.p, ctx, null, async (tctx) => {
      for (const c of due) {
        await publish(this.p, tctx, qualityCapaDueSoon, {
          capaId: c.id as UUID,
          occurredAt: iso(now) as IsoInstant,
        });
      }
    });
    return due.map((c) => c.id);
  }
}

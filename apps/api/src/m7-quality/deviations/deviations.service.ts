/**
 * Déviations (M7-14, spec §3.3 ; REQ-M7-018, REQ-M7-027).
 *
 * `opened` → `under_investigation` (cause fondamentale, défaut systémique) → `capa_required` |
 * `closed_no_capa` (justifié, AQ) ; `capa_required` → `closed` quand toutes les CAPA liées sont
 * closes. La conclusion de l'enquête est signée (`approved`) et marque `met` l'échéance
 * `M7_DEVIATION_INVESTIGATION` (30 j depuis `detectedAt`, interne). Une déviation planifiée est
 * approuvée par l'AQ **avant** d'être appliquée (`m7.errors.planned_deviation_not_approved`).
 * Les incidents système (rupture de la chaîne d'audit, délai manqué) ouvrent une déviation par
 * {@link DeviationsService.openFromSystem}.
 *
 * @packageDocumentation
 */
import type {
  RequestContext,
  SignatureChallenge,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  m7DeviationActionBodySchema,
  m7DeviationCreateBodySchema,
  m7DeviationPatchBodySchema,
  m7DeviationSignChallengeBodySchema,
  qualityDeviationOpened,
  type M7DeviationSignDecision,
  type M7DeviationSource,
  type M7DeviationStatus,
} from '@biovigil/contracts/m7';
import {
  audit,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  publish,
  write,
  type M7Platform,
} from '../common/platform.js';
import {
  assertNoPii,
  assertTransition,
  hasRole,
  isoOrNull,
  meetRule,
  nextNumber,
  requireReason,
  scheduleRule,
  signChallengeFor,
  signWith,
  type M7SignTarget,
  type StateMachine,
} from '../common/records.js';
import type { M7Store } from '../store/store.js';

/** Ligne `m7_deviation`. */
export interface DeviationRow extends Record<string, unknown> {
  id: string;
  number: string;
  planned: boolean;
  source: M7DeviationSource;
  description: string;
  entityRef: string | null;
  detectedAt: Date;
  rootCause: string | null;
  systemic: boolean | null;
  impactAssessment: string | null;
  status: M7DeviationStatus;
  approvedBeforeAt: Date | null;
  appliedAt: Date | null;
  ownerId: string;
  closedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Transitions du §3.3. */
export const DEVIATION_MACHINE: StateMachine<M7DeviationStatus> = {
  opened: ['under_investigation'],
  under_investigation: ['capa_required', 'closed_no_capa'],
  capa_required: ['closed'],
  closed_no_capa: [],
  closed: [],
};

function view(r: DeviationRow) {
  return {
    id: r.id,
    number: r.number,
    planned: r.planned,
    source: r.source,
    description: r.description,
    entityRef: r.entityRef,
    detectedAt: isoOrNull(r.detectedAt) as string,
    rootCause: r.rootCause,
    systemic: r.systemic,
    impactAssessment: r.impactAssessment,
    status: r.status,
    approvedBeforeAt: isoOrNull(r.approvedBeforeAt),
    appliedAt: isoOrNull(r.appliedAt),
    ownerId: r.ownerId,
    closedAt: isoOrNull(r.closedAt),
    createdAt: isoOrNull(r.createdAt),
    updatedAt: isoOrNull(r.updatedAt),
  };
}

/** Vue d'une déviation. */
export type DeviationView = ReturnType<typeof view>;

/**
 * Instantané signé d'une décision sur une déviation (REQ-M7-018, REQ-M7-019, REQ-M7-027) :
 * l'enquête telle qu'elle sera enregistrée (cause fondamentale, caractère systémique, impact),
 * l'état de départ, la décision et, pour `closed_no_capa`, la justification. Calculé côté serveur
 * au défi puis à la décision : toute différence refuse la signature.
 */
export function deviationSignTarget(
  r: DeviationRow,
  decision: M7DeviationSignDecision,
  justification?: string,
): M7SignTarget {
  return {
    entity: m7Ref('deviation', r.id),
    snapshot: {
      number: r.number,
      planned: r.planned,
      source: r.source,
      description: r.description,
      entityRef: r.entityRef,
      detectedAt: isoOrNull(r.detectedAt),
      rootCause: r.rootCause,
      systemic: r.systemic,
      impactAssessment: r.impactAssessment,
      from: r.status,
      decision,
      justification: decision === 'closed_no_capa' ? (justification?.trim() ?? null) : null,
    },
  };
}

/** Service des déviations. */
export class DeviationsService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  async require(id: string): Promise<DeviationRow> {
    const r = await this.store.get<DeviationRow>('m7Deviation', id);
    if (!r) m7Fail('not_found', { entity: 'deviation' });
    return r;
  }

  async list(ctx: RequestContext, filter: { status?: string; source?: string } = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<DeviationRow>('m7Deviation');
    return {
      items: rows
        .filter(
          (r) =>
            (!filter.status || r.status === filter.status) &&
            (!filter.source || r.source === filter.source),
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
    const body = parseM7Input(m7DeviationCreateBodySchema, raw);
    assertNoPii('description', body.description);
    return write(this.p, ctx, 'm7.deviation.open', (tctx) =>
      this.insert(tctx, {
        planned: body.planned,
        source: body.source,
        description: body.description,
        entityRef: body.entityRef ?? null,
        detectedAt: new Date(body.detectedAt),
        ownerId: body.ownerId,
      }),
    );
  }

  /**
   * Ouverture par le système (incident critique, délai manqué) dans la transaction appelante :
   * aucune permission humaine, acteur du contexte (compte de service).
   */
  openFromSystem(
    tctx: TxRequestContext,
    input: { source: M7DeviationSource; description: string; entityRef?: string; ownerId: string },
  ): Promise<DeviationView> {
    return this.insert(tctx, {
      planned: false,
      source: input.source,
      description: input.description,
      entityRef: input.entityRef ?? null,
      detectedAt: this.p.clock.now(),
      ownerId: input.ownerId,
    });
  }

  private async insert(
    tctx: TxRequestContext,
    input: Pick<
      DeviationRow,
      'planned' | 'source' | 'description' | 'entityRef' | 'detectedAt' | 'ownerId'
    >,
  ): Promise<DeviationView> {
    const now = this.p.clock.now();
    const row = await this.store.insert<DeviationRow>(tctx, 'm7Deviation', {
      id: newId(this.p.clock),
      number: await nextNumber(this.store, 'm7Deviation', 'DEV', now),
      ...input,
      rootCause: null,
      systemic: null,
      impactAssessment: null,
      status: 'opened',
      approvedBeforeAt: null,
      appliedAt: null,
      closedAt: null,
    });
    const ref = m7Ref('deviation', row.id);
    await audit(this.p, tctx, {
      action: 'create',
      entity: ref,
      after: { number: row.number, planned: row.planned, source: row.source, status: row.status },
    });
    await scheduleRule(this.p, tctx, 'M7_DEVIATION_INVESTIGATION', ref, input.detectedAt, {
      owner: { userId: input.ownerId as UUID },
    });
    await publish(this.p, tctx, qualityDeviationOpened, {
      deviationId: row.id as UUID,
      source: row.source,
    });
    return view(row);
  }

  /**
   * Contrôles d'une modification ou d'une décision (§3.3) : transition permise, déviation
   * planifiée approuvée, enquête complète, justification, CAPA liées closes.
   */
  private async prepare(
    cur: DeviationRow,
    body: {
      rootCause?: string | undefined;
      systemic?: boolean | undefined;
      impactAssessment?: string | undefined;
      status?: DeviationRow['status'] | undefined;
      reason?: string | undefined;
    },
  ) {
    assertNoPii('rootCause', body.rootCause);
    assertNoPii('impactAssessment', body.impactAssessment);
    const to = body.status ?? cur.status;
    if (to !== cur.status) assertTransition(DEVIATION_MACHINE, cur.status, to);
    if (cur.planned && !cur.approvedBeforeAt && to !== cur.status) {
      m7Fail('planned_deviation_not_approved');
    }
    const patch: Partial<DeviationRow> = {
      ...(body.rootCause !== undefined ? { rootCause: body.rootCause } : {}),
      ...(body.systemic !== undefined ? { systemic: body.systemic } : {}),
      ...(body.impactAssessment !== undefined ? { impactAssessment: body.impactAssessment } : {}),
    };
    const merged: DeviationRow = { ...cur, ...patch };
    if (to === 'capa_required' || to === 'closed_no_capa') {
      if (!merged.rootCause?.trim() || merged.systemic === null) m7Fail('root_cause_required');
    }
    if (to === 'closed_no_capa') requireReason(body.reason);
    if (to === 'closed') {
      const capas = await this.store.list<{ status: string; sourceType: string; sourceId: string }>(
        'm7Capa',
        { sourceType: 'deviation', sourceId: cur.id },
      );
      if (capas.length === 0 || capas.some((c) => c.status !== 'closed')) m7Fail('capa_open');
    }
    return { to, patch, merged };
  }

  /**
   * `POST /deviations/:id/sign-challenge` : défi de la signature `approved` d'une décision
   * (conclusion de l'enquête, clôture, approbation préalable d'une déviation planifiée ;
   * convention DC-M0-ESIGN). L'instantané est calculé côté serveur à partir de l'enregistrement
   * et de l'enquête proposée, avec les mêmes contrôles que la décision elle-même.
   */
  async signChallenge(ctx: RequestContext, id: string, raw: unknown): Promise<SignatureChallenge> {
    const body = parseM7Input(m7DeviationSignChallengeBodySchema, raw ?? {});
    const cur = await this.require(id);
    if (body.decision === 'approve_planned') {
      this.assertCanApprovePlanned(ctx, cur);
      return signChallengeFor(this.p, ctx, deviationSignTarget(cur, 'approve_planned'), 'approved');
    }
    const closing = body.decision !== 'capa_required';
    await this.p.authz.assert(ctx, closing ? 'm7.quality.close' : 'm7.deviation.investigate');
    const { merged } = await this.prepare(cur, { ...body, status: body.decision });
    return signChallengeFor(
      this.p,
      ctx,
      deviationSignTarget(merged, body.decision, body.reason),
      'approved',
    );
  }

  /** Contrôles de l'approbation préalable d'une déviation planifiée (AQ, REQ-M7-027). */
  private assertCanApprovePlanned(ctx: RequestContext, cur: DeviationRow): void {
    if (!cur.planned) m7Fail('invalid_transition', { planned: false });
    if (cur.approvedBeforeAt) m7Fail('invalid_transition', { approved: true });
    if (!hasRole(ctx, 'qa')) m7Fail('forbidden', { role: 'qa' });
  }

  /** `PATCH /deviations/:id` : enquête et transitions (§3.3). */
  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7DeviationPatchBodySchema, raw);
    const cur = await this.require(id);
    const { to, patch, merged } = await this.prepare(cur, body);
    const closing = to === 'closed' || to === 'closed_no_capa';
    const permission = closing ? 'm7.quality.close' : 'm7.deviation.investigate';
    return write(this.p, ctx, permission, async (tctx) => {
      const ref = m7Ref('deviation', id);
      let signatureId: string | undefined;
      if (to === 'capa_required' || to === 'closed_no_capa' || to === 'closed') {
        const target = deviationSignTarget(merged, to, body.reason);
        signatureId = (await signWith(this.p, tctx, body.esign, 'approved', target)).id;
      }
      const next = await this.store.update<DeviationRow>(tctx, 'm7Deviation', id, {
        ...patch,
        status: to,
        ...(closing ? { closedAt: this.p.clock.now() } : {}),
      });
      await audit(this.p, tctx, {
        action: to !== cur.status ? 'status_change' : 'update',
        entity: ref,
        before: { status: cur.status, rootCause: cur.rootCause, systemic: cur.systemic },
        after: {
          status: to,
          rootCause: next.rootCause,
          systemic: next.systemic,
          ...(signatureId ? { signatureId } : {}),
        },
        reason: body.reason ?? (to !== cur.status ? `transition ${cur.status} → ${to}` : 'enquête'),
      });
      if (signatureId && (to === 'capa_required' || to === 'closed_no_capa')) {
        await meetRule(this.p, tctx, ref, 'M7_DEVIATION_INVESTIGATION', {
          kind: 'document_signed',
          ref: signatureId,
        });
      }
      return view(next);
    });
  }

  /** `POST /deviations/:id/(approve|apply)` : déviation planifiée (REQ-M7-027). */
  async act(ctx: RequestContext, id: string, action: 'approve' | 'apply', raw: unknown) {
    const body = parseM7Input(m7DeviationActionBodySchema, raw ?? {});
    const cur = await this.require(id);
    if (!cur.planned) m7Fail('invalid_transition', { planned: false });
    if (action === 'apply') {
      if (!cur.approvedBeforeAt) m7Fail('planned_deviation_not_approved');
      if (cur.appliedAt) m7Fail('invalid_transition', { applied: true });
      return write(this.p, ctx, 'm7.deviation.open', async (tctx) => {
        const next = await this.store.update<DeviationRow>(tctx, 'm7Deviation', id, {
          appliedAt: this.p.clock.now(),
        });
        await audit(this.p, tctx, {
          action: 'update',
          entity: m7Ref('deviation', id),
          before: { appliedAt: null },
          after: { appliedAt: isoOrNull(next.appliedAt) },
          reason: body.reason ?? 'application de la déviation planifiée approuvée',
        });
        return view(next);
      });
    }
    this.assertCanApprovePlanned(ctx, cur);
    return write(this.p, ctx, 'm7.quality.close', async (tctx) => {
      const target = deviationSignTarget(cur, 'approve_planned');
      const sig = await signWith(this.p, tctx, body.esign, 'approved', target);
      const next = await this.store.update<DeviationRow>(tctx, 'm7Deviation', id, {
        approvedBeforeAt: this.p.clock.now(),
      });
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m7Ref('deviation', id),
        after: { approvedBeforeAt: isoOrNull(next.approvedBeforeAt), signatureId: sig.id },
      });
      return view(next);
    });
  }
}

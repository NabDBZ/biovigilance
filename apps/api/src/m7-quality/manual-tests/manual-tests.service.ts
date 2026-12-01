/**
 * Exécution des tests OQ/PQ manuels (M7-12 ; REQ-M7-005, REQ-M7-008, REQ-M7-009, REQ-M7-011,
 * REQ-M7-042).
 *
 * - Exécution d'un script manuel (cas de type `oq` ou `pq` de la matrice) avec ses preuves ;
 *   `admin_system` (◐) n'exécute que l'OQ ; une exécution en échec ou bloquée ouvre une déviation
 *   de source `validation` (écart constaté pendant la validation, Annexe 11 §4.2).
 * - L'exécution est immuable ; seule sa revue est consignée (`PATCH`, sans autre champ), par une
 *   personne autre que l'exécutant (« l'exécutant d'un test ne l'approuve pas », §4).
 * - Les exécutions alimentent la matrice et la qualification des connecteurs (M7-10).
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import type { RequestContext } from '@biovigil/contracts';
import { m7ManualExecutionBodySchema } from '@biovigil/contracts/m7';
import type { DeviationsService } from '../deviations/deviations.service.js';
import {
  audit,
  iso,
  m7Fail,
  m7Ref,
  newId,
  parseM7Input,
  write,
  type M7Platform,
} from '../common/platform.js';
import { hasRole, isoOrNull } from '../common/records.js';
import type { M7Store } from '../store/store.js';

interface ExecRow extends Record<string, unknown> {
  id: string;
  testCaseId: string;
  releaseId: string;
  environment: string;
  result: string;
  executedAt: Date;
  executedById: string | null;
  ciRunUrl: string | null;
  commitSha: string;
  evidenceRefs: string[];
  reviewedById: string | null;
  deviationId: string | null;
}

const view = (r: ExecRow) => ({
  id: r.id,
  testCaseId: r.testCaseId,
  releaseId: r.releaseId,
  environment: r.environment,
  result: r.result,
  executedAt: iso(r.executedAt),
  executedById: r.executedById,
  ciRunUrl: r.ciRunUrl,
  commitSha: r.commitSha,
  evidenceRefs: [...r.evidenceRefs],
  reviewedById: r.reviewedById,
  deviationId: r.deviationId,
});

/** Service des tests manuels. */
export class ManualTestsService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    private readonly deviations: DeviationsService,
  ) {}

  async list(ctx: RequestContext, q: Record<string, string | undefined> = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<ExecRow>('m7TestExecution');
    const manual = new Set(
      (await this.store.list<{ id: string; type: string }>('m7TestCase'))
        .filter((c) => c.type === 'oq' || c.type === 'pq')
        .map((c) => c.id),
    );
    return {
      items: rows
        .filter((r) => manual.has(r.testCaseId) && (!q.releaseId || r.releaseId === q.releaseId))
        .map(view),
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const r = await this.store.get<ExecRow>('m7TestExecution', id);
    if (!r) m7Fail('not_found', { entity: 'test_execution' });
    return view(r);
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7ManualExecutionBodySchema, raw);
    const tc = await this.store.get<{ id: string; type: string; key: string }>(
      'm7TestCase',
      body.testCaseId,
    );
    if (!tc || (tc.type !== 'oq' && tc.type !== 'pq'))
      m7Fail('invalid_input', { field: 'testCaseId', expected: 'oq|pq' });
    const rel = await this.store.get<{ id: string; commitSha: string; status: string }>(
      'm7Release',
      body.releaseId,
    );
    if (!rel) m7Fail('not_found', { entity: 'release' });
    if (
      tc.type === 'pq' &&
      hasRole(ctx, 'admin_system') &&
      !hasRole(ctx, 'pv_head', 'pv_specialist', 'qp_rsd', 'regulatory_affairs', 'medical_reviewer')
    ) {
      m7Fail('forbidden', { cause: 'admin_system_oq_only' });
    }
    return write(this.p, ctx, 'm7.test.execute', async (tctx) => {
      const id = newId(this.p.clock);
      let deviationId: string | null = null;
      if (body.result === 'fail' || body.result === 'blocked') {
        deviationId = (
          await this.deviations.openFromSystem(tctx, {
            source: 'validation',
            description: `Écart de validation : ${tc.type.toUpperCase()} ${tc.key} en ${body.result} (${body.environment})`,
            entityRef: `test_execution:${id}`,
            ownerId: ctx.actor.id,
          })
        ).id;
      }
      const row = await this.store.insert<ExecRow>(tctx, 'm7TestExecution', {
        id,
        testCaseId: body.testCaseId,
        releaseId: body.releaseId,
        environment: body.environment,
        result: body.result,
        executedAt: this.p.clock.now(),
        executedById: ctx.actor.id,
        ciRunUrl: null,
        commitSha: rel.commitSha,
        evidenceRefs: body.evidenceFileIds.map((f) => `file:${f}`),
        reviewedById: null,
        deviationId,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('test_execution', id),
        after: {
          testCaseId: body.testCaseId,
          releaseId: body.releaseId,
          result: body.result,
          evidence: body.evidenceFileIds.length,
          deviationId,
        },
      });
      return view(row);
    });
  }

  /** Revue d'une exécution (aucun autre champ ne change ; réviseur ≠ exécutant). */
  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(partialNoDefaults(m7ManualExecutionBodySchema).strict(), raw ?? {});
    if (
      Object.keys(body).some(
        (k) => k !== 'evidenceFileIds' || (body.evidenceFileIds ?? []).length > 0,
      )
    ) {
      m7Fail('invalid_transition', { cause: 'execution_immutable' });
    }
    const cur = await this.store.get<ExecRow>('m7TestExecution', id);
    if (!cur) m7Fail('not_found', { entity: 'test_execution' });
    if (cur.reviewedById) m7Fail('invalid_transition', { cause: 'already_reviewed' });
    if (cur.executedById === ctx.actor.id) m7Fail('self_approval');
    if (!hasRole(ctx, 'qa', 'pv_head', 'admin_system', 'regulatory_affairs')) m7Fail('forbidden');
    return write(this.p, ctx, 'm7.validation.read', async (tctx) => {
      const next = await this.store.update<ExecRow>(tctx, 'm7TestExecution', id, {
        reviewedById: ctx.actor.id,
      });
      await audit(this.p, tctx, {
        action: 'verify_second_person',
        entity: m7Ref('test_execution', id),
        after: { reviewedById: ctx.actor.id, at: isoOrNull(this.p.clock.now()) },
      });
      return view(next);
    });
  }
}

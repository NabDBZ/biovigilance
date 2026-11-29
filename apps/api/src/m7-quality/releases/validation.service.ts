/**
 * Validation du système (lots M7-07 côté API et M7-10) : registre des REQ synchronisé depuis
 * les specs, cas de test, versions candidates, instantanés de la matrice, barrière de mise en
 * production et signature du VSR, qualification des connecteurs de M6.
 *
 * Barrières (M7 §6, §12) — `GET /releases/:id/gate` répond `allowed=false` si :
 * - `vsr_not_approved` : VSR non signé `approved` par l'AQ (`M7_RELEASE_GATE`) ;
 * - `efvp_not_approved` : un système de l'inventaire qui traite des renseignements personnels
 *   (ou un changement de la version avec `privacyImpact`) n'a pas d'EFVP approuvée et à jour
 *   (`M7_EFVP_BEFORE_GO_LIVE`) ; un inventaire vide vaut refus (valeur prudente) ;
 * - `uncovered_requirements` : aucun instantané de matrice, ou un REQ confirmé (M0 à M7) sans
 *   test — **sans dérogation** (les dérogations transitoires ne valent que pour la CI) ;
 * - `failing_tests` : une exécution en échec ou bloquée pour la version.
 *
 * Qualification d'un connecteur (`validation.connector.qualified`, consommé par M6) : jamais
 * automatique ; une personne de l'AQ signe (`approved`) après des exécutions OQ réussies,
 * dont aucune n'a été exécutée par elle-même (exécutant ≠ approbateur).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { RequestContext, SubmissionChannel, UUID } from '@biovigil/contracts';
import {
  m7ConnectorQualifyBodySchema,
  m7EsignBodySchema,
  m7ReleaseCreateBodySchema,
  m7RequirementListQuerySchema,
  m7RequirementsSyncBodySchema,
  m7TestsSyncBodySchema,
  validationConnectorQualified,
  validationReleaseApproved,
  validationReleaseCreated,
  validationRequirementChanged,
  validationTestsIngested,
  validationTraceabilityGenerated,
} from '@biovigil/contracts/m7';
import {
  buildMatrix,
  diffRequirements,
  parseSpecRequirements,
  reqCodesIn,
  toCsv,
  toJson,
  type CollectedTestCase,
  type ParsedRequirement,
  type TestResult,
  type TestType,
} from '@biovigil/tools-traceability';
import { z } from 'zod';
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
import type { M7Store } from '../store/store.js';

/** Modules couverts par la barrière de déploiement (M8 : spec non approuvée). */
export const M7_GATE_SCOPE = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'] as const;

/** Raison d'un refus de la barrière (contrats : `m7ReleaseGateSchema`). */
export type GateReason =
  | 'vsr_not_approved'
  | 'efvp_not_approved'
  | 'uncovered_requirements'
  | 'failing_tests';

/** Ligne `M7Requirement`. */
export interface RequirementRow extends Record<string, unknown> {
  code: string;
  module: string;
  text: string;
  basis: string;
  timing: string | null;
  sourceUrl: string;
  status: 'confirmed' | 'to_confirm' | 'withdrawn';
  specPath: string;
  specGitBlob: string;
  riskClass: string | null;
  firstSeenAt: Date;
  lastChangedAt: Date;
  withdrawnAt: Date | null;
}

/** Ligne `M7TestCase`. */
export interface TestCaseRow extends Record<string, unknown> {
  id: string;
  key: string;
  type: TestType;
  filePath: string;
  title: string;
  reqCodes: string[];
  manualScriptVersionId: string | null;
  active: boolean;
}

/** Ligne `M7TestExecution`. */
export interface TestExecutionRow extends Record<string, unknown> {
  id: string;
  testCaseId: string;
  releaseId: string;
  environment: string;
  result: TestResult;
  executedAt: Date;
  executedById: string | null;
  ciRunUrl: string | null;
  commitSha: string;
  evidenceRefs: string[];
  reviewedById: string | null;
  deviationId: string | null;
}

/** Ligne `M7Release`. */
export interface ReleaseRow extends Record<string, unknown> {
  id: string;
  version: string;
  commitSha: string;
  imageDigests: Record<string, string>;
  validationPlanVersionId: string | null;
  vsrVersionId: string | null;
  vsrSignatureId: string | null;
  vsrApprovedAt: Date | null;
  matrixSnapshotId: string | null;
  status: 'candidate' | 'validated' | 'released' | 'rejected' | 'rolled_back';
  deployedValidationAt: Date | null;
  releasedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Ligne `M7TraceabilitySnapshot`. */
export interface SnapshotRow extends Record<string, unknown> {
  id: string;
  releaseId: string;
  generatedAt: Date;
  jsonRef: string;
  csvRef: string;
  documentVersionId: string | null;
  sha256: string;
  stats: {
    reqTotal: number;
    covered: number;
    failing: number;
    uncovered: number;
    toConfirm: number;
  };
}

/**
 * Corps de `POST /releases/:id/vsr/sign` : la preuve `esign` du contrat, plus la version du
 * VSR signée (demande de contrat `2026-11-29-m7-vsr-version`, le contrat 0.3 ne la porte pas).
 */
export const m7VsrSignBodySchema = m7EsignBodySchema
  .extend({ vsrVersionId: z.string().uuid() })
  .strict();

function view(r: ReleaseRow) {
  return {
    id: r.id,
    version: r.version,
    commitSha: r.commitSha,
    imageDigests: r.imageDigests,
    validationPlanVersionId: r.validationPlanVersionId,
    vsrVersionId: r.vsrVersionId,
    matrixSnapshotId: r.matrixSnapshotId,
    status: r.status,
    deployedValidationAt: r.deployedValidationAt ? iso(r.deployedValidationAt) : null,
    releasedAt: r.releasedAt ? iso(r.releasedAt) : null,
    createdAt: iso(r.createdAt ?? new Date(0)),
    updatedAt: iso(r.updatedAt ?? new Date(0)),
  };
}

function snapshotView(s: SnapshotRow) {
  return {
    id: s.id,
    releaseId: s.releaseId,
    generatedAt: iso(s.generatedAt),
    jsonRef: s.jsonRef,
    csvRef: s.csvRef,
    documentVersionId: s.documentVersionId,
    sha256: s.sha256,
    stats: s.stats,
  };
}

/** Service de validation de M7. */
export class ValidationService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  // ───────────── Registre des REQ ─────────────

  /** `POST /requirements/sync` (compte CI). */
  async syncRequirements(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7RequirementsSyncBodySchema, raw);
    const parsed: ParsedRequirement[] = [];
    for (const f of body.specFiles) {
      const r = parseSpecRequirements(f.path, f.content, f.gitBlob);
      if (r.errors.length > 0) {
        m7Fail('spec_malformed', {
          errors: r.errors.slice(0, 20).map((e) => `${e.specPath}:${e.line} ${e.message}`),
        });
      }
      parsed.push(...r.requirements);
    }
    const specs = new Set(body.specFiles.map((f) => f.path));
    const existing = (await this.store.list<RequirementRow>('m7Requirement')).filter((r) =>
      specs.has(r.specPath),
    );
    const diff = diffRequirements(existing, parsed);
    if (diff.disappeared.length > 0) {
      m7Fail('requirement_disappeared', { codes: diff.disappeared });
    }
    const now = this.p.clock.now();
    const prev = new Map(existing.map((r) => [r.code, r]));
    return write(this.p, ctx, 'm7.ci.sync', async (tctx) => {
      for (const r of parsed) {
        const before = prev.get(r.code);
        const row: RequirementRow = {
          code: r.code,
          module: r.module,
          text: r.text,
          basis: r.basis,
          timing: r.timing,
          sourceUrl: r.sourceUrl,
          status: r.status,
          specPath: r.specPath,
          specGitBlob: r.specGitBlob,
          riskClass: before?.riskClass ?? null,
          firstSeenAt: before?.firstSeenAt ?? now,
          lastChangedAt: now,
          withdrawnAt: r.status === 'withdrawn' ? (before?.withdrawnAt ?? now) : null,
        };
        const change = diff.added.includes(r.code)
          ? 'added'
          : diff.withdrawn.includes(r.code)
            ? 'withdrawn'
            : diff.changed.includes(r.code)
              ? 'changed'
              : undefined;
        if (!before) await this.store.insert(tctx, 'm7Requirement', row);
        else if (change || before.specGitBlob !== r.specGitBlob) {
          await this.store.update(tctx, 'm7Requirement', r.code, {
            ...row,
            lastChangedAt: change ? now : before.lastChangedAt,
          });
        }
        if (change) {
          await publish(this.p, tctx, validationRequirementChanged, {
            code: r.code,
            change,
            specGitBlob: r.specGitBlob,
          });
        }
      }
      await audit(this.p, tctx, {
        action: 'import',
        entity: m7Ref('requirement_registry', '00000000-0000-7000-8000-000000000007'),
        metadata: {
          specs: [...specs].sort(),
          added: diff.added.length,
          changed: diff.changed.length,
          withdrawn: diff.withdrawn.length,
        },
      });
      return { added: diff.added, changed: diff.changed, withdrawn: diff.withdrawn };
    });
  }

  /** `GET /requirements` : registre et couverture. */
  async listRequirements(ctx: RequestContext, raw: unknown) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const q = parseM7Input(m7RequirementListQuerySchema, raw ?? {});
    const matrix = await this.matrix();
    const coverage = new Map(
      matrix.requirements.map((r) => [
        r.code,
        r.coverage === 'covered'
          ? 'covered'
          : r.coverage === 'failing'
            ? 'failing'
            : ('uncovered' as const),
      ]),
    );
    const rows = (await this.store.list<RequirementRow>('m7Requirement'))
      .filter((r) => !q.module || r.module === q.module)
      .filter((r) => !q.status || r.status === q.status)
      .map((r) => ({
        code: r.code,
        module: r.module as 'm0',
        text: r.text,
        basis: r.basis,
        timing: r.timing,
        sourceUrl: r.sourceUrl,
        status: r.status,
        specPath: r.specPath,
        specGitBlob: r.specGitBlob,
        riskClass: (r.riskClass ?? null) as 'high' | null,
        coverage: coverage.get(r.code) ?? 'uncovered',
        firstSeenAt: iso(r.firstSeenAt),
        lastChangedAt: iso(r.lastChangedAt),
        withdrawnAt: r.withdrawnAt ? iso(r.withdrawnAt) : null,
      }))
      .filter((r) => !q.coverage || r.coverage === q.coverage)
      .sort((a, b) => (a.code < b.code ? -1 : 1));
    const start = q.cursor ? Number(q.cursor) || 0 : 0;
    const limit = q.limit ?? 100;
    const items = rows.slice(start, start + limit);
    return {
      items,
      total: rows.length,
      ...(start + limit < rows.length ? { nextCursor: String(start + limit) } : {}),
    };
  }

  // ───────────── Tests ─────────────

  /** `POST /tests/sync` (compte CI) : cas de test étiquetés ; un REQ inconnu est refusé. */
  async syncTests(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7TestsSyncBodySchema, raw);
    const known = new Set(
      (await this.store.list<RequirementRow>('m7Requirement')).map((r) => r.code),
    );
    const unknown = [...new Set(body.testCases.flatMap((t) => t.reqCodes))].filter(
      (c) => !known.has(c),
    );
    if (unknown.length > 0) m7Fail('unknown_requirement', { codes: unknown.sort().slice(0, 50) });
    const existing = new Map(
      (await this.store.list<TestCaseRow>('m7TestCase')).map((t) => [t.key, t]),
    );
    const seen = new Set<string>();
    return write(this.p, ctx, 'm7.ci.sync', async (tctx) => {
      let n = 0;
      for (const t of body.testCases) {
        seen.add(t.key);
        const before = existing.get(t.key);
        const row = {
          key: t.key,
          type: t.type,
          filePath: t.filePath,
          title: t.title,
          reqCodes: [...t.reqCodes].sort(),
          active: true,
        };
        if (!before) {
          await this.store.insert(tctx, 'm7TestCase', {
            id: newId(this.p.clock),
            manualScriptVersionId: null,
            ...row,
          });
          n += 1;
        } else if (
          !before.active ||
          before.title !== row.title ||
          before.type !== row.type ||
          before.reqCodes.join() !== row.reqCodes.join()
        ) {
          await this.store.update(tctx, 'm7TestCase', before.id, row);
          n += 1;
        }
      }
      for (const t of existing.values()) {
        // Les cas manuels (OQ/PQ) ne viennent pas du dépôt : jamais désactivés ici.
        if (
          t.active &&
          !seen.has(t.key) &&
          t.type !== 'manual' &&
          t.type !== 'oq' &&
          t.type !== 'pq'
        ) {
          await this.store.update(tctx, 'm7TestCase', t.id, { active: false });
          n += 1;
        }
      }
      await publish(this.p, tctx, validationTestsIngested, {
        commitSha: body.commitSha,
        count: body.testCases.length,
        failed: 0,
      });
      await audit(this.p, tctx, {
        action: 'import',
        entity: m7Ref('test_registry', '00000000-0000-7000-8000-000000000007'),
        metadata: { commitSha: body.commitSha, testCases: body.testCases.length, changed: n },
      });
      return { testCases: body.testCases.length, executions: 0 };
    });
  }

  // ───────────── Versions ─────────────

  /** `POST /releases` (compte CI) : version candidate. */
  async createRelease(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7ReleaseCreateBodySchema, raw);
    const dup = await this.store.list<ReleaseRow>('m7Release', { version: body.version });
    if (dup.length > 0) m7Fail('release_exists', { version: body.version });
    return write(this.p, ctx, 'm7.ci.sync', async (tctx) => {
      const row = await this.store.insert<ReleaseRow>(tctx, 'm7Release', {
        id: newId(this.p.clock),
        version: body.version,
        commitSha: body.commitSha,
        imageDigests: body.imageDigests,
        validationPlanVersionId: null,
        vsrVersionId: null,
        vsrSignatureId: null,
        vsrApprovedAt: null,
        matrixSnapshotId: null,
        status: 'candidate',
        deployedValidationAt: null,
        releasedAt: null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('release', row.id),
        after: { version: row.version, commitSha: row.commitSha, status: row.status },
      });
      await publish(this.p, tctx, validationReleaseCreated, {
        releaseId: row.id as UUID,
        occurredAt: iso(this.p.clock.now()),
        ...(ctx.actor.kind === 'user' ? { actorId: ctx.actor.id } : {}),
      });
      return view(row);
    });
  }

  private async requireRelease(id: string): Promise<ReleaseRow> {
    const r = await this.store.get<ReleaseRow>('m7Release', id);
    if (!r) m7Fail('not_found', { entity: 'release' });
    return r;
  }

  /** Matrice calculée sur le registre et les cas actifs (résultats : exécutions de la version). */
  async matrix(releaseId?: string) {
    const reqs = await this.store.list<RequirementRow>('m7Requirement');
    const cases = (await this.store.list<TestCaseRow>('m7TestCase')).filter((t) => t.active);
    const results = new Map<string, TestResult>();
    if (releaseId) {
      const byCase = new Map(cases.map((c) => [c.id, c.key]));
      for (const e of await this.store.list<TestExecutionRow>('m7TestExecution', { releaseId })) {
        const key = byCase.get(e.testCaseId);
        if (!key) continue;
        const res: TestResult = e.result === 'blocked' ? 'fail' : e.result;
        if (results.get(key) !== 'fail') results.set(key, res);
      }
    }
    const tests: CollectedTestCase[] = cases.map((c) => ({
      key: c.key,
      type: c.type,
      filePath: c.filePath,
      title: c.title,
      line: 0,
      reqCodes: c.reqCodes.length > 0 ? c.reqCodes : reqCodesIn(c.title),
      executable: !c.filePath.endsWith('.feature'),
    }));
    return buildMatrix({
      requirements: reqs.map((r) => ({ ...r, statusRaw: r.status })),
      tests,
      results,
      specs: [],
      scopeModules: [...M7_GATE_SCOPE],
    });
  }

  /** `POST /releases/:id/traceability` : instantané (JSON + CSV déposés, empreinte SHA-256). */
  async generateTraceability(ctx: RequestContext, releaseId: string) {
    await this.p.authz.assert(ctx, 'm7.ci.sync');
    const release = await this.requireRelease(releaseId);
    const m = await this.matrix(release.id);
    const json = toJson(m);
    const csv = toCsv(m);
    const sha256 = createHash('sha256').update(json).digest('hex');
    const stats = {
      reqTotal: m.stats.reqTotal,
      covered: m.stats.covered,
      failing: m.stats.failing,
      uncovered: m.stats.uncovered + m.stats.declaredOnly,
      toConfirm: m.stats.toConfirm,
    };
    return write(this.p, ctx, null, async (tctx) => {
      const snap = await this.store.insert<SnapshotRow>(tctx, 'm7TraceabilitySnapshot', {
        id: newId(this.p.clock),
        releaseId: release.id,
        generatedAt: this.p.clock.now(),
        jsonRef: `docs/validation/traceability/matrix-${release.version}.json`,
        csvRef: `docs/validation/traceability/matrix-${release.version}.csv`,
        documentVersionId: null,
        sha256,
        stats,
      });
      await this.store.update<ReleaseRow>(tctx, 'm7Release', release.id, {
        matrixSnapshotId: snap.id,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('traceability_snapshot', snap.id),
        after: { releaseId: release.id, sha256, stats, csvBytes: csv.length },
      });
      await publish(this.p, tctx, validationTraceabilityGenerated, {
        releaseId: release.id as UUID,
        stats,
      });
      return snapshotView(snap);
    });
  }

  /** Raisons de refus de la barrière (vide : déploiement autorisé). */
  async gateReasons(releaseId: string): Promise<GateReason[]> {
    const release = await this.requireRelease(releaseId);
    const reasons: GateReason[] = [];
    if (!release.vsrApprovedAt || !release.vsrSignatureId || !release.vsrVersionId) {
      reasons.push('vsr_not_approved');
    }
    if (!(await this.efvpUpToDate(release))) reasons.push('efvp_not_approved');
    const snap = release.matrixSnapshotId
      ? await this.store.get<SnapshotRow>('m7TraceabilitySnapshot', release.matrixSnapshotId)
      : undefined;
    const m = await this.matrix(release.id);
    const gaps = m.requirements.filter(
      (r) =>
        r.inScope &&
        r.status === 'confirmed' &&
        r.coverage !== 'covered' &&
        r.coverage !== 'failing',
    );
    if (!snap || gaps.length > 0) reasons.push('uncovered_requirements');
    const execs = await this.store.list<TestExecutionRow>('m7TestExecution', {
      releaseId: release.id,
    });
    if (execs.some((e) => e.result === 'fail' || e.result === 'blocked')) {
      reasons.push('failing_tests');
    }
    return reasons;
  }

  /** `M7_EFVP_BEFORE_GO_LIVE` : EFVP approuvée et à jour pour chaque système à PII. */
  private async efvpUpToDate(release: ReleaseRow): Promise<boolean> {
    const today = this.p.clock.now();
    const systems = (
      await this.store.list<{ id: string; personalInfo: boolean; validationStatus: string }>(
        'm7SystemInventoryItem',
      )
    ).filter((s) => s.validationStatus !== 'retired');
    if (systems.length === 0) return false;
    const efvps = await this.store.list<{
      id: string;
      number: string;
      systemId: string | null;
      subjectRef: string;
      status: string;
      nextReviewAt: Date | null;
    }>('m7PrivacyImpactAssessment', { status: 'approved' });
    const valid = efvps.filter(
      (e) => !e.nextReviewAt || e.nextReviewAt.getTime() >= today.getTime(),
    );
    for (const s of systems.filter((x) => x.personalInfo)) {
      if (!valid.some((e) => e.systemId === s.id)) return false;
    }
    const changes = await this.store.list<{
      number: string;
      privacyImpact: boolean;
      targetReleaseId: string;
    }>('m7ChangeRequest', { targetReleaseId: release.id });
    for (const c of changes.filter((x) => x.privacyImpact)) {
      if (!valid.some((e) => e.subjectRef === c.number)) return false;
    }
    return true;
  }

  /** `GET /releases/:id/gate` (compte de service du pipeline). */
  async gate(ctx: RequestContext, releaseId: string) {
    await this.p.authz.assert(ctx, 'm7.release.gate');
    const reasons = await this.gateReasons(releaseId);
    return { releaseId: releaseId as UUID, allowed: reasons.length === 0, reasons };
  }

  /** `POST /releases/:id/vsr/sign` : signature `approved` du VSR par l'AQ. */
  async signVsr(ctx: RequestContext, releaseId: string, raw: unknown) {
    const body = parseM7Input(m7VsrSignBodySchema, raw);
    await this.p.authz.assert(ctx, 'm7.vsr.approve');
    const release = await this.requireRelease(releaseId);
    if (release.status !== 'candidate') m7Fail('release_not_candidate', { status: release.status });
    if (!release.matrixSnapshotId) m7Fail('matrix_missing');
    const version = await this.p.documents.getVersion(ctx, body.vsrVersionId as UUID);
    if (!version || version.status === 'draft' || version.status === 'obsolete') {
      m7Fail('vsr_version_not_signed');
    }
    return write(this.p, ctx, null, async (tctx) => {
      const sig = await this.p.esign.sign(tctx, body.esign);
      const onTarget = await this.p.esign.listForTarget({ documentVersionId: version.id });
      if (sig.meaning !== 'approved' || !onTarget.some((s) => s.id === sig.id)) {
        m7Fail('vsr_signature_mismatch');
      }
      const now = this.p.clock.now();
      const next = await this.store.update<ReleaseRow>(tctx, 'm7Release', release.id, {
        vsrVersionId: version.id,
        vsrSignatureId: sig.id,
        vsrApprovedAt: now,
        status: 'validated',
      });
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m7Ref('release', release.id),
        before: { status: release.status },
        after: { status: 'validated', vsrVersionId: version.id, signatureId: sig.id },
      });
      await publish(this.p, tctx, validationReleaseApproved, {
        releaseId: release.id as UUID,
        version: release.version,
        vsrVersionId: version.id,
      });
      return view(next);
    });
  }

  /** `POST /connectors/:channel/qualify` : qualification d'un canal M6 (jamais automatique). */
  async qualifyConnector(ctx: RequestContext, channel: SubmissionChannel, raw: unknown) {
    const body = parseM7Input(m7ConnectorQualifyBodySchema, raw);
    await this.p.authz.assert(ctx, 'm7.connector.qualify');
    const execs: TestExecutionRow[] = [];
    for (const id of body.oqExecutionIds) {
      const e = await this.store.get<TestExecutionRow>('m7TestExecution', id);
      if (!e) m7Fail('connector_oq_missing', { executionId: id });
      const tc = await this.store.get<TestCaseRow>('m7TestCase', e.testCaseId);
      if (!tc || tc.type !== 'oq') m7Fail('connector_oq_missing', { executionId: id });
      if (e.result !== 'pass') m7Fail('connector_oq_failed', { executionId: id });
      if (e.executedById && e.executedById === ctx.actor.id) m7Fail('connector_self_approval');
      execs.push(e);
    }
    return write(this.p, ctx, null, async (tctx) => {
      const sig = await this.p.esign.sign(tctx, body.esign);
      if (sig.meaning !== 'approved') m7Fail('vsr_signature_mismatch');
      const now = this.p.clock.now();
      const row = await this.store.insert(tctx, 'm7ConnectorQualification', {
        id: newId(this.p.clock),
        channel,
        authority: body.authority,
        environment: body.environment,
        oqExecutionIds: execs.map((e) => e.id),
        signatureId: sig.id,
        qualifiedById: ctx.actor.id,
        qualifiedAt: now,
      });
      const id = String(row.id);
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m7Ref('connector_qualification', id),
        after: { channel, authority: body.authority, environment: body.environment },
      });
      await publish(this.p, tctx, validationConnectorQualified, {
        channel,
        authority: body.authority,
        environment: body.environment,
        validationRecordId: id as UUID,
      });
      return {
        validationRecordId: id as UUID,
        channel,
        authority: body.authority,
        environment: body.environment,
        qualifiedAt: iso(now),
      };
    });
  }

  /** Vrai si un enregistrement de qualification existe (port `M6QualificationPort`). */
  async isQualified(validationRecordId: string): Promise<boolean> {
    return Boolean(await this.store.get('m7ConnectorQualification', validationRecordId));
  }
}

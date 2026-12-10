/**
 * Gestion des changements (M7-13, spec §3.2 ; REQ-M7-005, REQ-M7-015, REQ-M7-025).
 *
 * Flux : `draft` → `impact_assessment` → `pending_approval` → `approved` | `rejected` →
 * `verified` → `implemented` → `closed` ; urgence : `draft`..`approved` →
 * `emergency_implemented` (admin_system ou pv_head), approbation rétrospective sous
 * `M7_EMERGENCY_CHANGE_RETRO` (2 jours ouvrables comptés en jours civils, prudent).
 *
 * Approbation : signature `approved` de l'AQ, plus celle de `pv_head` si la PV est touchée
 * (REQ de M1, M2, M3), de `qp_rsd` si le RSD l'est (M4) et du responsable de la protection des
 * renseignements personnels si `privacyImpact` ; le demandeur ne signe pas sa propre demande.
 * L'analyse d'impact calcule les REQ touchés depuis les chemins modifiés (modules, règles
 * d'échéance du registre 04 §2, tests de la matrice) et propose les tests de régression.
 *
 * @packageDocumentation
 */
import {
  activeRulesOf,
  type ModuleCode,
  type RequestContext,
  type SignatureChallenge,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import {
  m7ChangeActionBodySchema,
  m7ChangeCreateBodySchema,
  m7ChangeImpactBodySchema,
  m7ChangePatchBodySchema,
  qualityChangeStatusChanged,
  type M7ChangeAction,
  type M7ChangeStatus,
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

/** Ligne `m7_change_request`. */
export interface ChangeRow extends Record<string, unknown> {
  id: string;
  number: string;
  title: string;
  description: string;
  reason: string;
  category: string;
  status: M7ChangeStatus;
  gxpImpact: boolean;
  impactedReqCodes: string[];
  revalidationScope: string | null;
  privacyImpact: boolean;
  linkedPrUrls: string[];
  targetReleaseId: string | null;
  requestedById: string;
  approvedSignatureIds: string[];
  implementedAt: Date | null;
  closedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Transitions du §3.2. */
export const CHANGE_MACHINE: StateMachine<M7ChangeStatus> = {
  draft: ['impact_assessment', 'emergency_implemented'],
  impact_assessment: ['pending_approval', 'emergency_implemented'],
  pending_approval: ['approved', 'rejected', 'emergency_implemented'],
  approved: ['verified', 'emergency_implemented'],
  rejected: [],
  verified: ['implemented'],
  implemented: ['closed'],
  closed: [],
  emergency_implemented: ['implemented'],
};

const PV_MODULES = new Set(['m1', 'm2', 'm3']);
const RSD_MODULES = new Set(['m4']);

/** Modules d'un REQ (`REQ-M1-001` → `m1`). */
const moduleOf = (code: string) => `m${code.slice(5, 6)}`;

/** Modules touchés par un chemin du dépôt (`…/m1-icsr/…`, `…/rules/m1`, `M1_…md`). */
export function modulesOfPath(path: string): string[] {
  const out = new Set<string>();
  const p = path.toLowerCase();
  for (const m of p.matchAll(/(?:^|[/_.-])(m[0-8])(?=$|[/_.-])/g)) out.add(m[1] as string);
  for (const m of p.matchAll(/(?:^|\/)(m[0-8])-[a-z]/g)) out.add(m[1] as string);
  const spec = /modules\/(m[0-8])_/.exec(p);
  if (spec) out.add(spec[1] as string);
  if (
    out.size === 0 &&
    /^(packages\/(contracts|db|deadlines|audit|esign|documents)|apps\/api\/src\/m0)/.test(p)
  ) {
    out.add('m0');
  }
  return [...out];
}

function view(r: ChangeRow) {
  return {
    id: r.id,
    number: r.number,
    title: r.title,
    description: r.description,
    reason: r.reason,
    category: r.category,
    status: r.status,
    gxpImpact: r.gxpImpact,
    impactedReqCodes: [...r.impactedReqCodes],
    revalidationScope: r.revalidationScope,
    privacyImpact: r.privacyImpact,
    linkedPrUrls: [...r.linkedPrUrls],
    targetReleaseId: r.targetReleaseId,
    requestedById: r.requestedById,
    approvedSignatureIds: [...r.approvedSignatureIds],
    implementedAt: isoOrNull(r.implementedAt),
    closedAt: isoOrNull(r.closedAt),
    createdAt: isoOrNull(r.createdAt),
    updatedAt: isoOrNull(r.updatedAt),
  };
}

/** Vue d'un changement. */
export type ChangeView = ReturnType<typeof view>;

/**
 * Instantané signé à l'approbation (REQ-M7-019) : contenu de la demande et de son analyse
 * d'impact, plus les signatures déjà apposées (chaque approbateur signe l'état qu'il voit).
 * Calculé côté serveur, au défi puis à la signature ; toute modification entre les deux refuse la
 * signature.
 */
export function changeSignTarget(r: ChangeRow): M7SignTarget {
  return {
    entity: m7Ref('change_request', r.id),
    snapshot: {
      number: r.number,
      title: r.title,
      description: r.description,
      reason: r.reason,
      category: r.category,
      status: r.status,
      gxpImpact: r.gxpImpact,
      impactedReqCodes: [...r.impactedReqCodes],
      revalidationScope: r.revalidationScope,
      privacyImpact: r.privacyImpact,
      linkedPrUrls: [...r.linkedPrUrls],
      targetReleaseId: r.targetReleaseId,
      priorSignatureIds: [...r.approvedSignatureIds],
      decision: 'approve',
    },
  };
}

/** Service des changements. */
export class ChangesService {
  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  private async require(id: string): Promise<ChangeRow> {
    const r = await this.store.get<ChangeRow>('m7ChangeRequest', id);
    if (!r) m7Fail('not_found', { entity: 'change' });
    return r;
  }

  async list(ctx: RequestContext, filter: { status?: string } = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<ChangeRow>('m7ChangeRequest');
    const items = rows
      .filter((r) => !filter.status || r.status === filter.status)
      .sort((a, b) => a.number.localeCompare(b.number))
      .map(view);
    return { items };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    return view(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7ChangeCreateBodySchema, raw);
    assertNoPii('description', body.description);
    assertNoPii('reason', body.reason);
    return write(this.p, ctx, 'm7.change.create', async (tctx) => {
      const now = this.p.clock.now();
      const row = await this.store.insert<ChangeRow>(tctx, 'm7ChangeRequest', {
        id: newId(this.p.clock),
        number: await nextNumber(this.store, 'm7ChangeRequest', 'CR', now),
        title: body.title,
        description: body.description,
        reason: body.reason,
        category: body.category,
        status: 'draft',
        gxpImpact: false,
        impactedReqCodes: [],
        revalidationScope: null,
        privacyImpact: false,
        linkedPrUrls: body.linkedPrUrls,
        targetReleaseId: body.targetReleaseId ?? null,
        requestedById: ctx.actor.id,
        approvedSignatureIds: [],
        implementedAt: null,
        closedAt: null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('change_request', row.id),
        after: { number: row.number, category: row.category, status: row.status },
      });
      return view(row);
    });
  }

  /** `PATCH /changes/:id` : rédaction (brouillon) ou analyse d'impact (`m7.change.assess`). */
  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7ChangePatchBodySchema, raw);
    assertNoPii('description', body.description);
    const cur = await this.require(id);
    const assessing =
      body.gxpImpact !== undefined ||
      body.impactedReqCodes !== undefined ||
      body.revalidationScope !== undefined ||
      body.privacyImpact !== undefined;
    if (assessing && cur.status !== 'impact_assessment') {
      m7Fail('invalid_transition', { from: cur.status, to: 'impact_assessment' });
    }
    if (!assessing && cur.status !== 'draft') m7Fail('invalid_transition', { from: cur.status });
    return write(this.p, ctx, assessing ? 'm7.change.assess' : 'm7.change.create', async (tctx) => {
      if (!assessing && cur.requestedById !== ctx.actor.id) m7Fail('forbidden');
      const patch: Partial<ChangeRow> = {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.gxpImpact !== undefined ? { gxpImpact: body.gxpImpact } : {}),
        ...(body.impactedReqCodes !== undefined
          ? { impactedReqCodes: [...new Set(body.impactedReqCodes)].sort() }
          : {}),
        ...(body.revalidationScope !== undefined
          ? { revalidationScope: body.revalidationScope }
          : {}),
        ...(body.privacyImpact !== undefined ? { privacyImpact: body.privacyImpact } : {}),
        ...(body.targetReleaseId !== undefined ? { targetReleaseId: body.targetReleaseId } : {}),
      };
      const next = await this.store.update<ChangeRow>(tctx, 'm7ChangeRequest', id, patch);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('change_request', id),
        before: { gxpImpact: cur.gxpImpact, impactedReqCodes: cur.impactedReqCodes },
        after: { gxpImpact: next.gxpImpact, impactedReqCodes: next.impactedReqCodes },
        reason: assessing ? 'analyse d’impact' : 'rédaction',
      });
      return view(next);
    });
  }

  /**
   * Analyse d'impact (REQ-M7-015) : modules des chemins modifiés, REQ des règles d'échéance du
   * registre 04 §2 touchées (`…/deadlines/…`), REQ couverts par les tests situés sous ces chemins,
   * tests de régression (cas de la matrice qui citent ces REQ). Le résultat est enregistré sur
   * la demande (`impactedReqCodes`, `gxpImpact`).
   */
  async analyzeImpact(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(m7ChangeImpactBodySchema, raw);
    const cur = await this.require(id);
    if (cur.status !== 'impact_assessment' && cur.status !== 'draft') {
      m7Fail('invalid_transition', { from: cur.status, to: 'impact_assessment' });
    }
    await this.p.authz.assert(ctx, 'm7.change.assess');
    const modules = new Set<string>();
    const reqs = new Set<string>();
    const ruleCodes = new Set<string>();
    const cases = (await this.store.list<TestCaseLite>('m7TestCase')).filter((c) => c.active);
    for (const path of body.changedPaths) {
      const mods = modulesOfPath(path);
      mods.forEach((m) => modules.add(m));
      if (/deadline/i.test(path)) {
        for (const m of mods) {
          for (const rule of activeRulesOf(m as ModuleCode)) {
            ruleCodes.add(rule.code);
            rule.reqs.filter((r) => r.startsWith('REQ-')).forEach((r) => reqs.add(r));
          }
        }
      }
      for (const c of cases) {
        if (c.filePath === path || c.filePath.startsWith(path.replace(/\/$/, '') + '/')) {
          c.reqCodes.forEach((r) => reqs.add(r));
        }
      }
    }
    const known = new Set(
      (await this.store.list<{ code: string }>('m7Requirement')).map((r) => r.code),
    );
    const impacted = [...reqs].filter((r) => known.size === 0 || known.has(r)).sort();
    const regressionTests = cases
      .filter((c) => c.reqCodes.some((r) => impacted.includes(r)))
      .map((c) => ({
        key: c.key,
        filePath: c.filePath,
        reqCodes: c.reqCodes.filter((r) => impacted.includes(r)),
      }))
      .sort((a, b) => a.key.localeCompare(b.key));
    return write(this.p, ctx, null, async (tctx) => {
      const gxp = impacted.length > 0 || cur.gxpImpact;
      await this.store.update<ChangeRow>(tctx, 'm7ChangeRequest', id, {
        impactedReqCodes: impacted,
        gxpImpact: gxp,
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('change_request', id),
        before: { impactedReqCodes: cur.impactedReqCodes },
        after: { impactedReqCodes: impacted, regressionTests: regressionTests.length },
        reason: 'analyse d’impact automatique (matrice de traçabilité)',
      });
      return {
        changeId: id as UUID,
        modules: [...modules].sort(),
        impactedReqCodes: impacted,
        regressionTests,
        ruleCodes: [...ruleCodes].sort(),
      };
    });
  }

  /**
   * Rôles dont la signature `approved` est exigée, dans l'ordre (§4, ◐ selon les REQ touchés) :
   * `pv_head` si la PV est touchée, `qp_rsd` si le RSD l'est, `privacy_officer` si les RP, puis
   * `qa` en dernier. La signature de rang i est celle du rôle i (rôle déduit de l'ordre).
   */
  requiredApprovers(c: ChangeRow): string[] {
    const mods = new Set(c.impactedReqCodes.map(moduleOf));
    const out: string[] = [];
    if ([...mods].some((m) => PV_MODULES.has(m))) out.push('pv_head');
    if ([...mods].some((m) => RSD_MODULES.has(m))) out.push('qp_rsd');
    if (c.privacyImpact) out.push('privacy_officer');
    out.push('qa');
    return out;
  }

  /**
   * `POST /changes/:id/sign-challenge` : défi de la signature `approved` (convention
   * DC-M0-ESIGN ; instantané calculé côté serveur). Mêmes contrôles que l'approbation : état,
   * demandeur exclu, rôle attendu au rang de la signature.
   */
  async signChallenge(ctx: RequestContext, id: string): Promise<SignatureChallenge> {
    const cur = await this.require(id);
    this.assertCanApprove(ctx, cur);
    return signChallengeFor(this.p, ctx, changeSignTarget(cur), 'approved');
  }

  /** Contrôles d'une approbation ; renvoie le rôle attendu au rang de la signature. */
  private assertCanApprove(ctx: RequestContext, cur: ChangeRow): string {
    if (cur.status !== 'pending_approval' && cur.status !== 'emergency_implemented') {
      m7Fail('invalid_transition', { from: cur.status, to: 'approved' });
    }
    if (cur.requestedById === ctx.actor.id) m7Fail('self_approval');
    const role = this.requiredApprovers(cur)[cur.approvedSignatureIds.length];
    if (!role || !hasRole(ctx, role)) m7Fail('forbidden', { expected: role ?? null });
    return role;
  }

  /** `POST /changes/:id/:action` (§3.2). */
  async act(ctx: RequestContext, id: string, action: M7ChangeAction, raw: unknown) {
    const body = parseM7Input(m7ChangeActionBodySchema, raw ?? {});
    const cur = await this.require(id);
    switch (action) {
      case 'submit':
        return this.submit(ctx, cur);
      case 'approve':
        return this.approve(ctx, cur, body);
      case 'reject':
        return this.transition(ctx, cur, 'rejected', 'm7.change.approve', {
          reason: requireReason(body.reason),
          guard: () => {
            if (!hasRole(ctx, 'qa')) m7Fail('forbidden', { role: 'qa' });
          },
        });
      case 'verify':
        return this.verify(ctx, cur, body.reason);
      case 'implement':
        return this.implement(ctx, cur, body.reason);
      case 'close':
        return this.transition(ctx, cur, 'closed', 'm7.quality.close', {
          reason: body.reason ?? 'revue post-implantation : efficacité vérifiée',
          patch: { closedAt: this.p.clock.now() },
        });
    }
  }

  private submit(ctx: RequestContext, cur: ChangeRow) {
    if (cur.status === 'draft') {
      if (cur.requestedById !== ctx.actor.id && !hasRole(ctx, 'qa', 'admin_system')) {
        m7Fail('forbidden');
      }
      return this.transition(ctx, cur, 'impact_assessment', 'm7.change.create', {
        reason: 'soumission',
      });
    }
    return this.transition(ctx, cur, 'pending_approval', 'm7.change.assess', {
      reason: 'analyse d’impact terminée',
      guard: () => {
        if (cur.gxpImpact && !cur.revalidationScope?.trim()) {
          m7Fail('invalid_input', { field: 'revalidationScope' });
        }
      },
    });
  }

  private async approve(
    ctx: RequestContext,
    cur: ChangeRow,
    body: {
      reason?: string | undefined;
      esign?: { challengeId: UUID; idToken: string } | undefined;
    },
  ) {
    const role = this.assertCanApprove(ctx, cur);
    const required = this.requiredApprovers(cur);
    return write(this.p, ctx, 'm7.change.approve', async (tctx) => {
      const sig = await signWith(this.p, tctx, body.esign, 'approved', changeSignTarget(cur));
      const signed = [...cur.approvedSignatureIds, sig.id];
      const complete = signed.length >= required.length;
      const emergency = cur.status === 'emergency_implemented';
      const to: M7ChangeStatus = complete ? (emergency ? 'implemented' : 'approved') : cur.status;
      const next = await this.store.update<ChangeRow>(tctx, 'm7ChangeRequest', cur.id, {
        approvedSignatureIds: signed,
        status: to,
      });
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m7Ref('change_request', cur.id),
        before: { status: cur.status },
        after: { status: to, signatureId: sig.id, role },
      });
      if (to !== cur.status) {
        await publish(this.p, tctx, qualityChangeStatusChanged, {
          changeId: cur.id as UUID,
          from: cur.status,
          to,
        });
        if (emergency) {
          await meetRule(
            this.p,
            tctx,
            m7Ref('change_request', cur.id),
            'M7_EMERGENCY_CHANGE_RETRO',
            {
              kind: 'document_signed',
              ref: sig.id,
            },
          );
        }
      }
      return view(next);
    });
  }

  private async verify(ctx: RequestContext, cur: ChangeRow, reason?: string) {
    if (!hasRole(ctx, 'qa')) m7Fail('forbidden', { role: 'qa' });
    if (cur.status === 'approved' && cur.targetReleaseId) {
      const execs = await this.store.list<{
        testCaseId: string;
        result: string;
        releaseId: string;
      }>('m7TestExecution', { releaseId: cur.targetReleaseId });
      const cases = await this.store.list<TestCaseLite>('m7TestCase');
      const impacted = new Set(
        cases
          .filter((c) => c.reqCodes.some((r) => cur.impactedReqCodes.includes(r)))
          .map((c) => c.id),
      );
      const failing = execs.filter(
        (e) => impacted.has(e.testCaseId) && (e.result === 'fail' || e.result === 'blocked'),
      );
      if (failing.length > 0) m7Fail('invalid_transition', { failing: failing.length });
    }
    return this.transition(ctx, cur, 'verified', 'm7.change.approve', {
      reason: reason ?? 'tests de régression ciblés réussis',
    });
  }

  private async implement(ctx: RequestContext, cur: ChangeRow, reason?: string) {
    const emergency = cur.status !== 'verified';
    if (emergency) {
      if (cur.category !== 'emergency') {
        m7Fail('invalid_transition', { from: cur.status, to: 'implemented' });
      }
      return this.transition(ctx, cur, 'emergency_implemented', 'm7.change.emergency', {
        reason: requireReason(reason),
        patch: { implementedAt: this.p.clock.now() },
        after: async (tctx) => {
          await scheduleRule(
            this.p,
            tctx,
            'M7_EMERGENCY_CHANGE_RETRO',
            m7Ref('change_request', cur.id),
            this.p.clock.now(),
            { owner: { role: 'qa' } },
          );
        },
      });
    }
    if (cur.targetReleaseId) {
      const rel = await this.store.get<{ status: string }>('m7Release', cur.targetReleaseId);
      if (!rel || (rel.status !== 'validated' && rel.status !== 'released')) {
        m7Fail('vsr_version_not_signed', { release: cur.targetReleaseId });
      }
    }
    return this.transition(ctx, cur, 'implemented', 'm7.change.implement', {
      reason: reason ?? 'mise en production (validation.release.approved)',
      patch: { implementedAt: this.p.clock.now() },
    });
  }

  private transition(
    ctx: RequestContext,
    cur: ChangeRow,
    to: M7ChangeStatus,
    permission: string,
    opts: {
      reason: string;
      patch?: Partial<ChangeRow>;
      guard?: () => void;
      after?: (tctx: TxRequestContext) => Promise<void>;
    },
  ) {
    assertTransition(CHANGE_MACHINE, cur.status, to);
    opts.guard?.();
    return write(this.p, ctx, permission, async (tctx) => {
      const next = await this.store.update<ChangeRow>(tctx, 'm7ChangeRequest', cur.id, {
        ...opts.patch,
        status: to,
      });
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: m7Ref('change_request', cur.id),
        before: { status: cur.status },
        after: { status: to },
        reason: opts.reason,
      });
      await publish(this.p, tctx, qualityChangeStatusChanged, {
        changeId: cur.id as UUID,
        from: cur.status,
        to,
      });
      await opts.after?.(tctx);
      return view(next);
    });
  }
}

/** Cas de test (vue réduite). */
interface TestCaseLite extends Record<string, unknown> {
  id: string;
  key: string;
  filePath: string;
  reqCodes: string[];
  active: boolean;
}

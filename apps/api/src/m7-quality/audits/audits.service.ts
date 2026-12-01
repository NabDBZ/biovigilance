/**
 * Audits internes, de fournisseurs et de partenaires de PV (M7-19 ; REQ-M7-030).
 *
 * - Un audit **interne** est mené par une personne indépendante de la PV : l'auditeur ne détient
 *   aucun rôle de PV (`pv_head`, `pv_specialist`, `medical_reviewer` ;
 *   `m7.errors.auditor_not_independent`).
 * - Chaque constat critique ou majeur reçoit une CAPA planifiée (échéancier de 30 j, suivi par
 *   `M7_CAPA_PLAN`) ; `quality.audit.finding_created`.
 * - La revue de direction des constats est consignée (`managementReviewedAt`).
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  m7AuditBodySchema,
  m7AuditFindingBodySchema,
  qualityAuditFindingCreated,
} from '@biovigil/contracts/m7';
import type { CapaService } from '../capa/capa.service.js';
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
import { addDays, isoOrNull } from '../common/records.js';
import type { M7Store } from '../store/store.js';
import { z } from 'zod';

/** Rôles de PV (un auditeur interne de la PV n'en détient aucun). */
export const M7_PV_ROLES = ['pv_head', 'pv_specialist', 'medical_reviewer'] as const;

interface AuditRow extends Record<string, unknown> {
  id: string;
  type: string;
  scope: string;
  auditorPersonId: string;
  plannedAt: Date;
  performedAt: Date | null;
  reportVersionId: string | null;
  managementReviewedAt: Date | null;
}

interface FindingRow extends Record<string, unknown> {
  id: string;
  auditId: string;
  severity: string;
  category: string;
  text: string;
  capaId: string | null;
}

const patchSchema = partialNoDefaults(m7AuditBodySchema)
  .extend({ managementReviewedAt: z.string().datetime().optional() })
  .strict();

function view(r: AuditRow) {
  return {
    id: r.id,
    type: r.type,
    scope: r.scope,
    auditorPersonId: r.auditorPersonId,
    plannedAt: isoOrNull(r.plannedAt) as string,
    performedAt: isoOrNull(r.performedAt),
    reportVersionId: r.reportVersionId,
    managementReviewedAt: isoOrNull(r.managementReviewedAt),
  };
}

const findingView = (f: FindingRow) => ({ ...f });

/** Service des audits. */
export class AuditsService {
  /** Sous-ressource `/audits/:id/findings`. */
  readonly findings = {
    list: (ctx: RequestContext, auditId: string) => this.listFindings(ctx, auditId),
    create: (ctx: RequestContext, auditId: string, raw: unknown) =>
      this.createFinding(ctx, auditId, raw),
  };

  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
    private readonly capas: CapaService,
  ) {}

  private async require(id: string): Promise<AuditRow> {
    const r = await this.store.get<AuditRow>('m7Audit', id);
    if (!r) m7Fail('not_found', { entity: 'audit' });
    return r;
  }

  private async assertIndependent(type: string, auditor: string): Promise<void> {
    if (type !== 'internal') return;
    for (const role of M7_PV_ROLES) {
      if ((await this.p.directory.usersWithRole(role)).includes(auditor as UUID)) {
        m7Fail('auditor_not_independent', { role });
      }
    }
  }

  async list(ctx: RequestContext, q: Record<string, string | undefined> = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<AuditRow>('m7Audit');
    return { items: rows.filter((r) => !q.type || r.type === q.type).map(view) };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    return view(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7AuditBodySchema, raw);
    await this.assertIndependent(body.type, body.auditorPersonId);
    return write(this.p, ctx, 'm7.audit.manage', async (tctx) => {
      const row = await this.store.insert<AuditRow>(tctx, 'm7Audit', {
        id: newId(this.p.clock),
        type: body.type,
        scope: body.scope,
        auditorPersonId: body.auditorPersonId,
        plannedAt: new Date(body.plannedAt),
        performedAt: body.performedAt ? new Date(body.performedAt) : null,
        reportVersionId: body.reportVersionId ?? null,
        managementReviewedAt: null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('audit', row.id),
        after: view(row),
      });
      return view(row);
    });
  }

  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(patchSchema, raw);
    const cur = await this.require(id);
    await this.assertIndependent(
      body.type ?? cur.type,
      body.auditorPersonId ?? cur.auditorPersonId,
    );
    if (body.managementReviewedAt && !(body.performedAt ?? cur.performedAt)) {
      m7Fail('invalid_transition', { cause: 'audit_not_performed' });
    }
    return write(this.p, ctx, 'm7.audit.manage', async (tctx) => {
      const next = await this.store.update<AuditRow>(tctx, 'm7Audit', id, {
        ...(body.type ? { type: body.type } : {}),
        ...(body.scope ? { scope: body.scope } : {}),
        ...(body.auditorPersonId ? { auditorPersonId: body.auditorPersonId } : {}),
        ...(body.plannedAt ? { plannedAt: new Date(body.plannedAt) } : {}),
        ...(body.performedAt ? { performedAt: new Date(body.performedAt) } : {}),
        ...(body.reportVersionId ? { reportVersionId: body.reportVersionId } : {}),
        ...(body.managementReviewedAt
          ? { managementReviewedAt: new Date(body.managementReviewedAt) }
          : {}),
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('audit', id),
        before: view(cur),
        after: view(next),
        reason: body.managementReviewedAt
          ? 'revue de direction des constats'
          : 'mise à jour de l’audit',
      });
      return view(next);
    });
  }

  async listFindings(ctx: RequestContext, auditId: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    await this.require(auditId);
    return {
      items: (await this.store.list<FindingRow>('m7AuditFinding', { auditId })).map(findingView),
    };
  }

  /** Constat ; une CAPA planifiée accompagne tout constat critique ou majeur. */
  async createFinding(ctx: RequestContext, auditId: string, raw: unknown) {
    const body = parseM7Input(m7AuditFindingBodySchema, raw);
    const a = await this.require(auditId);
    let capaId: string | null = null;
    if (body.severity !== 'minor') {
      const capa = await this.capas.create(ctx, {
        sourceType: 'audit',
        sourceId: auditId,
        actionType: 'corrective',
        description: `Constat ${body.severity} (${body.category}) de l’audit ${a.type}`,
        ownerId: ctx.actor.id,
        dueAt: iso(addDays(this.p.clock.now(), 30)),
        effectivenessCriteria: 'Constat non répété au prochain audit.',
      });
      capaId = capa.id;
    }
    return write(this.p, ctx, 'm7.audit.manage', async (tctx) => {
      const row = await this.store.insert<FindingRow>(tctx, 'm7AuditFinding', {
        id: newId(this.p.clock),
        auditId,
        severity: body.severity,
        category: body.category,
        text: body.text,
        capaId,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('audit_finding', row.id),
        after: { auditId, severity: row.severity, category: row.category, capaId },
      });
      await publish(this.p, tctx, qualityAuditFindingCreated, {
        auditId: auditId as UUID,
        findingId: row.id as UUID,
        occurredAt: iso(this.p.clock.now()) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return findingView(row);
    });
  }
}

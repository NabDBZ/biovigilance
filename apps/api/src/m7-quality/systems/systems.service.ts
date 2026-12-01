/**
 * Inventaire des systèmes et évaluation des risques (M7-09 ; REQ-M7-002, REQ-M7-003,
 * REQ-M7-006, REQ-M7-042).
 *
 * - Inventaire (Annexe 11 §4.3) : catégorie GAMP 5 (continuum 3 à 5), impact GxP, renseignements
 *   personnels (déclenche l'EFVP, barrière `M7_EFVP_BEFORE_GO_LIVE`), région d'hébergement,
 *   description, détenteurs du processus et du système (distincts) ; `validation.system.updated`.
 * - Évaluation des risques (§3.1 étape 2) : gravité × probabilité × détectabilité donne une
 *   classe **calculée** ; la classe déclarée ne peut pas être inférieure (prudent ; seuils
 *   internes : élevé si indice ≥ 45 ou gravité 5, moyen si ≥ 15) ; la classe fixe l'effort de
 *   test ({@link testEffort}).
 *
 * @packageDocumentation
 */
import { partialNoDefaults } from '@biovigil/contracts';
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import {
  m7RiskAssessmentBodySchema,
  m7SystemBodySchema,
  validationSystemUpdated,
  type M7RiskClass,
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
import { isoOrNull } from '../common/records.js';
import type { M7Store } from '../store/store.js';

const ORDER: Record<M7RiskClass, number> = { low: 0, medium: 1, high: 2 };

/** Classe de risque calculée (seuils internes prudents). */
export function computeRiskClass(
  severity: number,
  probability: number,
  detectability: number,
): M7RiskClass {
  const rpn = severity * probability * detectability;
  if (severity >= 5 || rpn >= 45) return 'high';
  if (rpn >= 15) return 'medium';
  return 'low';
}

/** Effort de test par classe de risque (stratégie du plan de validation). */
export function testEffort(c: M7RiskClass): {
  acceptance: boolean;
  negative: boolean;
  manualOq: boolean;
  boundaries: boolean;
} {
  return {
    acceptance: true,
    negative: c !== 'low',
    boundaries: c !== 'low',
    manualOq: c === 'high',
  };
}

interface SystemRow extends Record<string, unknown> {
  id: string;
  name: string;
  supplierId: string | null;
  gampCategory: string;
  gxpImpact: boolean;
  personalInfo: boolean;
  hostingRegion: string | null;
  descriptionDocId: string | null;
  ownerProcessId: string;
  ownerSystemId: string;
  validationStatus: string;
  lastPeriodicReviewAt: Date | null;
  nextPeriodicReviewAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

const view = (r: SystemRow) => ({
  id: r.id,
  name: r.name,
  supplierId: r.supplierId,
  gampCategory: r.gampCategory,
  gxpImpact: r.gxpImpact,
  personalInfo: r.personalInfo,
  hostingRegion: r.hostingRegion,
  descriptionDocId: r.descriptionDocId,
  ownerProcessId: r.ownerProcessId,
  ownerSystemId: r.ownerSystemId,
  validationStatus: r.validationStatus,
  lastPeriodicReviewAt: isoOrNull(r.lastPeriodicReviewAt),
  nextPeriodicReviewAt: isoOrNull(r.nextPeriodicReviewAt),
  createdAt: isoOrNull(r.createdAt),
  updatedAt: isoOrNull(r.updatedAt),
});

/** Service de l'inventaire. */
export class SystemsService {
  /** Sous-ressource `/systems/:id/risk-assessments`. */
  readonly risks = {
    list: (ctx: RequestContext, id: string) => this.listRisks(ctx, id),
    create: (ctx: RequestContext, id: string, raw: unknown) => this.createRisk(ctx, id, raw),
  };

  constructor(
    private readonly p: M7Platform,
    private readonly store: M7Store,
  ) {}

  private async require(id: string): Promise<SystemRow> {
    const r = await this.store.get<SystemRow>('m7SystemInventoryItem', id);
    if (!r) m7Fail('not_found', { entity: 'system' });
    return r;
  }

  async list(ctx: RequestContext, q: Record<string, string | undefined> = {}) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    const rows = await this.store.list<SystemRow>('m7SystemInventoryItem');
    return {
      items: rows
        .filter((r) => !q.gxp || String(r.gxpImpact) === q.gxp)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(view),
    };
  }

  async get(ctx: RequestContext, id: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    return view(await this.require(id));
  }

  async create(ctx: RequestContext, raw: unknown) {
    const body = parseM7Input(m7SystemBodySchema, raw);
    if (body.ownerProcessId === body.ownerSystemId)
      m7Fail('invalid_input', { field: 'ownerSystemId', cause: 'same_owner' });
    return write(this.p, ctx, 'm7.system.manage', async (tctx) => {
      const row = await this.store.insert<SystemRow>(tctx, 'm7SystemInventoryItem', {
        id: newId(this.p.clock),
        name: body.name,
        supplierId: body.supplierId ?? null,
        gampCategory: body.gampCategory,
        gxpImpact: body.gxpImpact,
        personalInfo: body.personalInfo,
        hostingRegion: body.hostingRegion ?? null,
        descriptionDocId: body.descriptionDocId ?? null,
        ownerProcessId: body.ownerProcessId,
        ownerSystemId: body.ownerSystemId,
        validationStatus: 'not_validated',
        lastPeriodicReviewAt: null,
        nextPeriodicReviewAt: null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('system', row.id),
        after: view(row),
      });
      await publish(this.p, tctx, validationSystemUpdated, {
        systemId: row.id as UUID,
        occurredAt: iso(this.p.clock.now()) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return view(row);
    });
  }

  async patch(ctx: RequestContext, id: string, raw: unknown) {
    const body = parseM7Input(partialNoDefaults(m7SystemBodySchema).strict(), raw);
    const cur = await this.require(id);
    if ((body.ownerProcessId ?? cur.ownerProcessId) === (body.ownerSystemId ?? cur.ownerSystemId)) {
      m7Fail('invalid_input', { field: 'ownerSystemId', cause: 'same_owner' });
    }
    return write(this.p, ctx, 'm7.system.manage', async (tctx) => {
      // Un changement GxP ou de renseignements personnels remet le système à revalider (prudent).
      const material =
        body.gampCategory !== undefined ||
        body.gxpImpact !== undefined ||
        body.personalInfo !== undefined ||
        body.hostingRegion !== undefined;
      const next = await this.store.update<SystemRow>(tctx, 'm7SystemInventoryItem', id, {
        ...body,
        ...(material && cur.validationStatus === 'validated'
          ? { validationStatus: 'revalidation_required' }
          : {}),
      });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m7Ref('system', id),
        before: view(cur),
        after: view(next),
        reason: 'mise à jour de l’inventaire',
      });
      await publish(this.p, tctx, validationSystemUpdated, {
        systemId: id as UUID,
        occurredAt: iso(this.p.clock.now()) as IsoInstant,
        actorId: ctx.actor.id,
      });
      return view(next);
    });
  }

  async listRisks(ctx: RequestContext, systemId: string) {
    await this.p.authz.assert(ctx, 'm7.validation.read');
    await this.require(systemId);
    const rows = await this.store.list<Record<string, unknown> & { id: string }>(
      'm7RiskAssessment',
      { systemId },
    );
    return {
      items: rows.map((r) => ({
        ...r,
        documentVersionId: r.documentVersionId ?? null,
        createdAt: undefined,
        updatedAt: undefined,
      })),
    };
  }

  /** Évaluation documentée ; la classe déclarée n'est jamais inférieure à la classe calculée. */
  async createRisk(ctx: RequestContext, systemId: string, raw: unknown) {
    const body = parseM7Input(m7RiskAssessmentBodySchema, raw);
    await this.require(systemId);
    const computed = computeRiskClass(body.severity, body.probability, body.detectability);
    if (ORDER[body.riskClass] < ORDER[computed])
      m7Fail('invalid_input', { field: 'riskClass', computed });
    return write(this.p, ctx, 'm7.risk_assessment.manage', async (tctx) => {
      const row = await this.store.insert(tctx, 'm7RiskAssessment', {
        id: newId(this.p.clock),
        systemId,
        ...body,
        documentVersionId: body.documentVersionId ?? null,
      });
      await audit(this.p, tctx, {
        action: 'create',
        entity: m7Ref('risk_assessment', String(row.id)),
        after: { systemId, functionRef: body.functionRef, riskClass: body.riskClass, computed },
      });
      return {
        id: String(row.id),
        systemId,
        ...body,
        documentVersionId: body.documentVersionId ?? null,
        testEffort: testEffort(body.riskClass),
      };
    });
  }
}

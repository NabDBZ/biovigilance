/**
 * Pipeline des concédants (lot M5-06 ; P3, §3.3, §5.1 `M5LicensorDeal`, `M5DealContact`,
 * `M5DiligenceItem` ; REQ-M5-001).
 *
 * - **Contacts (PII)** : chiffrés au repos par `PiiCrypto` (enveloppe `pii:` exigée par la base),
 *   **masqués** dans toute réponse ; jamais dans l'audit, les événements ni les journaux.
 * - **Conditions financières** : renvoyées seulement avec `m5.deal.financials` ; chaque lecture
 *   est auditée ; leur saisie exige la même permission.
 * - **Étapes** (P3) : `agreement_signed` exige l'entente signée, `loa_received` la LoA ;
 *   `abandoned` exige un motif ; aucune étape après `abandoned` ou `loa_received`.
 * - **Diligence** : liste de contrôle créée avec la fiche (10 éléments du §5.1).
 * - **Comparaison** : coût effectif = prix d'achat (% du prix net) + redevance ; alerte au-delà du
 *   seuil (45 %, R2 §5.1, configurable) ou pour une durée de moins de 10 ans.
 *
 * @packageDocumentation
 */
import type { EntityRef, RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  homologationLicensorDealStageChanged,
  m5DealCompareQuerySchema,
  m5DiligenceBodySchema,
  m5LicensorDealCreateBodySchema,
  m5LicensorDealPatchBodySchema,
  type M5DealStage,
} from '@biovigil/contracts/m5';
import {
  audit,
  fail,
  m5Ref,
  newId,
  parseInput,
  publish,
  read,
  write,
  type M5Platform,
} from '../common/platform.js';
import type { DealContactRow, DiligenceItemRow, LicensorDealRow, M5Store } from '../store/store.js';

/** Éléments de la liste de contrôle de diligence (§5.1). */
export const M5_DILIGENCE_ITEMS = [
  'BDPP_STATUS',
  'PATENT_DATA_PROT',
  'FTO_OPINION',
  'SITE_LOCATION',
  'QA_AUDIT',
  'QUALITY_AGREEMENT',
  'PV_AGREEMENT',
  'SUPPLY_AGREEMENT',
  'PRICING',
  'TERM_EXCLUSIVITY',
] as const;

/** Seuils de comparaison des offres (R2 §5.1 ; configurables). */
export interface DealThresholds {
  /** Coût effectif maximal, en % du prix net. */
  maxEffectiveCostPct: number;
  /** Durée minimale de l'entente, en années. */
  minTermYears: number;
}

/** Seuils par défaut (P3 étape 4). */
export const DEFAULT_DEAL_THRESHOLDS: DealThresholds = {
  maxEffectiveCostPct: 45,
  minTermYears: 10,
};

const STAGES: readonly M5DealStage[] = [
  'identified',
  'screening',
  'contacted',
  'nda_signed',
  'loi_signed',
  'due_diligence',
  'offer_received',
  'negotiation',
  'agreement_signed',
  'loa_received',
];

const FIN_KEYS = [
  'offerSupplyPricePct',
  'offerRoyaltyPct',
  'offerUpfrontCad',
  'offerMilestonesCad',
  'offerTermYears',
  'offerExclusivityQc',
  'offerMinQty',
  'offerErosionClause',
] as const;

const PII_PREFIX = 'pii:';
const dec = (v: number | null) => (v === null ? null : v.toFixed(2));
const MASKED = { masked: true as const, kind: 'contact' as const };

type ContactInput = { fullName: string; email?: string; phone?: string; roleTitle?: string };

/** Service des concédants. */
export class LicensorService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly thresholds: DealThresholds = DEFAULT_DEAL_THRESHOLDS,
  ) {}

  private ref(id: string): EntityRef {
    return m5Ref('licensor_deal', id);
  }

  private async require(id: string): Promise<LicensorDealRow> {
    const d = await this.store.deals.get(id);
    if (!d || d.deletedAt) fail('NOT_FOUND', 'deal_not_found', { id });
    return d;
  }

  private async seal(scope: EntityRef, value: string): Promise<string> {
    const bytes = await this.p.pii.encrypt(scope, value);
    return `${PII_PREFIX}${Buffer.from(bytes).toString('base64')}`;
  }

  /** Déchiffre un contact pour un usage explicite (démasquage audité `view_pii` par M0). */
  async revealContact(ctx: RequestContext, dealId: string, contactId: string) {
    await this.p.authz.assert(ctx, 'm5.deal.write', { entity: this.ref(dealId) });
    const c = await this.store.dealContacts.get(contactId);
    if (!c || c.dealId !== dealId) fail('NOT_FOUND', 'contact_not_found', { id: contactId });
    const scope = this.ref(dealId);
    const open = async (v: string | null) =>
      v
        ? this.p.pii.decrypt(
            ctx,
            scope,
            new Uint8Array(Buffer.from(v.slice(PII_PREFIX.length), 'base64')),
            'display_unmasked',
          )
        : null;
    return {
      id: c.id,
      fullName: await open(c.fullName),
      email: await open(c.email),
      phone: await open(c.phone),
      roleTitle: c.roleTitle,
    };
  }

  private async addContacts(tctx: TxRequestContext, dealId: string, contacts: ContactInput[]) {
    const scope = this.ref(dealId);
    for (const c of contacts) {
      const row: DealContactRow = {
        id: newId(this.p.clock),
        dealId,
        fullName: await this.seal(scope, c.fullName),
        email: c.email ? await this.seal(scope, c.email) : null,
        phone: c.phone ? await this.seal(scope, c.phone) : null,
        roleTitle: c.roleTitle ?? null,
      };
      await this.store.dealContacts.save(tctx, row);
    }
  }

  private async canSeeFinancials(ctx: RequestContext, id: string): Promise<boolean> {
    return this.p.authz.can(ctx, 'm5.deal.financials', { entity: this.ref(id) });
  }

  /** Vue (contrat `m5LicensorDealSchema`) ; contacts masqués ; financiers selon la permission. */
  private async view(d: LicensorDealRow, financials: boolean) {
    const contacts = (await this.store.dealContacts.list({ dealId: d.id })).map((c) => ({
      id: c.id,
      fullName: MASKED,
      email: c.email ? MASKED : null,
      phone: c.phone ? MASKED : null,
      roleTitle: c.roleTitle,
    }));
    const diligence = (await this.store.diligenceItems.list({ dealId: d.id }))
      .sort(
        (a, b) =>
          M5_DILIGENCE_ITEMS.indexOf(a.itemCode as never) -
          M5_DILIGENCE_ITEMS.indexOf(b.itemCode as never),
      )
      .map((i) => ({
        itemCode: i.itemCode,
        status: i.status as 'todo',
        dueAt: i.dueAt?.toISOString() ?? null,
        evidenceDocumentId: i.evidenceDocumentId,
      }));
    return {
      id: d.id,
      partnerId: d.partnerId,
      candidateName: d.candidateName,
      productId: d.productId,
      profile: d.profile,
      stage: d.stage,
      priority: d.priority,
      licensorDrugCodes: d.licensorDrugCodes,
      licensorDins: d.licensorDins,
      manufacturesInCanada: d.manufacturesInCanada,
      mraCountry: d.mraCountry,
      ndaSignedAt: d.ndaSignedAt?.toISOString() ?? null,
      loiSignedAt: d.loiSignedAt?.toISOString() ?? null,
      agreementSignedAt: d.agreementSignedAt?.toISOString() ?? null,
      agreementDocumentId: d.agreementDocumentId,
      loaReceivedAt: d.loaReceivedAt?.toISOString() ?? null,
      loaDocumentId: d.loaDocumentId,
      nextStep: d.nextStep,
      nextStepDueAt: d.nextStepDueAt?.toISOString() ?? null,
      ownerUserId: d.ownerUserId,
      abandonReason: d.abandonReason,
      contacts,
      diligence,
      ...(financials ? { financials: this.financials(d) } : {}),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    };
  }

  private financials(d: LicensorDealRow) {
    return {
      offerSupplyPricePct: dec(d.offerSupplyPricePct),
      offerRoyaltyPct: dec(d.offerRoyaltyPct),
      offerUpfrontCad: dec(d.offerUpfrontCad),
      offerMilestonesCad: dec(d.offerMilestonesCad),
      offerTermYears: d.offerTermYears,
      offerExclusivityQc: d.offerExclusivityQc,
      offerMinQty: d.offerMinQty,
      offerErosionClause: d.offerErosionClause,
    };
  }

  /**
   * Audit de la consultation des conditions financières (§12 : `view_sensitive`, absente du
   * catalogue des actions de M0 ; `view_pii` porte `sensitive: financials` en attendant).
   */
  private async auditFinancialView(ctx: RequestContext, ids: string[]) {
    if (!ids.length) return;
    await this.p.transactions.run(ctx, async (tctx) => {
      for (const id of ids) {
        await audit(this.p, tctx, {
          action: 'view_pii',
          entity: this.ref(id),
          after: { sensitive: 'financials' },
        });
      }
    });
  }

  async list(ctx: RequestContext, filter: { productId?: string; stage?: string } = {}) {
    await read(this.p, ctx, 'm5.deal.read');
    const rows = (await this.store.deals.list())
      .filter((d) => !d.deletedAt)
      .filter((d) => !filter.productId || d.productId === filter.productId)
      .filter((d) => !filter.stage || d.stage === filter.stage)
      .sort((a, b) => b.priority - a.priority || a.candidateName.localeCompare(b.candidateName));
    const first = rows[0];
    const fin = first ? await this.canSeeFinancials(ctx, first.id) : false;
    await this.auditFinancialView(ctx, fin ? rows.map((r) => r.id) : []);
    return Promise.all(rows.map((r) => this.view(r, fin)));
  }

  async get(ctx: RequestContext, id: string) {
    await read(this.p, ctx, 'm5.deal.read', { entity: this.ref(id) });
    const d = await this.require(id);
    const fin = await this.canSeeFinancials(ctx, id);
    await this.auditFinancialView(ctx, fin ? [id] : []);
    return this.view(d, fin);
  }

  async create(ctx: RequestContext, body: unknown) {
    const b = parseInput(m5LicensorDealCreateBodySchema, body);
    return write(this.p, ctx, 'm5.deal.write', undefined, async (tctx) => {
      const now = this.p.clock.now();
      const d: LicensorDealRow = {
        id: newId(this.p.clock),
        partnerId: null,
        candidateName: b.candidateName,
        productId: b.productId,
        profile: b.profile,
        stage: 'identified',
        priority: b.priority,
        licensorDrugCodes: b.licensorDrugCodes,
        licensorDins: b.licensorDins,
        manufacturesInCanada: null,
        mraCountry: null,
        ndaSignedAt: null,
        loiSignedAt: null,
        offerSupplyPricePct: null,
        offerRoyaltyPct: null,
        offerUpfrontCad: null,
        offerMilestonesCad: null,
        offerTermYears: null,
        offerExclusivityQc: null,
        offerMinQty: null,
        offerErosionClause: null,
        agreementSignedAt: null,
        agreementDocumentId: null,
        loaReceivedAt: null,
        loaDocumentId: null,
        nextStep: null,
        nextStepDueAt: null,
        ownerUserId: ctx.actor.id,
        abandonReason: null,
        bdppVerifiedSearchId: null,
        correctionNote: null,
        deletedAt: null,
        deletedReason: null,
        createdAt: now,
        updatedAt: now,
      };
      await this.store.deals.save(tctx, d);
      for (const itemCode of M5_DILIGENCE_ITEMS) {
        const item: DiligenceItemRow = {
          id: newId(this.p.clock),
          dealId: d.id,
          itemCode,
          status: 'todo',
          dueAt: null,
          evidenceDocumentId: null,
          note: null,
        };
        await this.store.diligenceItems.save(tctx, item);
      }
      await this.addContacts(tctx, d.id, b.contacts);
      await audit(this.p, tctx, {
        action: 'create',
        entity: this.ref(d.id),
        // Aucune PII : seul le nombre de contacts est consigné.
        after: {
          candidateName: d.candidateName,
          productId: d.productId,
          stage: d.stage,
          contacts: b.contacts.length,
        },
      });
      return this.view(d, false);
    });
  }

  async patch(ctx: RequestContext, id: string, body: unknown) {
    const b = parseInput(m5LicensorDealPatchBodySchema, body);
    if (b.financials) {
      await this.p.authz.assert(ctx, 'm5.deal.financials', { entity: this.ref(id) });
    }
    return write(this.p, ctx, 'm5.deal.write', { entity: this.ref(id) }, async (tctx) => {
      const d = await this.require(id);
      const now = this.p.clock.now();
      const next: LicensorDealRow = { ...d, updatedAt: now };
      if (b.stage && b.stage !== d.stage) {
        if (d.stage === 'abandoned' || d.stage === 'loa_received') {
          fail('INVALID_STATE', 'deal_closed', { stage: d.stage });
        }
        if (b.stage !== 'abandoned' && STAGES.indexOf(b.stage) < STAGES.indexOf(d.stage)) {
          fail('INVALID_STATE', 'deal_stage_backward', { from: d.stage, to: b.stage });
        }
        next.stage = b.stage;
        if (b.stage === 'nda_signed') next.ndaSignedAt = now;
        if (b.stage === 'loi_signed') next.loiSignedAt = now;
        if (b.stage === 'agreement_signed') {
          next.agreementSignedAt = now;
          next.agreementDocumentId = b.stageDocumentId ?? null;
        }
        if (b.stage === 'loa_received') {
          if (!d.agreementDocumentId) fail('INVALID_STATE', 'agreement_required');
          next.loaReceivedAt = now;
          next.loaDocumentId = b.stageDocumentId ?? null;
        }
        if (b.stage === 'abandoned') next.abandonReason = b.abandonReason ?? null;
      }
      if (b.nextStep !== undefined) next.nextStep = b.nextStep;
      if (b.nextStepDueAt !== undefined) next.nextStepDueAt = new Date(b.nextStepDueAt);
      const finChanged: string[] = [];
      if (b.financials) {
        for (const k of FIN_KEYS) {
          const v = b.financials[k];
          if (v === undefined) continue;
          finChanged.push(k);
          (next as Record<string, unknown>)[k] =
            typeof v === 'string' && k !== 'offerMinQty' && k !== 'offerErosionClause'
              ? Number(v)
              : v;
        }
      }
      const stageChanged = d.stage !== next.stage;
      const dataChanged =
        finChanged.length > 0 ||
        Boolean(b.contacts?.length) ||
        b.nextStep !== undefined ||
        b.nextStepDueAt !== undefined;
      // Modification de données (hors simple avancement d'étape) : motif obligatoire (audit).
      if (dataChanged && !stageChanged && !b.reason) fail('REASON_REQUIRED', 'reason_required');
      await this.store.deals.save(tctx, next);
      if (b.contacts?.length) await this.addContacts(tctx, id, b.contacts);
      await audit(this.p, tctx, {
        action: stageChanged ? 'status_change' : 'update',
        entity: this.ref(id),
        before: { stage: d.stage },
        after: {
          stage: next.stage,
          // Conditions financières : noms des champs seulement (confidentiel).
          ...(finChanged.length ? { financialsChanged: finChanged } : {}),
          ...(b.contacts?.length ? { contactsAdded: b.contacts.length } : {}),
        },
        ...(b.reason || b.abandonReason ? { reason: b.reason ?? b.abandonReason } : {}),
      });
      if (stageChanged) {
        await publish(this.p, tctx, homologationLicensorDealStageChanged, {
          dealId: id as UUID,
          productId: d.productId as UUID,
          from: d.stage as M5DealStage,
          to: next.stage as M5DealStage,
        });
      }
      return this.view(next, Boolean(b.financials));
    });
  }

  async diligence(ctx: RequestContext, id: string, itemCode: string, body: unknown) {
    const b = parseInput(m5DiligenceBodySchema, body);
    return write(this.p, ctx, 'm5.deal.write', { entity: this.ref(id) }, async (tctx) => {
      const d = await this.require(id);
      const item = (await this.store.diligenceItems.list({ dealId: id, itemCode }))[0];
      if (!item) fail('NOT_FOUND', 'diligence_item_not_found', { itemCode });
      const next: DiligenceItemRow = {
        ...item,
        status: b.status,
        evidenceDocumentId: b.evidenceDocumentId ?? item.evidenceDocumentId,
      };
      await this.store.diligenceItems.save(tctx, next);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity: this.ref(id),
        before: { itemCode, status: item.status },
        after: { itemCode, status: next.status },
      });
      return this.view(d, false);
    });
  }

  /** Offres comparées d'un produit (accès financier seulement). */
  async compare(ctx: RequestContext, query: unknown) {
    const q = parseInput(m5DealCompareQuerySchema, query);
    await read(this.p, ctx, 'm5.deal.financials');
    const deals = (await this.store.deals.list({ productId: q.productId })).filter(
      (d) => !d.deletedAt && d.stage !== 'abandoned',
    );
    await this.auditFinancialView(
      ctx,
      deals.map((d) => d.id),
    );
    const offers = deals
      .map((d) => {
        const supply = d.offerSupplyPricePct;
        const royalty = d.offerRoyaltyPct;
        const cost = supply === null && royalty === null ? null : (supply ?? 0) + (royalty ?? 0);
        const alerts: string[] = [];
        if (cost !== null && cost > this.thresholds.maxEffectiveCostPct) {
          alerts.push('effective_cost_above_threshold');
        }
        if (d.offerTermYears !== null && d.offerTermYears < this.thresholds.minTermYears) {
          alerts.push('term_below_minimum');
        }
        if (d.offerExclusivityQc === false) alerts.push('no_quebec_exclusivity');
        return {
          dealId: d.id,
          effectiveCostPct: cost === null ? null : cost.toFixed(2),
          financials: this.financials(d),
          thresholdAlerts: alerts,
        };
      })
      .sort(
        (a, b) => Number(a.effectiveCostPct ?? Infinity) - Number(b.effectiveCostPct ?? Infinity),
      );
    return { productId: q.productId, offers };
  }
}

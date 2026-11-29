/**
 * `PrismaReferentialService` : référentiels communs sur PostgreSQL (M0 §5.2, §7.1.12 ; lot
 * M0-42) — produits (et leurs substances), teneurs (DIN), substances, organisations,
 * partenaires (et ententes), personnes (et désignations réglementaires datées), autorisations.
 *
 * Règles :
 * - écriture autorisée par `core.referential.write`, contrôlée avec la ressource (conditions ◐ :
 *   `pv_head` sur les personnes PV, `qp_rsd` sur les substances et les personnes RSD) ;
 * - entrée validée par `referentialUpsertSchemas[kind]` après fusion avec l'état courant (une
 *   modification partielle est permise) ; motif obligatoire en modification ;
 * - suppression **logique** seulement (`deleted_at`), motif obligatoire, refusée tant que
 *   l'élément est encore utilisé ;
 * - statut du DIN : transitions de `DIN_STATUS_TRANSITIONS`, DIN obligatoire hors `pending`, DIN
 *   attribué immuable, date de commercialisation exigée pour `marketed` ;
 * - chaque écriture est auditée (`audit.record`, états avant/après, PII des personnes chiffrées
 *   par l'audit) et publie par l'outbox, dans la même transaction, `core.referential.updated`
 *   (chemins modifiés seulement), `core.presentation.din_status_changed` ou
 *   `core.person.regulatory_role_changed`.
 *
 * @packageDocumentation
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  corePersonRegulatoryRoleChanged,
  corePresentationDinStatusChanged,
  coreReferentialUpdated,
  m0Api,
  reasonSchema,
  referentialKindSchema,
  referentialUpsertSchemas,
  uuidSchema,
  type AuditService,
  type AuthorizationView,
  type AuthzService,
  type DinStatus,
  type EventBus,
  type IsoDate,
  type JsonValue,
  type OrganizationView,
  type Page,
  type PageRequest,
  type PartnerView,
  type PersonLookupRole,
  type PersonView,
  type PresentationView,
  type ProductView,
  type ReferentialKind,
  type ReferentialService,
  type RegulatoryRole,
  type RequestContext,
  type SubstanceView,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { uuidv7 } from '@biovigil/security';
import {
  dbDate,
  fail,
  inTransaction,
  m0Ref,
  nextCursor,
  pageWindow,
  torontoToday,
  type Tx,
} from './support.js';
import {
  agreementView,
  authorizationView,
  designationView,
  organizationView,
  partnerView,
  personView,
  presentationView,
  productView,
  substanceView,
} from './views.js';

const R = m0Api.referentials;

/** Vue d'un référentiel, par type. */
export interface ReferentialViews {
  product: ProductView;
  presentation: PresentationView;
  substance: SubstanceView;
  organization: OrganizationView;
  partner: PartnerView;
  person: PersonView;
  authorization: AuthorizationView;
}
/** Vue d'un référentiel. */
export type ReferentialView = ReferentialViews[ReferentialKind];

/** Filtres de liste (`referentialListQuerySchema`). */
export type ReferentialListFilter = Omit<
  m0Api.referentials.ReferentialListQuery,
  'cursor' | 'limit'
>;

/** Entente d'un partenaire. */
export type PartnerAgreementView = m0Api.referentials.PartnerAgreementView;

/** Désignations du domaine PV (`pv_head` peut écrire ces personnes). */
const PV_DESIGNATIONS: readonly RegulatoryRole[] = ['pv_head', 'pv_head_alternate', 'qhp'];
/** Désignations du domaine RSD (`qp_rsd` peut écrire ces personnes). */
const RSD_DESIGNATIONS: readonly RegulatoryRole[] = ['rp', 'qp', 'aqp'];

/** Domaine d'une désignation (`pv`, `rsd` ou `none`). */
export function designationDomain(role: RegulatoryRole): 'pv' | 'rsd' | 'none' {
  if (PV_DESIGNATIONS.includes(role)) return 'pv';
  if (RSD_DESIGNATIONS.includes(role)) return 'rsd';
  return 'none';
}

/** Dépendances du service. */
export interface PrismaReferentialServiceDeps {
  db: PrismaClient;
  audit: Pick<AuditService, 'record'>;
  events: Pick<EventBus, 'publish'>;
  authz: Pick<AuthzService, 'assert'>;
  now?: () => Date;
}

const productInclude = {
  substances: { select: { substanceId: true } },
  presentations: true,
} satisfies Prisma.ProductInclude;
const personInclude = { roleTenures: true } satisfies Prisma.PersonInclude;

function json(v: unknown): JsonValue {
  return JSON.parse(JSON.stringify(v)) as JsonValue;
}

/** Chemins de premier niveau modifiés entre deux vues (sans valeur). */
function changedKeys(before: object | null, after: object): string[] {
  const a = (before ?? {}) as Record<string, unknown>;
  const b = after as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .sort();
}

function invalid(kind: string, issues: { path: (string | number)[]; code: string }[]): never {
  fail('VALIDATION', 'errors.referentials.invalid', {
    kind,
    issues: issues.map((i) => `${i.path.join('.')}:${i.code}`),
  });
}

function nullable<T>(v: T | undefined): T | null {
  return v === undefined ? null : v;
}

/** Service des référentiels sur PostgreSQL. */
export class PrismaReferentialService implements ReferentialService {
  private readonly db: PrismaClient;
  private readonly now: () => Date;

  constructor(private readonly deps: PrismaReferentialServiceDeps) {
    this.db = deps.db;
    this.now = deps.now ?? (() => new Date());
  }

  // ───────────────────────────── Lecture ─────────────────────────────

  async getProduct(id: UUID): Promise<ProductView> {
    return this.get('product', id);
  }

  async findPresentationByDin(din: string): Promise<PresentationView | null> {
    const row = await this.db.productPresentation.findFirst({ where: { din, deletedAt: null } });
    return row ? presentationView(row) : null;
  }

  async listProducts(
    filter: { status?: string[]; rsdSchedule?: string[] } = {},
  ): Promise<ProductView[]> {
    const rows = await this.db.product.findMany({
      where: {
        deletedAt: null,
        ...(filter.status ? { status: { in: filter.status as never[] } } : {}),
        ...(filter.rsdSchedule
          ? {
              substances: {
                some: { substance: { rsdSchedule: { in: filter.rsdSchedule as never[] } } },
              },
            }
          : {}),
      },
      include: productInclude,
      orderBy: { brandName: 'asc' },
    });
    return rows.map(productView);
  }

  async getOrganization(id: UUID): Promise<OrganizationView> {
    return this.get('organization', id);
  }

  /** Personnes qui ont la désignation `role` active à la date `asOf` (défaut : aujourd'hui, HE). */
  async listPersonsByRole(role: PersonLookupRole, asOf?: IsoDate): Promise<PersonView[]> {
    const day = dbDate(asOf ?? torontoToday(this.now()));
    const rows = await this.db.person.findMany({
      where: {
        deletedAt: null,
        roleTenures: {
          some: {
            role,
            validFrom: { lte: day },
            OR: [{ validTo: null }, { validTo: { gte: day } }],
          },
        },
      },
      include: personInclude,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(personView);
  }

  /** Élément d'un référentiel (supprimé logiquement : `NOT_FOUND`). */
  async get<K extends ReferentialKind>(kind: K, id: string): Promise<ReferentialViews[K]> {
    const view = await this.find(this.db, kind, id);
    if (!view) fail('NOT_FOUND', 'errors.referentials.not_found', { kind, id });
    return view;
  }

  private async find<K extends ReferentialKind>(
    db: Tx | PrismaClient,
    kind: K,
    id: string,
    includeDeleted = false,
  ): Promise<ReferentialViews[K] | undefined> {
    if (!uuidSchema.safeParse(id).success) fail('VALIDATION', 'errors.referentials.bad_id');
    const where = { id, ...(includeDeleted ? {} : { deletedAt: null }) };
    let view: ReferentialView | undefined;
    switch (kind) {
      case 'product': {
        const r = await db.product.findFirst({ where, include: productInclude });
        view = r ? productView(r) : undefined;
        break;
      }
      case 'presentation': {
        const r = await db.productPresentation.findFirst({ where });
        view = r ? presentationView(r) : undefined;
        break;
      }
      case 'substance': {
        const r = await db.substance.findFirst({ where });
        view = r ? substanceView(r) : undefined;
        break;
      }
      case 'organization': {
        const r = await db.organization.findFirst({ where });
        view = r ? organizationView(r) : undefined;
        break;
      }
      case 'partner': {
        const r = await db.partner.findFirst({ where });
        view = r ? partnerView(r) : undefined;
        break;
      }
      case 'person': {
        const r = await db.person.findFirst({ where, include: personInclude });
        view = r ? personView(r) : undefined;
        break;
      }
      case 'authorization': {
        const r = await db.regulatoryAuthorization.findFirst({ where });
        view = r ? authorizationView(r) : undefined;
        break;
      }
      default:
        fail('VALIDATION', 'errors.referentials.unknown_kind', { kind: String(kind) });
    }
    return view as ReferentialViews[K] | undefined;
  }

  /** Liste paginée d'un référentiel (filtres de `referentialListQuerySchema`). */
  async list<K extends ReferentialKind>(
    kind: K,
    filter: ReferentialListFilter = {},
    page: PageRequest = {},
  ): Promise<Page<ReferentialViews[K]>> {
    const { skip, take } = pageWindow(page);
    const alive = filter.includeDeleted ? {} : { deletedAt: null };
    const status = filter.status ? { in: filter.status as never[] } : undefined;
    const order = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];
    let rows: ReferentialView[];
    let total: number;
    switch (kind) {
      case 'product': {
        const where: Prisma.ProductWhereInput = { ...alive, ...(status ? { status } : {}) };
        [rows, total] = await Promise.all([
          this.db.product
            .findMany({ where, include: productInclude, orderBy: order, skip, take })
            .then((r) => r.map(productView)),
          this.db.product.count({ where }),
        ]);
        break;
      }
      case 'presentation': {
        const where: Prisma.ProductPresentationWhereInput = {
          ...alive,
          ...(status ? { dinStatus: status } : {}),
          ...(filter.din ? { din: filter.din } : {}),
          ...(filter.productId ? { productId: filter.productId } : {}),
        };
        [rows, total] = await Promise.all([
          this.db.productPresentation
            .findMany({ where, orderBy: order, skip, take })
            .then((r) => r.map(presentationView)),
          this.db.productPresentation.count({ where }),
        ]);
        break;
      }
      case 'substance': {
        const where: Prisma.SubstanceWhereInput = { ...alive };
        [rows, total] = await Promise.all([
          this.db.substance
            .findMany({ where, orderBy: order, skip, take })
            .then((r) => r.map(substanceView)),
          this.db.substance.count({ where }),
        ]);
        break;
      }
      case 'organization': {
        const where: Prisma.OrganizationWhereInput = { ...alive };
        [rows, total] = await Promise.all([
          this.db.organization
            .findMany({ where, orderBy: order, skip, take })
            .then((r) => r.map(organizationView)),
          this.db.organization.count({ where }),
        ]);
        break;
      }
      case 'partner': {
        const where: Prisma.PartnerWhereInput = {
          ...alive,
          ...(filter.organizationId ? { organizationId: filter.organizationId } : {}),
        };
        [rows, total] = await Promise.all([
          this.db.partner
            .findMany({ where, orderBy: order, skip, take })
            .then((r) => r.map(partnerView)),
          this.db.partner.count({ where }),
        ]);
        break;
      }
      case 'person': {
        const day = dbDate(filter.asOf ?? torontoToday(this.now()));
        const where: Prisma.PersonWhereInput = {
          ...alive,
          ...(filter.organizationId ? { organizationId: filter.organizationId } : {}),
          ...(filter.role
            ? {
                roleTenures: {
                  some: {
                    role: filter.role,
                    validFrom: { lte: day },
                    OR: [{ validTo: null }, { validTo: { gte: day } }],
                  },
                },
              }
            : {}),
        };
        [rows, total] = await Promise.all([
          this.db.person
            .findMany({ where, include: personInclude, orderBy: order, skip, take })
            .then((r) => r.map(personView)),
          this.db.person.count({ where }),
        ]);
        break;
      }
      case 'authorization': {
        const where: Prisma.RegulatoryAuthorizationWhereInput = {
          ...alive,
          ...(status ? { status } : {}),
          ...(filter.organizationId ? { holderOrganizationId: filter.organizationId } : {}),
          ...(filter.productId ? { presentation: { productId: filter.productId } } : {}),
        };
        [rows, total] = await Promise.all([
          this.db.regulatoryAuthorization
            .findMany({ where, orderBy: order, skip, take })
            .then((r) => r.map(authorizationView)),
          this.db.regulatoryAuthorization.count({ where }),
        ]);
        break;
      }
      default:
        fail('VALIDATION', 'errors.referentials.unknown_kind', { kind: String(kind) });
    }
    return {
      items: rows as ReferentialViews[K][],
      total,
      ...nextCursor(skip, rows.length, total),
    };
  }

  /** Ententes d'un partenaire. */
  async listAgreements(partnerId: string): Promise<PartnerAgreementView[]> {
    await this.get('partner', partnerId);
    const rows = await this.db.partnerAgreement.findMany({
      where: { partnerId },
      orderBy: [{ effectiveFrom: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(agreementView);
  }

  // ───────────────────────────── Autorisation ─────────────────────────────

  /** Attributs ABAC d'une écriture (conditions ◐ de `core.referential.write`). */
  private async assertWrite(
    ctx: RequestContext,
    kind: ReferentialKind,
    id: string,
    domain?: 'pv' | 'rsd' | 'none',
  ): Promise<void> {
    await this.deps.authz.assert(ctx, 'core.referential.write', {
      entity: m0Ref(kind, id),
      attributes: { referentialKind: kind, ...(domain ? { domain } : {}) },
    });
  }

  /** Domaine d'une personne : celui de toutes ses désignations (sinon `none`). */
  private personDomain(view: PersonView | undefined): 'pv' | 'rsd' | 'none' {
    const domains = new Set((view?.regulatoryRoles ?? []).map((r) => designationDomain(r.role)));
    const [only] = [...domains];
    return domains.size === 1 && only ? only : 'none';
  }

  // ───────────────────────────── Écriture ─────────────────────────────

  private async emitUpdated(
    tctx: TxRequestContext,
    kind: ReferentialKind,
    id: string,
    paths: string[],
  ): Promise<void> {
    if (paths.length === 0) return;
    await this.deps.events.publish(tctx, coreReferentialUpdated, {
      kind,
      id: id as UUID,
      changedPaths: paths,
    });
  }

  /**
   * Crée ou modifie un élément (`data` validé par `referentialUpsertSchemas[kind]` après fusion
   * avec l'état courant) ; motif obligatoire en modification.
   */
  async upsert<T extends ReferentialKind>(
    ctx: RequestContext,
    kind: T,
    data: unknown,
    reason?: string,
  ): Promise<{ id: UUID }> {
    const k = referentialKindSchema.safeParse(kind);
    if (!k.success) fail('VALIDATION', 'errors.referentials.unknown_kind', { kind: String(kind) });
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      fail('VALIDATION', 'errors.referentials.invalid', { kind });
    }
    const why = reason?.trim() ? reasonSchema.parse(reason) : undefined;
    const rawId = (data as { id?: unknown }).id;
    return inTransaction(this.db, ctx, async (tx, tctx) => {
      const existing =
        typeof rawId === 'string' ? await this.find(tx, kind, rawId, true) : undefined;
      if (existing && (await this.isDeleted(tx, kind, rawId as string))) {
        fail('INVALID_STATE', 'errors.referentials.deleted', { kind, id: rawId as string });
      }
      if (existing && !why) {
        fail('REASON_REQUIRED', 'errors.audit.reason_required', {
          action: 'update',
          entityType: kind,
        });
      }
      const {
        presentations: _p,
        regulatoryRoles: _r,
        ...current
      } = (existing ?? {}) as Record<string, unknown>;
      void _p;
      void _r;
      const parsed = referentialUpsertSchemas[kind].safeParse({ ...current, ...data });
      if (!parsed.success) invalid(kind, parsed.error.issues);
      const value = parsed.data as Record<string, unknown> & { id?: string };
      const id = (value.id ?? uuidv7()) as UUID;
      const domain =
        kind === 'person' ? this.personDomain(existing as PersonView | undefined) : undefined;
      await this.assertWrite(ctx, kind, id, domain);
      await this.write(tx, kind, id, value, existing);
      const after = (await this.find(tx, kind, id)) as ReferentialView;
      await this.deps.audit.record(tctx, {
        action: existing ? 'update' : 'create',
        entity: m0Ref(kind, id),
        before: existing ? json(existing) : null,
        after: json(after),
        ...(why ? { reason: why } : {}),
      });
      await this.emitUpdated(tctx, kind, id, changedKeys(existing ?? null, after));
      if (kind === 'presentation' && existing) {
        const from = (existing as PresentationView).dinStatus;
        const to = (after as PresentationView).dinStatus;
        if (from !== to) {
          await this.deps.events.publish(tctx, corePresentationDinStatusChanged, {
            presentationId: id,
            din: (after as PresentationView).din ?? null,
            from,
            to,
          });
        }
      }
      return { id };
    });
  }

  private async isDeleted(tx: Tx, kind: ReferentialKind, id: string): Promise<boolean> {
    const alive = await this.find(tx, kind, id, false);
    return alive === undefined;
  }

  private async write(
    tx: Tx,
    kind: ReferentialKind,
    id: string,
    v: Record<string, unknown>,
    existing: ReferentialView | undefined,
  ): Promise<void> {
    switch (kind) {
      case 'substance': {
        const data = {
          innFr: v.innFr as string,
          innEn: v.innEn as string,
          rsdSchedule: v.rsdSchedule as never,
          symbol: v.symbol as never,
          atcCode: nullable(v.atcCode as string | undefined),
        };
        if (existing) await tx.substance.update({ where: { id }, data });
        else await tx.substance.create({ data: { id, ...data } });
        return;
      }
      case 'organization': {
        const data = {
          legalName: v.legalName as string,
          nameOnRsdLicence: nullable(v.nameOnRsdLicence as string | undefined),
          neq: nullable(v.neq as string | undefined),
          delNumber: nullable(v.delNumber as string | undefined),
          address: v.address as Prisma.InputJsonValue,
          countryCode: v.countryCode as string,
          provinceCode: nullable(v.provinceCode as string | undefined),
          roles: v.roles as never[],
          smallBusinessStatusUntil: v.smallBusinessStatusUntil
            ? dbDate(v.smallBusinessStatusUntil as string)
            : null,
        };
        if (existing) await tx.organization.update({ where: { id }, data });
        else await tx.organization.create({ data: { id, ...data } });
        return;
      }
      case 'partner': {
        await this.requireAlive(tx, 'organization', v.organizationId as string);
        const data = {
          organizationId: v.organizationId as string,
          partnerType: v.partnerType as never,
          active: v.active as boolean,
        };
        if (existing) await tx.partner.update({ where: { id }, data });
        else await tx.partner.create({ data: { id, ...data } });
        return;
      }
      case 'product': {
        const substanceIds = [...new Set(v.substanceIds as string[])];
        for (const s of substanceIds) await this.requireAlive(tx, 'substance', s);
        if (v.licensorPartnerId)
          await this.requireAlive(tx, 'partner', v.licensorPartnerId as string);
        const data = {
          brandName: v.brandName as string,
          dosageForm: v.dosageForm as string,
          route: v.route as string,
          sterile: v.sterile as boolean,
          storageCondition: nullable(v.storageCondition as string | undefined),
          licensorPartnerId: nullable(v.licensorPartnerId as string | undefined),
          status: v.status as never,
        };
        if (existing) await tx.product.update({ where: { id }, data });
        else await tx.product.create({ data: { id, ...data } });
        // Composition : ajout seulement (aucune suppression physique de la liaison) ; un retrait de
        // substance exige un nouveau produit (valeur prudente, question ouverte QO-M0-42-02).
        const previous = (existing as ProductView | undefined)?.substanceIds ?? [];
        if (previous.some((s) => !substanceIds.includes(s))) {
          fail('VALIDATION', 'errors.referentials.substance_removal_not_allowed');
        }
        await tx.productSubstance.createMany({
          data: substanceIds.map((substanceId) => ({ productId: id, substanceId })),
          skipDuplicates: true,
        });
        return;
      }
      case 'presentation': {
        await this.requireAlive(tx, 'product', v.productId as string);
        const prev = existing as PresentationView | undefined;
        const next = v as unknown as PresentationView;
        if (prev && prev.productId !== next.productId) {
          fail('VALIDATION', 'errors.referentials.presentation_product_immutable');
        }
        if (prev?.din && next.din !== prev.din) {
          fail('VALIDATION', 'errors.referentials.din_immutable');
        }
        if (prev && prev.dinStatus !== next.dinStatus) {
          assertDinTransition(prev.dinStatus, next.dinStatus);
        }
        assertDinConsistency(next);
        const data = {
          productId: next.productId,
          strength: next.strength,
          din: nullable(next.din),
          dinStatus: next.dinStatus,
          marketDate: next.marketDate ? dbDate(next.marketDate) : null,
          upcGtin: nullable(next.upcGtin),
          unitsPerPack: nullable(next.unitsPerPack),
          substanceAmountPerUnitMg: nullable(next.substanceAmountPerUnitMg),
          baseUnit: nullable(next.baseUnit),
        };
        if (prev) await tx.productPresentation.update({ where: { id }, data });
        else await tx.productPresentation.create({ data: { id, ...data } });
        return;
      }
      case 'person': {
        await this.requireAlive(tx, 'organization', v.organizationId as string);
        const data = {
          userId: nullable(v.userId as string | undefined),
          organizationId: v.organizationId as string,
          fullName: v.fullName as string,
          title: nullable(v.title as string | undefined),
          workEmail: nullable(v.workEmail as string | undefined),
        };
        if (existing) await tx.person.update({ where: { id }, data });
        else await tx.person.create({ data: { id, ...data } });
        return;
      }
      case 'authorization': {
        await this.requireAlive(tx, 'organization', v.holderOrganizationId as string);
        if (v.productPresentationId) {
          await this.requireAlive(tx, 'presentation', v.productPresentationId as string);
        }
        if (v.issuedAt && v.expiresAt && (v.expiresAt as string) < (v.issuedAt as string)) {
          fail('VALIDATION', 'errors.referentials.expires_before_issued');
        }
        const data = {
          type: v.type as never,
          number: nullable(v.number as string | undefined),
          status: v.status as never,
          holderOrganizationId: v.holderOrganizationId as string,
          productPresentationId: nullable(v.productPresentationId as string | undefined),
          issuedAt: v.issuedAt ? dbDate(v.issuedAt as string) : null,
          expiresAt: v.expiresAt ? dbDate(v.expiresAt as string) : null,
          conditions: nullable(v.conditions as string | undefined),
        };
        if (existing) await tx.regulatoryAuthorization.update({ where: { id }, data });
        else await tx.regulatoryAuthorization.create({ data: { id, ...data } });
        return;
      }
    }
  }

  private async requireAlive(tx: Tx, kind: ReferentialKind, id: string): Promise<void> {
    const found = await this.find(tx, kind, id);
    if (!found) fail('VALIDATION', 'errors.referentials.reference_not_found', { kind, id });
  }

  /** Suppression logique (motif obligatoire ; refusée si l'élément est encore utilisé). */
  async softDelete(
    ctx: RequestContext,
    kind: ReferentialKind,
    id: string,
    reason: string,
  ): Promise<void> {
    const why = reasonSchema.safeParse(reason ?? '');
    if (!why.success) fail('REASON_REQUIRED', 'errors.audit.reason_required');
    await inTransaction(this.db, ctx, async (tx, tctx) => {
      const before = await this.find(tx, kind, id);
      if (!before) fail('NOT_FOUND', 'errors.referentials.not_found', { kind, id });
      const domain = kind === 'person' ? this.personDomain(before as PersonView) : undefined;
      await this.assertWrite(ctx, kind, id, domain);
      await this.assertUnused(tx, kind, id, before);
      const deletedAt = this.now();
      const data = { deletedAt };
      switch (kind) {
        case 'product':
          await tx.product.update({ where: { id }, data });
          break;
        case 'presentation':
          await tx.productPresentation.update({ where: { id }, data });
          break;
        case 'substance':
          await tx.substance.update({ where: { id }, data });
          break;
        case 'organization':
          await tx.organization.update({
            where: { id },
            data: { ...data, deleteReason: why.data },
          });
          break;
        case 'partner':
          await tx.partner.update({ where: { id }, data });
          break;
        case 'person':
          await tx.person.update({ where: { id }, data });
          break;
        case 'authorization':
          await tx.regulatoryAuthorization.update({ where: { id }, data });
          break;
      }
      await this.deps.audit.record(tctx, {
        action: 'soft_delete',
        entity: m0Ref(kind, id),
        before: json(before),
        after: { deletedAt: deletedAt.toISOString() },
        reason: why.data,
      });
      await this.emitUpdated(tctx, kind, id, ['deletedAt']);
    });
  }

  private async assertUnused(
    tx: Tx,
    kind: ReferentialKind,
    id: string,
    view: ReferentialView,
  ): Promise<void> {
    const inUse = (what: string) =>
      fail('CONFLICT', 'errors.referentials.in_use', { kind, by: what });
    switch (kind) {
      case 'product':
        if ((view as ProductView).presentations.length > 0) inUse('presentation');
        break;
      case 'presentation': {
        const status = (view as PresentationView).dinStatus;
        if (status !== 'pending' && status !== 'cancelled') {
          fail('INVALID_STATE', 'errors.referentials.din_active', { status });
        }
        if (
          await tx.regulatoryAuthorization.count({
            where: { productPresentationId: id, deletedAt: null },
          })
        )
          inUse('authorization');
        break;
      }
      case 'substance':
        if (
          await tx.productSubstance.count({
            where: { substanceId: id, product: { deletedAt: null } },
          })
        )
          inUse('product');
        break;
      case 'organization':
        if (await tx.partner.count({ where: { organizationId: id, deletedAt: null } }))
          inUse('partner');
        if (await tx.person.count({ where: { organizationId: id, deletedAt: null } }))
          inUse('person');
        if (
          await tx.regulatoryAuthorization.count({
            where: { holderOrganizationId: id, deletedAt: null },
          })
        )
          inUse('authorization');
        break;
      case 'partner':
        if (await tx.product.count({ where: { licensorPartnerId: id, deletedAt: null } }))
          inUse('product');
        break;
      case 'person': {
        const today = dbDate(torontoToday(this.now()));
        const active = (view as PersonView).regulatoryRoles.some(
          (r) => r.validTo === undefined || dbDate(r.validTo) >= today,
        );
        if (active) inUse('designation');
        break;
      }
      case 'authorization':
        break;
    }
  }

  /**
   * Changement du statut d'un DIN (à la demande de M5 ou de M4) : transition contrôlée, DIN et
   * date de commercialisation exigés selon le statut cible, motif obligatoire.
   */
  async changeDinStatus(
    ctx: RequestContext,
    id: string,
    input: m0Api.referentials.DinStatusChangeBody,
  ): Promise<PresentationView> {
    const body = R.dinStatusChangeBodySchema.parse(input);
    const current = await this.get('presentation', id);
    assertDinTransition(current.dinStatus, body.to);
    if (body.din && current.din && body.din !== current.din) {
      fail('VALIDATION', 'errors.referentials.din_immutable');
    }
    const data: Record<string, unknown> = {
      id,
      dinStatus: body.to,
      ...(body.din ? { din: body.din } : {}),
      ...(body.marketDate ? { marketDate: body.marketDate } : {}),
    };
    await this.upsert(ctx, 'presentation', data, body.reason);
    return this.get('presentation', id);
  }

  // ───────────────────────────── Désignations ─────────────────────────────

  /** Désigne une personne (désignation datée) ; publie `core.person.regulatory_role_changed`. */
  async addDesignation(ctx: RequestContext, personId: string, input: unknown): Promise<PersonView> {
    const body = R.designationBodySchema.parse(input);
    await inTransaction(this.db, ctx, async (tx, tctx) => {
      const person = (await this.find(tx, 'person', personId)) as PersonView | undefined;
      if (!person)
        fail('NOT_FOUND', 'errors.referentials.not_found', { kind: 'person', id: personId });
      await this.assertWrite(ctx, 'person', personId, designationDomain(body.role));
      const end = body.validTo ?? '9999-12-31';
      const overlap = person.regulatoryRoles.some(
        (r) =>
          r.role === body.role &&
          (r.siteRef ?? null) === (body.siteRef ?? null) &&
          r.validFrom <= end &&
          (r.validTo ?? '9999-12-31') >= body.validFrom,
      );
      if (overlap) fail('CONFLICT', 'errors.referentials.designation_overlap', { role: body.role });
      const row = await tx.personRegulatoryRole.create({
        data: {
          personId,
          role: body.role,
          siteRef: body.siteRef ?? null,
          validFrom: dbDate(body.validFrom),
          validTo: body.validTo ? dbDate(body.validTo) : null,
          designationDocumentId: body.designationDocumentId ?? null,
        },
      });
      const view = designationView(row);
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: m0Ref('person_regulatory_role', row.id),
        after: json({ personId, ...view }),
        ...(body.reason ? { reason: body.reason } : {}),
      });
      await this.deps.events.publish(tctx, corePersonRegulatoryRoleChanged, {
        personId: personId as UUID,
        role: body.role,
        change: 'designated',
        effectiveDate: body.validFrom,
      });
      if (body.validTo) {
        await this.deps.events.publish(tctx, corePersonRegulatoryRoleChanged, {
          personId: personId as UUID,
          role: body.role,
          change: 'ended',
          effectiveDate: body.validTo,
        });
      }
    });
    return this.get('person', personId);
  }

  /** Termine une désignation à une date (motif obligatoire). */
  async endDesignation(
    ctx: RequestContext,
    personId: string,
    designationId: string,
    input: unknown,
  ): Promise<PersonView> {
    const body = R.designationEndBodySchema.parse(input);
    await inTransaction(this.db, ctx, async (tx, tctx) => {
      const row = await tx.personRegulatoryRole.findFirst({
        where: { id: designationId, personId, person: { deletedAt: null } },
      });
      if (!row) fail('NOT_FOUND', 'errors.referentials.designation_not_found');
      await this.assertWrite(ctx, 'person', personId, designationDomain(row.role));
      const before = designationView(row);
      if (body.validTo < before.validFrom) {
        fail('VALIDATION', 'errors.referentials.designation_end_before_start');
      }
      if (before.validTo !== undefined && before.validTo <= body.validTo) {
        fail('INVALID_STATE', 'errors.referentials.designation_already_ended', {
          validTo: before.validTo,
        });
      }
      const updated = await tx.personRegulatoryRole.update({
        where: { id: designationId },
        data: { validTo: dbDate(body.validTo) },
      });
      await this.deps.audit.record(tctx, {
        action: 'update',
        entity: m0Ref('person_regulatory_role', designationId),
        before: json({ personId, ...before }),
        after: json({ personId, ...designationView(updated) }),
        reason: body.reason,
      });
      await this.deps.events.publish(tctx, corePersonRegulatoryRoleChanged, {
        personId: personId as UUID,
        role: row.role,
        change: 'ended',
        effectiveDate: body.validTo,
      });
    });
    return this.get('person', personId);
  }

  // ───────────────────────────── Ententes ─────────────────────────────

  /** Enregistre une entente d'un partenaire (document de la GED). */
  async addAgreement(
    ctx: RequestContext,
    partnerId: string,
    input: unknown,
  ): Promise<PartnerAgreementView> {
    const body = R.partnerAgreementBodySchema.parse(input);
    return inTransaction(this.db, ctx, async (tx, tctx) => {
      if (!(await this.find(tx, 'partner', partnerId))) {
        fail('NOT_FOUND', 'errors.referentials.not_found', { kind: 'partner', id: partnerId });
      }
      await this.assertWrite(ctx, 'partner', partnerId);
      if (!(await tx.document.count({ where: { id: body.documentId } }))) {
        fail('VALIDATION', 'errors.referentials.document_not_found');
      }
      const row = await tx.partnerAgreement.create({
        data: {
          partnerId,
          kind: body.kind,
          documentId: body.documentId,
          effectiveFrom: dbDate(body.effectiveFrom),
          effectiveTo: body.effectiveTo ? dbDate(body.effectiveTo) : null,
        },
      });
      const view = agreementView(row);
      await this.deps.audit.record(tctx, {
        action: 'create',
        entity: m0Ref('partner_agreement', row.id),
        after: json(view),
        ...(body.reason ? { reason: body.reason } : {}),
      });
      await this.emitUpdated(tctx, 'partner', partnerId, ['agreements']);
      return view;
    });
  }
}

/** Contrôle d'une transition du statut d'un DIN. */
export function assertDinTransition(from: DinStatus, to: DinStatus): void {
  if (!R.isDinStatusTransitionAllowed(from, to)) {
    fail('INVALID_STATE', 'errors.referentials.din_transition', { from, to });
  }
}

/** Cohérence du DIN, de son statut et de la date de commercialisation. */
export function assertDinConsistency(
  p: Pick<PresentationView, 'din' | 'dinStatus' | 'marketDate'>,
): void {
  if (R.DIN_REQUIRED_STATUSES.includes(p.dinStatus) && !p.din) {
    fail('VALIDATION', 'errors.referentials.din_required', { status: p.dinStatus });
  }
  if (p.dinStatus === 'pending' && p.din) {
    fail('VALIDATION', 'errors.referentials.din_not_assigned_yet');
  }
  if ((p.dinStatus === 'marketed' || p.dinStatus === 'dormant') && !p.marketDate) {
    fail('VALIDATION', 'errors.referentials.market_date_required', { status: p.dinStatus });
  }
}

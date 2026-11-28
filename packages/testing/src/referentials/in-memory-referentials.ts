/**
 * Simulacre de `ReferentialService` (M0 §7.1.12) : référentiels en mémoire initialisés avec des
 * données synthétiques ; écritures autorisées (`core.referential.write`), validées par les
 * schémas Zod du contrat, auditées (motif obligatoire pour une modification) et publiées
 * (`core.referential.updated`, `core.presentation.din_status_changed`).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  corePresentationDinStatusChanged,
  coreReferentialUpdated,
  referentialUpsertSchemas,
  type AuditService,
  type AuthorizationView,
  type AuthzService,
  type EventBus,
  type IsoDate,
  type JsonValue,
  type OrganizationView,
  type PartnerView,
  type PersonLookupRole,
  type PersonView,
  type PresentationView,
  type ProductView,
  type ReferentialKind,
  type ReferentialService,
  type RequestContext,
  type SubstanceView,
  type UUID,
} from '@biovigil/contracts';
import type { FakeClock } from '../core/clock.js';
import { uuidv7 } from '../core/ids.js';
import { changedPaths } from '../core/json-paths.js';
import type { InMemoryTransactions } from '../core/transactions.js';
import { syntheticReferentialSeed, type ReferentialSeed } from './synthetic-seed.js';

type StoredProduct = Omit<ProductView, 'presentations'>;

interface Stores {
  product: Map<UUID, StoredProduct>;
  presentation: Map<UUID, PresentationView>;
  substance: Map<UUID, SubstanceView>;
  organization: Map<UUID, OrganizationView>;
  partner: Map<UUID, PartnerView>;
  person: Map<UUID, PersonView>;
  authorization: Map<UUID, AuthorizationView>;
}

/** Dépendances du simulacre des référentiels. */
export interface InMemoryReferentialsDeps {
  clock: FakeClock;
  transactions: InMemoryTransactions;
  audit: () => AuditService;
  authz: () => AuthzService;
  events: () => EventBus;
  seed?: ReferentialSeed;
}

const byId = <T extends { id: UUID }>(items: T[]) =>
  new Map(items.map((i) => [i.id, structuredClone(i)]));

/** Simulacre des référentiels. */
export class InMemoryReferentialService implements ReferentialService {
  private readonly stores: Stores;

  constructor(private readonly deps: InMemoryReferentialsDeps) {
    const seed = deps.seed ?? syntheticReferentialSeed();
    this.stores = {
      product: byId(seed.products),
      presentation: byId(seed.presentations),
      substance: byId(seed.substances),
      organization: byId(seed.organizations),
      partner: byId(seed.partners),
      person: byId(seed.persons),
      authorization: byId(seed.authorizations),
    };
  }

  private productView(p: StoredProduct): ProductView {
    return structuredClone({
      ...p,
      presentations: [...this.stores.presentation.values()].filter((x) => x.productId === p.id),
    });
  }

  async getProduct(id: UUID): Promise<ProductView> {
    const p = this.stores.product.get(id);
    if (!p)
      throw new BiovigilError('NOT_FOUND', 'errors.referentials.not_found', {
        kind: 'product',
        id,
      });
    return this.productView(p);
  }

  async findPresentationByDin(din: string): Promise<PresentationView | null> {
    const p = [...this.stores.presentation.values()].find((x) => x.din === din);
    return p ? structuredClone(p) : null;
  }

  async listProducts(
    filter: { status?: string[]; rsdSchedule?: string[] } = {},
  ): Promise<ProductView[]> {
    return [...this.stores.product.values()]
      .filter((p) => !filter.status || filter.status.includes(p.status))
      .filter(
        (p) =>
          !filter.rsdSchedule ||
          p.substanceIds.some((s) => {
            const sub = this.stores.substance.get(s);
            return sub !== undefined && (filter.rsdSchedule ?? []).includes(sub.rsdSchedule);
          }),
      )
      .map((p) => this.productView(p));
  }

  async getOrganization(id: UUID): Promise<OrganizationView> {
    const o = this.stores.organization.get(id);
    if (!o)
      throw new BiovigilError('NOT_FOUND', 'errors.referentials.not_found', {
        kind: 'organization',
        id,
      });
    return structuredClone(o);
  }

  async listPersonsByRole(role: PersonLookupRole, asOf?: IsoDate): Promise<PersonView[]> {
    const day = asOf ?? this.deps.clock.today();
    return [...this.stores.person.values()]
      .filter((p) =>
        p.regulatoryRoles.some(
          (r) =>
            r.role === role && r.validFrom <= day && (r.validTo === undefined || day <= r.validTo),
        ),
      )
      .map((p) => structuredClone(p));
  }

  async upsert<T extends ReferentialKind>(
    ctx: RequestContext,
    kind: T,
    data: unknown,
    reason?: string,
  ): Promise<{ id: UUID }> {
    await this.deps.authz().assert(ctx, 'core.referential.write');
    const schema = referentialUpsertSchemas[kind];
    if (!schema)
      throw new BiovigilError('VALIDATION', 'errors.referentials.unknown_kind', { kind });
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.referentials.invalid', {
        kind,
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
      });
    }
    const value = parsed.data as { id?: UUID } & Record<string, unknown>;
    const store = this.stores[kind] as Map<UUID, { id: UUID }>;
    const existing = value.id ? store.get(value.id) : undefined;
    const id = value.id ?? uuidv7(this.deps.clock.now());
    if (existing && !reason?.trim()) {
      throw new BiovigilError('REASON_REQUIRED', 'errors.audit.reason_required', {
        action: 'update',
        entityType: kind,
      });
    }
    let next: { id: UUID } & Record<string, unknown> = { ...value, id };
    if (kind === 'person') {
      next = {
        ...next,
        regulatoryRoles: (existing as PersonView | undefined)?.regulatoryRoles ?? [],
      };
    }
    if (
      kind === 'presentation' &&
      !this.stores.product.has((next as unknown as PresentationView).productId)
    ) {
      throw new BiovigilError('VALIDATION', 'errors.referentials.unknown_product');
    }
    const before = (existing ?? null) as JsonValue | null;
    const after = next as unknown as JsonValue;
    const paths = changedPaths(before, after);
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: existing ? 'update' : 'create',
        entity: { module: 'm0', type: kind, id },
        before,
        after,
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      });
      if (paths.length > 0) {
        await this.deps
          .events()
          .publish(tctx, coreReferentialUpdated, { kind, id, changedPaths: paths });
      }
      if (kind === 'presentation') {
        const prev = existing as PresentationView | undefined;
        const cur = next as unknown as PresentationView;
        if (prev && prev.dinStatus !== cur.dinStatus) {
          await this.deps.events().publish(tctx, corePresentationDinStatusChanged, {
            presentationId: id,
            din: cur.din ?? null,
            from: prev.dinStatus,
            to: cur.dinStatus,
          });
        }
      }
      await this.deps.transactions.afterCommit(tctx.tx, () => {
        store.set(id, structuredClone(next));
      });
    });
    return { id };
  }
}

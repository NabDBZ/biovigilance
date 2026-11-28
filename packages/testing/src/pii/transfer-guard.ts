/**
 * Simulacre de `TransferGuard` (Loi 25, art. 17 ; `01_architecture.md` §8) : toute communication
 * de PII vers une organisation située **hors du Québec** exige une `DataTransferAuthorization`
 * valide (EFVP + entente écrite) pour cette organisation et cette finalité, à la date du jour (HE).
 * Une organisation inconnue est refusée (valeur prudente).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  dataTransferAuthorizationInputSchema,
  type AuditService,
  type AuthzService,
  type DataTransferAuthorizationInput,
  type IsoDate,
  type IsoInstant,
  type ReferentialService,
  type RequestContext,
  type TransferGuard,
  type UUID,
} from '@biovigil/contracts';
import type { FakeClock } from '../core/clock.js';
import { uuidv7 } from '../core/ids.js';
import type { InMemoryTransactions } from '../core/transactions.js';

/** Autorisation de communication hors Québec enregistrée. */
export interface DataTransferAuthorizationRecord {
  id: UUID;
  organizationId: UUID;
  destinationCountry: string;
  destinationProvince?: string;
  purpose: string;
  efvpDocumentId: UUID;
  agreementDocumentId: UUID;
  validFrom: IsoDate;
  validTo?: IsoDate;
  approvedBy: UUID;
  createdAt: IsoInstant;
  revokedAt?: IsoInstant;
}

/** Dépendances du simulacre. */
export interface InMemoryTransferGuardDeps {
  clock: FakeClock;
  transactions: InMemoryTransactions;
  audit: () => AuditService;
  authz: () => AuthzService;
  referentials: () => ReferentialService;
}

const normalizePurpose = (p: string) => p.trim().toLowerCase();

/** Vrai si l'organisation est située au Québec. */
export function isInQuebec(org: { countryCode: string; provinceCode?: string }): boolean {
  return org.countryCode === 'CA' && org.provinceCode === 'QC';
}

/** Simulacre du contrôle des communications hors Québec. */
export class InMemoryTransferGuard implements TransferGuard {
  private readonly authorizations = new Map<UUID, DataTransferAuthorizationRecord>();

  constructor(private readonly deps: InMemoryTransferGuardDeps) {}

  async assertAllowed(
    _ctx: RequestContext,
    input: { organizationId: UUID; containsPii: boolean; purpose: string },
  ): Promise<{ authorizationId?: UUID }> {
    if (!input.containsPii) return {};
    const deny = () =>
      new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'errors.transfer.not_authorized', {
        organizationId: input.organizationId,
      });
    let org;
    try {
      org = await this.deps.referentials().getOrganization(input.organizationId);
    } catch {
      throw deny();
    }
    if (isInQuebec(org)) return {};
    const today = this.deps.clock.today();
    const auth = [...this.authorizations.values()].find(
      (a) =>
        a.organizationId === input.organizationId &&
        a.revokedAt === undefined &&
        normalizePurpose(a.purpose) === normalizePurpose(input.purpose) &&
        a.validFrom <= today &&
        (a.validTo === undefined || today <= a.validTo),
    );
    if (!auth) throw deny();
    return { authorizationId: auth.id };
  }

  // ───────── Outils hors contrat (endpoint `POST /transfer-authorizations` de M0) ─────────

  /** Enregistre une autorisation (EFVP + entente) ; exige `core.transfer_authorization.manage`. */
  async authorize(
    ctx: RequestContext,
    input: DataTransferAuthorizationInput,
  ): Promise<DataTransferAuthorizationRecord> {
    await this.deps.authz().assert(ctx, 'core.transfer_authorization.manage');
    const v = dataTransferAuthorizationInputSchema.parse(input);
    const validFrom = v.validFrom ?? this.deps.clock.today();
    if (v.validTo !== undefined && v.validTo < validFrom) {
      throw new BiovigilError('VALIDATION', 'errors.transfer.validity');
    }
    const id = uuidv7(this.deps.clock.now());
    const record: DataTransferAuthorizationRecord = {
      id,
      organizationId: v.organizationId,
      destinationCountry: v.destinationCountry,
      ...(v.destinationProvince ? { destinationProvince: v.destinationProvince } : {}),
      purpose: v.purpose,
      efvpDocumentId: v.efvpDocumentId,
      agreementDocumentId: v.agreementDocumentId,
      validFrom,
      ...(v.validTo ? { validTo: v.validTo } : {}),
      approvedBy: ctx.actor.id,
      createdAt: this.deps.clock.nowIso(),
    };
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: 'create',
        entity: { module: 'm0', type: 'data_transfer_authorization', id },
        after: record as unknown as Record<string, string>,
        approvedBy: ctx.actor.id,
      });
      await this.deps.transactions.afterCommit(tctx.tx, () => {
        this.authorizations.set(id, record);
      });
    });
    return { ...record };
  }

  /** Révoque une autorisation (motif obligatoire, audité). */
  async revoke(ctx: RequestContext, id: UUID, reason: string): Promise<void> {
    await this.deps.authz().assert(ctx, 'core.transfer_authorization.manage');
    const rec = this.authorizations.get(id);
    if (!rec) throw new BiovigilError('NOT_FOUND', 'errors.transfer.not_found', { id });
    await this.deps.transactions.run(ctx, async (tctx) => {
      await this.deps.audit().record(tctx, {
        action: 'revoke',
        entity: { module: 'm0', type: 'data_transfer_authorization', id },
        reason,
      });
      await this.deps.transactions.afterCommit(tctx.tx, () => {
        rec.revokedAt = this.deps.clock.nowIso();
      });
    });
  }

  /** Autorisations enregistrées. */
  list(): DataTransferAuthorizationRecord[] {
    return [...this.authorizations.values()].map((a) => ({ ...a }));
  }
}

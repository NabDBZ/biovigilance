/**
 * Adaptateur Prisma du port {@link M0MergeSources} (§10.2) : les fournisseurs de champs fusionnés
 * de M0 (`org`, `product`, `presentation`, `authorization`, `person`, `doc`, `sys`) lisent les
 * référentiels par `PrismaReferentialService` (lecture seule) et le dépôt documentaire par la base.
 *
 * Aucune écriture : l'audit et le bus fournis au service des référentiels ne sont jamais appelés
 * par les méthodes de lecture (ils refusent toute écriture).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type IsoDate,
  type PersonView,
  type RegulatoryRole,
  type UUID,
} from '@biovigil/contracts';
import {
  createM0MergeFieldProviders,
  MergeFieldRegistry,
  type M0MergeSources,
  type MergeDocumentVersion,
} from '@biovigil/documents/merge';
import type { PrismaClient } from '@prisma/client';
import { PrismaReferentialService } from '../referentials/referential.service.js';

/** Dépendances de l'adaptateur. */
export interface PrismaM0MergeSourcesDeps {
  db: PrismaClient;
  now?: () => Date;
}

const readOnly = () => Promise.reject(new Error('sources des champs fusionnés : lecture seule'));

/** Sources des champs fusionnés de M0 sur PostgreSQL. */
export class PrismaM0MergeSources implements M0MergeSources {
  private readonly referentials: PrismaReferentialService;
  private readonly clock: () => Date;

  constructor(private readonly deps: PrismaM0MergeSourcesDeps) {
    this.clock = deps.now ?? (() => new Date());
    this.referentials = new PrismaReferentialService({
      db: deps.db,
      audit: { record: readOnly },
      events: { publish: readOnly },
      authz: { assert: readOnly },
      now: this.clock,
    });
  }

  getOrganization(id: UUID) {
    return this.referentials.get('organization', id);
  }

  getProduct(id: UUID) {
    return this.referentials.get('product', id);
  }

  getSubstance(id: UUID) {
    return this.referentials.get('substance', id);
  }

  getPresentation(id: UUID) {
    return this.referentials.get('presentation', id);
  }

  getAuthorization(id: UUID) {
    return this.referentials.get('authorization', id);
  }

  listPersonsByRole(role: RegulatoryRole, asOf?: IsoDate): Promise<PersonView[]> {
    return this.referentials.listPersonsByRole(
      role as Parameters<PrismaReferentialService['listPersonsByRole']>[0],
      asOf,
    );
  }

  async getDocumentVersion(id: UUID): Promise<MergeDocumentVersion> {
    const row = await this.deps.db.documentVersion.findUnique({
      where: { id },
      select: {
        version: true,
        effectiveAt: true,
        document: { select: { number: true, title: true } },
      },
    });
    if (!row) throw new BiovigilError('NOT_FOUND', 'documents.errors.version_not_found', { id });
    return {
      number: row.document.number,
      version: row.version,
      title: row.document.title,
      ...(row.effectiveAt ? { effectiveAt: row.effectiveAt.toISOString() } : {}),
    };
  }

  async getUserDisplayName(id: UUID): Promise<string> {
    const user = await this.deps.db.user.findUnique({
      where: { id },
      select: { displayName: true },
    });
    if (!user) throw new BiovigilError('NOT_FOUND', 'errors.users.not_found', { id });
    return user.displayName;
  }

  now(): Date {
    return this.clock();
  }
}

/** Registre des champs fusionnés de M0 branché sur la base. */
export function createPrismaMergeRegistry(deps: PrismaM0MergeSourcesDeps): MergeFieldRegistry {
  const registry = new MergeFieldRegistry();
  for (const provider of createM0MergeFieldProviders(new PrismaM0MergeSources(deps))) {
    registry.register(provider);
  }
  return registry;
}

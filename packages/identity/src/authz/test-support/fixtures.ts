/**
 * Annuaire synthétique pour les tests de l'autorisation (aucune donnée réelle).
 */
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { RegulatoryRole, RoleCode } from '@biovigil/contracts';
import { isPrivilegedRole } from '../role-catalog.js';

/** Instant de référence des tests. */
export const T0 = new Date('2026-12-01T15:00:00.000Z');

/** Approbateur fictif des attributions privilégiées créées directement. */
export const FIXTURE_APPROVER = '019acb00-0000-7000-8000-0000000fffff';

/** Crée l'organisation fictive Biomed. */
export async function createOrganization(db: PrismaClient): Promise<string> {
  const org = await db.organization.create({
    data: {
      legalName: 'Organisation fictive (test)',
      address: { line1: '0, voie fictive', city: 'Ville fictive', country: 'CA', synthetic: true },
      countryCode: 'CA',
      provinceCode: 'QC',
      roles: ['biomed'],
    },
  });
  return org.id;
}

/** Options d'un utilisateur synthétique. */
export interface FixtureUser {
  roles?: (
    | RoleCode
    | {
        code: RoleCode;
        scopeModule?: 'm1' | 'm2';
        scopeProductId?: string;
        validTo?: Date;
        approved?: boolean;
        revoked?: boolean;
      }
  )[];
  status?: 'pending_activation' | 'active' | 'suspended' | 'deactivated';
  accessExpiresAt?: Date | null;
  isServiceAccount?: boolean;
}

/** Crée un utilisateur synthétique et ses attributions (créées le 2026-11-01). */
export async function createUser(db: PrismaClient, opts: FixtureUser = {}): Promise<string> {
  const n = randomUUID().slice(0, 8);
  const user = await db.user.create({
    data: {
      oidcIssuer: 'https://idp.example.test/synthetique',
      oidcSubject: `synthetic-${n}`,
      email: `utilisateur.${n}@example.test`,
      displayName: `Utilisateur fictif ${n}`,
      status: opts.status ?? 'active',
      isServiceAccount: opts.isServiceAccount ?? false,
      accessExpiresAt: opts.accessExpiresAt ?? null,
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
    },
  });
  for (const r of opts.roles ?? []) {
    const spec = typeof r === 'string' ? { code: r } : r;
    await db.userRoleAssignment.create({
      data: {
        userId: user.id,
        roleCode: spec.code,
        scopeModule: 'scopeModule' in spec ? (spec.scopeModule ?? null) : null,
        scopeProductId: 'scopeProductId' in spec ? (spec.scopeProductId ?? null) : null,
        validFrom: new Date('2026-11-01T00:00:00.000Z'),
        validTo: 'validTo' in spec ? (spec.validTo ?? null) : null,
        requestedBy: FIXTURE_APPROVER,
        approvedBy:
          isPrivilegedRole(spec.code) && ('approved' in spec ? spec.approved !== false : true)
            ? FIXTURE_APPROVER
            : null,
        ...('revoked' in spec && spec.revoked
          ? { revokedAt: new Date('2026-11-15T00:00:00.000Z'), revokedBy: FIXTURE_APPROVER }
          : {}),
      },
    });
  }
  return user.id;
}

/** Désigne un utilisateur (`PersonRegulatoryRole`). */
export async function designate(
  db: PrismaClient,
  organizationId: string,
  userId: string,
  role: RegulatoryRole,
  validTo: Date | null = null,
): Promise<void> {
  const person = await db.person.upsert({
    where: { userId },
    create: { userId, organizationId, fullName: 'Personne fictive (test)' },
    update: {},
  });
  await db.personRegulatoryRole.create({
    data: { personId: person.id, role, validFrom: new Date('2026-01-01'), validTo },
  });
}

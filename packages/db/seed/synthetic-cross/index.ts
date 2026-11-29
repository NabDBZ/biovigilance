/**
 * INT-01 — jeu synthétique commun aux démonstrations inter-modules (D2…), après
 * `seed/synthetic` : acteur système des tâches et du bus, comptes de service des modules
 * (`svc_m1_icsr`, `svc_m2_safety`, `svc_m3_literature`, `svc_m4_supply`, `svc_m7_quality` :
 * permissions techniques nominatives seulement, **aucune signature**), nœud de classement des
 * messages E2B, licence RSD d'installation synthétique de Biomed (M4) et MedDRA de
 * démonstration (aucun code réel : plage 19999xxx chargée par l'API). Idempotent ; refusé en
 * production. Aucune donnée réelle.
 *
 * Le rôle d'un compte de service porte ses permissions : `tools/dev` (`pnpm dev:all`) en tire
 * les jetons de développement des comptes (bouchon `dev-stub`), jamais versionnés.
 *
 * En production, le compte de service est provisionné par M0 (`ServiceAccountService.provision`,
 * audité) : ce jeu ne sert qu'aux environnements de développement, de démonstration et de CI.
 *
 * @packageDocumentation
 */
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import pg from 'pg';
import { seedM2 } from '../m2/index.js';
import { seedM3Sources } from '../m3/index.js';
import { seedM5Sources } from './m5-sources.js';

/** Acteur système (bus, travailleur, récepteurs : `SYSTEM_ACTOR_ID` de `@biovigil/events`). */
export const SYSTEM_USER_ID = '00000000-0000-7000-8000-000000000001';
/** Compte de service de M1. */
export const M1_SERVICE_ACCOUNT_ID = '019acb00-0000-7000-9000-00000000a1c1';
export const M1_SERVICE_ROLE = 'svc_m1_icsr';
export const M1_SERVICE_PERMISSIONS = [
  'm6.submission.read',
  'm6.submission.request',
  'm6.package.prepare',
  'm6.transmission.send',
  'core.deadline.read',
  'core.task.create',
] as const;
/**
 * Compte de service de M4 (rappels, pénuries, RSD → M6 en mode paquet, INT-02). M6 lit
 * l'échéance amont avec le contexte de l'appelant : `core.deadline.read` (décision
 * 2026-11-29-m4-routes-ajoutees §5).
 */
export const M4_SERVICE_ACCOUNT_ID = '019acb00-0000-7000-9000-00000000a4c4';
export const M4_SERVICE_ROLE = 'svc_m4_supply';
export const M4_SERVICE_PERMISSIONS = [
  'm6.submission.read',
  'm6.submission.request',
  'core.deadline.read',
  // Appels du travailleur (file `m4-jobs`, lot M4-24).
  'm4.job.run',
] as const;

/** Compte de service de M2 (demandes à M6, résumé de M3, API agrégée de M1, tâches de fond). */
export const M2_SERVICE_ACCOUNT_ID = '019acb00-0000-7000-9000-00000000a2c2';
export const M2_SERVICE_ROLE = 'svc_m2_safety';
export const M2_SERVICE_PERMISSIONS = [
  'm6.submission.request',
  'm6.submission.read',
  'm3.period_summary.read',
  'm1.aggregate.read',
  'core.deadline.read',
  'core.task.create',
] as const;
/** Compte de service de M3 (passe quotidienne, abonnements, création de cas dans M1). */
export const M3_SERVICE_ACCOUNT_ID = '019acb00-0000-7000-9000-00000000a3c3';
export const M3_SERVICE_ROLE = 'svc_m3_literature';
export const M3_SERVICE_PERMISSIONS = [
  'core.deadline.read',
  'core.task.create',
  'm1.case.create_from_literature',
  'm1.literature_case.search',
] as const;
/** Compte de service des tâches planifiées de M7 (file `m7-jobs` hébergée par l'API). */
export const M7_SERVICE_ACCOUNT_ID = '019acb00-0000-7000-9000-00000000a7c7';
export const M7_SERVICE_ROLE = 'svc_m7_quality';
export const M7_SERVICE_PERMISSIONS = [
  'm7.offline_kit.read',
  'core.deadline.read',
  'core.task.create',
] as const;
/** Organisation Biomed du jeu `seed/synthetic`. */
export const BIOMED_ORGANIZATION_ID = '019acb00-0000-7000-8000-000000000101';
/** Licence RSD d'installation synthétique de Biomed (`M4_DEFAULT_FACILITY_LICENCE_ID`). */
export const M4_FACILITY_LICENCE_ID = '019acb00-0000-7000-8000-0000000004d1';

/** Comptes de service du jeu commun. */
export const SERVICE_ACCOUNTS = [
  {
    id: M1_SERVICE_ACCOUNT_ID,
    role: M1_SERVICE_ROLE,
    key: 'm1_icsr',
    email: 'm1-icsr',
    permissions: M1_SERVICE_PERMISSIONS,
  },
  {
    id: M2_SERVICE_ACCOUNT_ID,
    role: M2_SERVICE_ROLE,
    key: 'm2_safety',
    email: 'm2-safety',
    permissions: M2_SERVICE_PERMISSIONS,
  },
  {
    id: M3_SERVICE_ACCOUNT_ID,
    role: M3_SERVICE_ROLE,
    key: 'm3_literature',
    email: 'm3-literature',
    permissions: M3_SERVICE_PERMISSIONS,
  },
  {
    id: M4_SERVICE_ACCOUNT_ID,
    role: M4_SERVICE_ROLE,
    key: 'm4_supply',
    email: 'm4-supply',
    permissions: M4_SERVICE_PERMISSIONS,
  },
  {
    id: M7_SERVICE_ACCOUNT_ID,
    role: M7_SERVICE_ROLE,
    key: 'm7_quality',
    email: 'm7-quality',
    permissions: M7_SERVICE_PERMISSIONS,
  },
] as const;
/** Nœud de classement des messages E2B déposés par M1. */
export const E2B_CLASSIFICATION_CODE = 'PV-04-E2B';
const ISSUER = 'urn:biovigil:internal';

/** Amorce le jeu commun (idempotent). */
export async function seedSyntheticCross(prisma: PrismaClient): Promise<void> {
  if (process.env.NODE_ENV === 'production')
    throw new Error('jeu synthétique refusé en production');
  await prisma.$transaction(async (tx) => {
    await tx.user.upsert({
      where: { id: SYSTEM_USER_ID },
      update: {},
      create: {
        id: SYSTEM_USER_ID,
        oidcIssuer: ISSUER,
        oidcSubject: 'system',
        email: 'system@service-accounts.biovigil.invalid',
        displayName: 'BioVigil (système)',
        status: 'active',
        isServiceAccount: true,
      },
    });
    for (const sa of SERVICE_ACCOUNTS) {
      await tx.role.upsert({
        where: { code: sa.role },
        update: { permissions: [...sa.permissions] },
        create: {
          code: sa.role,
          labelKey: `core.serviceAccounts.${sa.key}`,
          privileged: false,
          permissions: [...sa.permissions],
        },
      });
      await tx.user.upsert({
        where: { id: sa.id },
        update: {},
        create: {
          id: sa.id,
          oidcIssuer: ISSUER,
          oidcSubject: sa.role,
          email: `${sa.email}@service-accounts.biovigil.invalid`,
          displayName: `Compte de service ${sa.key}`,
          status: 'active',
          isServiceAccount: true,
        },
      });
      const assigned = await tx.userRoleAssignment.findFirst({
        where: { userId: sa.id, roleCode: sa.role, revokedAt: null },
      });
      if (!assigned) {
        await tx.userRoleAssignment.create({
          data: {
            userId: sa.id,
            roleCode: sa.role,
            requestedBy: SYSTEM_USER_ID,
            validFrom: new Date('2026-01-01T00:00:00Z'),
          },
        });
      }
    }
    await tx.retentionClass.upsert({
      where: { code: 'PV_RECORDS_25Y' },
      update: {},
      create: {
        code: 'PV_RECORDS_25Y',
        version: 1,
        titleFr: 'Dossiers de pharmacovigilance (25 ans)',
        titleEn: 'Pharmacovigilance records (25 years)',
        // REQ-M0-042 : RAD C.01.020(1)-(2), 25 ans après la création.
        legalBasis: 'RAD C.01.020(2)',
        trigger: 'created',
        durationYears: 25,
        endAction: 'review',
      },
    });
    // Licence RSD d'installation (M4 : rattachement des incidents, du rapport mensuel et des
    // destructions). Numéro fictif, jamais un numéro réel de Santé Canada.
    const biomed = await tx.organization.findUnique({ where: { id: BIOMED_ORGANIZATION_ID } });
    if (biomed) {
      await tx.regulatoryAuthorization.upsert({
        where: { id: M4_FACILITY_LICENCE_ID },
        update: {},
        create: {
          id: M4_FACILITY_LICENCE_ID,
          type: 'rsd_dealer_licence',
          number: 'SYNTH-RSD-0001',
          status: 'active',
          holderOrganizationId: BIOMED_ORGANIZATION_ID,
          issuedAt: new Date('2026-01-01T00:00:00Z'),
          conditions: 'SYNTHÉTIQUE — licence de démonstration, aucune valeur réelle',
        },
      });
    }
    await tx.classificationNode.upsert({
      where: { code: E2B_CLASSIFICATION_CODE },
      update: {},
      create: {
        code: E2B_CLASSIFICATION_CODE,
        titleFr: 'Messages E2B des cas individuels',
        titleEn: 'Individual case E2B messages',
        defaultRetentionClass: 'PV_RECORDS_25Y',
        defaultConfidentiality: 'confidential',
      },
    });
  });
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedSyntheticCross(prisma);
    // Référentiels des modules (autorités étrangères de M2, sources bibliographiques de M3).
    await seedM2(prisma);
    await seedM5Sources(prisma);
    const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await sql.connect();
    try {
      await seedM3Sources(sql);
    } finally {
      await sql.end();
    }
    process.stdout.write('Jeu synthétique commun (INT-01) : terminé\n');
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error('Échec du jeu commun :', err instanceof Error ? err.message : 'erreur inconnue');
    process.exitCode = 1;
  });
}

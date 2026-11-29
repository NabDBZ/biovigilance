/**
 * INT-01 — jeu synthétique commun aux démonstrations inter-modules (D2…), après
 * `seed/synthetic` : acteur système des tâches et du bus, compte de service de M1
 * (`svc_m1_icsr`) et de M4 (`svc_m4_supply`) : demandes de soumission à M6 (INT-02), nœud de
 * classement des messages E2B et
 * MedDRA de démonstration (aucun code réel : plage 19999xxx chargée par l'API). Idempotent ;
 * refusé en production. Aucune donnée réelle.
 *
 * En production, le compte de service est provisionné par M0 (`ServiceAccountService.provision`,
 * audité) : ce jeu ne sert qu'aux environnements de développement, de démonstration et de CI.
 *
 * @packageDocumentation
 */
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';

/** Acteur système (bus, travailleur, récepteurs : `SYSTEM_ACTOR_ID` de `@biovigil/events`). */
export const SYSTEM_USER_ID = '00000000-0000-7000-8000-000000000001';
/** Compte de service de M1. */
export const M1_SERVICE_ACCOUNT_ID = '019acb00-0000-7000-9000-00000000a1c1';
export const M1_SERVICE_ROLE = 'svc_m1_icsr';
export const M1_SERVICE_PERMISSIONS = ['m6.submission.read', 'm6.submission.request'] as const;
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

/** Comptes de service du jeu commun. */
const SERVICE_ACCOUNTS = [
  {
    id: M1_SERVICE_ACCOUNT_ID,
    role: M1_SERVICE_ROLE,
    key: 'm1_icsr',
    email: 'm1-icsr',
    permissions: M1_SERVICE_PERMISSIONS,
  },
  {
    id: M4_SERVICE_ACCOUNT_ID,
    role: M4_SERVICE_ROLE,
    key: 'm4_supply',
    email: 'm4-supply',
    permissions: M4_SERVICE_PERMISSIONS,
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

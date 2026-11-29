/**
 * INT-01 — jeu synthétique commun aux démonstrations inter-modules (D2…), après
 * `seed/synthetic` : acteur système des tâches et du bus, compte de service de M1
 * (`svc_m1_icsr` : demande de soumission à M6, INT-02), nœud de classement des messages E2B et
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
    await tx.role.upsert({
      where: { code: M1_SERVICE_ROLE },
      update: { permissions: [...M1_SERVICE_PERMISSIONS] },
      create: {
        code: M1_SERVICE_ROLE,
        labelKey: 'core.serviceAccounts.m1_icsr',
        privileged: false,
        permissions: [...M1_SERVICE_PERMISSIONS],
      },
    });
    await tx.user.upsert({
      where: { id: M1_SERVICE_ACCOUNT_ID },
      update: {},
      create: {
        id: M1_SERVICE_ACCOUNT_ID,
        oidcIssuer: ISSUER,
        oidcSubject: 'svc_m1_icsr',
        email: 'm1-icsr@service-accounts.biovigil.invalid',
        displayName: 'Compte de service m1_icsr',
        status: 'active',
        isServiceAccount: true,
      },
    });
    const assigned = await tx.userRoleAssignment.findFirst({
      where: { userId: M1_SERVICE_ACCOUNT_ID, roleCode: M1_SERVICE_ROLE, revokedAt: null },
    });
    if (!assigned) {
      await tx.userRoleAssignment.create({
        data: {
          userId: M1_SERVICE_ACCOUNT_ID,
          roleCode: M1_SERVICE_ROLE,
          requestedBy: SYSTEM_USER_ID,
          validFrom: new Date('2026-01-01T00:00:00Z'),
        },
      });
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

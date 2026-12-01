/**
 * Amorçage de M8 (statistiques), idempotent, synthétique : compte de service `svc_m8_stats`
 * (permissions techniques d'agrégats et commande du travailleur, **aucune permission d'écriture**
 * sur un autre module) et nœud de classement `M8-STATS` des instantanés et rapports (classe de
 * conservation `PV_RECORDS_25Y` : même durée que les dossiers de PV qu'ils résument).
 *
 * `pnpm --filter @biovigil/db exec tsx seed/m8/index.ts` (refusé en production).
 */
import { PrismaClient } from '@prisma/client';

/** Compte de service de M8 (lecture des API d'agrégats, commande du rapport mensuel). */
export const M8_SERVICE_ACCOUNT_ID = '019acb00-0000-7000-9000-00000000a8c8';
export const M8_SERVICE_ROLE = 'svc_m8_stats';
/** Permissions techniques du compte de service (miroir de `M8_SERVICE_PERMISSIONS` des contrats). */
export const M8_SERVICE_ROLE_PERMISSIONS = [
  'core.aggregate.read',
  'm1.aggregate.read',
  'm2.aggregate.read',
  'm3.aggregate.read',
  'm4.aggregate.read',
  'm5.aggregate.read',
  'm6.aggregate.read',
  'm7.aggregate.read',
  'm7.gvp_dashboard.read',
  'm8.job.run',
  'core.document.create',
  'core.document.read',
  'core.document.edit',
  'core.deadline.read',
] as const;
/** Nœud de classement des documents de M8. */
export const M8_CLASSIFICATION_CODE = 'M8-STATS';

const ISSUER = 'urn:biovigil:internal';
const SYSTEM_USER_ID = '019acb00-0000-7000-9000-000000000001';

/** Amorce M8 (idempotent). */
export async function seedM8(prisma: PrismaClient): Promise<void> {
  if (process.env.NODE_ENV === 'production')
    throw new Error('jeu synthétique refusé en production');
  await prisma.$transaction(async (tx) => {
    // Utilisateur système partagé avec `seed/synthetic-cross` (même émetteur et sujet `system`,
    // identifiant d'origine conservé) : clé unique (émetteur, sujet), jamais un second compte.
    const system = await tx.user.upsert({
      where: { oidcIssuer_oidcSubject: { oidcIssuer: ISSUER, oidcSubject: 'system' } },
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
      where: { code: M8_SERVICE_ROLE },
      update: { permissions: [...M8_SERVICE_ROLE_PERMISSIONS] },
      create: {
        code: M8_SERVICE_ROLE,
        labelKey: 'core.serviceAccounts.m8_stats',
        privileged: false,
        permissions: [...M8_SERVICE_ROLE_PERMISSIONS],
      },
    });
    await tx.user.upsert({
      where: { id: M8_SERVICE_ACCOUNT_ID },
      update: {},
      create: {
        id: M8_SERVICE_ACCOUNT_ID,
        oidcIssuer: ISSUER,
        oidcSubject: M8_SERVICE_ROLE,
        email: 'm8-stats@service-accounts.biovigil.invalid',
        displayName: 'Compte de service m8_stats',
        status: 'active',
        isServiceAccount: true,
      },
    });
    const assigned = await tx.userRoleAssignment.findFirst({
      where: { userId: M8_SERVICE_ACCOUNT_ID, roleCode: M8_SERVICE_ROLE, revokedAt: null },
    });
    if (!assigned) {
      await tx.userRoleAssignment.create({
        data: {
          userId: M8_SERVICE_ACCOUNT_ID,
          roleCode: M8_SERVICE_ROLE,
          requestedBy: system.id,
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
        legalBasis: 'RAD C.01.020(2)',
        trigger: 'created',
        durationYears: 25,
        endAction: 'review',
      },
    });
    await tx.classificationNode.upsert({
      where: { code: M8_CLASSIFICATION_CODE },
      update: {},
      create: {
        code: M8_CLASSIFICATION_CODE,
        titleFr: 'Statistiques : instantanés et rapports mensuels',
        titleEn: 'Statistics: snapshots and monthly reports',
        defaultRetentionClass: 'PV_RECORDS_25Y',
        defaultConfidentiality: 'confidential',
      },
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const prisma = new PrismaClient();
  seedM8(prisma)
    .then(() => process.stdout.write('Jeu M8 amorcé.\n'))
    .finally(() => prisma.$disconnect());
}

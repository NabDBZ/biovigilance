/**
 * `pnpm --filter @biovigil/db db:seed:synthetic` — amorçage idempotent du jeu 100 % synthétique.
 *
 * Idempotence : identifiants déterministes + `upsert` avec `update: {}` (une seconde exécution ne modifie
 * rien). Cet amorçage de développement et de test écrit directement en base, hors `audit.record` (le
 * paquet @biovigil/audit n'existe pas encore, lot M0-17) : il ne doit jamais viser une base de production.
 */
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import {
  SYNTHETIC_OIDC_ISSUER,
  designations,
  ids,
  organizations,
  partners,
  productLicensorPartnerId,
  products,
  roles,
  substances,
  userId,
  users,
} from './data.js';

const REFERENCE_DATE = new Date('2026-11-28T00:00:00.000Z');

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Jeu synthétique incohérent : ${what}`);
  return value;
}

export interface SeedSummary {
  organizations: number;
  partners: number;
  substances: number;
  products: number;
  presentations: number;
  roles: number;
  users: number;
  roleAssignments: number;
  persons: number;
  personRegulatoryRoles: number;
}

export async function seedSynthetic(prisma: PrismaClient): Promise<SeedSummary> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Amorçage synthétique refusé en production.');
  }
  const summary: SeedSummary = {
    organizations: 0,
    partners: 0,
    substances: 0,
    products: 0,
    presentations: 0,
    roles: 0,
    users: 0,
    roleAssignments: 0,
    persons: 0,
    personRegulatoryRoles: 0,
  };

  await prisma.$transaction(async (tx) => {
    for (const o of organizations) {
      await tx.organization.upsert({
        where: { id: o.id },
        update: {},
        create: {
          id: o.id,
          legalName: o.legalName,
          countryCode: o.countryCode,
          provinceCode: o.provinceCode,
          roles: o.roles,
          address: o.address as object,
        },
      });
      summary.organizations += 1;
    }

    for (const p of partners) {
      await tx.partner.upsert({
        where: { id: p.id },
        update: {},
        create: { id: p.id, organizationId: p.organizationId, partnerType: p.partnerType },
      });
      summary.partners += 1;
    }

    for (const s of substances) {
      await tx.substance.upsert({
        where: { id: s.id },
        update: {},
        create: {
          id: s.id,
          innFr: s.innFr,
          innEn: s.innEn,
          rsdSchedule: s.rsdSchedule,
          symbol: s.symbol,
          atcCode: s.atcCode,
        },
      });
      summary.substances += 1;
    }

    for (const p of products) {
      await tx.product.upsert({
        where: { id: p.id },
        update: {},
        create: {
          id: p.id,
          brandName: p.brandName,
          dosageForm: p.dosageForm,
          route: p.route,
          sterile: p.sterile,
          storageCondition: p.storageCondition,
          licensorPartnerId: productLicensorPartnerId,
          status: 'development',
        },
      });
      summary.products += 1;
      for (const substanceId of p.substanceIds) {
        await tx.productSubstance.upsert({
          where: { productId_substanceId: { productId: p.id, substanceId } },
          update: {},
          create: { productId: p.id, substanceId },
        });
      }
      for (const pr of p.presentations) {
        await tx.productPresentation.upsert({
          where: { id: pr.id },
          update: {},
          create: {
            id: pr.id,
            productId: p.id,
            strength: pr.strength,
            din: pr.din,
            dinStatus: 'assigned',
            unitsPerPack: pr.unitsPerPack,
            substanceAmountPerUnitMg: pr.substanceAmountPerUnitMg,
            baseUnit: 'mg',
          },
        });
        summary.presentations += 1;
      }
    }

    for (const r of roles) {
      await tx.role.upsert({
        where: { code: r.code },
        update: {},
        create: {
          code: r.code,
          labelKey: `core.roles.${r.code}`,
          privileged: r.privileged,
          permissions: [],
        },
      });
      summary.roles += 1;
    }

    for (const u of users) {
      await tx.user.upsert({
        where: { id: u.id },
        update: {},
        create: {
          id: u.id,
          oidcIssuer: SYNTHETIC_OIDC_ISSUER,
          oidcSubject: `synthetic-${u.roleCode}`,
          email: u.email,
          displayName: u.displayName,
          locale: 'fr',
          status: 'active',
          accessExpiresAt: u.accessExpiresAt,
        },
      });
      summary.users += 1;
    }

    // Attributions : rôle principal + `employee`. Demandées par l'admin ; rôles privilégiés approuvés par l'AQ
    // (l'AQ et l'admin sont approuvés par le responsable PV : aucune auto-approbation).
    const admin = userId('admin_system');
    let n = 0;
    for (const u of users) {
      for (const code of [u.roleCode, 'employee']) {
        n += 1;
        const role = must(
          roles.find((r) => r.code === code),
          code,
        );
        const approver = u.roleCode === 'qa' ? userId('pv_head') : userId('qa');
        await tx.userRoleAssignment.upsert({
          where: { id: ids.seedId(ids.ID.assignment + n) },
          update: {},
          create: {
            id: ids.seedId(ids.ID.assignment + n),
            userId: u.id,
            roleCode: code,
            validFrom: REFERENCE_DATE,
            validTo: u.accessExpiresAt,
            requestedBy: admin,
            approvedBy: role.privileged ? approver : null,
          },
        });
        summary.roleAssignments += 1;
      }
    }

    const biomed = must(
      organizations.find((o) => o.roles.includes('biomed')),
      'biomed',
    ).id;
    let k = 0;
    for (const d of designations) {
      k += 1;
      const personId = ids.seedId(ids.ID.person + k);
      const u = must(
        users.find((x) => x.roleCode === d.roleCode),
        d.roleCode,
      );
      await tx.person.upsert({
        where: { id: personId },
        update: {},
        create: {
          id: personId,
          userId: u.id,
          organizationId: biomed,
          fullName: `Personne fictive ${d.regulatoryRole} (test)`,
          title: null,
          workEmail: u.email,
        },
      });
      summary.persons += 1;
      await tx.personRegulatoryRole.upsert({
        where: { id: ids.seedId(ids.ID.personRole + k) },
        update: {},
        create: {
          id: ids.seedId(ids.ID.personRole + k),
          personId,
          role: d.regulatoryRole,
          validFrom: REFERENCE_DATE,
        },
      });
      summary.personRegulatoryRoles += 1;
    }
  });

  return summary;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const summary = await seedSynthetic(prisma);
    process.stdout.write(`Amorçage synthétique terminé : ${JSON.stringify(summary)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(
      'Échec de l’amorçage synthétique :',
      err instanceof Error ? err.message : 'erreur inconnue',
    );
    process.exitCode = 1;
  });
}

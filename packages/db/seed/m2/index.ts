/**
 * Amorçage de M2 (lot M2-01) : autorités étrangères surveillées (C.01.050, liste de Santé Canada
 * du 2026-10-01, S14). Idempotent : identifiants déterministes et `upsert` avec `update: {}`.
 *
 * **Liste incomplète, à confirmer** : la page S14 (22 autorités, parties A, B et C) n'était pas
 * accessible depuis l'environnement de construction. Seules les 13 autorités nommées par la spec
 * M2 (§11) sont amorcées ; les 9 autres doivent être ajoutées par le paramétrage
 * (`PUT /api/v1/m2/foreign-authorities/:code`, lot M2-15) à partir de la liste officielle. Les
 * autorités vétérinaires sont amorcées **actives** (valeur prudente) : leur désactivation exige une
 * justification (QO 6 de la spec M2). Aucune URL n'est amorcée (toutes à confirmer, M2-15) : la
 * méthode par défaut est la revue manuelle.
 *
 * Écrit directement en base, hors `audit.record` : développement et test seulement.
 */
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';

/** Version de la liste de Santé Canada (S14). */
export const M2_HC_FOREIGN_LIST_VERSION = new Date('2026-10-01T00:00:00.000Z');

/** Nombre d'autorités de la liste officielle (S14). */
export const M2_HC_FOREIGN_LIST_SIZE = 22;

/** Autorité amorcée. */
export interface M2SeedAuthority {
  code: string;
  name: string;
  country: string;
  humanDrugs: boolean;
}

/** Autorités nommées par la spec M2 (§11) ; les 9 autres de S14 restent à saisir. */
export const M2_SEED_AUTHORITIES: readonly M2SeedAuthority[] = [
  { code: 'FDA', name: 'U.S. Food and Drug Administration', country: 'US', humanDrugs: true },
  { code: 'EMA', name: 'European Medicines Agency', country: 'EU', humanDrugs: true },
  {
    code: 'MHRA',
    name: 'Medicines and Healthcare products Regulatory Agency',
    country: 'GB',
    humanDrugs: true,
  },
  { code: 'TGA', name: 'Therapeutic Goods Administration', country: 'AU', humanDrugs: true },
  { code: 'SWISSMEDIC', name: 'Swissmedic', country: 'CH', humanDrugs: true },
  {
    code: 'ANSM',
    name: 'Agence nationale de sécurité du médicament et des produits de santé',
    country: 'FR',
    humanDrugs: true,
  },
  {
    code: 'BFARM',
    name: 'Bundesinstitut für Arzneimittel und Medizinprodukte',
    country: 'DE',
    humanDrugs: true,
  },
  {
    code: 'PMDA',
    name: 'Pharmaceuticals and Medical Devices Agency',
    country: 'JP',
    humanDrugs: true,
  },
  {
    code: 'APVMA',
    name: 'Australian Pesticides and Veterinary Medicines Authority',
    country: 'AU',
    humanDrugs: false,
  },
  {
    code: 'ACVM',
    name: 'Agricultural Compounds and Veterinary Medicines',
    country: 'NZ',
    humanDrugs: false,
  },
  {
    code: 'ANMV',
    name: 'Agence nationale du médicament vétérinaire',
    country: 'FR',
    humanDrugs: false,
  },
  {
    code: 'BVL',
    name: 'Bundesamt für Verbraucherschutz und Lebensmittelsicherheit',
    country: 'DE',
    humanDrugs: false,
  },
  { code: 'VMD', name: 'Veterinary Medicines Directorate', country: 'GB', humanDrugs: false },
];

/** UUID v7 déterministe d'une autorité amorcée (préfixe temporel fixe). */
export function m2SeedAuthorityId(index: number): string {
  const n = (0x2a00 + index).toString(16).padStart(12, '0');
  return `019ac000-0000-7000-8000-${n}`;
}

/** Amorce les autorités (idempotent) ; renvoie le nombre de lignes présentes après coup. */
export async function seedM2(prisma: PrismaClient): Promise<{ authorities: number }> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Amorçage de M2 refusé en production.');
  }
  for (const [i, a] of M2_SEED_AUTHORITIES.entries()) {
    await prisma.m2ForeignAuthority.upsert({
      where: { code: a.code },
      update: {},
      create: {
        id: m2SeedAuthorityId(i),
        code: a.code,
        name: a.name,
        country: a.country,
        partA: true,
        partB: true,
        partC: true,
        humanDrugs: a.humanDrugs,
        method: 'manual_web_review',
        sourceUrls: [],
        checkEveryHours: 24,
        hcListVersion: M2_HC_FOREIGN_LIST_VERSION,
        active: true,
      },
    });
  }
  return { authorities: await prisma.m2ForeignAuthority.count() };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const prisma = new PrismaClient();
  seedM2(prisma)
    .then((s) => process.stdout.write(`M2 : ${s.authorities} autorités étrangères\n`))
    .finally(() => prisma.$disconnect());
}

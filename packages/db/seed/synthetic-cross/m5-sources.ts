/**
 * Catalogue des sources de M5 pour les environnements de développement (spec M5 §11.1, même
 * contenu que `apps/worker/src/m5/catalog.ts`) : toutes **désactivées** (QO-57 ; aucun appel
 * réseau), licence et format « à confirmer ». L'activation passe par `PATCH /sources/:code`.
 * Idempotent (`upsert` avec `update: {}`).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';

/** Sources livrées : code, connecteur, nom, adresse publique. */
export const M5_DEV_SOURCES: readonly (readonly [string, string, string, string])[] = [
  ['S01', 'dpd_api', 'API de la BDPP', 'https://health-products.canada.ca/api/drug/'],
  [
    'S02',
    'dpd_extract',
    'Extraits de la BDPP',
    'https://www.canada.ca/content/dam/hc-sc/documents/services/drug-product-database/allfiles.zip',
  ],
  [
    'S03',
    'noc',
    'API des avis de conformité (détail, avec S04)',
    'https://health-products.canada.ca/api/notice-of-compliance/',
  ],
  [
    'S04',
    'noc',
    'Extraits des avis de conformité',
    'https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/drug-products/notice-compliance/database/noc_files.zip',
  ],
  [
    'S05',
    'gsur',
    'Présentations génériques en cours d’examen (GSUR)',
    'https://www.canada.ca/en/health-canada/services/drug-health-product-review-approval/generic-submissions-under-review.html',
  ],
  ['S06', 'patent', 'Registre des brevets', 'https://pr-rdb.hc-sc.gc.ca/patent/Patent.zip'],
  [
    'S07',
    'rdi',
    'Registre des drogues innovantes',
    'https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/drug-products/applications-submissions/register-innovative-drugs/reg-innov-dr-eng.pdf',
  ],
  [
    'S08',
    'cv_extract',
    'Canada Vigilance (extrait, pour M2)',
    'https://www.canada.ca/content/dam/hc-sc/migration/hc-sc/dhp-mps/alt_formats/zip/medeff/databasdon/extract_extrait.zip',
  ],
  ['S09', 'recalls', 'Rappels et avis de sécurité', 'https://recalls-rappels.canada.ca/'],
  ['S10', 'shortages', 'Pénuries de produits de santé Canada', 'https://healthproductshortages.ca'],
  ['S11', 'gazette', 'Gazette du Canada', 'https://www.gazette.gc.ca/rss/'],
  [
    'S12',
    'hc_announcements',
    'Annonces de Santé Canada sur les médicaments',
    'https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements.html',
  ],
  ['S13', 'justice_xml', 'Lois et règlements codifiés', 'https://laws-lois.justice.gc.ca/'],
  [
    'S14',
    'html_watch',
    'Pages de Santé Canada surveillées (frais, normes)',
    'https://www.canada.ca/',
  ],
  ['S15', 'html_watch', 'RAMQ', 'https://ramq.gouv.qc.ca/'],
  ['S16', 'html_watch', 'INESSS', 'https://www.inesss.qc.ca/'],
  ['S17', 'html_watch', 'APP (pCPA)', 'https://www.pcpacanada.ca/generic-drug-framework'],
  ['S18', 'html_watch', 'LégisQuébec', 'https://www.legisquebec.gouv.qc.ca/'],
];

/** Amorce les sources de M5 (désactivées). */
export async function seedM5Sources(prisma: PrismaClient): Promise<number> {
  for (const [code, connectorKey, name, baseUrl] of M5_DEV_SOURCES) {
    await prisma.m5Source.upsert({
      where: { code },
      update: {},
      create: {
        code,
        connectorKey,
        name,
        baseUrl,
        format: 'à confirmer',
        publisherFrequency: 'à confirmer',
        pollCron: '0 6 * * *',
        licence: 'à confirmer',
        enabled: false,
        config: { url: baseUrl },
        verification: 'to_confirm',
      },
    });
  }
  return M5_DEV_SOURCES.length;
}

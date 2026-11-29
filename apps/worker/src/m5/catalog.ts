/**
 * Catalogue des sources de M5 (spec §11.1) et enregistrement des connecteurs par clé
 * (configuration seulement : ajouter une source ne modifie pas le moteur commun).
 *
 * Toutes les sources sont **désactivées par défaut** (QO-57) : leur activation passe par
 * `PATCH /sources/:code` (administration, demande de changement de M0).
 *
 * @packageDocumentation
 */
import { CvExtractConnector } from './connectors/cv_extract/connector.js';
import { DpdApiConnector } from './connectors/dpd_api/connector.js';
import { DpdExtractConnector } from './connectors/dpd_extract/connector.js';
import { GazetteConnector } from './connectors/gazette/connector.js';
import { GsurConnector } from './connectors/gsur/connector.js';
import { HcAnnouncementsConnector } from './connectors/hc_announcements/connector.js';
import { HtmlWatchConnector } from './connectors/html_watch/connector.js';
import { JusticeXmlConnector } from './connectors/justice_xml/connector.js';
import { NocConnector } from './connectors/noc/connector.js';
import { PatentConnector } from './connectors/patent/connector.js';
import { RdiConnector } from './connectors/rdi/connector.js';
import { RecallsConnector } from './connectors/recalls/connector.js';
import { ShortagesConnector } from './connectors/shortages/connector.js';
import type { SourceConnector } from './runner/types.js';

/** Entrée du catalogue. */
export interface M5CatalogEntry {
  code: string;
  connectorKey: string;
  name: string;
  baseUrl: string;
  enabled: false;
}

/** Catalogue des sources livrées, **désactivées par défaut** (QO-57). */
export const M5_SOURCE_CATALOG: readonly M5CatalogEntry[] = [
  {
    code: 'S01',
    connectorKey: 'dpd_api',
    name: 'API de la BDPP',
    baseUrl: 'https://health-products.canada.ca/api/drug/',
    enabled: false,
  },
  {
    code: 'S02',
    connectorKey: 'dpd_extract',
    name: 'Extraits de la BDPP',
    baseUrl:
      'https://www.canada.ca/content/dam/hc-sc/documents/services/drug-product-database/allfiles.zip',
    enabled: false,
  },
  {
    code: 'S03',
    connectorKey: 'noc',
    name: 'API des avis de conformité (détail, avec S04)',
    baseUrl: 'https://health-products.canada.ca/api/notice-of-compliance/',
    enabled: false,
  },
  {
    code: 'S04',
    connectorKey: 'noc',
    name: 'Extraits des avis de conformité',
    baseUrl:
      'https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/drug-products/notice-compliance/database/noc_files.zip',
    enabled: false,
  },
  {
    code: 'S05',
    connectorKey: 'gsur',
    name: 'Présentations génériques en cours d’examen (GSUR)',
    baseUrl:
      'https://www.canada.ca/en/health-canada/services/drug-health-product-review-approval/generic-submissions-under-review.html',
    enabled: false,
  },
  {
    code: 'S06',
    connectorKey: 'patent',
    name: 'Registre des brevets',
    baseUrl: 'https://pr-rdb.hc-sc.gc.ca/patent/Patent.zip',
    enabled: false,
  },
  {
    code: 'S07',
    connectorKey: 'rdi',
    name: 'Registre des drogues innovantes',
    baseUrl:
      'https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/drug-products/applications-submissions/register-innovative-drugs/reg-innov-dr-eng.pdf',
    enabled: false,
  },
  {
    code: 'S08',
    connectorKey: 'cv_extract',
    name: 'Canada Vigilance (extrait, pour M2)',
    baseUrl:
      'https://www.canada.ca/content/dam/hc-sc/migration/hc-sc/dhp-mps/alt_formats/zip/medeff/databasdon/extract_extrait.zip',
    enabled: false,
  },
  {
    code: 'S09',
    connectorKey: 'recalls',
    name: 'Rappels et avis de sécurité',
    baseUrl: 'https://recalls-rappels.canada.ca/',
    enabled: false,
  },
  {
    code: 'S10',
    connectorKey: 'shortages',
    name: 'Pénuries de produits de santé Canada',
    baseUrl: 'https://healthproductshortages.ca',
    enabled: false,
  },
  {
    code: 'S11',
    connectorKey: 'gazette',
    name: 'Gazette du Canada',
    baseUrl: 'https://www.gazette.gc.ca/rss/',
    enabled: false,
  },
  {
    code: 'S12',
    connectorKey: 'hc_announcements',
    name: 'Annonces de Santé Canada sur les médicaments',
    baseUrl:
      'https://www.canada.ca/en/health-canada/services/drugs-health-products/drug-products/announcements.html',
    enabled: false,
  },
  {
    code: 'S13',
    connectorKey: 'justice_xml',
    name: 'Lois et règlements codifiés',
    baseUrl: 'https://laws-lois.justice.gc.ca/',
    enabled: false,
  },
  {
    code: 'S14',
    connectorKey: 'html_watch',
    name: 'Pages de Santé Canada surveillées (frais, normes)',
    baseUrl: 'https://www.canada.ca/',
    enabled: false,
  },
  {
    code: 'S15',
    connectorKey: 'html_watch',
    name: 'RAMQ',
    baseUrl: 'https://ramq.gouv.qc.ca/',
    enabled: false,
  },
  {
    code: 'S16',
    connectorKey: 'html_watch',
    name: 'INESSS',
    baseUrl: 'https://www.inesss.qc.ca/',
    enabled: false,
  },
  {
    code: 'S17',
    connectorKey: 'html_watch',
    name: 'APP (pCPA)',
    baseUrl: 'https://www.pcpacanada.ca/generic-drug-framework',
    enabled: false,
  },
  {
    code: 'S18',
    connectorKey: 'html_watch',
    name: 'LégisQuébec',
    baseUrl: 'https://www.legisquebec.gouv.qc.ca/',
    enabled: false,
  },
];

const FACTORIES: Record<string, () => SourceConnector<never, unknown>> = {
  dpd_api: () => new DpdApiConnector() as never,
  dpd_extract: () => new DpdExtractConnector() as never,
  noc: () => new NocConnector() as never,
  gsur: () => new GsurConnector() as never,
  patent: () => new PatentConnector() as never,
  rdi: () => new RdiConnector() as never,
  cv_extract: () => new CvExtractConnector() as never,
  recalls: () => new RecallsConnector() as never,
  shortages: () => new ShortagesConnector() as never,
  gazette: () => new GazetteConnector() as never,
  hc_announcements: () => new HcAnnouncementsConnector() as never,
  justice_xml: () => new JusticeXmlConnector() as never,
  html_watch: () => new HtmlWatchConnector() as never,
};

/** Fabrique d'un connecteur par clé (enregistrement par configuration). */
export function connectorFor(key: string): SourceConnector<unknown, unknown> | undefined {
  return FACTORIES[key]?.() as SourceConnector<unknown, unknown> | undefined;
}

/** Clés des connecteurs enregistrés. */
export function connectorKeys(): string[] {
  return Object.keys(FACTORIES);
}

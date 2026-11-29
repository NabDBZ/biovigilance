/**
 * Connecteur `rdi` (S07, registre des drogues innovantes ; lot M5-15) : PDF hebdomadaire ;
 * extraction des tableaux par un {@link PdfTableExtractor} (interface ; aucun extracteur PDF n'est
 * livré : sans extracteur, l'exécution échoue et passe en **mode manuel**). Contrôles : nombre de
 * lignes (au moins `config.minRows`, défaut 1) et présence de la date « Updated ». En mode
 * dégradé, le tableau exporté en CSV (en-têtes) est accepté. Sortie : `M5DataProtectionEntry`
 * (alerte `data_protection_change` côté API). Licence : conditions de Canada.ca.
 *
 * @packageDocumentation
 */
import { csvWithHeader, isoDay } from '../../runner/formats.js';
import { ConnectorError, type ConnectorContext, type RawItem } from '../../runner/types.js';
import { BaseConnector, observe, type FetchedFile } from '../base.js';

/** PDF anglais du registre (§11.1 ; version FR à confirmer). */
export const RDI_PDF_URL =
  'https://www.canada.ca/content/dam/hc-sc/documents/services/drugs-health-products/drug-products/applications-submissions/register-innovative-drugs/reg-innov-dr-eng.pdf';

/** Tableau extrait d'un PDF. */
export interface PdfTables {
  /** Date « Updated » du registre (AAAA-MM-JJ). */
  updated: string | null;
  /** Lignes (en-têtes en 1re ligne). */
  rows: string[][];
}

/** Extracteur des tableaux d'un PDF (implémentation à brancher ; doublure en test). */
export interface PdfTableExtractor {
  extract(pdf: Uint8Array): Promise<PdfTables>;
}

/** Aucun extracteur : échec, puis mode manuel (CSV téléversé). */
export class UnavailablePdfExtractor implements PdfTableExtractor {
  async extract(): Promise<never> {
    throw new ConnectorError('format_changed', 'extraction PDF non disponible : mode manuel');
  }
}

/** Colonnes attendues (à confirmer sur le PDF publié). */
export const RDI_COLUMNS = [
  'Medicinal Ingredient',
  'Submission Number',
  'Innovative Drug',
  'Manufacturer',
  'NOC Date',
  'No File Date',
  'Pediatric Extension',
  'Data Protection Ends',
] as const;

/** Entrée normalisée. */
export interface RdiNorm {
  medicinalIngredient: string;
  submissionNumber: string;
  innovativeDrug: string;
  manufacturer: string;
  nocDate: string | null;
  noFileDate: string | null;
  pediatricExtension: boolean;
  protectionEndDate: string | null;
  section: 'human_active';
  registerUpdatedAt: string | null;
}

/** Connecteur S07. */
export class RdiConnector extends BaseConnector<RdiNorm[], RdiNorm> {
  readonly key = 'rdi';
  readonly version = '0.1.0';
  readonly defaultCron = '0 6 * * 4';
  readonly licence = { id: 'Canada.ca-terms' as const };
  protected readonly search = { source: 'data_protection', sourceDetail: 'rdi' };

  constructor(private readonly extractor: PdfTableExtractor = new UnavailablePdfExtractor()) {
    super();
  }

  protected urls(ctx: ConnectorContext) {
    return [String(ctx.config.url ?? RDI_PDF_URL)];
  }

  private rows(table: PdfTables, minRows: number): RdiNorm[] {
    if (!table.updated)
      throw new ConnectorError('format_changed', 'registre : date « Updated » absente');
    const [head, ...rows] = table.rows;
    for (const c of RDI_COLUMNS) {
      if (!(head ?? []).includes(c))
        throw new ConnectorError('format_changed', `registre : colonne ${c} absente`);
    }
    if (rows.length < minRows) {
      throw new ConnectorError('format_changed', `registre : ${rows.length} lignes (< ${minRows})`);
    }
    const i = (c: string) => (head as string[]).indexOf(c);
    return rows.map((r) => ({
      medicinalIngredient: r[i('Medicinal Ingredient')] ?? '',
      submissionNumber: r[i('Submission Number')] ?? '',
      innovativeDrug: r[i('Innovative Drug')] ?? '',
      manufacturer: r[i('Manufacturer')] ?? '',
      nocDate: isoDay(r[i('NOC Date')]),
      noFileDate: isoDay(r[i('No File Date')]),
      pediatricExtension: /^(yes|oui|y)$/i.test(r[i('Pediatric Extension')] ?? ''),
      protectionEndDate: isoDay(r[i('Data Protection Ends')]),
      section: 'human_active',
      registerUpdatedAt: table.updated,
    }));
  }

  protected async parse(file: FetchedFile, ctx?: ConnectorContext): Promise<RdiNorm[]> {
    const minRows = Number(ctx?.config.minRows ?? 1);
    if (file.name.toLowerCase().endsWith('.csv')) {
      const text = new TextDecoder().decode(file.body);
      const updated = isoDay(/Updated[^0-9]*(\d{4}-\d{2}-\d{2})/i.exec(text)?.[1]);
      const body = text.replace(/^.*Updated.*\r?\n/i, '');
      const recs = csvWithHeader(body, [...RDI_COLUMNS], 'registre (CSV)');
      return this.rows(
        {
          updated,
          rows: [[...RDI_COLUMNS], ...recs.map((r) => RDI_COLUMNS.map((c) => r[c] ?? ''))],
        },
        minRows,
      );
    }
    return this.rows(await this.extractor.extract(file.body), minRows);
  }

  normalize(item: RawItem<RdiNorm[]>) {
    return item.payload.map((n) =>
      observe('dataProtection', `${n.submissionNumber}|${n.innovativeDrug}`, n),
    );
  }
}

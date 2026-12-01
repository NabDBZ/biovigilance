/**
 * Connecteur `patent` (S06, registre des brevets ; lot M5-14) : archive `Patent.zip`, fichiers
 * texte UTF-8 **avec en-têtes en 1re ligne** ; chargement des 3 tables (`Drugs`,
 * `Patent_Service`, `Submission_Certif`) et jointure par `Drug_ID`. Les noms exacts des champs
 * sont **à confirmer** avec `dataTypes.txt` : ils sont configurables (`config.fields`) et contrôlés
 * à chaque exécution. Sortie : `M5PatentListing` (alerte `patent_change` côté API).
 * Licence : non indiquée (**à confirmer**).
 *
 * @packageDocumentation
 */
import { csvWithHeader, isoDay, readZip } from '../../runner/formats.js';
import { ConnectorError, type ConnectorContext, type RawItem } from '../../runner/types.js';
import { BaseConnector, configList, observe, type FetchedFile } from '../base.js';

/** Archive du registre (§11.1). */
export const PATENT_ZIP_URL = 'https://pr-rdb.hc-sc.gc.ca/patent/Patent.zip';

/** Champs par défaut (à confirmer avec dataTypes.txt). */
export const PATENT_FIELDS = {
  drugs: {
    file: 'Drugs',
    id: 'Drug_ID',
    ingredient: 'Medicinal_Ingredient',
    brand: 'Brand_Name',
    din: 'DIN',
  },
  service: {
    file: 'Patent_Service',
    id: 'Drug_ID',
    form: 'Form_ID',
    patent: 'Patent_Number',
    filing: 'Filing_Date',
    grant: 'Grant_Date',
    expiry: 'Expiry_Date',
    firstPerson: 'First_Person',
  },
  certif: { file: 'Submission_Certif', id: 'Drug_ID' },
} as const;

/** Inscription normalisée. */
export interface PatentNorm {
  drugId: string;
  formId: string | null;
  patentNumber: string | null;
  din: string | null;
  ingredient: string | null;
  brandName: string | null;
  firstPerson: string | null;
  filingDate: string | null;
  grantDate: string | null;
  expiryDate: string | null;
  raw: { certifications: number };
}

/** Connecteur S06. */
export class PatentConnector extends BaseConnector<PatentNorm[], PatentNorm> {
  readonly key = 'patent';
  readonly version = '0.1.0';
  readonly defaultCron = '0 5 * * 1';
  readonly licence = { id: 'unknown' as const };
  protected readonly search = { source: 'patent_register', sourceDetail: 'patent' };

  protected urls(ctx: ConnectorContext) {
    return [String(ctx.config.url ?? PATENT_ZIP_URL)];
  }

  protected parse(file: FetchedFile, ctx?: ConnectorContext): PatentNorm[] {
    const zip = readZip(file.body);
    const f = {
      ...PATENT_FIELDS,
      ...((ctx?.config.fields ?? {}) as Partial<typeof PATENT_FIELDS>),
    };
    const table = (name: string, required: string[]) => {
      const entry = [...zip.keys()].find((k) =>
        k
          .replace(/\.\w+$/, '')
          .toLowerCase()
          .endsWith(name.toLowerCase()),
      );
      if (!entry)
        throw new ConnectorError('format_changed', `registre des brevets : ${name} absent`);
      return csvWithHeader(new TextDecoder().decode(zip.get(entry)), required, name);
    };
    const drugs = table(f.drugs.file, [f.drugs.id, f.drugs.ingredient]);
    const service = table(f.service.file, [f.service.id, f.service.patent]);
    const certif = table(f.certif.file, [f.certif.id]);
    const byDrug = new Map(drugs.map((d) => [d[f.drugs.id] as string, d]));
    const certCount = new Map<string, number>();
    for (const c of certif)
      certCount.set(c[f.certif.id] as string, (certCount.get(c[f.certif.id] as string) ?? 0) + 1);
    const watched = configList(ctx, 'ingredients').map((i) => i.toLowerCase());
    return service
      .map((s) => {
        const d = byDrug.get(s[f.service.id] as string) ?? {};
        return {
          drugId: s[f.service.id] as string,
          formId: s[f.service.form] || null,
          patentNumber: s[f.service.patent] || null,
          din: d[f.drugs.din] || null,
          ingredient: d[f.drugs.ingredient] || null,
          brandName: d[f.drugs.brand] || null,
          firstPerson: s[f.service.firstPerson] || null,
          filingDate: isoDay(s[f.service.filing]),
          grantDate: isoDay(s[f.service.grant]),
          expiryDate: isoDay(s[f.service.expiry]),
          raw: { certifications: certCount.get(s[f.service.id] as string) ?? 0 },
        };
      })
      .filter(
        (p) =>
          !watched.length || watched.some((w) => (p.ingredient ?? '').toLowerCase().includes(w)),
      );
  }

  normalize(item: RawItem<PatentNorm[]>) {
    return item.payload.map((n) =>
      observe('patents', `${n.drugId}|${n.formId ?? ''}|${n.patentNumber ?? ''}`, n),
    );
  }
}

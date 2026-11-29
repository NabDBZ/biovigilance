/**
 * Format des fichiers ASCII de la distribution MedDRA (MSSO), lot M1-13.
 *
 * La spec M1 (§11) dit seulement « ZIP ASCII » : elle ne décrit pas la disposition des fichiers.
 * Ce module suit la disposition publiée par la MSSO dans la documentation de distribution
 * (« MedDRA ASCII files ») : un enregistrement par ligne, champs séparés par `$`, la ligne se
 * terminant elle aussi par `$` ; champs hérités (WHO-ART, HARTS, COSTART, CIM, J-ART) vides dans
 * les versions récentes. **À confirmer** sur les fichiers réels dès l'abonnement (QO-54, P-04) :
 * le chargeur refuse un fichier dont le nombre de champs ne correspond pas, plutôt que de deviner.
 *
 * Fichiers (même nom dans chaque langue ; les fichiers français reprennent les codes anglais) :
 * - `llt.asc`  : llt_code $ llt_name $ pt_code $ (6 champs hérités) $ llt_currency $ llt_jart_code
 * - `pt.asc`   : pt_code $ pt_name $ null_field $ pt_soc_code $ (7 champs hérités)
 * - `hlt.asc`  : hlt_code $ hlt_name $ (7 champs hérités)
 * - `hlgt.asc` : hlgt_code $ hlgt_name $ (7 champs hérités)
 * - `soc.asc`  : soc_code $ soc_name $ soc_abbrev $ (7 champs hérités)
 * - `hlt_pt.asc` : hlt_code $ pt_code ; `hlgt_hlt.asc` : hlgt_code $ hlt_code ;
 *   `soc_hlgt.asc` : soc_code $ hlgt_code
 * - `mdhier.asc` (facultatif, contrôle croisé) : pt $ hlt $ hlgt $ soc $ noms (4) $ soc_abbrev $
 *   null_field $ pt_soc_code $ primary_soc_fg
 * - `meddra_release.asc` (facultatif) : version $ langue $ (3 champs vides)
 *
 * @packageDocumentation
 */
import { fail } from '../common/platform.js';

/** Disposition d'un fichier ASCII MSSO : noms des champs (dans l'ordre). */
export interface AsciiLayout {
  file: string;
  fields: readonly string[];
  /** Fichier absent toléré. */
  optional?: boolean;
}

const legacy = (p: string) => [
  `${p}_whoart_code`,
  `${p}_harts_code`,
  `${p}_costart_sym`,
  `${p}_icd9_code`,
  `${p}_icd9cm_code`,
  `${p}_icd10_code`,
];

/** Dispositions des fichiers chargés. */
export const MSSO_LAYOUTS = {
  llt: {
    file: 'llt.asc',
    fields: ['llt_code', 'llt_name', 'pt_code', ...legacy('llt'), 'llt_currency', 'llt_jart_code'],
  },
  pt: {
    file: 'pt.asc',
    fields: ['pt_code', 'pt_name', 'null_field', 'pt_soc_code', ...legacy('pt'), 'pt_jart_code'],
  },
  hlt: { file: 'hlt.asc', fields: ['hlt_code', 'hlt_name', ...legacy('hlt'), 'hlt_jart_code'] },
  hlgt: {
    file: 'hlgt.asc',
    fields: ['hlgt_code', 'hlgt_name', ...legacy('hlgt'), 'hlgt_jart_code'],
  },
  soc: {
    file: 'soc.asc',
    fields: ['soc_code', 'soc_name', 'soc_abbrev', ...legacy('soc'), 'soc_jart_code'],
  },
  hltPt: { file: 'hlt_pt.asc', fields: ['hlt_code', 'pt_code'] },
  hlgtHlt: { file: 'hlgt_hlt.asc', fields: ['hlgt_code', 'hlt_code'] },
  socHlgt: { file: 'soc_hlgt.asc', fields: ['soc_code', 'hlgt_code'] },
  mdhier: {
    file: 'mdhier.asc',
    optional: true,
    fields: [
      'pt_code',
      'hlt_code',
      'hlgt_code',
      'soc_code',
      'pt_name',
      'hlt_name',
      'hlgt_name',
      'soc_name',
      'soc_abbrev',
      'null_field',
      'pt_soc_code',
      'primary_soc_fg',
    ],
  },
  release: {
    file: 'meddra_release.asc',
    optional: true,
    fields: ['version', 'language', 'null_field_1', 'null_field_2', 'null_field_3'],
  },
} as const satisfies Record<string, AsciiLayout>;

/** Clé d'un fichier de la distribution. */
export type MssoFileKey = keyof typeof MSSO_LAYOUTS;

/** Enregistrement : nom de champ → valeur brute (chaîne, éventuellement vide). */
export type AsciiRecord = Record<string, string>;

/**
 * Analyse le texte d'un fichier ASCII MSSO. Lignes vides ignorées ; fin de ligne CRLF ou LF ;
 * séparateur final `$` facultatif. Refuse (`VALIDATION meddra_file_layout`) une ligne dont le
 * nombre de champs diffère de la disposition, avec le seul numéro de ligne (pas son contenu).
 */
export function parseAsciiFile(text: string, layout: AsciiLayout): AsciiRecord[] {
  const out: AsciiRecord[] = [];
  const bom = String.fromCharCode(0xfeff);
  const lines = (text.startsWith(bom) ? text.slice(1) : text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!line.trim()) continue;
    const parts = line.split('$');
    if (parts.length === layout.fields.length + 1 && parts[parts.length - 1] === '') parts.pop();
    if (parts.length !== layout.fields.length) {
      fail('VALIDATION', 'meddra_file_layout', {
        file: layout.file,
        line: i + 1,
        expectedFields: layout.fields.length,
        actualFields: parts.length,
      });
    }
    const rec: AsciiRecord = {};
    layout.fields.forEach((f, k) => {
      rec[f] = (parts[k] ?? '').trim();
    });
    out.push(rec);
  }
  return out;
}

/** Code MedDRA (8 chiffres) d'un champ ; lève avec le fichier et le champ seulement. */
export function codeField(rec: AsciiRecord, field: string, file: string): number {
  const raw = rec[field] ?? '';
  if (!/^\d{8}$/.test(raw)) fail('VALIDATION', 'meddra_code_invalid', { file, field });
  return Number(raw);
}

/** Libellé non vide d'un champ (≤ 200 caractères, contrainte du schéma de recherche). */
export function nameField(rec: AsciiRecord, field: string, file: string): string {
  const raw = rec[field] ?? '';
  if (!raw || raw.length > 200) fail('VALIDATION', 'meddra_name_invalid', { file, field });
  return raw;
}

/** Indicateur `Y`/`N` d'un champ. */
export function flagField(rec: AsciiRecord, field: string, file: string): boolean {
  const raw = (rec[field] ?? '').toUpperCase();
  if (raw !== 'Y' && raw !== 'N') fail('VALIDATION', 'meddra_flag_invalid', { file, field });
  return raw === 'Y';
}

/** Sérialise des enregistrements au format ASCII MSSO (fixtures synthétiques, tests). */
export function formatAsciiFile(layout: AsciiLayout, rows: readonly AsciiRecord[]): string {
  return rows.map((r) => `${layout.fields.map((f) => r[f] ?? '').join('$')}$\n`).join('');
}

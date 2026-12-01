/**
 * Moteur de règles **non-eCTD v5.3** (lot M6-08 ; REQ-M6-017, avis 24-111718-360 du
 * 10 janv. 2025, en vigueur depuis le 31 mai 2025). Seules les règles **décrites par la spec**
 * (`M6_soumissions.md` REQ-M6-017) sont implantées ; aucune autre règle officielle n'est
 * supposée :
 *
 * - A01 : pas de dossier vide ;
 * - A03 : PDF de 150 à 200 Mo en avertissement (`A03a`), de plus de 200 Mo en erreur (`A03b`) ;
 * - A08 : extensions permises, en minuscules ;
 * - C05 : aucun dossier de séquence `nnnn`, chemin ≤ 200 caractères, nom ≤ 64 caractères ;
 * - I06, I08, I09, I11 : XML REP (`rep/index.ts`) ; I10 : un seul XML RT.
 *
 * Mo = 1 000 000 octets (seuil le plus bas, prudent). La liste officielle des extensions (A08)
 * n'est pas dans la spec : `pdf` et `xml` sont permises (règles PDF B01-B49, XML RT) ; toute
 * autre extension est un avertissement à justifier, tant que la liste paramétrée n'est pas
 * confirmée (`m6.nonectd.extensions_confirmed`, QO-27), puis une erreur si elle est hors liste.
 *
 * @packageDocumentation
 */
import { clipPath, type RuleDef, type RuleFinding } from '../finding.js';
import { baseName, emptyFolders, extensionOf, type PackageTree } from '../tree.js';

/** Version du catalogue. */
export const NONECTD_RULESET_VERSION = '5.3';

const SRC = 'Règles de validation non-eCTD v5.3 (avis 24-111718-360)';

/** Catalogue versionné des règles non-eCTD implantées. */
export const NONECTD_V5_3_CATALOGUE: readonly RuleDef[] = [
  {
    code: 'NONECTD-A01',
    source: `${SRC}, A01`,
    status: 'confirmed',
    messageKey: 'm6.findings.empty_folder',
  },
  {
    code: 'NONECTD-A03a',
    source: `${SRC}, A03`,
    status: 'confirmed',
    messageKey: 'm6.findings.pdf_large',
  },
  {
    code: 'NONECTD-A03b',
    source: `${SRC}, A03`,
    status: 'confirmed',
    messageKey: 'm6.findings.pdf_too_large',
  },
  {
    code: 'NONECTD-A08',
    source: `${SRC}, A08`,
    status: 'confirmed',
    messageKey: 'm6.findings.extension',
  },
  {
    code: 'NONECTD-C05',
    source: `${SRC}, C05`,
    status: 'confirmed',
    messageKey: 'm6.findings.path_rules',
  },
  {
    code: 'NONECTD-I06',
    source: `${SRC}, I06`,
    status: 'confirmed',
    messageKey: 'm6.findings.rep_dossier_code_mismatch',
  },
  {
    code: 'NONECTD-I08',
    source: `${SRC}, I08`,
    status: 'confirmed',
    messageKey: 'm6.findings.rep_dossier_code_missing',
  },
  {
    code: 'NONECTD-I09',
    source: `${SRC}, I09`,
    status: 'confirmed',
    messageKey: 'm6.findings.rep_fields_missing',
  },
  {
    code: 'NONECTD-I10',
    source: `${SRC}, I10`,
    status: 'confirmed',
    messageKey: 'm6.findings.rep_rt_multiple',
  },
  {
    code: 'NONECTD-I11',
    source: `${SRC}, I11`,
    status: 'confirmed',
    messageKey: 'm6.findings.rep_version_not_accepted',
  },
];

/** 1 Mo (prudent : 10^6 octets). */
export const MB = 1_000_000;
/** Seuils A03. */
export const NONECTD_PDF_WARN_BYTES = 150 * MB;
export const NONECTD_PDF_MAX_BYTES = 200 * MB;
/** Longueurs C05. */
export const NONECTD_MAX_PATH = 200;
export const NONECTD_MAX_NAME = 64;
/** Extensions dont la spec établit la présence (PDF, XML RT). */
export const NONECTD_BASE_EXTENSIONS: readonly string[] = ['pdf', 'xml'];

/** Options du moteur. */
export interface NonEctdOptions {
  /** Liste paramétrée des extensions permises (A08). */
  allowedExtensions?: readonly string[];
  /** Liste confirmée (flag `m6.nonectd.extensions_confirmed`) : hors liste = erreur. */
  extensionsConfirmed?: boolean;
}

/** Exécute les règles A01, A03, A08, C05, I10 sur l'arborescence. */
export function validateNonEctd(tree: PackageTree, opts: NonEctdOptions = {}): RuleFinding[] {
  const out: RuleFinding[] = [];
  const add = (
    ruleCode: string,
    severity: RuleFinding['severity'],
    messageKey: string,
    filePath?: string,
    params?: RuleFinding['messageParams'],
  ) =>
    out.push({
      ruleCode,
      severity,
      messageKey: `m6.findings.${messageKey}`,
      ...(filePath ? { filePath: clipPath(filePath) } : {}),
      ...(params ? { messageParams: params } : {}),
    });

  for (const d of emptyFolders(tree)) add('NONECTD-A01', 'error', 'empty_folder', d);
  const allowed = new Set([...NONECTD_BASE_EXTENSIONS, ...(opts.allowedExtensions ?? [])]);
  let rtCount = 0;
  for (const f of tree.files) {
    const name = baseName(f.path);
    const ext = extensionOf(f.path);
    const rel = f.path.startsWith(`${tree.topLevelFolder}/`)
      ? f.path.slice(tree.topLevelFolder.length + 1)
      : f.path;
    if (
      rel
        .split('/')
        .slice(0, -1)
        .some((seg) => /^\d{4}$/.test(seg))
    ) {
      add('NONECTD-C05', 'error', 'sequence_folder_not_allowed', f.path);
    }
    if (f.path.length > NONECTD_MAX_PATH)
      add('NONECTD-C05', 'error', 'path_too_long', f.path, { length: f.path.length });
    if (name.length > NONECTD_MAX_NAME)
      add('NONECTD-C05', 'error', 'file_name_too_long', f.path, { length: name.length });
    if (ext.toLowerCase() === 'pdf') {
      if (f.size > NONECTD_PDF_MAX_BYTES)
        add('NONECTD-A03b', 'error', 'pdf_too_large', f.path, { bytes: f.size });
      else if (f.size >= NONECTD_PDF_WARN_BYTES)
        add('NONECTD-A03a', 'warning', 'pdf_large', f.path, { bytes: f.size });
    }
    if (!ext || ext !== ext.toLowerCase()) {
      add('NONECTD-A08', 'error', 'extension_not_lowercase', f.path);
    } else if (!allowed.has(ext)) {
      add(
        'NONECTD-A08',
        opts.extensionsConfirmed ? 'error' : 'warning',
        opts.extensionsConfirmed ? 'extension_not_allowed' : 'extension_to_confirm',
        f.path,
        { extension: ext.slice(0, 10) },
      );
    }
    if (/^rt-.+\.xml$/i.test(name)) rtCount++;
  }
  if (rtCount > 1) add('NONECTD-I10', 'error', 'rep_rt_multiple', undefined, { count: rtCount });
  return out;
}

/**
 * Analyse d'une distribution MedDRA ASCII (MSSO) d'une version : un jeu de fichiers par langue
 * (anglais obligatoire, français facultatif), sommes SHA-256 de chaque fichier, contrôles
 * d'intégrité référentielle (LLT → PT → HLT → HLGT → SOC), fusion des libellés EN/FR et calcul du
 * chemin primaire de chaque PT. Les erreurs ne citent que le fichier, le champ et le code (jamais
 * de texte libre).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { fail } from '../common/platform.js';
import {
  MSSO_LAYOUTS,
  codeField,
  flagField,
  nameField,
  parseAsciiFile,
  type AsciiRecord,
  type MssoFileKey,
} from './ascii-format.js';
import {
  levelCounts,
  type MeddraFileChecksum,
  type MeddraHierarchyRow,
  type MeddraLanguage,
  type MeddraLltRow,
  type MeddraLoadReport,
  type MeddraNamedLevel,
  type MeddraPtRow,
  type MeddraTermNameRow,
  type MeddraVersionData,
} from './model.js';

/** Fichiers d'une langue : nom de base en minuscules → octets. */
export type MeddraFileSet = ReadonlyMap<string, Uint8Array>;

/** Contenu analysé d'une langue. */
export interface MeddraLanguageSet {
  language: MeddraLanguage;
  records: Partial<Record<MssoFileKey, AsciiRecord[]>>;
  checksums: MeddraFileChecksum[];
  warnings: string[];
}

/** Décode un fichier : UTF-8 strict, sinon Latin-1 (avec avertissement ; encodage à confirmer). */
function decode(bytes: Uint8Array, file: string, warnings: string[]): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    warnings.push(`encoding_latin1:${file}`);
    return new TextDecoder('latin1').decode(bytes);
  }
}

/** SHA-256 hexadécimal. */
export function fileSha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Analyse les fichiers d'une langue (fichiers obligatoires présents, disposition respectée). */
export function parseLanguageSet(
  language: MeddraLanguage,
  files: MeddraFileSet,
  expectedVersion: string,
): MeddraLanguageSet {
  const warnings: string[] = [];
  const records: MeddraLanguageSet['records'] = {};
  const checksums: MeddraFileChecksum[] = [];
  for (const [key, layout] of Object.entries(MSSO_LAYOUTS) as [
    MssoFileKey,
    (typeof MSSO_LAYOUTS)[MssoFileKey],
  ][]) {
    const bytes = files.get(layout.file);
    if (!bytes) {
      if ('optional' in layout && layout.optional) continue;
      fail('VALIDATION', 'meddra_file_missing', { language, file: layout.file });
    }
    checksums.push({
      language,
      file: layout.file,
      sha256: fileSha256Hex(bytes),
      bytes: bytes.length,
    });
    records[key] = parseAsciiFile(decode(bytes, layout.file, warnings), layout);
  }
  const release = records.release?.[0];
  if (release && release.version && release.version !== expectedVersion) {
    fail('VALIDATION', 'meddra_release_mismatch', {
      language,
      expected: expectedVersion,
      found: release.version.slice(0, 10),
    });
  }
  return { language, records, checksums, warnings };
}

function uniqueByCode<T extends { code: number }>(rows: T[], file: string): Map<number, T> {
  const m = new Map<number, T>();
  for (const r of rows) {
    if (m.has(r.code)) fail('VALIDATION', 'meddra_duplicate_code', { file, code: r.code });
    m.set(r.code, r);
  }
  return m;
}

function names(set: MeddraLanguageSet, key: 'hlt' | 'hlgt' | 'soc') {
  const file = MSSO_LAYOUTS[key].file;
  return uniqueByCode(
    (set.records[key] ?? []).map((r) => ({
      code: codeField(r, `${key}_code`, file),
      name: nameField(r, `${key}_name`, file),
    })),
    file,
  );
}

function links(set: MeddraLanguageSet, key: 'hltPt' | 'hlgtHlt' | 'socHlgt'): [number, number][] {
  const layout = MSSO_LAYOUTS[key];
  const [a, b] = layout.fields;
  return (set.records[key] ?? []).map((r) => [
    codeField(r, a, layout.file),
    codeField(r, b, layout.file),
  ]);
}

/** Libellés d'une langue (LLT, PT, HLT, HLGT, SOC) indexés par code. */
function languageNames(set: MeddraLanguageSet) {
  const llt = uniqueByCode(
    (set.records.llt ?? []).map((r) => ({
      code: codeField(r, 'llt_code', 'llt.asc'),
      name: nameField(r, 'llt_name', 'llt.asc'),
      ptCode: codeField(r, 'pt_code', 'llt.asc'),
      current: flagField(r, 'llt_currency', 'llt.asc'),
    })),
    'llt.asc',
  );
  const pt = uniqueByCode(
    (set.records.pt ?? []).map((r) => ({
      code: codeField(r, 'pt_code', 'pt.asc'),
      name: nameField(r, 'pt_name', 'pt.asc'),
      primarySoc: codeField(r, 'pt_soc_code', 'pt.asc'),
    })),
    'pt.asc',
  );
  return { llt, pt, hlt: names(set, 'hlt'), hlgt: names(set, 'hlgt'), soc: names(set, 'soc') };
}

/**
 * Construit le contenu d'une version depuis l'anglais (référence des codes et de la hiérarchie)
 * et, s'il est fourni, le français (mêmes codes exigés ; un libellé absent est signalé).
 */
export function buildVersionData(
  version: string,
  en: MeddraLanguageSet,
  fr?: MeddraLanguageSet,
): { data: MeddraVersionData; report: MeddraLoadReport } {
  const warnings = [...en.warnings, ...(fr?.warnings ?? [])];
  const e = languageNames(en);
  const f = fr ? languageNames(fr) : undefined;

  // Intégrité référentielle (anglais).
  for (const l of e.llt.values()) {
    if (!e.pt.has(l.ptCode)) fail('VALIDATION', 'meddra_llt_orphan', { llt: l.code, pt: l.ptCode });
  }
  for (const p of e.pt.values()) {
    if (!e.soc.has(p.primarySoc)) {
      fail('VALIDATION', 'meddra_pt_soc_unknown', { pt: p.code, soc: p.primarySoc });
    }
    // Chaque PT existe aussi comme LLT de même code (convention MedDRA).
    if (!e.llt.has(p.code)) warnings.push(`pt_without_self_llt:${p.code}`);
  }
  const hltPt = links(en, 'hltPt');
  const hlgtHlt = links(en, 'hlgtHlt');
  const socHlgt = links(en, 'socHlgt');
  const check = (
    rows: [number, number][],
    a: Map<number, unknown>,
    b: Map<number, unknown>,
    file: string,
  ) => {
    for (const [x, y] of rows) {
      if (!a.has(x) || !b.has(y))
        fail('VALIDATION', 'meddra_link_orphan', { file, from: x, to: y });
    }
  };
  check(hltPt, e.hlt, e.pt, 'hlt_pt.asc');
  check(hlgtHlt, e.hlgt, e.hlt, 'hlgt_hlt.asc');
  check(socHlgt, e.soc, e.hlgt, 'soc_hlgt.asc');

  // Chemins PT → HLT → HLGT → SOC.
  const hlgtsOfHlt = group(hlgtHlt.map(([g, h]) => [h, g]));
  const socsOfHlgt = group(socHlgt.map(([s, g]) => [g, s]));
  const mdhierPrimary = primaryFromMdhier(en);
  const hierarchy: MeddraHierarchyRow[] = [];
  for (const [hlt, pt] of hltPt) {
    for (const hlgt of hlgtsOfHlt.get(hlt) ?? []) {
      for (const soc of socsOfHlgt.get(hlgt) ?? []) {
        hierarchy.push({ ptCode: pt, hltCode: hlt, hlgtCode: hlgt, socCode: soc, primary: false });
      }
    }
  }
  hierarchy.sort(
    (a, b) =>
      a.ptCode - b.ptCode ||
      a.socCode - b.socCode ||
      a.hlgtCode - b.hlgtCode ||
      a.hltCode - b.hltCode,
  );
  const pathsOfPt = new Map<number, MeddraHierarchyRow[]>();
  for (const h of hierarchy) {
    const list = pathsOfPt.get(h.ptCode);
    if (list) list.push(h);
    else pathsOfPt.set(h.ptCode, [h]);
  }
  for (const p of e.pt.values()) {
    const paths = pathsOfPt.get(p.code) ?? [];
    if (!paths.length) fail('VALIDATION', 'meddra_pt_without_path', { pt: p.code });
    const key = mdhierPrimary.get(p.code);
    const candidates = key
      ? paths.filter(
          (h) => h.hltCode === key.hlt && h.hlgtCode === key.hlgt && h.socCode === key.soc,
        )
      : paths.filter((h) => h.socCode === p.primarySoc);
    const chosen = candidates[0];
    if (!chosen || chosen.socCode !== p.primarySoc) {
      fail('VALIDATION', 'meddra_primary_path_missing', { pt: p.code, soc: p.primarySoc });
    }
    if (!key && candidates.length > 1) warnings.push(`primary_path_ambiguous:${p.code}`);
    chosen.primary = true;
  }

  // Français : mêmes codes que l'anglais ; libellé absent signalé (QO-54).
  if (f) {
    for (const [lvl, en2, fr2] of [
      ['llt', e.llt, f.llt],
      ['pt', e.pt, f.pt],
      ['hlt', e.hlt, f.hlt],
      ['hlgt', e.hlgt, f.hlgt],
      ['soc', e.soc, f.soc],
    ] as const) {
      for (const code of fr2.keys()) {
        if (!en2.has(code)) fail('VALIDATION', 'meddra_fr_code_unknown', { level: lvl, code });
      }
      if (fr2.size < en2.size) warnings.push(`fr_name_missing:${lvl}:${en2.size - fr2.size}`);
    }
    for (const l of f.llt.values()) {
      const ref = e.llt.get(l.code);
      if (ref && (ref.ptCode !== l.ptCode || ref.current !== l.current)) {
        fail('VALIDATION', 'meddra_fr_llt_mismatch', { llt: l.code });
      }
    }
  } else {
    warnings.push('fr_distribution_missing');
  }

  const frName = (m: Map<number, { name: string }> | undefined, code: number) => m?.get(code)?.name;
  const llts: MeddraLltRow[] = [...e.llt.values()].map((l) => ({
    code: l.code,
    nameEn: l.name,
    ...(frName(f?.llt, l.code) ? { nameFr: frName(f?.llt, l.code) } : {}),
    ptCode: l.ptCode,
    current: l.current,
  }));
  const pts: MeddraPtRow[] = [...e.pt.values()].map((p) => ({
    code: p.code,
    nameEn: p.name,
    ...(frName(f?.pt, p.code) ? { nameFr: frName(f?.pt, p.code) } : {}),
    primarySoc: p.primarySoc,
  }));
  const termNames: MeddraTermNameRow[] = [];
  for (const level of ['hlt', 'hlgt', 'soc'] as MeddraNamedLevel[]) {
    for (const t of e[level].values()) {
      const nameFr = frName(f?.[level], t.code);
      termNames.push({ level, code: t.code, nameEn: t.name, ...(nameFr ? { nameFr } : {}) });
    }
  }
  const data: MeddraVersionData = { llts, pts, hierarchy, termNames };
  return {
    data,
    report: {
      version,
      languages: f ? ['en', 'fr'] : ['en'],
      counts: levelCounts(data),
      files: [...en.checksums, ...(fr?.checksums ?? [])],
      warnings: [...new Set(warnings)].sort(),
    },
  };
}

function group(pairs: [number, number][]): Map<number, number[]> {
  const m = new Map<number, number[]>();
  for (const [k, v] of pairs) {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  }
  return m;
}

/** Chemin primaire selon `mdhier.asc` (facultatif) : PT → (HLT, HLGT, SOC). */
function primaryFromMdhier(set: MeddraLanguageSet) {
  const m = new Map<number, { hlt: number; hlgt: number; soc: number }>();
  for (const r of set.records.mdhier ?? []) {
    if (!flagField(r, 'primary_soc_fg', 'mdhier.asc')) continue;
    m.set(codeField(r, 'pt_code', 'mdhier.asc'), {
      hlt: codeField(r, 'hlt_code', 'mdhier.asc'),
      hlgt: codeField(r, 'hlgt_code', 'mdhier.asc'),
      soc: codeField(r, 'soc_code', 'mdhier.asc'),
    });
  }
  return m;
}

/**
 * Compare les sommes calculées aux sommes attendues (fournies par l'administrateur depuis le
 * téléchargement MSSO) ; une somme absente n'est pas exigée, une somme différente est refusée.
 */
export function verifyChecksums(
  files: readonly MeddraFileChecksum[],
  expected: Readonly<Record<string, string>> | undefined,
): void {
  if (!expected) return;
  for (const [key, sha] of Object.entries(expected)) {
    const [language, file] = key.split('/');
    const got = files.find((c) => c.language === language && c.file === file);
    if (!got) fail('VALIDATION', 'meddra_checksum_file_missing', { file: key });
    if (got.sha256 !== sha.toLowerCase())
      fail('VALIDATION', 'meddra_checksum_mismatch', { file: key });
  }
}

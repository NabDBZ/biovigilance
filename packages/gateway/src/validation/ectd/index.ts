/**
 * Import et contrôle d'une **séquence eCTD** produite par un outil externe (lot M6-10 ;
 * REQ-M6-013, REQ-M6-018, REQ-M6-019). La v1 n'assemble pas d'eCTD : elle lit l'archive ZIP de
 * la séquence, contrôle son arborescence et la reprend telle quelle.
 *
 * Règles confirmées (toujours en erreur) : dossier de premier niveau `<dossier>/<nnnn>/`
 * (REQ-M6-013), chemin ≤ 200 caractères (REQ-M6-013), séquence attendue (BioVigil, REQ-M6-010).
 * Règles **à confirmer** (avis eCTD du 2025-01-10 non lu, REQ-M6-018, QO-27) : présence de
 * `index.xml` et de `index-md5.txt` (MD5 de `index.xml`), présence du module 1 canadien (`m1/`).
 * Tant que `m6.ectd.rules_confirmed` n'est pas approuvé, elles produisent des **avertissements
 * à justifier** ; ensuite, des erreurs.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { clipPath, type RuleDef, type RuleFinding } from '../finding.js';
import type { PackageTree } from '../tree.js';

/** Version du jeu de règles eCTD de BioVigil (règles HC à confirmer). */
export const ECTD_RULESET_VERSION = 'bv-1-draft';

const SRC_CONFIRMED = 'FAQ CESG (REQ-M6-013)';
const SRC_TO_CONFIRM = 'Règles de validation eCTD, avis du 2025-01-10 (non lu, QO-27)';

/** Catalogue des règles eCTD. */
export const ECTD_CATALOGUE: readonly RuleDef[] = [
  {
    code: 'BV-ECTD-TLF',
    source: SRC_CONFIRMED,
    status: 'confirmed',
    messageKey: 'm6.findings.ectd_top_level',
  },
  {
    code: 'BV-PATH-01',
    source: SRC_CONFIRMED,
    status: 'confirmed',
    messageKey: 'm6.findings.path_too_long',
  },
  {
    code: 'BV-SEQ-01',
    source: 'BioVigil (REQ-M6-010)',
    status: 'confirmed',
    messageKey: 'm6.findings.unexpected_sequence',
  },
  {
    code: 'ECTD-INDEX',
    source: SRC_TO_CONFIRM,
    status: 'to_confirm',
    messageKey: 'm6.findings.ectd_index_missing',
  },
  {
    code: 'ECTD-MD5',
    source: SRC_TO_CONFIRM,
    status: 'to_confirm',
    messageKey: 'm6.findings.ectd_index_md5',
  },
  {
    code: 'ECTD-M1CA',
    source: SRC_TO_CONFIRM,
    status: 'to_confirm',
    messageKey: 'm6.findings.ectd_m1_missing',
  },
];

/** Options du contrôle. */
export interface EctdOptions {
  dossierCode: string;
  /** Séquence attendue (`lastSequence + 1`, sur 4 chiffres). */
  expectedSequence: string;
  /** Flag `m6.ectd.rules_confirmed` (défaut prudent : faux → avertissements). */
  rulesConfirmed?: boolean;
}

/** Séquence lue dans les chemins (`<dossier>/<nnnn>/…`), si unique. */
export function sequenceOf(tree: PackageTree): string | undefined {
  const seqs = new Set(
    tree.files
      .map((f) => f.path.split('/')[1])
      .filter((s): s is string => !!s && /^\d{4}$/.test(s)),
  );
  return seqs.size === 1 ? [...seqs][0] : undefined;
}

/** Contrôle une séquence eCTD. */
export function validateEctdSequence(tree: PackageTree, opts: EctdOptions): RuleFinding[] {
  const out: RuleFinding[] = [];
  const toConfirm: RuleFinding['severity'] = opts.rulesConfirmed ? 'error' : 'warning';
  const add = (
    ruleCode: string,
    severity: RuleFinding['severity'],
    key: string,
    filePath?: string,
    params?: RuleFinding['messageParams'],
  ) =>
    out.push({
      ruleCode,
      severity,
      messageKey: `m6.findings.${key}`,
      ...(filePath ? { filePath: clipPath(filePath) } : {}),
      ...(params ? { messageParams: params } : {}),
    });

  const seq = sequenceOf(tree);
  for (const f of tree.files) {
    const parts = f.path.split('/');
    if (parts[0] !== opts.dossierCode || !/^\d{4}$/.test(parts[1] ?? '') || parts.length < 3) {
      add('BV-ECTD-TLF', 'error', 'ectd_top_level', f.path);
    }
    if (f.path.length > 200)
      add('BV-PATH-01', 'error', 'path_too_long', f.path, { length: f.path.length });
  }
  if (!seq) {
    add('BV-SEQ-01', 'error', 'ectd_sequence_ambiguous');
    return out;
  }
  if (seq !== opts.expectedSequence) {
    add('BV-SEQ-01', 'error', 'unexpected_sequence', undefined, {
      expected: opts.expectedSequence,
      found: seq,
    });
  }
  const root = `${opts.dossierCode}/${seq}`;
  const index = tree.files.find((f) => f.path === `${root}/index.xml`);
  const md5File = tree.files.find((f) => f.path === `${root}/index-md5.txt`);
  if (!index) add('ECTD-INDEX', toConfirm, 'ectd_index_missing', `${root}/index.xml`);
  if (!md5File) add('ECTD-MD5', toConfirm, 'ectd_index_md5_missing', `${root}/index-md5.txt`);
  else if (index?.bytes && md5File.bytes) {
    const expected = createHash('md5').update(index.bytes).digest('hex');
    const declared = Buffer.from(md5File.bytes)
      .toString('utf8')
      .trim()
      .toLowerCase()
      .split(/\s+/)[0];
    if (declared !== expected) add('ECTD-MD5', toConfirm, 'ectd_index_md5_mismatch', md5File.path);
  }
  if (!tree.files.some((f) => f.path.startsWith(`${root}/m1/`))) {
    add('ECTD-M1CA', toConfirm, 'ectd_m1_missing', `${root}/m1`);
  }
  return out;
}

/** Lit les fichiers d'un ZIP (méthodes « stocké » et « deflate » ; dossiers ignorés). */
export function extractZip(zip: Uint8Array): { path: string; bytes: Uint8Array }[] {
  const buf = Buffer.from(zip);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('m6.ectd.not_a_zip');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: { path: string; bytes: Uint8Array }[] = [];
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const path = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extra + comment;
    if (path.endsWith('/')) continue;
    if (path.includes('..') || path.startsWith('/')) throw new Error('m6.ectd.unsafe_path');
    const lNameLen = buf.readUInt16LE(local + 26);
    const lExtra = buf.readUInt16LE(local + 28);
    const start = local + 30 + lNameLen + lExtra;
    const data = buf.subarray(start, start + csize);
    if (method === 0) out.push({ path, bytes: Buffer.from(data) });
    else if (method === 8) out.push({ path, bytes: inflateRawSync(data) });
    else throw new Error('m6.ectd.unsupported_compression');
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

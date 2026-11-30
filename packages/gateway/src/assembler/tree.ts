/**
 * Arborescence et nommage d'un paquet (lot M6-07 ; §3.1 étape 5, REQ-M6-013, REQ-M6-017) :
 * dossier de premier niveau = numéro de dossier ; dossier de séquence `nnnn` en eCTD seulement
 * (C05 : aucun en non-eCTD) ; noms normalisés en minuscules (A08 : extensions en minuscules),
 * caractères `[a-z0-9._-]`, uniques ; XML REP (`rt-*.xml`, `pi-*.xml`) à la racine de la
 * transaction ; manifeste canonique (SHA-256 et MD5 de chaque fichier). Même entrée = même
 * arborescence = mêmes archives.
 *
 * @packageDocumentation
 */
import { digests, type ArchiveEntry } from './index.js';

/** Pièce à placer dans le paquet. */
export interface TreeInput {
  /** Identifiant source (version de document, fichier REP). */
  sourceId: string;
  /** Nom souhaité (normalisé) ; l'extension suit `mime` si elle manque. */
  name: string;
  mime: string;
  bytes: Uint8Array;
  /** Sous-dossier relatif à la transaction (ex. eCTD `m1/ca`), sans `..`. */
  folder?: string;
}

/** Fichier placé. */
export interface TreeEntry extends ArchiveEntry {
  sourceId: string;
  fileName: string;
  mime: string;
  sha256: string;
  md5: string;
}

const EXT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/xml': 'xml',
  'text/xml': 'xml',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

/** Normalise un nom de fichier : minuscules, `[a-z0-9._-]`, sans accents, extension du type MIME. */
export function normalizeFileName(name: string, mime: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  const ext = EXT_BY_MIME[mime];
  const hasExt = /\.[a-z0-9]{1,5}$/.test(base);
  const stem = base || 'fichier';
  return hasExt || !ext ? stem : `${stem}.${ext}`;
}

/** Dossier de la transaction : `<dossier>` (non-eCTD) ou `<dossier>/<nnnn>` (eCTD). */
export function transactionRoot(
  topLevelFolder: string,
  format: 'ectd' | 'non_ectd',
  sequence?: string,
): string {
  if (format === 'ectd') {
    if (!sequence || !/^\d{4}$/.test(sequence)) throw new Error('m6.assembler.sequence_required');
    return `${topLevelFolder}/${sequence}`;
  }
  return topLevelFolder;
}

/** Place les pièces : chemins uniques, triés, condensés calculés. */
export function planPackageTree(
  topLevelFolder: string,
  format: 'ectd' | 'non_ectd',
  sequence: string | undefined,
  inputs: readonly TreeInput[],
): TreeEntry[] {
  const root = transactionRoot(topLevelFolder, format, sequence);
  const used = new Set<string>();
  const out: TreeEntry[] = [];
  for (const i of inputs) {
    const folder = (i.folder ?? '')
      .split('/')
      .filter((s) => s && s !== '.' && s !== '..')
      .map((s) => normalizeFileName(s, ''))
      .join('/');
    let name = normalizeFileName(i.name, i.mime);
    const dir = folder ? `${root}/${folder}` : root;
    const dot = name.lastIndexOf('.');
    for (let n = 2; used.has(`${dir}/${name}`); n++) {
      const stem = dot > 0 ? name.slice(0, dot).replace(/-\d+$/, '') : name;
      name = dot > 0 ? `${stem}-${n}${name.slice(dot)}` : `${stem}-${n}`;
    }
    const path = `${dir}/${name}`;
    used.add(path);
    const d = digests(i.bytes);
    out.push({ path, bytes: i.bytes, sourceId: i.sourceId, fileName: name, mime: i.mime, ...d });
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Manifeste JSON canonique de l'arborescence (§10 « Manifeste de paquet »). */
export function treeManifest(entries: readonly TreeEntry[]) {
  return entries.map((e) => ({
    path: e.path,
    bytes: e.bytes.length,
    sha256: e.sha256,
    md5: e.md5,
    mime: e.mime,
  }));
}

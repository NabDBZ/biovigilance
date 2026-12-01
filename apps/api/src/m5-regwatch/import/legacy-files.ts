/**
 * Documentation antérieure de Biomed (§5.4) : liste des fichiers attendus, emplacements prévus
 * dans le dépôt et lecture. **Aucun de ces fichiers n'est dans le dépôt** : les lecteurs sont
 * prêts, les emplacements prévus (`packages/db/seed/m5/legacy/…`), et un import sans fichier
 * renvoie l'anomalie `file_missing` (aucune donnée inventée).
 *
 * @packageDocumentation
 */
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';

/** Lecteur propre à M5 (ou import documentaire de M0). */
export type LegacyReader =
  | 'timeline'
  | 'revision'
  | 'r1_exactitude'
  | 'r2_finances'
  | 'trousse_readme'
  | 'trousse_notes'
  | 'model_d'
  | 'documents';

/** Fichier antérieur attendu. */
export interface LegacyFile {
  /** Chemin relatif sous la racine des fichiers antérieurs (aussi la clé de `POST /imports/legacy`). */
  path: string;
  /** Emplacement d'origine cité au §5.4. */
  origin: string;
  lot: 'M5-29a' | 'M5-29b' | 'M5-29c' | 'M5-29d' | 'M5-30';
  reader: LegacyReader;
}

/** Racine prévue des fichiers antérieurs dans le dépôt. */
export const LEGACY_ROOT = 'packages/db/seed/m5/legacy';

/** Fichiers du §5.4. */
export const M5_LEGACY_FILES: readonly LegacyFile[] = [
  {
    path: 'timeline.json',
    origin: '/home/claude/timeline.json',
    lot: 'M5-29a',
    reader: 'timeline',
  },
  { path: 'revision.md', origin: '/home/claude/revision.md', lot: 'M5-29b', reader: 'revision' },
  {
    path: 'review2/R1_exactitude.md',
    origin: '/home/claude/review2/R1_exactitude.md',
    lot: 'M5-29b',
    reader: 'r1_exactitude',
  },
  {
    path: 'review2/R2_finances_calendrier.md',
    origin: '/home/claude/review2/R2_finances_calendrier.md',
    lot: 'M5-29a',
    reader: 'r2_finances',
  },
  {
    path: 'trousse/README.md',
    origin: '/home/claude/trousse_src/Trousse-Nabil-Biomed/README.md',
    lot: 'M5-29c',
    reader: 'trousse_readme',
  },
  {
    path: 'trousse/NOTES-logique.md',
    origin: '/home/claude/trousse_src/Trousse-Nabil-Biomed/NOTES-logique.md',
    lot: 'M5-29c',
    reader: 'trousse_notes',
  },
  {
    path: 'roi2/model_d.json',
    origin: '/home/claude/roi2/model_d.json',
    lot: 'M5-30',
    reader: 'model_d',
  },
  {
    path: 'agent2_etapes.md',
    origin: '/home/claude/agent2_etapes.md',
    lot: 'M5-29d',
    reader: 'documents',
  },
];

/** Fichier attendu par son chemin (y compris les pièces de la trousse `trousse/0N-…`). */
export function legacyFile(path: string): LegacyFile | undefined {
  const known = M5_LEGACY_FILES.find((f) => f.path === path);
  if (known) return known;
  if (/^trousse\/0[1-5]-[^/]+\.(pdf|png|pptx)$/i.test(path)) {
    return {
      path,
      origin: `/home/claude/trousse_src/Trousse-Nabil-Biomed/${path.slice(8)}`,
      lot: 'M5-29d',
      reader: 'documents',
    };
  }
  return undefined;
}

/** Accès aux fichiers antérieurs (lecture seule ; les fichiers ne sont jamais modifiés). */
export interface LegacyFileSource {
  read(path: string): Promise<Uint8Array | undefined>;
}

/** Fichiers sous une racine du disque (défaut : `LEGACY_ROOT`, variable `M5_LEGACY_DIR`). */
export class FsLegacyFileSource implements LegacyFileSource {
  constructor(private readonly root: string) {}

  async read(path: string): Promise<Uint8Array | undefined> {
    const rel = normalize(path);
    if (rel.startsWith('..') || rel.startsWith('/')) return undefined;
    try {
      return new Uint8Array(await readFile(join(this.root, rel)));
    } catch {
      return undefined;
    }
  }
}

/** Doublure en mémoire (fichiers synthétiques des tests). */
export class MemoryLegacyFileSource implements LegacyFileSource {
  constructor(private readonly files: Record<string, string | Uint8Array> = {}) {}

  async read(path: string): Promise<Uint8Array | undefined> {
    const f = this.files[path];
    if (f === undefined) return undefined;
    return typeof f === 'string' ? new TextEncoder().encode(f) : f;
  }
}

/** Tableau Markdown d'une section (`## <titre>`) : lignes de cellules, en-tête retiré. */
export function markdownTable(md: string, section: RegExp): string[][] {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,4}\s/.test(l) && section.test(l));
  if (start < 0) return [];
  const rows: string[][] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,4}\s/.test(l)) break;
    if (!l.trim().startsWith('|')) continue;
    const cells = l
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());
    if (cells.every((c) => /^:?-{3,}:?$/.test(c))) continue;
    rows.push(cells);
  }
  return rows.slice(1);
}

/** Lignes d'une liste (`- …`) d'une section. */
export function markdownList(md: string, section: RegExp): string[] {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,4}\s/.test(l) && section.test(l));
  if (start < 0) return [];
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,4}\s/.test(l)) break;
    const m = /^\s*[-*]\s+(.+)$/.exec(l);
    if (m?.[1]) out.push(m[1].trim());
  }
  return out;
}

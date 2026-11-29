/**
 * Comparaison de versions (lot M0-33) : alignement des **blocs** (paragraphes, titres, éléments
 * de liste, lignes de tableau) par plus longue sous-séquence commune, blocs modifiés appariés,
 * comparaison **mot à mot** ({@link wordDiff}) et changements des **champs fusionnés** figés.
 *
 * Fonctions pures, sans dépendance : utilisées par l'API (`GET /document-versions/compare`) et
 * par l'écran E8 (rendu côte à côte et unifié).
 *
 * @packageDocumentation
 */
import type { VersionDiff } from '@biovigil/contracts';
import { plainText } from '../repository/content.js';
import type { TiptapNode } from '../render/docx/tiptap-json.js';
import type { MergeSnapshot } from '../render/docx/merge-values.js';

/** Bloc textuel d'un document. */
export interface TextBlock {
  path: string;
  text: string;
}

const LEAF_BLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'tableRow', 'pageBreak']);

/** Blocs textuels d'un document (ordre du document, chemin lisible `0.2.1`). */
export function textBlocks(doc: TiptapNode | undefined, snapshot?: MergeSnapshot): TextBlock[] {
  const out: TextBlock[] = [];
  const visit = (n: TiptapNode, path: number[]) => {
    if (LEAF_BLOCKS.has(n.type)) {
      const text = plainText({ type: 'doc', content: [n] } as TiptapNode, snapshot).trim();
      const prefix = n.type === 'heading' ? `${'#'.repeat(Number(n.attrs?.['level'] ?? 1))} ` : '';
      out.push({ path: path.join('.'), text: `${prefix}${text}` });
      return;
    }
    (n.content ?? []).forEach((c, i) => visit(c, [...path, i]));
  };
  (doc?.content ?? []).forEach((c, i) => visit(c, [i]));
  return out;
}

import { lcs, wordDiff } from './words/index.js';

export { lcs, wordDiff, type WordChange } from './words/index.js';

function similarity(a: string, b: string): number {
  if (!a && !b) return 1;
  const w = wordDiff(a, b);
  const same = w.filter((x) => x.op === 'equal').reduce((n, x) => n + x.text.length, 0);
  return (2 * same) / (a.length + b.length || 1);
}

function mergeValue(v: unknown): string | undefined {
  if (v === null || v === undefined) return undefined;
  return typeof v === 'string' ? v : JSON.stringify(v);
}

/** Compare deux contenus (et leurs instantanés de champs fusionnés). */
export function compareContents(
  from: { doc?: TiptapNode; snapshot?: MergeSnapshot },
  to: { doc?: TiptapNode; snapshot?: MergeSnapshot },
): VersionDiff {
  const a = textBlocks(from.doc, from.snapshot);
  const b = textBlocks(to.doc, to.snapshot);
  const pairs = lcs(a, b, (x, y) => x.text === y.text);
  const blocks: VersionDiff['blocks'] = [];
  let i = 0;
  let j = 0;
  const flush = (pi: number, pj: number) => {
    const dels = a.slice(i, pi);
    const ins = b.slice(j, pj);
    // Apparie les blocs supprimés et insérés semblables (modification).
    while (dels.length || ins.length) {
      const d = dels[0];
      const n = ins[0];
      if (d && n && similarity(d.text, n.text) >= 0.4) {
        blocks.push({ op: 'modify', path: n.path, before: d.text, after: n.text });
        dels.shift();
        ins.shift();
      } else if (d && (!n || dels.length >= ins.length)) {
        blocks.push({ op: 'delete', path: d.path, before: d.text });
        dels.shift();
      } else if (n) {
        blocks.push({ op: 'insert', path: n.path, after: n.text });
        ins.shift();
      }
    }
  };
  for (const [pi, pj] of pairs) {
    flush(pi, pj);
    blocks.push({
      op: 'equal',
      path: (b[pj] as TextBlock).path,
      before: (a[pi] as TextBlock).text,
      after: (b[pj] as TextBlock).text,
    });
    i = pi + 1;
    j = pj + 1;
  }
  flush(a.length, b.length);
  const keys = [
    ...new Set([...Object.keys(from.snapshot ?? {}), ...Object.keys(to.snapshot ?? {})]),
  ].sort();
  const mergeFieldChanges: VersionDiff['mergeFieldChanges'] = [];
  for (const key of keys) {
    const before = mergeValue(from.snapshot?.[key]?.value);
    const after = mergeValue(to.snapshot?.[key]?.value);
    if (before !== after) {
      mergeFieldChanges.push({
        key,
        ...(before !== undefined ? { before } : {}),
        ...(after !== undefined ? { after } : {}),
      });
    }
  }
  return { blocks, mergeFieldChanges };
}

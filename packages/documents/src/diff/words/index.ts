/**
 * Comparaison mot à mot (lot M0-33), sans dépendance : utilisable dans le navigateur (écran E8).
 *
 * @packageDocumentation
 */

/** Plus longue sous-séquence commune : paires d'indices alignés. */
export function lcs<T>(
  a: readonly T[],
  b: readonly T[],
  eq: (x: T, y: T) => boolean = Object.is,
): [number, number][] {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const dp = new Array<number>((n + 1) * w).fill(0);
  const at = (i: number, j: number) => dp[i * w + j] ?? 0;
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i * w + j] = eq(a[i] as T, b[j] as T)
        ? at(i + 1, j + 1) + 1
        : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(a[i] as T, b[j] as T)) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (at(i + 1, j) >= at(i, j + 1)) i += 1;
    else j += 1;
  }
  return pairs;
}

/** Segment d'une comparaison mot à mot. */
export interface WordChange {
  op: 'equal' | 'insert' | 'delete';
  text: string;
}

/** Comparaison mot à mot (espaces conservés). */
export function wordDiff(before: string, after: string): WordChange[] {
  const tok = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];
  const a = tok(before);
  const b = tok(after);
  const pairs = lcs(a, b);
  const out: WordChange[] = [];
  const push = (op: WordChange['op'], text: string) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.text += text;
    else out.push({ op, text });
  };
  let i = 0;
  let j = 0;
  for (const [pi, pj] of [...pairs, [a.length, b.length] as [number, number]]) {
    while (i < pi) push('delete', a[i++] as string);
    while (j < pj) push('insert', b[j++] as string);
    if (pi < a.length && pj < b.length) {
      push('equal', a[pi] as string);
      i = pi + 1;
      j = pj + 1;
    }
  }
  return out;
}

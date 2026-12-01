/**
 * Chemins JSON des PII (`EntityTypeDef.piiPaths`) et chemins modifiés de la piste d'audit.
 * Sous-ensemble JSONPath accepté : `$.a.b`, `a.b`, `a[*].b`, `a[0]`, `a.*`. Les chemins
 * concrets produits sont de la forme `a.b[0].c` (sans `$`).
 *
 * @packageDocumentation
 */
import type { JsonValue } from '@biovigil/contracts';

/** Segment de chemin : clé, indice ou joker. */
export type PathSegment = string | number | '*';

/** Découpe un chemin en segments ; lève une erreur pour une syntaxe non prise en charge. */
export function parsePath(path: string): PathSegment[] {
  const p = path.replace(/^\$\.?/, '');
  if (p === '') return [];
  const out: PathSegment[] = [];
  for (const part of p.split('.')) {
    const m = /^([^[\]]*)((?:\[(?:\*|\d+)\])*)$/.exec(part);
    if (!m) throw new Error('chemin JSON non pris en charge');
    if (m[1]) out.push(m[1]);
    for (const idx of (m[2] ?? '').matchAll(/\[(\*|\d+)\]/g)) {
      out.push(idx[1] === '*' ? '*' : Number(idx[1]));
    }
  }
  return out;
}

/** Forme concrète d'une liste de segments (`a.b[0].c`). */
export function formatPath(segments: readonly PathSegment[]): string {
  let s = '';
  for (const seg of segments) {
    if (typeof seg === 'number' || seg === '*') s += `[${seg}]`;
    else s += s === '' ? seg : `.${seg}`;
  }
  return s;
}

/** Vrai si le chemin concret `path` est égal ou inférieur à l'un des motifs. */
export function isUnderAny(path: string, patterns: readonly string[]): boolean {
  const segs = parsePath(path);
  return patterns.some((pattern) => {
    const pat = parsePath(pattern);
    if (pat.length > segs.length) return false;
    return pat.every((p, i) => p === '*' || p === segs[i]);
  });
}

function isObject(v: unknown): v is Record<string, JsonValue> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Feuilles d'une valeur JSON (chemin → valeur). Un objet ou tableau vide est une feuille. */
export function leaves(value: JsonValue | null | undefined): Map<string, JsonValue> {
  const out = new Map<string, JsonValue>();
  const visit = (v: JsonValue, segs: PathSegment[]) => {
    if (Array.isArray(v) && v.length > 0) v.forEach((x, i) => visit(x, [...segs, i]));
    else if (isObject(v) && Object.keys(v).length > 0) {
      for (const [k, x] of Object.entries(v)) if (x !== undefined) visit(x, [...segs, k]);
    } else out.set(formatPath(segs), v);
  };
  if (value !== null && value !== undefined) visit(value, []);
  return out;
}

/** Chemins des feuilles qui diffèrent entre deux états (triés, sans aucune valeur). */
export function changedPaths(
  before: JsonValue | null | undefined,
  after: JsonValue | null | undefined,
): string[] {
  const a = leaves(before);
  const b = leaves(after);
  const paths = new Set<string>();
  for (const [k, v] of a) {
    if (!b.has(k) || JSON.stringify(b.get(k)) !== JSON.stringify(v)) paths.add(k);
  }
  for (const k of b.keys()) if (!a.has(k)) paths.add(k);
  return [...paths].sort();
}

/** Valeur à un chemin concret (ou `undefined`). */
export function getAt(value: JsonValue | null | undefined, path: string): JsonValue | undefined {
  let cur: JsonValue | undefined = value ?? undefined;
  for (const seg of parsePath(path)) {
    if (cur === undefined || cur === null) return undefined;
    if (typeof seg === 'number') cur = Array.isArray(cur) ? cur[seg] : undefined;
    else cur = isObject(cur) ? cur[seg] : undefined;
  }
  return cur;
}

/**
 * Remplace, de façon asynchrone, chaque valeur non nulle située à un motif par le résultat de
 * `fn`. Retourne une copie profonde ; la valeur d'origine n'est pas modifiée.
 */
export async function mapAtPatterns(
  value: JsonValue | null | undefined,
  patterns: readonly string[],
  fn: (v: JsonValue, path: string) => Promise<JsonValue>,
): Promise<JsonValue | null> {
  if (value === null || value === undefined) return null;
  let copy: JsonValue = structuredClone(value);
  for (const pattern of patterns) {
    const segs = parsePath(pattern);
    if (segs.length === 0) {
      copy = await fn(copy, '');
      continue;
    }
    const walk = async (node: JsonValue, i: number, done: PathSegment[]): Promise<void> => {
      const seg = segs[i];
      if (seg === undefined) return;
      const last = i === segs.length - 1;
      let keys: (string | number)[];
      if (seg === '*') {
        keys = Array.isArray(node)
          ? node.map((_, j) => j)
          : isObject(node)
            ? Object.keys(node)
            : [];
      } else keys = [seg];
      for (const k of keys) {
        if (Array.isArray(node) ? typeof k !== 'number' : !isObject(node)) continue;
        const container = node as unknown as Record<string | number, JsonValue>;
        const child = container[k];
        if (child === undefined || child === null) continue;
        if (last) container[k] = await fn(child, formatPath([...done, k]));
        else await walk(child, i + 1, [...done, k]);
      }
    };
    await walk(copy, 0, []);
  }
  return copy;
}

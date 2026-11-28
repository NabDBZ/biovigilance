/**
 * Vérification minimale d'une plage semver de contrats (`^x.y.z`, `~x.y.z`, `x.y.z`), selon les
 * règles npm (pour `^0.y.z`, la mineure est fixée).
 *
 * @packageDocumentation
 */

type Triple = [number, number, number];

function parse(v: string): { core: Triple; pre: string | undefined } | undefined {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(v);
  if (!m) return undefined;
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] };
}

function compare(a: Triple, b: Triple): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Vrai si `version` satisfait la plage `range`. */
export function satisfiesRange(version: string, range: string): boolean {
  const op = range.startsWith('^') ? '^' : range.startsWith('~') ? '~' : '';
  const min = parse(range.slice(op.length));
  const v = parse(version);
  if (!min || !v) return false;
  // Une préversion ne satisfait que la même version de base.
  if (v.pre !== undefined && compare(v.core, min.core) !== 0) return false;
  if (compare(v.core, min.core) < 0) return false;
  if (compare(v.core, min.core) === 0 && min.pre === undefined && v.pre !== undefined) return false;
  const [M, m] = min.core;
  if (op === '') return compare(v.core, min.core) === 0 && v.pre === min.pre;
  if (op === '~') return v.core[0] === M && v.core[1] === m;
  if (M > 0) return v.core[0] === M;
  if (m > 0) return v.core[0] === 0 && v.core[1] === m;
  return compare(v.core, min.core) === 0;
}

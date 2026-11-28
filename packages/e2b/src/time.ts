/** Conversion entre `Date` (UTC, CLAUDE.md §2) et horodatages HL7 TS. */

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** `Date` → `AAAAMMJJhhmmss+0000` (UTC, précision à la seconde). */
export function toHl7Ts(d: Date): string {
  return (
    `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}+0000`
  );
}

/** `Date` → `AAAAMMJJ` (date civile UTC). */
export function toHl7Date(d: Date): string {
  return toHl7Ts(d).slice(0, 8);
}

/**
 * HL7 TS (éventuellement partiel) → `Date` UTC au début de la période indiquée.
 * Retourne `undefined` si le format est invalide.
 */
export function fromHl7Ts(ts: string): Date | undefined {
  const m =
    /^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:\.\d{1,4})?(?:([+-])(\d{2})(\d{2}))?$/.exec(
      ts,
    );
  if (!m) return undefined;
  const [, y = '', mo = '01', d = '01', h = '00', mi = '00', s = '00', sign, oh = '00', om = '00'] =
    m;
  const utc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  const offset = sign ? (sign === '+' ? 1 : -1) * (+oh * 60 + +om) : 0;
  return new Date(utc - offset * 60_000);
}

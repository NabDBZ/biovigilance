/**
 * Canonicalisation JSON RFC 8785 (JCS) et SHA-256, utilisées par la chaîne d'audit (M0 §7.1.4).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { JsonValue } from '@biovigil/contracts';

/**
 * Forme canonique RFC 8785 : clés triées par unités UTF-16, aucun espace, nombres sérialisés
 * selon ECMAScript (`JSON.stringify`), propriétés `undefined` omises.
 */
export function canonicalize(value: JsonValue | undefined): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('JCS : nombre non fini');
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
}

/** SHA-256 hexadécimal minuscule d'une chaîne UTF-8 ou d'octets. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Génération d'UUID v7 côté application (`CLAUDE.md` §3 ; QO-69 : aucune valeur par défaut en
 * base, un INSERT SQL brut fournit son identifiant).
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';

let lastMs = -1;
let counter = 0;

/**
 * UUID v7 (RFC 9562) : horodatage en millisecondes sur 48 bits, puis 74 bits aléatoires. Dans une
 * même milliseconde, un compteur de 12 bits garde l'ordre de génération.
 */
export function uuidv7(now: number = Date.now()): UUID {
  if (now === lastMs) {
    counter = (counter + 1) & 0xfff;
  } else {
    lastMs = now;
    counter = randomBytes(2).readUInt16BE(0) & 0x7ff;
  }
  const b = randomBytes(16);
  b.writeUIntBE(now, 0, 6);
  b[6] = 0x70 | ((counter >> 8) & 0x0f);
  b[7] = counter & 0xff;
  b.writeUInt8(0x80 | (b.readUInt8(8) & 0x3f), 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

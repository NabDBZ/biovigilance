/**
 * Génération d'identifiants UUID v7 (`CLAUDE.md` §3) pour les simulacres.
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import type { UUID } from '@biovigil/contracts';

/** Génère un UUID v7 (48 bits d'horodatage en millisecondes, puis aléa). */
export function uuidv7(at: Date = new Date()): UUID {
  const bytes = randomBytes(16);
  let ms = BigInt(at.getTime());
  for (let i = 5; i >= 0; i--) {
    bytes[i] = Number(ms & 0xffn);
    ms >>= 8n;
  }
  bytes.writeUInt8((bytes.readUInt8(6) & 0x0f) | 0x70, 6);
  bytes.writeUInt8((bytes.readUInt8(8) & 0x3f) | 0x80, 8);
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as UUID;
}

/** Fabrique d'identifiants liée à une horloge. */
export type IdFactory = () => UUID;

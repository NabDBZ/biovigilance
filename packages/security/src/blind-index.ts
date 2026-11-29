/**
 * Index aveugles (colonnes `*_bidx`, M0 §5.1) : HMAC-SHA-256 d'une valeur normalisée, avec une
 * clé dérivée par champ. Ils permettent de retrouver les enregistrements d'une personne
 * (REQ-M0-062, demandes d'accès) sans stocker ni indexer la valeur en clair.
 *
 * @packageDocumentation
 */
import { createHmac } from 'node:crypto';

/** Normalisation avant l'index aveugle : décomposition Unicode, sans accents, minuscules, espaces réduits. */
export function normalizeForBlindIndex(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

const FIELD_PATTERN = /^[A-Za-z0-9_.[\]*$-]{1,128}$/;

/** Calculateur d'index aveugles (clé HMAC fournie par le coffre de clés ou l'environnement). */
export class BlindIndexer {
  private readonly fieldKeys = new Map<string, Buffer>();
  private readonly key: Buffer;

  constructor(key: Uint8Array) {
    if (key.length < 32) throw new RangeError("clé d'index aveugle de 32 octets minimum");
    this.key = Buffer.from(key);
  }

  private fieldKey(field: string): Buffer {
    let k = this.fieldKeys.get(field);
    if (!k) {
      if (!FIELD_PATTERN.test(field)) throw new RangeError('nom de champ invalide');
      k = createHmac('sha256', this.key).update(`biovigil:bidx:v1:${field}`).digest();
      this.fieldKeys.set(field, k);
    }
    return k;
  }

  /** HMAC-SHA-256 hexadécimal de la valeur normalisée, propre au champ. */
  compute(value: string, field: string): string {
    return createHmac('sha256', this.fieldKey(field))
      .update(normalizeForBlindIndex(value), 'utf8')
      .digest('hex');
  }
}

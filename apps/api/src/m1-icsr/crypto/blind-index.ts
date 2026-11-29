/**
 * Index aveugles de M1 (HMAC-SHA-256 par `PiiCrypto.blindIndex`, poivre propre au champ) : la
 * valeur est normalisée ici selon sa nature avant l'appel, pour que « J.-P. » et « jp » ou
 * « 1980-05-03 » et « 1980-5-3 » donnent le même index. Utilisés **uniquement** pour la détection
 * des doublons (lot M1-18) ; ils ne sont jamais renvoyés par l'API.
 *
 * @packageDocumentation
 */
import { BiovigilError, type PiiCrypto } from '@biovigil/contracts';
import { BLIND_INDEX_FIELDS } from './pii-fields.js';

const stripAccents = (v: string): string => v.normalize('NFKD').replace(/\p{M}/gu, '');

/** Initiales : lettres seulement, sans accents, en majuscules (« j.-p. » → « JP »). */
export function normalizeInitials(value: string): string {
  return stripAccents(value)
    .replace(/[^\p{L}]/gu, '')
    .toUpperCase();
}

/** Nom : sans accents, minuscules, espaces et tirets réduits à une espace. */
export function normalizeName(value: string): string {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[\s\-'’.]+/g, ' ')
    .trim();
}

/**
 * Date (complète ou partielle) au format ISO `AAAA[-MM[-JJ]]` avec zéros (« 1980-5-3 » →
 * « 1980-05-03 »). Lève `VALIDATION` (sans la valeur, qui est une PII) si le format est invalide.
 */
export function normalizeIsoDate(value: string): string {
  const m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(value.trim());
  if (!m) throw new BiovigilError('VALIDATION', 'm1.errors.pii.bad_date_format');
  const [, y, mo, d] = m;
  const month = mo === undefined ? undefined : Number(mo);
  const day = d === undefined ? undefined : Number(d);
  if (month !== undefined && (month < 1 || month > 12)) {
    throw new BiovigilError('VALIDATION', 'm1.errors.pii.bad_date_format');
  }
  if (day !== undefined && (day < 1 || day > 31)) {
    throw new BiovigilError('VALIDATION', 'm1.errors.pii.bad_date_format');
  }
  return [y, month?.toString().padStart(2, '0'), day?.toString().padStart(2, '0')]
    .filter((p) => p !== undefined)
    .join('-');
}

/** Calcul des index aveugles de M1. */
export class IcsrBlindIndexer {
  constructor(private readonly pii: PiiCrypto) {}

  /** Index des initiales du patient (`null` si vide après normalisation). */
  patientInitials(value: string | null | undefined): string | null {
    const n = value ? normalizeInitials(value) : '';
    return n ? this.pii.blindIndex(n, BLIND_INDEX_FIELDS.patientInitials) : null;
  }

  /** Index de la date de naissance du patient. */
  patientBirthDate(value: string | null | undefined): string | null {
    return value
      ? this.pii.blindIndex(normalizeIsoDate(value), BLIND_INDEX_FIELDS.patientBirthDate)
      : null;
  }

  /** Index du nom du déclarant (prénom + nom). */
  reporterName(givenName?: string | null, familyName?: string | null): string | null {
    const n = normalizeName(`${givenName ?? ''} ${familyName ?? ''}`);
    return n ? this.pii.blindIndex(n, BLIND_INDEX_FIELDS.reporterName) : null;
  }
}

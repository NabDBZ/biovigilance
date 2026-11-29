/**
 * Masquage par défaut des PII (REQ-M0-060, REQ-M0-063 : confidentialité par défaut).
 *
 * Le masque ne dépend **pas** de la valeur : ni longueur, ni initiale, ni année. Il ne révèle donc
 * rien, même partiellement. Le démasquage passe par `PiiCrypto.decrypt(…, 'display_unmasked')`,
 * qui exige `core.pii.unmask` et qui est audité (`view_pii`).
 *
 * @packageDocumentation
 */
import { BiovigilError, PII_MASK_KINDS, type PiiMaskKind } from '@biovigil/contracts';

/** Valeurs masquées (longueur fixe, indépendante de la valeur d'origine). */
export const PII_MASKS: Readonly<Record<PiiMaskKind, string>> = Object.freeze({
  name: '•••••',
  initials: '••',
  dob: '••••-••-••',
  contact: '•••@•••',
});

/** Masque une valeur PII selon sa nature. */
export function maskPii(_value: unknown, kind: PiiMaskKind): string {
  if (!(PII_MASK_KINDS as readonly string[]).includes(kind)) {
    throw new BiovigilError('VALIDATION', 'errors.pii.bad_mask_kind');
  }
  return PII_MASKS[kind];
}

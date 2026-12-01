/**
 * Balayage des canaris PII (spec §12, contrôle 7) : sérialise journaux d'audit, événements et
 * erreurs (BigInt compris) pour y chercher les valeurs PII synthétiques marquées.
 *
 * @packageDocumentation
 */

/** Préfixe des valeurs PII synthétiques marquées. */
export const PII_CANARY = 'SYNTHCANARY';

/** JSON tolérant (BigInt → chaîne, Uint8Array → texte). */
export function dump(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => {
    if (typeof v === 'bigint') return v.toString();
    if (v instanceof Uint8Array) return Buffer.from(v).toString('utf8');
    if (v instanceof Error) {
      return { name: v.name, message: v.message, ...(v as unknown as Record<string, unknown>) };
    }
    return v;
  });
}

/** Vrai si une valeur sérialisée contient un canari. */
export function containsCanary(value: unknown, canary = PII_CANARY): boolean {
  return dump(value).includes(canary);
}

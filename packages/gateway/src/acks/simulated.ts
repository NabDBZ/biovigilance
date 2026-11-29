/**
 * Formats **simulés** des accusés asynchrones du CESG (lot M6-13a) : accusé de la passerelle de
 * la FDA (Message ID + Core ID) et *ACK Receipt* de Santé Canada (Core ID + heure officielle,
 * REQ-M6-008), rapport d'échec de validation (REQ-M6-014).
 *
 * ⚠ Les formats réels de ces accusés ne sont **pas** publiés dans les sources lues (FAQ CESG,
 * FDA ESG chap. 5) : ils sont à confirmer à l'essai avec la FDA et Santé Canada (QO-25,
 * démarche P-01). Le simulateur et l'analyseur partagent donc ce format de test, marqué par la
 * première ligne `BIOVIGIL-SIMULATOR/1`, que l'analyseur de production ne doit jamais accepter
 * comme preuve réelle (`simulated: true`).
 *
 * @packageDocumentation
 */

/** Signature de format des accusés simulés. */
export const SIMULATED_ACK_MAGIC = 'BIOVIGIL-SIMULATOR/1';

/** Types d'accusés simulés. */
export type SimulatedAckKind = 'FDA-ACK' | 'HC-ACK-RECEIPT' | 'HC-VALIDATION-REPORT';

/** Accusé simulé analysé. */
export interface SimulatedAck {
  kind: SimulatedAckKind;
  fields: Record<string, string>;
}

/** Construit un accusé simulé (texte, lignes `Champ: valeur`). */
export function buildSimulatedAck(kind: SimulatedAckKind, fields: Record<string, string>): string {
  return [
    `${SIMULATED_ACK_MAGIC} ${kind}`,
    ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`),
    '',
  ].join('\r\n');
}

/** Analyse un accusé simulé ; `undefined` si le texte n'en est pas un. */
export function parseSimulatedAck(text: string): SimulatedAck | undefined {
  const lines = text.split(/\r?\n/);
  const m = new RegExp(
    `^${SIMULATED_ACK_MAGIC.replace('/', '\\/')} (FDA-ACK|HC-ACK-RECEIPT|HC-VALIDATION-REPORT)$`,
  ).exec(lines[0]?.trim() ?? '');
  if (!m) return undefined;
  const fields: Record<string, string> = {};
  for (const line of lines.slice(1)) {
    const i = line.indexOf(':');
    if (i > 0) fields[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { kind: m[1] as SimulatedAckKind, fields };
}

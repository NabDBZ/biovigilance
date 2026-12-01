/**
 * Enveloppes JSON des PII (`{"$enc": …, "kid": …}`, M0 §5.2) : utilisées dans les colonnes JSON
 * (piste d'audit `before`/`after`, instantanés signés). La valeur JSON à un chemin PII est
 * sérialisée, chiffrée avec la clé de données de l'entité, puis remplacée par l'enveloppe.
 *
 * @packageDocumentation
 */
import type { EntityRef, JsonValue } from '@biovigil/contracts';
import type { EnvelopeEncryption } from './envelope.js';
import { mapAtPatterns } from './json-paths.js';
import type { SqlClient } from './sql.js';

/** Enveloppe d'une PII dans un JSON. */
export interface PiiJsonEnvelope {
  /** Texte chiffré (format v1 de {@link EnvelopeEncryption}) en base64. */
  $enc: string;
  /** Identifiant de la clé de données (sans PII). */
  kid: string;
}

/** Vrai si la valeur est une enveloppe de PII. */
export function isPiiEnvelope(value: unknown): value is PiiJsonEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).$enc === 'string' &&
    typeof (value as Record<string, unknown>).kid === 'string' &&
    Object.keys(value).length === 2
  );
}

/** Scellement des PII d'un document JSON. */
export interface PiiJsonSealer {
  /** Remplace chaque valeur située à un chemin PII par son enveloppe chiffrée. */
  seal(
    scope: EntityRef,
    value: JsonValue | null | undefined,
    piiPaths: readonly string[],
    db?: SqlClient,
  ): Promise<JsonValue | null>;
}

/** Scellement par chiffrement en enveloppe (clé de données de l'entité). */
export class EnvelopePiiJsonSealer implements PiiJsonSealer {
  constructor(private readonly encryption: EnvelopeEncryption) {}

  async seal(
    scope: EntityRef,
    value: JsonValue | null | undefined,
    piiPaths: readonly string[],
    db?: SqlClient,
  ): Promise<JsonValue | null> {
    if (piiPaths.length === 0) return value ?? null;
    return mapAtPatterns(value, piiPaths, async (v) => {
      if (isPiiEnvelope(v)) return v as unknown as JsonValue;
      const bytes = await this.encryption.encrypt(scope, JSON.stringify(v), db);
      const env: PiiJsonEnvelope = {
        $enc: Buffer.from(bytes).toString('base64'),
        kid: this.encryption.keyIdOf(bytes),
      };
      return env as unknown as JsonValue;
    });
  }

  /** Ouvre une enveloppe (sans contrôle d'accès ni audit : réservé aux services de plateforme). */
  async open(scope: EntityRef, env: PiiJsonEnvelope, db?: SqlClient): Promise<JsonValue> {
    const text = await this.encryption.decryptText(scope, Buffer.from(env.$enc, 'base64'), db);
    return JSON.parse(text) as JsonValue;
  }
}

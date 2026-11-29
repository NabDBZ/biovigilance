/**
 * Client HTTP de M6 pour M1 (INT-02) : `POST /api/v1/m6/submissions` avec les en-têtes du compte
 * de service de M1 (`Authorization: Bearer <jeton client_credentials>` en production). Les erreurs
 * de M6 sont relevées en `BiovigilError` avec le code et les détails reçus (sans PII).
 *
 * @packageDocumentation
 */
import { BiovigilError, type JsonValue } from '@biovigil/contracts';
import { m6CreateSubmissionResponseSchema } from '@biovigil/contracts/m6';
import type { M6SubmissionClient } from './ports.js';

/** Options du client. */
export interface M6HttpClientOptions {
  /** URL de base de l'API (ex. `http://127.0.0.1:4000`). */
  baseUrl: string;
  /** En-têtes d'authentification du compte de service (fournis à chaque appel). */
  headers: () => Promise<Record<string, string>> | Record<string, string>;
  fetch?: typeof fetch;
}

/** Client HTTP de `POST /api/v1/m6/submissions`. */
export function m6HttpClient(opts: M6HttpClientOptions): M6SubmissionClient {
  const f = opts.fetch ?? fetch;
  return {
    async create(body) {
      const res = await f(`${opts.baseUrl.replace(/\/$/, '')}/api/v1/m6/submissions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(await opts.headers()) },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { code?: string; i18nKey?: string; details?: Record<string, JsonValue> };
      };
      if (!res.ok) {
        throw new BiovigilError(
          (json.error?.code as ConstructorParameters<typeof BiovigilError>[0]) ?? 'INTERNAL',
          json.error?.i18nKey ?? 'm1.errors.m6_submission_failed',
          { status: res.status, ...(json.error?.details ?? {}) },
        );
      }
      return { status: res.status, body: m6CreateSubmissionResponseSchema.parse(json) };
    },
  };
}

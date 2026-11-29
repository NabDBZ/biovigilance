/**
 * Observabilité (lot M0-21 ; REQ-M0-060) : journaux structurés **sans PII**, corrélation,
 * traces et métriques OpenTelemetry.
 *
 * - {@link createLogger} : pino, chemins sensibles masqués (`redact`) et **filtrage par valeur**
 *   ({@link scrubPii} : courriels, numéros d'assurance maladie ou sociale, dates de naissance,
 *   jetons, valeurs « canari ») ; identifiant de corrélation ajouté depuis le contexte
 *   ({@link withCorrelation}).
 * - {@link withSpan}, {@link countRequest} : API OpenTelemetry (sans effet tant qu'aucun SDK n'est
 *   enregistré ; l'exportateur OTLP est configuré par l'exploitation, en région canadienne).
 *
 * @packageDocumentation
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { metrics, SpanStatusCode, trace, type Attributes } from '@opentelemetry/api';
import pino, { type DestinationStream, type Logger } from 'pino';

/** Clés dont la valeur n'est jamais journalisée (toute profondeur). */
export const SENSITIVE_KEYS = [
  'email',
  'workEmail',
  'displayName',
  'fullName',
  'name',
  'firstName',
  'lastName',
  'initials',
  'birthDate',
  'dateOfBirth',
  'patient',
  'reporter',
  'narrative',
  'body',
  'text',
  'address',
  'phone',
  'password',
  'token',
  'idToken',
  'accessToken',
  'authorization',
  'cookie',
  'secret',
  'originalFilename',
] as const;

const REDACTED = '[MASQUÉ]';
const KEYS = new Set<string>(SENSITIVE_KEYS.map((k) => k.toLowerCase()));

/** Motifs de valeurs sensibles masquées dans toute chaîne journalisée. */
export const PII_VALUE_PATTERNS: readonly RegExp[] = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, // courriel
  /\b[A-Z]{4}\s?\d{4}\s?\d{4}\b/g, // assurance maladie (RAMQ)
  /\b\d{3}[ -]\d{3}[ -]\d{3}\b/g, // assurance sociale
  /\b(?:19|20)\d{2}-\d{2}-\d{2}\b/g, // dates seules (naissance possible)
  /\bCANARI-PII-[\w-]+\b/g, // valeurs canari des tests
  /\bBearer\s+[\w.~+/-]+=*/gi, // jeton
];

/** Masque les valeurs sensibles d'une chaîne. */
export function scrubString(s: string): string {
  let out = s;
  for (const re of PII_VALUE_PATTERNS) out = out.replace(re, REDACTED);
  return out;
}

/** Copie d'une valeur sans PII (clés sensibles et motifs masqués). */
export function scrubPii(value: unknown, depth = 0): unknown {
  if (depth > 8) return REDACTED;
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.map((v) => scrubPii(v, depth + 1));
  if (value instanceof Error) {
    return {
      type: value.name,
      message: scrubString(value.message),
      ...((value as { code?: unknown }).code ? { code: (value as { code?: unknown }).code } : {}),
    };
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = KEYS.has(k.toLowerCase()) ? REDACTED : scrubPii(v, depth + 1);
    }
    return out;
  }
  return value;
}

const correlation = new AsyncLocalStorage<{ correlationId: string }>();

/** Exécute `fn` avec un identifiant de corrélation (ajouté à chaque ligne de journal). */
export function withCorrelation<T>(correlationId: string, fn: () => T): T {
  return correlation.run({ correlationId }, fn);
}

/** Identifiant de corrélation courant. */
export function currentCorrelationId(): string | undefined {
  return correlation.getStore()?.correlationId;
}

/** Options du journal. */
export interface LoggerOptions {
  service: string;
  level?: pino.LevelWithSilent;
  destination?: DestinationStream;
}

/** Journal structuré sans PII. */
export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      name: options.service,
      level: options.level ?? 'info',
      base: { service: options.service },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: SENSITIVE_KEYS.flatMap((k) => [k, `*.${k}`, `*.*.${k}`]),
        censor: REDACTED,
      },
      mixin: () => {
        const id = currentCorrelationId();
        return id ? { correlationId: id } : {};
      },
      formatters: {
        log: (obj) => scrubPii(obj) as Record<string, unknown>,
      },
      hooks: {
        logMethod(args, method) {
          const scrubbed = args.map((a) => (typeof a === 'string' ? scrubString(a) : a));
          return method.apply(this, scrubbed as Parameters<typeof method>);
        },
      },
    },
    options.destination,
  );
}

const tracer = trace.getTracer('biovigil');
const meter = metrics.getMeter('biovigil');
const requests = meter.createCounter('biovigil.requests', { description: 'Requêtes traitées' });
const errors = meter.createCounter('biovigil.errors', { description: 'Erreurs, par code' });

/** Exécute `fn` dans une trace (attributs sans PII). */
export async function withSpan<T>(
  name: string,
  fn: () => Promise<T>,
  attributes: Attributes = {},
): Promise<T> {
  return tracer.startActiveSpan(
    name,
    { attributes: scrubPii(attributes) as Attributes },
    async (span) => {
      try {
        const out = await fn();
        span.setStatus({ code: SpanStatusCode.OK });
        return out;
      } catch (e) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: e instanceof Error ? scrubString(e.name) : 'error',
        });
        throw e;
      } finally {
        span.end();
      }
    },
  );
}

/** Compte une requête (route gabarit, statut) et, le cas échéant, son code d'erreur. */
export function countRequest(route: string, status: number, errorCode?: string): void {
  requests.add(1, { route, status });
  if (errorCode) errors.add(1, { code: errorCode });
}

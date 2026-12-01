/**
 * Journal structuré sans PII (`CLAUDE.md` §2 ; REQ-M0-060 : PII exclues des journaux).
 *
 * Chaque entrée est une ligne JSON. Avant l'écriture, {@link redactForLog} caviarde :
 * - les champs dont le **nom** désigne une PII (liste des champs interdits des événements,
 *   comparaison sans casse ni `_`/`-`) ou un secret (`password`, `token`, `authorization`…) ;
 * - les octets (`Uint8Array`, `Buffer` : textes chiffrés) et les enveloppes `{$enc, kid}` ;
 * - dans les textes : adresses de courriel, numéros de téléphone nord-américains et numéros à
 *   9 chiffres de type NAS ;
 * - le **message** des erreurs autres que `BiovigilError` (il peut citer une valeur, par exemple
 *   une erreur de pilote de base de données) : seuls le nom, le code et la pile sont gardés.
 *
 * L'observabilité (M0-21, pino) réutilise {@link redactForLog} comme formateur.
 *
 * @packageDocumentation
 */
import { isBiovigilError, isForbiddenPayloadField } from '@biovigil/contracts';
import { isPiiEnvelope } from './pii-json.js';

/** Valeur qui remplace un champ caviardé. */
export const REDACTED = '[REDACTED]';

/** Noms de champs secrets ou sensibles, en plus des champs PII interdits des événements. */
export const SENSITIVE_LOG_KEYS = [
  'password',
  'passwd',
  'secret',
  'client_secret',
  'token',
  'access_token',
  'id_token',
  'refresh_token',
  'authorization',
  'cookie',
  'set_cookie',
  'api_key',
  'private_key',
  'user_agent',
  'narrative',
  'free_text',
  'subject_hash',
  'wrapped_key',
  'plaintext',
] as const;

const normalizeKey = (key: string) => key.toLowerCase().replace(/[_-]/g, '');
const SENSITIVE = new Set<string>(SENSITIVE_LOG_KEYS.map(normalizeKey));

const TEXT_PATTERNS: readonly RegExp[] = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /(?<![\w-])(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?![\w-])/g,
  /(?<![\w-])\d{3}[ -]\d{3}[ -]\d{3}(?![\w-])/g,
];

/** Options du caviardage. */
export interface RedactOptions {
  /** Noms de champs supplémentaires à caviarder (ex. chemins PII propres à un module). */
  extraKeys?: readonly string[];
  /** Profondeur maximale explorée (défaut : 12). */
  maxDepth?: number;
}

/** Vrai si un nom de champ doit être caviardé dans un journal. */
export function isSensitiveLogKey(key: string, extra?: ReadonlySet<string>): boolean {
  const k = normalizeKey(key);
  return isForbiddenPayloadField(key) || SENSITIVE.has(k) || (extra?.has(k) ?? false);
}

/** Caviarde les motifs PII reconnaissables dans un texte libre. */
export function scrubText(text: string): string {
  return TEXT_PATTERNS.reduce((t, re) => t.replace(re, REDACTED), text);
}

function stackFrames(stack: string | undefined): string[] | undefined {
  if (!stack) return undefined;
  const frames = stack.split('\n').filter((l) => /^\s+at /.test(l));
  return frames.length > 0 ? frames.map((l) => scrubText(l.trim())).slice(0, 20) : undefined;
}

/** Copie caviardée d'une valeur, prête à être journalisée. */
export function redactForLog(value: unknown, options: RedactOptions = {}): unknown {
  const extra = new Set((options.extraKeys ?? []).map(normalizeKey));
  const maxDepth = options.maxDepth ?? 12;
  const seen = new WeakSet<object>();

  const visit = (v: unknown, depth: number): unknown => {
    if (v === null || v === undefined) return v;
    if (typeof v === 'string') return scrubText(v);
    if (typeof v === 'number' || typeof v === 'boolean') return v;
    if (typeof v === 'bigint') return v.toString();
    if (typeof v === 'function' || typeof v === 'symbol') return undefined;
    if (v instanceof Uint8Array) return '[BINARY]';
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
    if (depth >= maxDepth) return '[DEPTH]';
    if (typeof v !== 'object') return undefined;
    if (seen.has(v)) return '[CIRCULAR]';
    seen.add(v);
    if (v instanceof Error) {
      const out: Record<string, unknown> = { name: v.name };
      if (isBiovigilError(v)) {
        out.code = v.code;
        out.i18nKey = v.i18nKey;
        if (v.details) out.details = visit(v.details, depth + 1);
      } else {
        const code = (v as { code?: unknown }).code;
        if (typeof code === 'string' || typeof code === 'number') out.code = code;
      }
      const frames = stackFrames(v.stack);
      if (frames) out.stack = frames;
      return out;
    }
    if (isPiiEnvelope(v)) return REDACTED;
    if (Array.isArray(v)) return v.map((x) => visit(x, depth + 1));
    if (v instanceof Map) return visit(Object.fromEntries(v), depth);
    if (v instanceof Set) return visit([...v], depth);
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      out[k] = isSensitiveLogKey(k, extra) ? REDACTED : visit(x, depth + 1);
    }
    return out;
  };

  return visit(value, 0);
}

/** Niveaux du journal. */
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
/** Niveau du journal. */
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Journal structuré. */
export interface StructuredLogger {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
  /** Journal enfant qui ajoute des champs fixes (ex. `correlationId`, `module`). */
  child(bindings: Record<string, unknown>): StructuredLogger;
}

/** Options du journal structuré. */
export interface StructuredLoggerOptions extends RedactOptions {
  /** Destination d'une ligne JSON (défaut : sortie standard). */
  sink?: (line: string) => void;
  /** Niveau minimal (défaut : `info`). */
  level?: LogLevel;
  /** Horloge (tests). */
  now?: () => Date;
  bindings?: Record<string, unknown>;
}

/** Crée un journal structuré qui caviarde les PII avant toute écriture. */
export function createStructuredLogger(options: StructuredLoggerOptions = {}): StructuredLogger {
  const sink = options.sink ?? ((line: string) => void process.stdout.write(`${line}\n`));
  const min = LOG_LEVELS.indexOf(options.level ?? 'info');
  const now = options.now ?? (() => new Date());
  const bindings = options.bindings ?? {};

  const write = (level: LogLevel, msg: string, fields?: Record<string, unknown>) => {
    if (LOG_LEVELS.indexOf(level) < min) return;
    const body = redactForLog({ ...bindings, ...(fields ?? {}) }, options) as Record<
      string,
      unknown
    >;
    sink(JSON.stringify({ time: now().toISOString(), level, msg: scrubText(msg), ...body }));
  };

  return {
    debug: (m, f) => write('debug', m, f),
    info: (m, f) => write('info', m, f),
    warn: (m, f) => write('warn', m, f),
    error: (m, f) => write('error', m, f),
    child: (b) => createStructuredLogger({ ...options, bindings: { ...bindings, ...b } }),
  };
}

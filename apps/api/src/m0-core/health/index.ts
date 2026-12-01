/**
 * Santé de l'API (lot M0-21) : sondes de vivacité et de disponibilité (`/m0/health/live|ready`,
 * accès `internal`). La disponibilité vérifie la base (`SELECT 1`) et, si fournie, une sonde
 * supplémentaire (Redis, stockage) ; aucune information interne n'est exposée (états seulement).
 *
 * @packageDocumentation
 */
import type { LoggerService } from '@nestjs/common';
import { createLogger } from '@biovigil/config/telemetry';
import type { Logger } from 'pino';

/** État d'un contrôle. */
export type CheckState = 'ok' | 'degraded' | 'down';

/** Sonde de disponibilité. */
export type ReadinessProbe = () => Promise<CheckState>;

/** Sonde de la base PostgreSQL. */
export function databaseProbe(db: {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}): ReadinessProbe {
  return async () => {
    try {
      await db.$queryRaw`SELECT 1`;
      return 'ok';
    } catch {
      return 'down';
    }
  };
}

/** Exécute les sondes (délai borné) et agrège l'état. */
export async function readiness(
  probes: Readonly<Record<string, ReadinessProbe>>,
  timeoutMs = 2000,
): Promise<{ status: CheckState; checks: Record<string, CheckState> }> {
  const checks: Record<string, CheckState> = { api: 'ok' };
  await Promise.all(
    Object.entries(probes).map(async ([name, probe]) => {
      checks[name] = await Promise.race<CheckState>([
        probe().catch(() => 'down' as const),
        new Promise<CheckState>((r) => setTimeout(() => r('down'), timeoutMs).unref()),
      ]);
    }),
  );
  const values = Object.values(checks);
  const status: CheckState = values.includes('down')
    ? 'down'
    : values.includes('degraded')
      ? 'degraded'
      : 'ok';
  return { status, checks };
}

/** Journal Nest sur pino, sans PII (`@biovigil/config/telemetry`). */
export class PinoNestLogger implements LoggerService {
  constructor(
    private readonly logger: Logger,
    private readonly levels: readonly string[],
  ) {}

  private write(
    level: 'info' | 'warn' | 'error' | 'debug' | 'trace',
    message: unknown,
    context?: unknown,
  ): void {
    const nest = level === 'info' ? 'log' : level === 'trace' ? 'verbose' : level;
    if (!this.levels.includes(nest)) return;
    const ctx = typeof context === 'string' ? { context } : {};
    if (message instanceof Error) this.logger[level]({ ...ctx, err: message }, message.message);
    else if (typeof message === 'string') this.logger[level](ctx, message);
    else this.logger[level]({ ...ctx, detail: message }, 'message');
  }

  log(message: unknown, context?: unknown): void {
    this.write('info', message, context);
  }
  error(message: unknown, _trace?: unknown, context?: unknown): void {
    this.write('error', message, context);
  }
  warn(message: unknown, context?: unknown): void {
    this.write('warn', message, context);
  }
  debug(message: unknown, context?: unknown): void {
    this.write('debug', message, context);
  }
  verbose(message: unknown, context?: unknown): void {
    this.write('trace', message, context);
  }
}

/** Journal de l'API (pino sans PII) aux niveaux donnés. */
export function apiLogger(levels: readonly string[]): PinoNestLogger {
  return new PinoNestLogger(createLogger({ service: 'biovigil-api', level: 'trace' }), levels);
}

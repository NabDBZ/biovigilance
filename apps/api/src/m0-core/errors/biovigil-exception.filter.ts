/**
 * Filtre d'erreurs global (`CLAUDE.md` §2 ; REQ-M0-060) : toute erreur devient le corps normalisé
 * des contrats (`errorResponseSchema` : `code`, `i18nKey`, `details?`, `correlationId`) **sans
 * PII** : le message d'une erreur n'est jamais renvoyé ni journalisé ; une erreur de validation
 * Zod ne renvoie que des chemins et des codes, jamais la valeur reçue.
 *
 * @packageDocumentation
 */
import { randomUUID } from 'node:crypto';
import {
  Catch,
  HttpException,
  Inject,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import {
  BiovigilError,
  ERROR_HTTP_STATUS,
  isBiovigilError,
  type BiovigilErrorCode,
  type ErrorResponse,
  type JsonValue,
} from '@biovigil/contracts';
import { readRequestContext } from '@biovigil/identity/guard';

/** Code normalisé associé à un statut HTTP d'une erreur du cadriciel. */
export function codeForStatus(status: number): BiovigilErrorCode {
  switch (status) {
    case 400:
    case 413:
    case 415:
    case 422:
      return 'VALIDATION';
    case 401:
      return 'REAUTH_REQUIRED';
    case 403:
      return 'FORBIDDEN';
    case 404:
    case 405:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 423:
      return 'LOCKED';
    default:
      return 'INVALID_STATE';
  }
}

interface ZodLikeIssue {
  path: (string | number)[];
  code: string;
}

function isZodError(e: unknown): e is { issues: ZodLikeIssue[] } {
  return (
    e instanceof Error && e.name === 'ZodError' && Array.isArray((e as { issues?: unknown }).issues)
  );
}

/** Réponse normalisée et statut HTTP d'une erreur quelconque (aucune PII). */
export function normalizeError(
  error: unknown,
  correlationId: string,
): { status: number; body: ErrorResponse } {
  if (isBiovigilError(error)) {
    const status = ERROR_HTTP_STATUS[error.code];
    // Les détails d'une BiovigilError ne portent que des identifiants, codes et chemins (contrat).
    return { status, body: error.toResponse(correlationId) };
  }
  if (isZodError(error)) {
    const details: Record<string, JsonValue> = {
      issues: error.issues.slice(0, 50).map((i) => ({
        path: i.path.map(String).join('.'),
        code: i.code,
      })),
    };
    return {
      status: 400,
      body: new BiovigilError('VALIDATION', 'errors.validation', details).toResponse(correlationId),
    };
  }
  let status = 500;
  if (error instanceof HttpException) status = error.getStatus();
  else if (typeof (error as { statusCode?: unknown })?.statusCode === 'number') {
    status = (error as { statusCode: number }).statusCode;
  }
  if (status < 400 || status > 599) status = 500;
  const code = codeForStatus(status);
  const i18nKey = status >= 500 ? 'errors.internal' : `errors.http.${status}`;
  return {
    status,
    body: { error: { code, i18nKey, correlationId } },
  };
}

/** Filtre d'erreurs global de l'API. */
@Catch()
export class BiovigilExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('BiovigilExceptionFilter');

  constructor(@Inject(HttpAdapterHost) private readonly adapterHost: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request: unknown = http.getRequest();
    const correlationId = readRequestContext(request)?.correlationId ?? randomUUID();
    const { status, body } = normalizeError(error, correlationId);
    if (status >= 500) {
      // Jamais le message ni la pile (ils pourraient contenir une PII) : type et corrélation.
      const kind = error instanceof Error ? error.name : typeof error;
      this.logger.error(`erreur interne ${kind} (correlationId=${correlationId})`);
    }
    const response: unknown = http.getResponse();
    const adapter = this.adapterHost.httpAdapter;
    adapter.setHeader(response, 'x-correlation-id', correlationId);
    adapter.reply(response, body, status);
  }
}

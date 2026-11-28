/**
 * Filtre d'erreurs du module des fichiers : `BiovigilError` → statut HTTP du code et corps
 * normalisé (sans PII). Le filtre global de `apps/api` (lot M0-09) le remplacera.
 *
 * @packageDocumentation
 */
import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { isBiovigilError } from '@biovigil/contracts';

interface HttpResponse {
  status(code: number): { json(body: unknown): void };
}

/** Traduit les `BiovigilError` en réponses REST normalisées. */
@Catch()
export class BiovigilErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<HttpResponse>();
    const req = http.getRequest<{ headers?: Record<string, string | string[] | undefined> }>();
    const header = req.headers?.['x-correlation-id'];
    const correlationId = (Array.isArray(header) ? header[0] : header) ?? 'unknown';
    if (isBiovigilError(exception)) {
      res.status(exception.httpStatus).json(exception.toResponse(correlationId));
      return;
    }
    if (exception instanceof HttpException) {
      res.status(exception.getStatus()).json({
        error: { code: exception.getStatus() === 413 ? 'VALIDATION' : 'HTTP', correlationId },
      });
      return;
    }
    // Jamais le message d'une erreur inattendue (il pourrait contenir une PII).
    res.status(500).json({ error: { code: 'INTERNAL', correlationId } });
  }
}

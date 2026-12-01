/**
 * Réception d'un fichier `multipart/form-data` (champ `file`, un seul fichier, ≤
 * `MAX_UPLOAD_BYTES`) sous **Express** comme sous **Fastify** :
 *
 * - Fastify (`apps/api`) : `@fastify/multipart` doit être enregistré sur l'instance ; le fichier
 *   est lu par `request.file()` puis mis en mémoire ;
 * - Express : délégation à `FileInterceptor` de `@nestjs/platform-express` (Multer), chargé à la
 *   demande (dépendance facultative).
 *
 * Un fichier trop volumineux donne `413` (code `VALIDATION`, filtre d'erreurs), comme Multer.
 *
 * @packageDocumentation
 */
import {
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { m0Api } from '@biovigil/contracts';
import type { Observable } from 'rxjs';

/** Fichier reçu (en mémoire). */
export interface UploadedBuffer {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

/** Propriété (symbole global) qui porte le fichier lu sous Fastify. */
export const UPLOADED_FILE_PROPERTY: unique symbol = Symbol.for('biovigil.uploadedFile');

/** Partie fichier de `@fastify/multipart` (sous-ensemble utilisé). */
interface FastifyFilePart {
  filename: string;
  mimetype: string;
  toBuffer(): Promise<Buffer>;
  file: { truncated?: boolean };
}

/** Requête Fastify décorée par `@fastify/multipart` (sous-ensemble utilisé). */
interface FastifyMultipartRequest {
  isMultipart(): boolean;
  file(options?: {
    limits?: { fileSize?: number; files?: number };
  }): Promise<FastifyFilePart | undefined>;
  [UPLOADED_FILE_PROPERTY]?: UploadedBuffer;
}

function isFastifyMultipart(req: unknown): req is FastifyMultipartRequest {
  return (
    typeof req === 'object' &&
    req !== null &&
    typeof (req as { isMultipart?: unknown }).isMultipart === 'function'
  );
}

function isTooLarge(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'FST_REQ_FILE_TOO_LARGE' || code === 'FST_FILES_LIMIT';
}

/** Fichier reçu par la requête (Fastify ou Multer), ou `undefined`. */
export function uploadedFileOf(req: unknown): UploadedBuffer | undefined {
  if (typeof req !== 'object' || req === null) return undefined;
  const own = (req as { [UPLOADED_FILE_PROPERTY]?: UploadedBuffer })[UPLOADED_FILE_PROPERTY];
  if (own) return own;
  const multer = (req as { file?: unknown }).file;
  return typeof multer === 'object' && multer !== null ? (multer as UploadedBuffer) : undefined;
}

/** Intercepteur de téléversement commun à Express et à Fastify. */
@Injectable()
export class MultipartFileInterceptor implements NestInterceptor {
  private express: NestInterceptor | undefined;

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req: unknown = context.switchToHttp().getRequest();
    if (isFastifyMultipart(req)) {
      if (req.isMultipart()) {
        try {
          const part = await req.file({ limits: { fileSize: m0Api.MAX_UPLOAD_BYTES, files: 1 } });
          if (part) {
            const buffer = await part.toBuffer();
            if (part.file.truncated) throw new PayloadTooLargeException();
            req[UPLOADED_FILE_PROPERTY] = {
              buffer,
              mimetype: part.mimetype,
              originalname: part.filename,
              size: buffer.byteLength,
            };
          }
        } catch (error) {
          if (isTooLarge(error)) throw new PayloadTooLargeException();
          throw error;
        }
      }
      return next.handle();
    }
    if (!this.express) {
      const { FileInterceptor } = await import('@nestjs/platform-express');
      const Multer = FileInterceptor('file', {
        limits: { fileSize: m0Api.MAX_UPLOAD_BYTES, files: 1 },
      });
      this.express = new Multer();
    }
    return this.express.intercept(context, next) as Promise<Observable<unknown>>;
  }
}

/**
 * Endpoints `/files` de M0 (M0 §7.2 ; catalogue `m0Api` : `uploadFile`, `getFileDownloadUrl`).
 *
 * - `POST /files` (multipart, champ `file`, ≤ `MAX_UPLOAD_BYTES`) : session exigée ;
 *   réponse 201 `{fileId, sha256}`.
 * - `GET /files/{id}/download-url` : permission `core.document.read` (le contrôle ABAC sur le
 *   document parent viendra avec le dépôt documentaire, lot M0-23) ; réponse
 *   `{url, expiresAt}` ; audit `export`.
 * - `GET /files/local/{bucket}` (pilote local seulement) : sert une URL signée locale après
 *   vérification de la signature, de l'expiration et de l'empreinte SHA-256.
 *
 * Le chemin est relatif : `apps/api` monte ce module sous `/api/v1/m0`.
 *
 * Le contrôleur fonctionne sous Express (Multer, `@nestjs/platform-express`) comme sous Fastify
 * (`@fastify/multipart`, enregistré par `apps/api`) : voir {@link MultipartFileInterceptor}.
 *
 * @packageDocumentation
 */
import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import {
  BiovigilError,
  m0Api,
  type RequestContext,
  type StoredFile,
  type UUID,
} from '@biovigil/contracts';
import { sha256Hex } from '../bytes.js';
import { LocalFsObjectBackend } from '../local-backend.js';
import type { PrismaObjectStore, SignedDownload } from '../object-store.js';
import { BiovigilErrorFilter } from './error.filter.js';
import { MultipartFileInterceptor, uploadedFileOf, type UploadedBuffer } from './multipart.js';
import {
  FILES_CONTEXT_RESOLVER,
  FILES_OBJECT_STORE,
  type RequestContextResolver,
} from './tokens.js';

/** Réponse HTTP minimale, commune à Express (`Response`) et à Fastify (`FastifyReply`). */
interface RawResponse {
  status(code: number): RawResponse;
  header(name: string, value: string): unknown;
  send(body: Buffer): unknown;
}

/** Permission de lecture d'un fichier par URL signée (catalogue `m0Api`). */
export const FILE_DOWNLOAD_PERMISSION = 'core.document.read';

/** Contrôleur `/files`. */
@Controller('files')
@UseFilters(BiovigilErrorFilter)
export class FilesController {
  constructor(
    @Inject(FILES_OBJECT_STORE) private readonly store: PrismaObjectStore,
    @Inject(FILES_CONTEXT_RESOLVER) private readonly resolveContext: RequestContextResolver,
  ) {}

  @Post()
  @HttpCode(201)
  @UseInterceptors(MultipartFileInterceptor)
  async upload(@Req() req: unknown): Promise<StoredFile> {
    const ctx = await this.resolveContext(req);
    const file: UploadedBuffer | undefined = uploadedFileOf(req);
    if (!file) throw new BiovigilError('VALIDATION', 'errors.storage.file_missing');
    return this.store.put(ctx, {
      bytes: new Uint8Array(file.buffer.buffer, file.buffer.byteOffset, file.buffer.byteLength),
      mime: file.mimetype || 'application/octet-stream',
      filename: file.originalname || 'fichier',
    });
  }

  @Get('local/:bucket')
  async localDownload(@Req() req: { url: string }, @Res() res: RawResponse): Promise<void> {
    const backend = this.store.objectBackend;
    if (!(backend instanceof LocalFsObjectBackend)) {
      throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found');
    }
    const ref = backend.verifySignedUrl(new URL(req.url, 'http://local').toString());
    const row = await this.store.findByRef(ref);
    if (!row) throw new BiovigilError('NOT_FOUND', 'errors.storage.not_found');
    const bytes = await backend.getObject(ref);
    if (sha256Hex(bytes) !== row.sha256) {
      throw new BiovigilError('HASH_MISMATCH', 'errors.storage.hash_mismatch', { fileId: row.id });
    }
    res.header('Content-Type', row.mime);
    res.header('Content-Disposition', `attachment; filename="${row.id}"`);
    res.header('X-Content-SHA256', row.sha256);
    res.status(200).send(Buffer.from(bytes));
  }

  @Get(':id/download-url')
  async downloadUrl(@Req() req: unknown, @Param('id') id: string): Promise<SignedDownload> {
    const ctx: RequestContext = await this.resolveContext(req);
    const params = m0Api.idParamsSchema.safeParse({ id });
    if (!params.success) throw new BiovigilError('VALIDATION', 'errors.validation.id');
    if (!ctx.actor.permissions.has(FILE_DOWNLOAD_PERMISSION)) {
      throw new BiovigilError('FORBIDDEN', 'errors.authz.forbidden', {
        permission: FILE_DOWNLOAD_PERMISSION,
      });
    }
    return this.store.signedDownload(ctx, params.data.id as UUID);
  }
}

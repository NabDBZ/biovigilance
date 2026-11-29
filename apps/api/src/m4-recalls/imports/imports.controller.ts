/**
 * `/api/v1/m4/imports` (M4 §7, §11.3 ; lots M4-04, M4-28). Dépôt JSON ou multipart (fichier CSV ou
 * JSONL + manifeste : écran E16, relève SFTP du travailleur).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  PayloadTooLargeException,
  Post,
  Req,
} from '@nestjs/common';
import type { UUID } from '@biovigil/contracts';
import { m4IdParamsSchema } from '@biovigil/contracts/m4';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { m4Fail } from '../common/platform.js';
import { M4_TOKENS } from '../common/tokens.js';
import type { M4Services } from '../services.js';

const idOf = (params: unknown) => m4IdParamsSchema.parse(params).id as UUID;

/** Taille maximale d'un fichier d'import (200 Mo, comme `/m0/files`). */
const MAX_IMPORT_BYTES = 200 * 1024 * 1024;

/** Partie de fichier de `@fastify/multipart` (sous-ensemble utilisé). */
interface FilePart {
  type: 'file' | 'field';
  fieldname: string;
  filename?: string;
  toBuffer?: () => Promise<Buffer>;
  file?: { truncated?: boolean };
}

/**
 * Fichiers d'une requête multipart (Fastify, `@fastify/multipart`) : champs `file` (CSV ou
 * JSONL) et `manifest` (`<nom>.manifest.json`). `undefined` si la requête n'est pas multipart.
 */
async function multipartFiles(
  req: unknown,
): Promise<Map<string, { filename: string; bytes: Uint8Array }> | undefined> {
  const r = req as {
    isMultipart?: () => boolean;
    parts?: (o: unknown) => AsyncIterable<FilePart>;
  };
  if (typeof r.isMultipart !== 'function' || !r.isMultipart() || !r.parts) return undefined;
  const out = new Map<string, { filename: string; bytes: Uint8Array }>();
  for await (const part of r.parts({ limits: { fileSize: MAX_IMPORT_BYTES, files: 2 } })) {
    if (part.type !== 'file' || !part.toBuffer) continue;
    const bytes = await part.toBuffer();
    if (part.file?.truncated) throw new PayloadTooLargeException();
    out.set(part.fieldname, { filename: part.filename ?? part.fieldname, bytes });
  }
  return out;
}

/** Imports de M4. */
@Controller('api/v1/m4/imports')
export class ImportsController {
  constructor(@Inject(M4_TOKENS.services) private readonly s: M4Services) {}

  @Post()
  @HttpCode(202)
  @RequirePermission('m4.import.upload')
  async create(@Body() body: unknown, @Req() req: unknown) {
    const files = await multipartFiles(req);
    if (files) {
      const file = files.get('file');
      const manifest = files.get('manifest');
      if (!file || !manifest) m4Fail('M4_MISSING_FIELD', { field: file ? 'manifest' : 'file' });
      let parsed: unknown;
      try {
        parsed = JSON.parse(new TextDecoder().decode(manifest.bytes));
      } catch {
        m4Fail('M4_MISSING_FIELD', { field: 'manifest' });
      }
      return this.s.imports.createFromFile(
        toServiceContext(req),
        { name: file.filename, bytes: file.bytes, manifest: parsed },
        'manual_upload',
      );
    }
    return this.s.imports.create(toServiceContext(req), body);
  }

  @Get()
  @RequirePermission('m4.import.read')
  async list(@Req() req: unknown) {
    return { items: await this.s.imports.list(toServiceContext(req)) };
  }

  @Get(':id')
  @RequirePermission('m4.import.read')
  get(@Param() p: unknown, @Req() req: unknown) {
    return this.s.imports.get(toServiceContext(req), idOf(p));
  }

  @Get(':id/errors')
  @RequirePermission('m4.import.read')
  errors(@Param() p: unknown, @Req() req: unknown) {
    return this.s.imports.errors(toServiceContext(req), idOf(p));
  }

  @Post(':id/accept')
  @HttpCode(200)
  @RequirePermission('m4.import.accept')
  accept(@Param() p: unknown, @Body() body: unknown, @Req() req: unknown) {
    return this.s.imports.accept(toServiceContext(req), idOf(p), body ?? {});
  }
}

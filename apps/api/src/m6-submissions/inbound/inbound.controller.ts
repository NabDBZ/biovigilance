/**
 * `POST /api/v1/m6/inbound/as2` (§7 : « public (AS2 signé) ») : corps binaire S/MIME ou MDN,
 * réponse synchrone = MDN signé. Les types de contenu AS2 sont déclarés auprès de Fastify en
 * corps brut ({@link registerAs2ContentTypes}, appelé à l'initialisation du module).
 *
 * @packageDocumentation
 */
import { Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { Public } from '@biovigil/identity/guard';
import { M6_TOKENS } from '../common/tokens.js';
import type { InboundAs2Service } from './inbound.service.js';

/** Types de contenu AS2 lus en corps brut. */
export const AS2_CONTENT_TYPES = [
  'application/pkcs7-mime',
  'application/x-pkcs7-mime',
  'multipart/signed',
  'multipart/report',
] as const;

/** Instance Fastify minimale (déclaration des analyseurs de corps). */
export interface ContentTypeParserHost {
  hasContentTypeParser(type: string): boolean;
  addContentTypeParser(
    type: string,
    opts: { parseAs: 'buffer'; bodyLimit?: number },
    parser: (req: unknown, body: Buffer, done: (err: Error | null, body?: Buffer) => void) => void,
  ): void;
}

/** Déclare les types AS2 en corps brut (idempotent). */
export function registerAs2ContentTypes(
  host: ContentTypeParserHost,
  bodyLimit = 50 * 1024 ** 2,
): void {
  for (const type of AS2_CONTENT_TYPES) {
    if (host.hasContentTypeParser(type)) continue;
    host.addContentTypeParser(type, { parseAs: 'buffer', bodyLimit }, (_req, body, done) =>
      done(null, body),
    );
  }
}

interface RawRequest {
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface RawReply {
  status(code: number): RawReply;
  headers(h: Record<string, string>): RawReply;
  send(body: Uint8Array): unknown;
}

/** Récepteur AS2. */
@Controller('api/v1/m6')
export class InboundAs2Controller {
  constructor(@Inject(M6_TOKENS.inbound) private readonly inbound: InboundAs2Service) {}

  @Post('inbound/as2')
  @HttpCode(200)
  @Public()
  async receive(@Req() req: RawRequest, @Res() reply: RawReply) {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? ''));
    const out = await this.inbound.receive({ headers: req.headers, body });
    return reply.status(out.status).headers(out.headers).send(Buffer.from(out.body));
  }
}

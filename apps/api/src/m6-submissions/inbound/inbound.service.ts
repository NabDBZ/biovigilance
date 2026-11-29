/**
 * Récepteur AS2 (lot M6-13 ; `POST /api/v1/m6/inbound/as2`, public mais **signé**) : MDN
 * asynchrones et accusés asynchrones (accusé FDA, *ACK Receipt* HC, ACK E2B) décodés par le
 * transport (`As2Transport.receive`), transmis au service des accusés, puis MDN signé renvoyé
 * de façon synchrone au partenaire. Un message dont la signature est invalide est conservé comme
 * preuve mais n'entraîne aucune transition (`AS2_SIGNATURE_INVALID`).
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import { As2TransportError, type As2HttpRequest, type As2Transport } from '@biovigil/gateway';
import type { AckService } from '../acknowledgements/ack.service.js';
import { audit, m6Fail, m6Ref, newId, type M6Platform } from '../common/platform.js';

/** Réponse HTTP du récepteur. */
export interface InboundResponse {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
}

/** Récepteur AS2. */
export class InboundAs2Service {
  constructor(
    private readonly p: M6Platform,
    private readonly acks: AckService,
    private readonly transport: As2Transport | undefined,
    private readonly systemContext: () => RequestContext,
  ) {}

  /** Traite une requête AS2 entrante. */
  async receive(request: As2HttpRequest): Promise<InboundResponse> {
    if (!this.transport) m6Fail('AS2_SIGNATURE_INVALID', { cause: 'no_transport' });
    const ctx = this.systemContext();
    let inbound;
    try {
      inbound = await this.transport.receive(request);
    } catch (e) {
      const code = e instanceof As2TransportError ? e.code : 'AS2_INVALID_MESSAGE';
      await this.p.transactions.run(ctx, (tctx) =>
        audit(this.p, tctx, {
          action: 'import',
          entity: m6Ref('acknowledgement', newId(this.p.clock)),
          after: { refused: true },
          metadata: { errorCode: code },
        }),
      );
      m6Fail('AS2_SIGNATURE_INVALID', { cause: code });
    }
    if (inbound.kind === 'mdn') {
      await this.acks.ingestMdn(ctx, inbound.mdn, inbound.raw);
      return { status: 200, headers: { 'content-type': 'text/plain' }, body: Buffer.from('OK') };
    }
    if (inbound.signatureValid) {
      await this.acks.ingestPayload(ctx, {
        payload: inbound.payload,
        contentType: inbound.contentType,
        raw: inbound.raw,
      });
    } else {
      await this.acks.ingestPayload(ctx, {
        payload: inbound.raw,
        contentType: 'application/pkcs7-mime',
        typeHint: 'other',
      });
    }
    return inbound.response;
  }
}

/**
 * Transport AS2 **de développement** en Node (lot M6-13 ; DC-M6-03) : S/MIME signé (SHA-256) et
 * chiffré (AES-256-CBC) avec `node-forge`, MDN signé synchrone ou asynchrone, vérification du
 * MIC. Il ne parle **qu'au simulateur local** : tout point de terminaison hors boucle locale est
 * refusé (`assertSandboxEndpoint`) — aucune URL réelle de la FDA, de Santé Canada ou de Canada
 * Vigilance n'est configurable.
 *
 * Ce n'est pas le moteur de production. **Décision ouverte DC-M6-03 / QO-58** : le moteur AS2 de
 * production (OpenAS2 candidat, ou autre composant libre auto-hébergé dans la région canadienne
 * retenue) se branchera derrière la même interface `As2Transport` après essai contre le
 * simulateur, puis qualification OQ/PQ (M7) ; le port 4080 et HTTPS (REQ-M6-006) relèvent de ce
 * moteur.
 *
 * @packageDocumentation
 */
import { assertSandboxEndpoint } from '../gate.js';
import {
  buildAs2Message,
  buildMdn,
  isMdnWire,
  normalizeHeaders,
  parseAs2Message,
  parseMdn,
} from './message.js';
import type { As2Cipher, As2Identity } from './smime.js';
import {
  As2TransportError,
  type As2HttpRequest,
  type As2Inbound,
  type As2SendRequest,
  type As2SendResult,
  type As2Transport,
} from './transport.js';

/** Options de la doublure AS2 de dev. */
export interface NodeDevAs2TransportOptions {
  /** Notre identifiant AS2 et notre identité (signature, déchiffrement). */
  as2Id: string;
  identity: As2Identity;
  /** Certificats publics des partenaires, par identifiant AS2. */
  partners: Readonly<Record<string, string>>;
  cipher?: As2Cipher;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Transport AS2 de dev (simulateur local seulement). */
export class NodeDevAs2Transport implements As2Transport {
  readonly engine = 'node-dev';
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: NodeDevAs2TransportOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
  }

  private partnerCert(as2Id: string): string {
    const cert = this.opts.partners[as2Id];
    if (!cert) throw new As2TransportError('AS2_UNKNOWN_PARTNER', false);
    return cert;
  }

  async send(request: As2SendRequest): Promise<As2SendResult> {
    let url: URL;
    try {
      url = assertSandboxEndpoint(request.endpointUrl);
    } catch {
      throw new As2TransportError('AS2_ENDPOINT_REFUSED', false);
    }
    if (request.asyncMdnUrl) {
      try {
        assertSandboxEndpoint(request.asyncMdnUrl);
      } catch {
        throw new As2TransportError('AS2_ENDPOINT_REFUSED', false);
      }
    }
    const partnerCert = this.partnerCert(request.as2To);
    const msg = buildAs2Message({
      as2From: request.as2From,
      as2To: request.as2To,
      signer: this.opts.identity,
      recipientCertPem: partnerCert,
      payload: request.payload,
      contentType: request.contentType,
      fileName: request.fileName,
      subject: request.subject,
      ...(request.messageId ? { messageId: request.messageId } : {}),
      ...(request.routingHeaders ? { routingHeaders: request.routingHeaders } : {}),
      ...(request.asyncMdnUrl ? { asyncMdnUrl: request.asyncMdnUrl } : {}),
      ...(this.opts.cipher ? { cipher: this.opts.cipher } : {}),
    });
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method: 'POST',
        headers: msg.headers,
        body: msg.body,
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
      });
    } catch {
      // Aucune réponse : le partenaire n'a pas reçu le message (reprise permise).
      throw new As2TransportError('AS2_CONNECTION_FAILED', true);
    }
    const body = Buffer.from(await res.arrayBuffer());
    if (res.status >= 500) throw new As2TransportError(`AS2_HTTP_${res.status}`, true);
    if (res.status >= 300) throw new As2TransportError(`AS2_HTTP_${res.status}`, false);
    const headers = Object.fromEntries(res.headers.entries());
    const result: As2SendResult = {
      messageId: msg.messageId,
      mic: msg.mic,
      httpStatus: res.status,
    };
    if (!request.asyncMdnUrl && isMdnWire(headers)) {
      result.syncMdn = { mdn: parseMdn({ headers, body }, partnerCert), raw: body };
    }
    return result;
  }

  async receive(request: As2HttpRequest): Promise<As2Inbound> {
    const headers = normalizeHeaders(request.headers);
    const from = (headers['as2-from'] ?? '').replace(/^"(.*)"$/, '$1');
    const partnerCert = this.partnerCert(from);
    if (isMdnWire(headers)) {
      return {
        kind: 'mdn',
        mdn: parseMdn({ headers, body: request.body }, partnerCert),
        raw: Buffer.from(request.body),
      };
    }
    let parsed;
    try {
      parsed = parseAs2Message(
        { headers, body: request.body },
        { identity: this.opts.identity, partnerCertPem: partnerCert },
      );
    } catch {
      throw new As2TransportError('AS2_DECRYPTION_FAILED', false);
    }
    const disposition = parsed.signatureValid
      ? 'processed'
      : 'processed/error: authentication-failed';
    const mdn = buildMdn({
      originalMessageId: parsed.messageId,
      from: this.opts.as2Id,
      to: parsed.as2From,
      mic: parsed.mic,
      disposition,
      signer: this.opts.identity,
    });
    return {
      kind: 'message',
      messageId: parsed.messageId,
      as2From: parsed.as2From,
      as2To: parsed.as2To,
      ...(parsed.subject ? { subject: parsed.subject } : {}),
      contentType: parsed.contentType,
      ...(parsed.fileName ? { fileName: parsed.fileName } : {}),
      payload: parsed.payload,
      signatureValid: parsed.signatureValid,
      raw: Buffer.from(request.body),
      response: { status: 200, headers: mdn.headers, body: mdn.body },
    };
  }
}

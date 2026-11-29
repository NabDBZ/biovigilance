/**
 * Messages AS2 (RFC 4130) : construction d'un envoi signé puis chiffré avec ses en-têtes HTTP
 * (AS2-From, AS2-To, Message-ID, demande de MDN signé SHA-256, routage FDA), analyse d'un
 * message reçu (déchiffrement, vérification, MIC) ; MDN (`multipart/report`,
 * `message/disposition-notification`) signé, et son analyse.
 *
 * @packageDocumentation
 */
import { randomBytes } from 'node:crypto';
import {
  buildEntity,
  decodeBody,
  headerParam,
  headerValue,
  joinMultipart,
  newBoundary,
  parseEntity,
  splitMultipart,
} from './mime.js';
import {
  computeMic,
  decryptEnvelope,
  encryptEntity,
  isEnveloped,
  signEntity,
  verifySignedEntity,
  type As2Cipher,
  type As2Identity,
} from './smime.js';
import type { As2Mdn } from './transport.js';

/** Requête ou réponse HTTP d'un message AS2. */
export interface As2Wire {
  headers: Record<string, string>;
  body: Buffer;
}

/** En-têtes HTTP en minuscules, valeurs simples. */
export function normalizeHeaders(
  headers: Readonly<Record<string, string | string[] | undefined>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined) continue;
    out[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
  }
  return out;
}

/** Nouveau Message-ID AS2. */
export function newMessageId(domain = 'biovigil.local'): string {
  return `<${Date.now()}.${randomBytes(8).toString('hex')}@${domain}>`;
}

/** Entrée de {@link buildAs2Message}. */
export interface BuildAs2MessageInput {
  as2From: string;
  as2To: string;
  /** Identité de l'expéditeur (signature). */
  signer: As2Identity;
  /** Certificat du destinataire (chiffrement). */
  recipientCertPem: string;
  payload: Uint8Array;
  contentType: string;
  fileName?: string;
  subject?: string;
  messageId?: string;
  routingHeaders?: Readonly<Record<string, string>>;
  /** Demande de MDN signé (défaut : oui). */
  requestMdn?: boolean;
  /** MDN asynchrone vers cette URL ; absent = synchrone. */
  asyncMdnUrl?: string;
  cipher?: As2Cipher;
}

/** Message AS2 construit. */
export interface BuiltAs2Message extends As2Wire {
  messageId: string;
  /** MIC attendu dans le MDN. */
  mic: string;
}

/** Construit un message AS2 signé puis chiffré. */
export function buildAs2Message(input: BuildAs2MessageInput): BuiltAs2Message {
  const messageId = input.messageId ?? newMessageId();
  const content = buildEntity(
    {
      'Content-Type': input.contentType,
      'Content-Transfer-Encoding': 'binary',
      ...(input.fileName
        ? { 'Content-Disposition': `attachment; filename="${input.fileName}"` }
        : {}),
    },
    input.payload,
  );
  const { signed, mic } = signEntity(content, input.signer);
  const body = encryptEntity(signed, input.recipientCertPem, input.cipher);
  const headers: Record<string, string> = {
    'content-type': 'application/pkcs7-mime; smime-type=enveloped-data; name="smime.p7m"',
    'content-transfer-encoding': 'binary',
    'content-disposition': 'attachment; filename="smime.p7m"',
    'mime-version': '1.0',
    'as2-version': '1.2',
    'as2-from': quoteAs2Id(input.as2From),
    'as2-to': quoteAs2Id(input.as2To),
    'message-id': messageId,
    subject: input.subject ?? 'BioVigil AS2',
    date: new Date().toUTCString(),
    ...Object.fromEntries(
      Object.entries(input.routingHeaders ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
    ),
  };
  if (input.requestMdn ?? true) {
    headers['disposition-notification-to'] = input.asyncMdnUrl ?? 'mdn@biovigil.local';
    headers['disposition-notification-options'] =
      'signed-receipt-protocol=optional, pkcs7-signature; signed-receipt-micalg=optional, sha-256';
    if (input.asyncMdnUrl) headers['receipt-delivery-option'] = input.asyncMdnUrl;
  }
  return { headers, body, messageId, mic };
}

function quoteAs2Id(id: string): string {
  return /[\s"]/.test(id) ? `"${id.replace(/"/g, '\\"')}"` : id;
}

function unquote(v: string | undefined): string {
  return (v ?? '').trim().replace(/^"(.*)"$/, '$1');
}

/** Message AS2 décodé. */
export interface ParsedAs2Message {
  messageId: string;
  as2From: string;
  as2To: string;
  subject?: string;
  contentType: string;
  fileName?: string;
  payload: Buffer;
  encrypted: boolean;
  signed: boolean;
  signatureValid: boolean;
  /** MIC calculé sur l'entité signée (à renvoyer dans le MDN). */
  mic: string;
  /** MDN demandé, et URL asynchrone le cas échéant. */
  mdnRequested: boolean;
  asyncMdnUrl?: string;
}

/** Décode un message AS2 reçu (déchiffre, vérifie la signature du partenaire). */
export function parseAs2Message(
  wire: { headers: Readonly<Record<string, string | string[] | undefined>>; body: Uint8Array },
  keys: { identity: As2Identity; partnerCertPem: string },
): ParsedAs2Message {
  const h = normalizeHeaders(wire.headers);
  let entity = parseEntity(buildEntity({ 'Content-Type': h['content-type'] ?? '' }, wire.body));
  const encrypted = isEnveloped(h['content-type']);
  if (encrypted) entity = parseEntity(decryptEnvelope(entity.body, keys.identity));
  let signed = false;
  let signatureValid = false;
  let content = entity;
  if (headerValue(entity.headers['content-type']) === 'multipart/signed') {
    signed = true;
    const v = verifySignedEntity(entity, keys.partnerCertPem);
    signatureValid = v.valid;
    content = parseEntity(v.content);
  }
  const disposition = content.headers['content-disposition'];
  const fileName = headerParam(disposition, 'filename');
  const asyncMdnUrl = h['receipt-delivery-option'];
  return {
    messageId: h['message-id'] ?? '',
    as2From: unquote(h['as2-from']),
    as2To: unquote(h['as2-to']),
    ...(h.subject ? { subject: h.subject } : {}),
    contentType: content.headers['content-type'] ?? 'application/octet-stream',
    ...(fileName ? { fileName } : {}),
    payload: decodeBody(content),
    encrypted,
    signed,
    signatureValid,
    mic: computeMic(content.raw),
    mdnRequested: Boolean(h['disposition-notification-to']),
    ...(asyncMdnUrl ? { asyncMdnUrl } : {}),
  };
}

/** Entrée de {@link buildMdn}. */
export interface BuildMdnInput {
  originalMessageId: string;
  /** `AS2-From` du message acquitté (destinataire du MDN). */
  to: string;
  /** Nous (`AS2-From` du MDN). */
  from: string;
  mic?: string;
  /** Défaut : `processed`. */
  disposition?: string;
  signer?: As2Identity;
  reportingUa?: string;
}

/** Construit un MDN (signé si `signer`). Renvoie en-têtes HTTP et corps. */
export function buildMdn(input: BuildMdnInput): As2Wire & { messageId: string } {
  const boundary = newBoundary('mdn');
  const disposition = input.disposition ?? 'processed';
  const human = buildEntity(
    { 'Content-Type': 'text/plain; charset=us-ascii', 'Content-Transfer-Encoding': '7bit' },
    Buffer.from(`MDN for message ${input.originalMessageId}: ${disposition}\r\n`, 'latin1'),
  );
  const fields = [
    `Reporting-UA: ${input.reportingUa ?? 'BioVigil-AS2-dev'}`,
    `Original-Recipient: rfc822; ${input.from}`,
    `Final-Recipient: rfc822; ${input.from}`,
    `Original-Message-ID: ${input.originalMessageId}`,
    `Disposition: automatic-action/MDN-sent-automatically; ${disposition}`,
    ...(input.mic ? [`Received-Content-MIC: ${input.mic}`] : []),
  ].join('\r\n');
  const machine = buildEntity(
    { 'Content-Type': 'message/disposition-notification', 'Content-Transfer-Encoding': '7bit' },
    Buffer.from(`${fields}\r\n`, 'latin1'),
  );
  const report = buildEntity(
    {
      'Content-Type': `multipart/report; report-type=disposition-notification; boundary="${boundary}"`,
    },
    joinMultipart([human, machine], boundary),
  );
  const top = input.signer ? signEntity(report, input.signer).signed : report;
  const entity = parseEntity(top);
  const messageId = newMessageId();
  return {
    messageId,
    headers: {
      'content-type': entity.headers['content-type'] ?? '',
      'mime-version': '1.0',
      'as2-version': '1.2',
      'as2-from': quoteAs2Id(input.from),
      'as2-to': quoteAs2Id(input.to),
      'message-id': messageId,
      subject: `MDN ${input.originalMessageId}`,
    },
    body: entity.body,
  };
}

/** Vrai si la requête ou la réponse HTTP porte un MDN. */
export function isMdnWire(
  headers: Readonly<Record<string, string | string[] | undefined>>,
): boolean {
  const ct = normalizeHeaders(headers)['content-type'] ?? '';
  return (
    /multipart\/report/i.test(ct) || (/multipart\/signed/i.test(ct) && !/pkcs7-mime/i.test(ct))
  );
}

/** Analyse un MDN (signé ou non) et vérifie sa signature contre le certificat du partenaire. */
export function parseMdn(
  wire: { headers: Readonly<Record<string, string | string[] | undefined>>; body: Uint8Array },
  partnerCertPem: string,
): As2Mdn {
  const h = normalizeHeaders(wire.headers);
  let entity = parseEntity(buildEntity({ 'Content-Type': h['content-type'] ?? '' }, wire.body));
  let signatureValid = false;
  if (headerValue(entity.headers['content-type']) === 'multipart/signed') {
    const v = verifySignedEntity(entity, partnerCertPem);
    signatureValid = v.valid;
    entity = parseEntity(v.content);
  }
  const boundary = headerParam(entity.headers['content-type'], 'boundary');
  const parts = boundary ? splitMultipart(entity.body, boundary).map((p) => parseEntity(p)) : [];
  const dn = parts.find(
    (p) => headerValue(p.headers['content-type']) === 'message/disposition-notification',
  );
  // Les champs de la notification ont la syntaxe des en-têtes : on les analyse comme tels.
  const f = parseEntity(
    Buffer.concat([dn?.body ?? Buffer.alloc(0), Buffer.from('\r\n\r\n')]),
  ).headers;
  const dispositionRaw = f['disposition'] ?? '';
  const disposition = dispositionRaw.split(';').slice(1).join(';').trim() || dispositionRaw;
  return {
    originalMessageId: f['original-message-id'] ?? '',
    disposition,
    processed: /^processed\s*$/i.test(disposition),
    ...(f['received-content-mic'] ? { receivedMic: f['received-content-mic'] } : {}),
    signatureValid,
    ...(h['message-id'] ? { mdnMessageId: h['message-id'] } : {}),
  };
}

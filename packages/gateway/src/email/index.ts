/**
 * Canal courriel (lot M6-17 ; §3.2 étape 2, §11.2 BSC, ROEB, RAMQ, APP, REQ-M6-028, REQ-M6-034,
 * REQ-M6-035). **Aucun envoi réel** : Graph ou SMTP non choisi, boîte partagée M365 et EFVP non
 * faites (QO-52) ; l'envoi passe par l'interface {@link EmailTransport}, dont les seules
 * implémentations sont {@link DisabledEmailTransport} (défaut) et la doublure
 * {@link RecordingEmailTransport} (essais). Sans transport actif, BioVigil prépare le `.eml`
 * (RFC 5322, déterministe) que l'utilisateur envoie de la boîte partagée et dépose en preuve.
 *
 * Le corps ne contient **aucune donnée personnelle** : objet normalisé, références de la
 * soumission, liste des pièces (noms et SHA-256). Les adresses viennent de la configuration du
 * canal (vides par défaut ; aucune adresse réelle préréglée) et sont validées.
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';

/** Adresse courriel valide (contrôle de forme, sans résolution). */
export const EMAIL_ADDRESS_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/** Valide une liste de destinataires (vide : non configuré). */
export function validateRecipients(addresses: readonly string[] | undefined): {
  ok: boolean;
  invalid: number;
  recipients: string[];
} {
  const list = [...new Set((addresses ?? []).map((a) => a.trim()).filter(Boolean))];
  const invalid = list.filter((a) => !EMAIL_ADDRESS_PATTERN.test(a)).length;
  return { ok: list.length > 0 && invalid === 0, invalid, recipients: list };
}

/** Pièce jointe d'un courriel. */
export interface EmailAttachment {
  fileName: string;
  mime: string;
  bytes: Uint8Array;
}

/** Courriel à composer. */
export interface EmailDraft {
  from: string;
  to: readonly string[];
  subject: string;
  /** Corps texte (sans PII). */
  text: string;
  attachments: readonly EmailAttachment[];
  /** Domaine du Message-ID (ex. `biovigil.invalid`). */
  messageIdDomain: string;
  /** Graine déterministe du Message-ID (ex. identifiant de la transmission). */
  seed: string;
  date: Date;
}

/** Courriel composé. */
export interface ComposedEmail {
  messageId: string;
  eml: Buffer;
  sha256: string;
}

const wrap = (b64: string) => b64.replace(/.{1,76}/g, (l) => `${l}\r\n`);
const encodeHeader = (v: string) =>
  /^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v, 'utf8').toString('base64')}?=`;

/** Compose un `.eml` RFC 5322 multipart/mixed déterministe (même entrée = mêmes octets). */
export function composeEml(d: EmailDraft): ComposedEmail {
  const hash = createHash('sha256').update(d.seed).digest('hex');
  const messageId = `<m6-${hash.slice(0, 32)}@${d.messageIdDomain}>`;
  const boundary = `=_m6_${hash.slice(32, 56)}`;
  const lines = [
    `From: ${d.from}`,
    ...(d.to.length ? [`To: ${d.to.join(', ')}`] : []),
    `Subject: ${encodeHeader(d.subject)}`,
    `Date: ${d.date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(Buffer.from(d.text, 'utf8').toString('base64')).trimEnd(),
  ];
  for (const a of [...d.attachments].sort((x, y) => (x.fileName < y.fileName ? -1 : 1))) {
    lines.push(
      `--${boundary}`,
      `Content-Type: ${a.mime}; name="${a.fileName}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${a.fileName}"`,
      '',
      wrap(Buffer.from(a.bytes).toString('base64')).trimEnd(),
    );
  }
  lines.push(`--${boundary}--`, '');
  const eml = Buffer.from(lines.join('\r\n'), 'utf8');
  return { messageId, eml, sha256: createHash('sha256').update(eml).digest('hex') };
}

/** Corps sans PII : références et liste des pièces. */
export function emailBody(input: {
  reference: string;
  authority: string;
  attachments: readonly { fileName: string; sha256: string }[];
}): string {
  return [
    `Référence BioVigil : ${input.reference}`,
    `Autorité : ${input.authority}`,
    '',
    'Pièces jointes (SHA-256) :',
    ...input.attachments.map((a) => `- ${a.fileName} ${a.sha256}`),
    '',
    'Message généré par BioVigil. Aucun renseignement personnel dans ce message.',
  ].join('\n');
}

/** Résultat d'un envoi. */
export interface EmailSendResult {
  messageId: string;
  acceptedAt: Date;
}

/** Transport de courriel (Graph ou SMTP de production : non choisi, QO-52). */
export interface EmailTransport {
  readonly name: string;
  /** Faux : aucun envoi possible ; BioVigil prépare seulement le `.eml`. */
  readonly enabled: boolean;
  send(email: ComposedEmail, to: readonly string[]): Promise<EmailSendResult>;
}

/** Transport désactivé (défaut) : tout envoi est refusé. */
export class DisabledEmailTransport implements EmailTransport {
  readonly name = 'disabled';
  readonly enabled = false;
  async send(): Promise<EmailSendResult> {
    throw new Error('m6.email.transport_disabled');
  }
}

/** Doublure d'essai : enregistre les courriels, n'envoie rien. */
export class RecordingEmailTransport implements EmailTransport {
  readonly name = 'recording';
  readonly enabled = true;
  readonly sent: { messageId: string; to: readonly string[]; sha256: string }[] = [];
  constructor(private readonly clock: () => Date = () => new Date()) {}
  async send(email: ComposedEmail, to: readonly string[]): Promise<EmailSendResult> {
    this.sent.push({ messageId: email.messageId, to: [...to], sha256: email.sha256 });
    return { messageId: email.messageId, acceptedAt: this.clock() };
  }
}

/** Délai d'attente de la réponse automatique avant alerte (§11.2 BSC : 1 h). */
export const EMAIL_AUTO_REPLY_EXPECTED_MS = 60 * 60 * 1000;

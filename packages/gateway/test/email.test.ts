// M6-17 — canal courriel : .eml déterministe, sans PII, destinataires validés, aucun envoi réel.
import { describe, expect, it } from 'vitest';
import { parseEntity } from '../src/as2/mime.js';
import { analyzeAckPayload } from '../src/acks/analyze.js';
import {
  DisabledEmailTransport,
  RecordingEmailTransport,
  composeEml,
  emailBody,
  validateRecipients,
} from '../src/email/index.js';

const draft = {
  from: 'boite-partagee@biovigil.invalid',
  to: ['destinataire@exemple.test'],
  subject: 'Avis — référence SYNTH',
  text: emailBody({
    reference: 'SUB-SYNTH',
    authority: 'HC_OCS',
    attachments: [{ fileName: 'a.pdf', sha256: 'ab' }],
  }),
  attachments: [
    { fileName: 'a.pdf', mime: 'application/pdf', bytes: new TextEncoder().encode('%PDF') },
  ],
  messageIdDomain: 'biovigil.invalid',
  seed: 'transmission-1',
  date: new Date('2026-12-04T15:00:00Z'),
};

describe('canal courriel', () => {
  it('@REQ-M6-028 .eml déterministe avec Message-ID, objet et pièce jointe', () => {
    const a = composeEml(draft);
    expect(composeEml(draft).sha256).toBe(a.sha256);
    const e = parseEntity(a.eml);
    expect(e.headers['message-id']).toBe(a.messageId);
    expect(a.eml.toString()).toContain('filename="a.pdf"');
    expect(a.eml.toString()).toContain('=?UTF-8?B?');
  });

  it('@REQ-M6-028 réponse automatique rapprochée par In-Reply-To', () => {
    const a = composeEml(draft);
    const reply = `From: auto@exemple.test\r\nSubject: Accusé automatique\r\nMessage-ID: <r1@exemple.test>\r\nIn-Reply-To: ${a.messageId}\r\n\r\nReçu.`;
    const ack = analyzeAckPayload({
      payload: new TextEncoder().encode(reply),
      contentType: 'message/rfc822',
    });
    expect(ack).toMatchObject({ type: 'email_auto_reply', messageId: a.messageId });
  });

  it('destinataires : vides = non configuré, forme validée', () => {
    expect(validateRecipients(undefined)).toMatchObject({ ok: false, recipients: [] });
    expect(validateRecipients(['x@exemple.test', 'x@exemple.test'])).toMatchObject({
      ok: true,
      recipients: ['x@exemple.test'],
    });
    expect(validateRecipients(['pas-une-adresse'])).toMatchObject({ ok: false, invalid: 1 });
  });

  it('aucun envoi réel : transport désactivé par défaut, doublure enregistreuse', async () => {
    const e = composeEml(draft);
    await expect(new DisabledEmailTransport().send()).rejects.toThrow(
      'm6.email.transport_disabled',
    );
    const rec = new RecordingEmailTransport(() => draft.date);
    await rec.send(e, draft.to);
    expect(rec.sent).toEqual([{ messageId: e.messageId, to: draft.to, sha256: e.sha256 }]);
    expect(draft.text).not.toMatch(/patient/i);
  });
});

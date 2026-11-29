// Codec AS2 (RFC 4130) de la doublure de dev : S/MIME signé + chiffré, MIC, MDN signé.
// REQ-M6-006 (envoi signé et chiffré), REQ-M6-037 (interfaces : condensés, chiffrement).
import { describe, expect, it } from 'vitest';
import {
  buildAs2Message,
  buildMdn,
  isMdnWire,
  parseAs2Message,
  parseMdn,
} from '../src/as2/message.js';
import { buildEntity, headerParam, parseEntity, splitMultipart } from '../src/as2/mime.js';
import { certificateFingerprint, generateTestIdentity, micMatches } from '../src/as2/smime.js';

const biomed = generateTestIdentity('BIOMED-SYNTH');
const fda = generateTestIdentity('FDA-SIM');
const other = generateTestIdentity('INTRUS');

describe('codec AS2', () => {
  it('@REQ-M6-006 aller : signé (SHA-256) puis chiffré, décodé et vérifié par le partenaire', () => {
    const payload = Buffer.from([0, 1, 2, 255, 13, 10, 13, 10, 42]);
    const msg = buildAs2Message({
      as2From: 'BIOMED-SYNTH',
      as2To: 'FDA-SIM',
      signer: biomed,
      recipientCertPem: fda.certPem,
      payload,
      contentType: 'application/gzip',
      fileName: 'p123456.tar.gz',
      routingHeaders: { 'X-Cyclone-Center': 'HC', 'X-Cyclone-Submission-Type': 'SYNTH' },
    });
    expect(msg.headers['content-type']).toContain('application/pkcs7-mime');
    expect(msg.headers['x-cyclone-center']).toBe('HC');
    expect(msg.body.includes(payload)).toBe(false); // chiffré
    const parsed = parseAs2Message(
      { headers: msg.headers, body: msg.body },
      { identity: fda, partnerCertPem: biomed.certPem },
    );
    expect(parsed).toMatchObject({
      as2From: 'BIOMED-SYNTH',
      as2To: 'FDA-SIM',
      encrypted: true,
      signed: true,
      signatureValid: true,
      fileName: 'p123456.tar.gz',
      messageId: msg.messageId,
      mdnRequested: true,
    });
    expect(parsed.payload.equals(payload)).toBe(true);
    expect(micMatches(msg.mic, parsed.mic)).toBe(true);
  });

  it('signature d’un autre certificat : invalide ; destinataire erroné : refus', () => {
    const msg = buildAs2Message({
      as2From: 'X',
      as2To: 'FDA-SIM',
      signer: other,
      recipientCertPem: fda.certPem,
      payload: Buffer.from('x'),
      contentType: 'text/plain',
    });
    const parsed = parseAs2Message(msg, { identity: fda, partnerCertPem: biomed.certPem });
    expect(parsed.signatureValid).toBe(false);
    expect(() =>
      parseAs2Message(msg, { identity: biomed, partnerCertPem: other.certPem }),
    ).toThrow();
  });

  it('MDN signé : disposition, MIC, signature vérifiée ; altération détectée', () => {
    const mdn = buildMdn({
      originalMessageId: '<m1@biovigil.local>',
      from: 'FDA-SIM',
      to: 'BIOMED-SYNTH',
      mic: 'abc=, sha-256',
      signer: fda,
    });
    expect(isMdnWire(mdn.headers)).toBe(true);
    const parsed = parseMdn(mdn, fda.certPem);
    expect(parsed).toMatchObject({
      originalMessageId: '<m1@biovigil.local>',
      processed: true,
      receivedMic: 'abc=, sha-256',
      signatureValid: true,
    });
    const tampered = Buffer.from(mdn.body.toString('latin1').replace('abc=', 'abd='), 'latin1');
    expect(parseMdn({ headers: mdn.headers, body: tampered }, fda.certPem).signatureValid).toBe(
      false,
    );
    const failed = parseMdn(
      buildMdn({
        originalMessageId: '<m2>',
        from: 'F',
        to: 'B',
        disposition: 'processed/error: decryption-failed',
      }),
      fda.certPem,
    );
    expect(failed.processed).toBe(false);
    expect(failed.signatureValid).toBe(false);
  });

  it('MIME : paramètres et découpe multipart à l’octet près', () => {
    const e = parseEntity(
      buildEntity(
        { 'Content-Type': 'multipart/x; boundary="b1"' },
        Buffer.from('--b1\r\nA: 1\r\n\r\nx\r\n--b1--\r\n'),
      ),
    );
    expect(headerParam(e.headers['content-type'], 'boundary')).toBe('b1');
    const [p] = splitMultipart(e.body, 'b1');
    expect(p?.toString()).toBe('A: 1\r\n\r\nx');
    expect(certificateFingerprint(biomed.certPem)).toMatch(/^[0-9a-f]{64}$/);
  });
});

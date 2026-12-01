/**
 * S/MIME pour AS2 avec `node-forge` (PKCS#7 / CMS) : signature détachée SHA-256
 * (`multipart/signed`), chiffrement pour le destinataire (`application/pkcs7-mime`,
 * enveloped-data, AES-256-CBC par défaut), vérification de signature et déchiffrement, condensé
 * MIC (RFC 4130 §7.3.1). `node-forge` ne fournit pas la vérification PKCS#7 : elle est faite ici
 * (condensé du contenu = attribut `messageDigest`, puis signature RSA des attributs signés).
 *
 * Usage : doublure AS2 de dev et simulateur local seulement (DC-M6-03 : moteur de production à
 * choisir). Aucune clé de production n'est manipulée par ce code ; les identités de test sont
 * générées à la volée.
 *
 * @packageDocumentation
 */
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import forge from 'node-forge';
import {
  base64Lines,
  buildEntity,
  decodeBody,
  headerParam,
  headerValue,
  joinMultipart,
  newBoundary,
  parseEntity,
  splitMultipart,
  type MimeEntity,
} from './mime.js';

/** Identité AS2 (certificat public + clé privée PEM). */
export interface As2Identity {
  certPem: string;
  keyPem: string;
}

/** Algorithme de chiffrement du contenu. */
export type As2Cipher = 'aes256-CBC' | 'aes128-CBC' | 'des-EDE3-CBC';

const bin = (b: Uint8Array) => Buffer.from(b).toString('binary');
const buf = (s: string) => Buffer.from(s, 'binary');

/** Condensé MIC d'une entité signée : `base64, sha-256`. */
export function computeMic(entity: Uint8Array): string {
  return `${createHash('sha256').update(entity).digest('base64')}, sha-256`;
}

/** Vrai si deux valeurs `Received-Content-MIC` désignent le même condensé. */
export function micMatches(expected: string, received: string | undefined): boolean {
  if (!received) return false;
  const norm = (v: string) => v.replace(/\s+/g, '').toLowerCase();
  return norm(expected) === norm(received);
}

/** Signe une entité MIME (signature détachée) : renvoie l'entité `multipart/signed` complète. */
export function signEntity(
  entity: Uint8Array,
  signer: As2Identity,
): { signed: Buffer; mic: string } {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(bin(entity));
  const cert = forge.pki.certificateFromPem(signer.certPem);
  p7.addCertificate(cert);
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(signer.keyPem),
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256 as string,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType as string, value: forge.pki.oids.data as string },
      { type: forge.pki.oids.messageDigest as string },
      { type: forge.pki.oids.signingTime as string, value: new Date() as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  const der = buf(forge.asn1.toDer(p7.toAsn1()).getBytes());
  const boundary = newBoundary('sig');
  const sigPart = buildEntity(
    {
      'Content-Type': 'application/pkcs7-signature; name=smime.p7s',
      'Content-Transfer-Encoding': 'base64',
      'Content-Disposition': 'attachment; filename=smime.p7s',
    },
    Buffer.from(base64Lines(der), 'latin1'),
  );
  const body = joinMultipart([entity, sigPart], boundary);
  const signed = buildEntity(
    {
      'Content-Type': `multipart/signed; protocol="application/pkcs7-signature"; micalg=sha-256; boundary="${boundary}"`,
    },
    body,
  );
  return { signed, mic: computeMic(entity) };
}

/** Résultat de la vérification d'une entité `multipart/signed`. */
export interface VerifiedEntity {
  /** Partie signée (entité MIME brute). */
  content: Buffer;
  valid: boolean;
}

/** Vérifie une entité `multipart/signed` contre le certificat du partenaire. */
export function verifySignedEntity(entity: MimeEntity, partnerCertPem: string): VerifiedEntity {
  const boundary = headerParam(entity.headers['content-type'], 'boundary');
  const parts = boundary ? splitMultipart(entity.body, boundary) : [];
  const [content, sigPart] = parts;
  if (!content || !sigPart) return { content: entity.raw, valid: false };
  try {
    const der = decodeBody(parseEntity(sigPart));
    const msg = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(bin(der))) as unknown as {
      rawCapture: { authenticatedAttributes?: forge.asn1.Asn1[]; signature: string };
    };
    const attrs = msg.rawCapture.authenticatedAttributes ?? [];
    // Attribut messageDigest = SHA-256 du contenu signé.
    const digest = createHash('sha256').update(content).digest('binary');
    const mdOid = forge.asn1.oidToDer(forge.pki.oids.messageDigest as string).getBytes();
    const mdAttr = attrs.find((a) => {
      const v = a.value as forge.asn1.Asn1[];
      return v[0]?.value === mdOid;
    });
    const mdValue = ((mdAttr?.value as forge.asn1.Asn1[])[1]?.value as forge.asn1.Asn1[])[0]
      ?.value as string | undefined;
    if (mdValue !== digest) return { content, valid: false };
    const set = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attrs);
    const md = forge.md.sha256.create();
    md.update(forge.asn1.toDer(set).getBytes());
    const cert = forge.pki.certificateFromPem(partnerCertPem);
    const valid = (cert.publicKey as forge.pki.rsa.PublicKey).verify(
      md.digest().bytes(),
      msg.rawCapture.signature,
    );
    return { content, valid };
  } catch {
    return { content, valid: false };
  }
}

/** Chiffre une entité MIME pour le destinataire (DER de l'enveloped-data). */
export function encryptEntity(
  entity: Uint8Array,
  recipientCertPem: string,
  cipher: As2Cipher = 'aes256-CBC',
): Buffer {
  const p7 = forge.pkcs7.createEnvelopedData();
  p7.addRecipient(forge.pki.certificateFromPem(recipientCertPem));
  p7.content = forge.util.createBuffer(bin(entity));
  p7.encrypt(undefined, forge.pki.oids[cipher] as string);
  return buf(forge.asn1.toDer(p7.toAsn1()).getBytes());
}

/** Déchiffre une enveloped-data (DER) avec l'identité du destinataire. */
export function decryptEnvelope(der: Uint8Array, identity: As2Identity): Buffer {
  const p7 = forge.pkcs7.messageFromAsn1(
    forge.asn1.fromDer(bin(der)),
  ) as forge.pkcs7.PkcsEnvelopedData & {
    findRecipient(cert: forge.pki.Certificate): unknown;
    decrypt(recipient: unknown, key: forge.pki.PrivateKey): void;
    content: forge.util.ByteStringBuffer;
  };
  const recipient = p7.findRecipient(forge.pki.certificateFromPem(identity.certPem));
  if (!recipient) throw new Error('AS2_NOT_FOR_RECIPIENT');
  p7.decrypt(recipient, forge.pki.privateKeyFromPem(identity.keyPem));
  return buf(p7.content.getBytes());
}

/** Vrai si l'entité est une enveloppe S/MIME chiffrée. */
export function isEnveloped(contentType: string | undefined): boolean {
  return (
    headerValue(contentType) === 'application/pkcs7-mime' ||
    headerValue(contentType) === 'application/x-pkcs7-mime'
  );
}

/** Empreinte SHA-256 (hex) d'un certificat PEM. */
export function certificateFingerprint(certPem: string): string {
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(forge.pki.certificateFromPem(certPem)));
  return createHash('sha256').update(buf(der.getBytes())).digest('hex');
}

/**
 * Identité **de test** auto-signée (RSA 2048, X.509 v3, validité 1 an par défaut : REQ-M6-005
 * exige 1 à 3 ans). Jamais utilisée en production.
 */
export function generateTestIdentity(
  commonName: string,
  opts: { notBefore?: Date; days?: number; organization?: string } = {},
): As2Identity {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyPem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(
    publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  );
  cert.serialNumber = `01${randomBytes(8).toString('hex')}`;
  const nb = opts.notBefore ?? new Date(Date.now() - 60_000);
  cert.validity.notBefore = nb;
  cert.validity.notAfter = new Date(nb.getTime() + (opts.days ?? 365) * 86_400_000);
  const attrs = [
    { name: 'commonName', value: commonName },
    { name: 'organizationName', value: opts.organization ?? 'BioVigil SYNTH (test)' },
    { name: 'organizationalUnitName', value: 'M6 AS2 sandbox' },
    { name: 'localityName', value: 'Quebec' },
    { shortName: 'ST', value: 'QC' },
    { name: 'countryName', value: 'CA' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, dataEncipherment: true },
  ]);
  cert.sign(forge.pki.privateKeyFromPem(keyPem), forge.md.sha256.create());
  return { certPem: forge.pki.certificateToPem(cert), keyPem };
}

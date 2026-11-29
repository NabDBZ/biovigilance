/**
 * Certificats AS2 et coffre de clés (lot M6-05 ; REQ-M6-005) : analyse d'un certificat public
 * PEM, empreinte SHA-256, contrôles de la FDA (X.509 v3, champs *Issuer* et *Subject* remplis,
 * validité de 1 à 3 ans), jours restants et seuils d'alerte `M6_CERT_EXPIRY` (J-90, J-60, J-30,
 * J-7 ; à J-7 le mode `direct` est bloqué).
 *
 * La clé privée n'est jamais en base : `M6Certificate.keyVaultRef` désigne une entrée du coffre
 * ({@link M6KeyVault} ; coffre HSM en production, mémoire en développement).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import forge from 'node-forge';
import { M6_DIRECT_MODE_MIN_CERT_DAYS } from '@biovigil/contracts/m6';

/** Seuils d'alerte d'expiration (jours restants, `M6_CERT_EXPIRY`). */
export const M6_CERT_EXPIRY_ALERT_DAYS = [90, 60, 30, 7] as const;

/** Champs DN attendus (REQ-M6-005 : « tous les champs Issuer et Subject remplis »). */
export const M6_REQUIRED_DN_FIELDS = ['CN', 'O', 'OU', 'L', 'ST', 'C'] as const;

/** Certificat analysé (aucune donnée secrète). */
export interface ParsedCertificate {
  subjectDn: string;
  issuerDn: string;
  serialNumber: string;
  fingerprintSha256: string;
  notBefore: Date;
  notAfter: Date;
  version: number;
}

/** Problème de conformité d'un certificat (codes techniques). */
export type CertificateProblem =
  | 'not_x509_v3'
  | 'subject_incomplete'
  | 'issuer_incomplete'
  | 'validity_too_short'
  | 'validity_too_long'
  | 'not_yet_valid'
  | 'expired';

function dn(attrs: forge.pki.CertificateField[]): string {
  return attrs.map((a) => `${a.shortName ?? a.name}=${String(a.value)}`).join(', ');
}

/** Analyse un certificat PEM. */
export function parseCertificatePem(pem: string): ParsedCertificate {
  const cert = forge.pki.certificateFromPem(pem);
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  return {
    subjectDn: dn(cert.subject.attributes),
    issuerDn: dn(cert.issuer.attributes),
    serialNumber: cert.serialNumber,
    fingerprintSha256: createHash('sha256').update(Buffer.from(der, 'binary')).digest('hex'),
    notBefore: cert.validity.notBefore,
    notAfter: cert.validity.notAfter,
    // node-forge : 0 = v1, 2 = v3.
    version: cert.version + 1,
  };
}

function missingFields(dnText: string): string[] {
  const present = new Set(dnText.split(', ').map((p) => p.split('=')[0]));
  return M6_REQUIRED_DN_FIELDS.filter((f) => !present.has(f));
}

const DAY_MS = 86_400_000;

/** Contrôles de la FDA (REQ-M6-005). Liste vide = conforme. */
export function certificateProblems(c: ParsedCertificate, now: Date): CertificateProblem[] {
  const problems: CertificateProblem[] = [];
  if (c.version !== 3) problems.push('not_x509_v3');
  if (missingFields(c.subjectDn).length) problems.push('subject_incomplete');
  if (missingFields(c.issuerDn).length) problems.push('issuer_incomplete');
  const days = (c.notAfter.getTime() - c.notBefore.getTime()) / DAY_MS;
  if (days < 365 - 1) problems.push('validity_too_short');
  if (days > 3 * 366) problems.push('validity_too_long');
  if (c.notBefore.getTime() > now.getTime()) problems.push('not_yet_valid');
  if (c.notAfter.getTime() <= now.getTime()) problems.push('expired');
  return problems;
}

/** Jours entiers restants avant l'expiration (négatif si expiré). */
export function daysUntilExpiry(notAfter: Date, now: Date): number {
  return Math.floor((notAfter.getTime() - now.getTime()) / DAY_MS);
}

/** Décision `M6_CERT_EXPIRY` pour un certificat actif. */
export interface ExpiryDecision {
  daysLeft: number;
  /** Seuil d'alerte atteint ce jour (J-90, J-60, J-30, J-7) ou dépassé sous J-7. */
  alert: boolean;
  /** Mode direct à suspendre (J-7 ou moins). */
  suspendDirect: boolean;
}

/** Décide des alertes d'expiration (tâche quotidienne). */
export function expiryDecision(notAfter: Date, now: Date): ExpiryDecision {
  const daysLeft = daysUntilExpiry(notAfter, now);
  const suspendDirect = daysLeft <= M6_DIRECT_MODE_MIN_CERT_DAYS;
  const alert =
    suspendDirect || (M6_CERT_EXPIRY_ALERT_DAYS as readonly number[]).includes(daysLeft);
  return { daysLeft, alert, suspendDirect };
}

/** Coffre des clés privées AS2 (jamais en base, jamais journalisées). */
export interface M6KeyVault {
  getPrivateKeyPem(ref: string): Promise<string>;
}

/** Coffre en mémoire (développement, tests, bac à sable). */
export class InMemoryKeyVault implements M6KeyVault {
  private readonly keys = new Map<string, string>();
  put(ref: string, keyPem: string): void {
    this.keys.set(ref, keyPem);
  }
  async getPrivateKeyPem(ref: string): Promise<string> {
    const k = this.keys.get(ref);
    if (!k) throw new Error('m6.vault.key_not_found');
    return k;
  }
}

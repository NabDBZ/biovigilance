/**
 * Certificats AS2 (lot M6-05 ; REQ-M6-005, §6 `M6_CERT_EXPIRY`) : enregistrement d'un certificat
 * public (contrôles X.509 v3, DN complets, validité 1 à 3 ans ; empreinte seule dans l'audit),
 * alertes d'expiration (J-90, J-60, J-30, J-7 à `admin_system` et `regulatory_affairs`) et
 * suspension du mode `direct` à J-7. La clé privée reste dans le coffre (`keyVaultRef`).
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m6RegisterCertificateBodySchema,
  submissionCertificateExpiring,
  submissionCertificateRegistered,
  submissionChannelModeChanged,
} from '@biovigil/contracts/m6';
import { certificateProblems, expiryDecision, parseCertificatePem } from '@biovigil/gateway';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  write,
  type M6Platform,
} from '../common/platform.js';
import type { CertificateRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';

/** Vue d'un certificat (`m6CertificateViewSchema`). */
export function certificateView(c: CertificateRow) {
  return {
    id: c.id,
    purpose: c.purpose,
    environment: c.environment,
    subjectDn: c.subjectDn,
    issuerDn: c.issuerDn,
    serialNumber: c.serialNumber,
    fingerprintSha256: c.fingerprintSha256,
    notBefore: c.notBefore.toISOString(),
    notAfter: c.notAfter.toISOString(),
    ...(c.keyVaultRef ? { keyVaultRef: c.keyVaultRef } : {}),
    status: c.status,
  };
}

/** Résultat d'un passage de `M6_CERT_EXPIRY`. */
export interface CertificateExpiryReport {
  alerted: { certificateId: UUID; daysLeft: number }[];
  suspendedChannels: UUID[];
  expired: UUID[];
}

/** Certificats AS2. */
export class CertificateService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly systemContext: () => RequestContext,
  ) {}

  /** `POST /certificates`. */
  async register(ctx: RequestContext, raw: unknown): Promise<CertificateRow> {
    const body = parseM6Input(m6RegisterCertificateBodySchema, raw);
    let parsed;
    try {
      parsed = parseCertificatePem(body.pem);
    } catch {
      m6Fail('CERTIFICATE_INVALID', { problems: ['unreadable'] });
    }
    const problems = certificateProblems(parsed, this.p.clock.now());
    if (problems.length) m6Fail('CERTIFICATE_INVALID', { problems });
    return write(this.p, ctx, 'm6.certificate.manage', undefined, async (tctx) => {
      const stored = await this.p.storage.put(tctx, {
        bytes: new TextEncoder().encode(body.pem),
        mime: 'application/x-pem-file',
        filename: `${parsed.fingerprintSha256}.pem`,
      });
      const row: CertificateRow = {
        id: newId(this.p.clock),
        purpose: body.purpose,
        environment: body.environment,
        subjectDn: parsed.subjectDn,
        issuerDn: parsed.issuerDn,
        serialNumber: parsed.serialNumber,
        fingerprintSha256: parsed.fingerprintSha256,
        notBefore: parsed.notBefore,
        notAfter: parsed.notAfter,
        ...(body.keyVaultRef ? { keyVaultRef: body.keyVaultRef } : {}),
        publicCertRef: stored.fileId,
        status: 'active',
      };
      await this.store.insertCertificate(tctx, row);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('certificate', row.id),
        // Empreinte seulement (§12) : ni PEM, ni référence du coffre.
        after: {
          purpose: row.purpose,
          environment: row.environment,
          fingerprintSha256: row.fingerprintSha256,
          notAfter: row.notAfter.toISOString(),
        },
        reason: body.reason,
      });
      await publish(this.p, tctx, submissionCertificateRegistered, {
        certificateId: row.id,
        purpose: body.purpose,
        environment: body.environment,
      });
      return row;
    });
  }

  /** `GET /certificates`. */
  async list(ctx: RequestContext): Promise<CertificateRow[]> {
    await this.p.authz.assert(ctx, 'm6.channel.read');
    return this.store.listCertificates();
  }

  /** Tâche quotidienne `M6_CERT_EXPIRY` (REQ-M6-005). */
  async checkExpiry(): Promise<CertificateExpiryReport> {
    const ctx = this.systemContext();
    const now = this.p.clock.now();
    const report: CertificateExpiryReport = { alerted: [], suspendedChannels: [], expired: [] };
    for (const c of await this.store.listCertificates()) {
      if (c.status !== 'active') continue;
      const d = expiryDecision(c.notAfter, now);
      if (!d.alert) continue;
      await this.p.transactions.run(ctx, async (tctx) => {
        if (d.daysLeft < 0) {
          await this.store.updateCertificate(tctx, { ...c, status: 'expired' });
          report.expired.push(c.id);
        }
        for (const role of ['admin_system', 'regulatory_affairs']) {
          await this.p.tasks.create(tctx, {
            type: 'm6.certificate.renew',
            entity: m6Ref('certificate', c.id),
            assigneeRole: role,
            titleParams: { daysLeft: d.daysLeft },
            priority: d.suspendDirect ? 'critical' : 'high',
          });
        }
        await publish(this.p, tctx, submissionCertificateExpiring, {
          certificateId: c.id,
          notAfter: c.notAfter.toISOString(),
          daysLeft: d.daysLeft,
        });
        if (d.suspendDirect) {
          for (const ch of await this.store.listChannels()) {
            if (ch.mode !== 'direct') continue;
            if (ch.certificateId !== c.id && ch.partnerCertificateId !== c.id) continue;
            await this.store.saveChannel(tctx, { ...ch, mode: 'package' });
            await audit(this.p, tctx, {
              action: 'config_change',
              entity: m6Ref('channel_config', ch.id),
              before: { mode: 'direct' },
              after: { mode: 'package' },
              reason: `M6_CERT_EXPIRY : certificat à ${d.daysLeft} jour(s) de l'expiration`,
            });
            await publish(this.p, tctx, submissionChannelModeChanged, {
              channel: ch.channel,
              authority: ch.authority,
              mode: 'package',
            });
            report.suspendedChannels.push(ch.id);
          }
        }
      });
      report.alerted.push({ certificateId: c.id, daysLeft: d.daysLeft });
    }
    return report;
  }
}

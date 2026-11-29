// M6-05 : certificats AS2 et coffre — REQ-M6-005 (X.509 v3, DN complets, validité 1 à 3 ans,
// alertes d'expiration et suspension du mode direct à J-7). Identités de test synthétiques.
import {
  InMemoryKeyVault,
  certificateProblems,
  expiryDecision,
  generateTestIdentity,
  parseCertificatePem,
} from '@biovigil/gateway';
import { beforeEach, describe, expect, it } from 'vitest';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const NOW = new Date('2026-12-04T15:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);

describe('M6-05 — certificats AS2', () => {
  let t: M6TestBed;
  beforeEach(async () => {
    t = createM6TestBed(NOW.toISOString());
    await t.enrollments.seedDefaults(t.system());
  });

  it('@REQ-M6-005 contrôles : X.509 v3, DN complets, validité de 1 à 3 ans', () => {
    const ok = parseCertificatePem(
      generateTestIdentity('BIOMED-SYNTH', { notBefore: daysAgo(1) }).certPem,
    );
    expect(ok.version).toBe(3);
    expect(ok.subjectDn).toContain('CN=BIOMED-SYNTH');
    expect(certificateProblems(ok, NOW)).toEqual([]);
    const short = parseCertificatePem(
      generateTestIdentity('X', { notBefore: daysAgo(1), days: 30 }).certPem,
    );
    expect(certificateProblems(short, NOW)).toEqual(['validity_too_short']);
    const long = parseCertificatePem(
      generateTestIdentity('X', { notBefore: daysAgo(1), days: 4 * 365 }).certPem,
    );
    expect(certificateProblems(long, NOW)).toEqual(['validity_too_long']);
    expect(certificateProblems({ ...ok, subjectDn: 'CN=X', version: 1 }, NOW)).toEqual([
      'not_x509_v3',
      'subject_incomplete',
    ]);
    expect(expiryDecision(new Date(NOW.getTime() + 60 * 86_400_000), NOW)).toEqual({
      daysLeft: 60,
      alert: true,
      suspendDirect: false,
    });
    expect(expiryDecision(new Date(NOW.getTime() + 61 * 86_400_000), NOW).alert).toBe(false);
  });

  it('enregistrement : empreinte seule dans l’audit, événement, doublon refusé, invalide refusé', async () => {
    const id = generateTestIdentity('BIOMED-SYNTH', { notBefore: daysAgo(1) });
    const vault = new InMemoryKeyVault();
    vault.put('vault://m6/as2-own-test', id.keyPem);
    const row = await t.certificates.register(t.as('admin_system'), {
      purpose: 'as2_own',
      environment: 'test',
      pem: id.certPem,
      keyVaultRef: 'vault://m6/as2-own-test',
      reason: 'Certificat d’essai (synthétique)',
    });
    expect(row.fingerprintSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await vault.getPrivateKeyPem(row.keyVaultRef!)).toBe(id.keyPem);
    const entry = t.core.audit.all().find((e) => e.entityId === row.id);
    const text = JSON.stringify(entry, (_k, v: unknown) => (typeof v === 'bigint' ? String(v) : v));
    expect(text).toContain(row.fingerprintSha256);
    expect(text).not.toContain('BEGIN CERTIFICATE');
    expect(text).not.toContain('vault://');
    expect(t.core.events.published().map((e) => e.name)).toContain(
      'submission.certificate.registered',
    );
    await expect(
      t.certificates.register(t.as('admin_system'), {
        purpose: 'as2_own',
        environment: 'test',
        pem: id.certPem,
        reason: 'doublon',
      }),
    ).rejects.toMatchObject({ details: { reason: 'CERTIFICATE_DUPLICATE' } });
    const bad = generateTestIdentity('X', { notBefore: daysAgo(1), days: 10 });
    await expect(
      t.certificates.register(t.as('admin_system'), {
        purpose: 'as2_own',
        environment: 'test',
        pem: bad.certPem,
        reason: 'x',
      }),
    ).rejects.toMatchObject({
      details: { reason: 'CERTIFICATE_INVALID', problems: ['validity_too_short'] },
    });
    await expect(
      t.certificates.register(t.as('regulatory_affairs'), {
        purpose: 'as2_own',
        environment: 'test',
        pem: id.certPem,
        reason: 'x',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('@REQ-M6-005 Scénario: Certificat près d’expirer', async () => {
    // Étant donné un certificat AS2 qui expire dans 7 jours
    const id = generateTestIdentity('BIOMED-SYNTH', {
      notBefore: new Date(NOW.getTime() - 358 * 86_400_000 + 3_600_000),
    });
    const cert = await t.certificates.register(t.as('admin_system'), {
      purpose: 'as2_own',
      environment: 'production',
      pem: id.certPem,
      reason: 'Certificat de production (synthétique)',
    });
    // Canal en mode direct (état simulé : la barrière est levée hors de ce test).
    const cfg = (await t.store.findChannel('CESG_AS2', 'HC_MHPD', 'production'))!;
    await t.core.transactions.run(t.system(), (tctx) =>
      t.store.saveChannel(tctx, { ...cfg, mode: 'direct', certificateId: cert.id }),
    );
    // Quand la règle M6_CERT_EXPIRY s'exécute
    const report = await t.certificates.checkExpiry();
    expect(report.alerted).toEqual([{ certificateId: cert.id, daysLeft: 7 }]);
    // Alors admin_system et regulatory_affairs reçoivent une alerte
    for (const role of ['admin_system', 'regulatory_affairs']) {
      const queue = await t.biz.tasks.myQueue(t.as(role), { includeRoleQueues: true });
      expect(queue.items.map((k) => k.type)).toContain('m6.certificate.renew');
    }
    const expiring = t.core.events
      .published()
      .find((e) => e.name === 'submission.certificate.expiring');
    expect(expiring?.payload).toMatchObject({ certificateId: cert.id, daysLeft: 7 });
    // Et le mode "direct" du canal est suspendu
    expect(report.suspendedChannels).toEqual([cfg.id]);
    expect((await t.store.getChannel(cfg.id))!.mode).toBe('package');
    expect(t.core.events.published().map((e) => e.name)).toContain(
      'submission.channel.mode_changed',
    );
  });
});

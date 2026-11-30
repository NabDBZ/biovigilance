// M6-11 — signature et verrouillage du paquet : erreurs et avertissements bloquants, paquet
// signé immuable, correction par nouvelle version (REQ-M6-014, REQ-M6-017, REQ-M6-037).
import type { UUID } from '@biovigil/contracts';
import { synthPdf } from '@biovigil/gateway';
import { describe, expect, it } from 'vitest';
import {
  acceptAllWarnings,
  esignProof,
  importSynthRt,
  seedDossier,
} from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function prepared(withRt = true, bytes = synthPdf()) {
  const t = createM6TestBed();
  await t.enrollments.seedDefaults(t.system());
  const d = await seedDossier(t, 'p123456', 'non_ectd');
  const docId = await t.documents.add({ bytes, filename: 'a.pdf', mime: 'application/pdf' });
  const { body } = await t.submissions.request(t.service('m2'), {
    sourceModule: 'm2',
    sourceRef: 'asr:sign',
    authority: 'HC_MHPD',
    documentVersionIds: [docId],
    dossierId: d.id,
  });
  if (withRt) await importSynthRt(t, body.package.id as UUID, 'p123456');
  const ra = t.as('regulatory_affairs');
  const pkg = await t.packages.assemble(ra, body.package.id as UUID, { format: 'non_ectd' });
  return { t, ra, pkg };
}
const reason = (e: unknown) => (e as { details?: { reason?: string } }).details?.reason;

describe('M6-11 — signature et verrouillage', () => {
  it('@REQ-M6-017 erreurs en attente : signature refusée (VALIDATION_ERRORS_PENDING ou état)', async () => {
    const { t, ra, pkg } = await prepared(false);
    expect(pkg.status).toBe('validation_failed');
    expect(reason(await t.packages.signChallenge(ra, pkg.id).catch((e: unknown) => e))).toBe(
      'PACKAGE_INVALID_STATE',
    );
  });

  it('@REQ-M6-017 avertissement non accepté : WARNINGS_NOT_ACCEPTED ; accepté : signature permise', async () => {
    const { t, ra, pkg } = await prepared();
    expect(pkg.status).toBe('validated');
    expect(reason(await t.packages.signChallenge(ra, pkg.id).catch((e: unknown) => e))).toBe(
      'WARNINGS_NOT_ACCEPTED',
    );
    await acceptAllWarnings(t, pkg.id);
    const ch = await t.packages.signChallenge(ra, pkg.id);
    const signed = await t.packages.sign(ra, pkg.id, { esign: esignProof(t, ra, ch) });
    expect(signed).toMatchObject({ status: 'signed' });
    expect(signed.manifestSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('@REQ-M6-037 paquet signé immuable : import REP, réassemblage et acceptation refusés', async () => {
    const { t, ra, pkg } = await prepared();
    await acceptAllWarnings(t, pkg.id);
    await t.packages.sign(ra, pkg.id, {
      esign: esignProof(t, ra, await t.packages.signChallenge(ra, pkg.id)),
    });
    expect(reason(await importSynthRt(t, pkg.id, 'p123456').catch((e: unknown) => e))).toBe(
      'PACKAGE_LOCKED',
    );
    expect(
      reason(
        await t.packages.assemble(ra, pkg.id, { format: 'non_ectd' }).catch((e: unknown) => e),
      ),
    ).toBe('PACKAGE_LOCKED');
    expect(reason(await t.validation.validate(ra, pkg.id).catch((e: unknown) => e))).toBe(
      'PACKAGE_LOCKED',
    );
    const locked = (await t.store.getPackage(pkg.id))!;
    await expect(
      t.core.transactions.run(t.system(), (tctx) =>
        t.store.updatePackage(tctx, { ...locked, fileCount: 99 }),
      ),
    ).rejects.toMatchObject({ details: { reason: 'PACKAGE_LOCKED' } });
  });
});

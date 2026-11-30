// M6-19 — télécopieur : page de garde sans PII, aucun numéro préréglé, aucun envoi réel par
// défaut, saisie manuelle consignée avec rapport, doublure rapprochée. REQ-M6-024.
import { createHash } from 'node:crypto';
import { M6_FLAG_FAX_PROVIDER } from '@biovigil/contracts/m6';
import { RecordingFaxTransport } from '@biovigil/gateway';
import { describe, expect, it } from 'vitest';
import { queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const CV = { authority: 'HC_CV' as const, channel: 'fax' as const, sourceModule: 'm1' as const };

async function bed(fax?: RecordingFaxTransport) {
  const t = createM6TestBed('2026-12-04T15:00:00Z', fax ? { faxTransport: fax } : {});
  await t.enrollments.seedDefaults(t.system());
  return t;
}

describe('M6-19 — télécopieur', () => {
  it('@REQ-M6-024 par défaut : page de garde en WORM, aucun numéro, aucun envoi', async () => {
    const t = await bed();
    const { transmissionId } = await queueOffCesg(t, CV);
    await t.transmissions.dispatch(transmissionId);
    const tr = (await t.store.getTransmission(transmissionId))!;
    expect(tr).toMatchObject({ status: 'manual_pending', mode: 'package' });
    expect(tr.artifactSha256).toMatch(/^[0-9a-f]{64}$/);
    const a = await t.offCesg.assistance(t.as('regulatory_affairs'), transmissionId);
    expect(a).toMatchObject({ kind: 'fax', automated: false, recipients: [] });
    expect(a.checklist.find((c) => c.key === 'configure_fax_number')?.done).toBe(false);
  });

  it('@REQ-M6-024 saisie manuelle : le rapport de transmission est obligatoire et consigné', async () => {
    const t = await bed();
    const { transmissionId, signer } = await queueOffCesg(t, CV);
    await t.transmissions.dispatch(transmissionId);
    const bytes = new TextEncoder().encode('RAPPORT SYNTH 1 page OK');
    const f = await t.core.storage.put(t.system(), {
      bytes,
      mime: 'text/plain',
      filename: 'rapport.txt',
    });
    const file = { fileId: f.fileId, sha256: createHash('sha256').update(bytes).digest('hex') };
    const base = { sentAt: t.clock.now().toISOString(), ackFiles: [] };
    await expect(
      t.manual.record(signer, transmissionId, {
        ...base,
        proofs: [{ kind: 'manual_note', file }],
      }),
    ).rejects.toMatchObject({ details: { reason: 'FAX_REPORT_REQUIRED' } });
    const done = await t.manual.record(signer, transmissionId, {
      ...base,
      proofs: [{ kind: 'fax_report', file }],
    });
    expect(done.transmission.status).toBe('manual_recorded');
    expect((await t.store.listProofs(transmissionId)).map((p) => p.kind)).toEqual(['fax_report']);
  });

  it('@REQ-M6-024 doublure : envoi seulement avec le flag, un numéro valide ; rapport en échec signalé', async () => {
    const ok = new RecordingFaxTransport();
    const t = await bed(ok);
    const cfg = (await t.store.listChannels()).find(
      (c) => c.channel === 'fax' && c.authority === 'HC_CV' && c.environment === 'production',
    )!;
    const admin = t.as('admin_system');
    await expect(
      t.channelConfig.update(admin, cfg.id, { recipients: { faxNumbers: ['12'] }, reason: 'r' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await t.channelConfig.update(admin, cfg.id, {
      recipients: { faxNumbers: ['(555) 010-0199'] },
      reason: 'Numéro synthétique (essai)',
    });
    const first = await queueOffCesg(t, CV);
    await t.transmissions.dispatch(first.transmissionId);
    expect(ok.sent).toHaveLength(0); // flag non approuvé
    t.core.settings.setFlagForTest(M6_FLAG_FAX_PROVIDER, true);
    const second = await queueOffCesg(t, CV);
    await t.transmissions.dispatch(second.transmissionId);
    expect(ok.sent).toEqual([expect.objectContaining({ to: '15550100199' })]);
    expect((await t.store.getTransmission(second.transmissionId))!.status).toBe('manual_recorded');
  });

  it('@REQ-M6-024 rapport du fournisseur en échec : transmission non enregistrée', async () => {
    const bad = new RecordingFaxTransport(() => new Date(), 'failed');
    const t = await bed(bad);
    const cfg = (await t.store.listChannels()).find(
      (c) => c.channel === 'fax' && c.authority === 'HC_CV' && c.environment === 'production',
    )!;
    await t.channelConfig.update(t.as('admin_system'), cfg.id, {
      recipients: { faxNumbers: ['5550100199'] },
      reason: 'r',
    });
    t.core.settings.setFlagForTest(M6_FLAG_FAX_PROVIDER, true);
    const { transmissionId } = await queueOffCesg(t, CV);
    await t.transmissions.dispatch(transmissionId);
    expect((await t.store.getTransmission(transmissionId))!.status).toBe('manual_pending');
  });
});

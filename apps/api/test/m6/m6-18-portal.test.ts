// M6-18 — portail assisté (CSPS du BSC, pénuries, INESSS) : tâche assistée sans saisie
// automatisée, preuve et numéro de confirmation obligatoires, échéance d'un jour ouvrable,
// responsable `qp_rsd` pour le BSC. REQ-M6-029, REQ-M6-032.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function proofFile(t: M6TestBed, text: string) {
  const bytes = new TextEncoder().encode(text);
  const f = await t.core.storage.put(t.system(), {
    bytes,
    mime: 'application/pdf',
    filename: 'confirmation.pdf',
  });
  return { fileId: f.fileId, sha256: createHash('sha256').update(bytes).digest('hex') };
}

async function bed() {
  const t = createM6TestBed('2026-12-04T15:00:00Z');
  await t.enrollments.seedDefaults(t.system());
  return t;
}

describe('M6-18 — portail assisté', () => {
  it('@REQ-M6-029 BSC : tâche assistée, responsable qp_rsd, aucune URL préréglée', async () => {
    const t = await bed();
    const { transmissionId } = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'portal',
      signerRoles: ['qp_rsd'],
    });
    await t.transmissions.dispatch(transmissionId);
    const tr = (await t.store.getTransmission(transmissionId))!;
    expect(tr).toMatchObject({ status: 'manual_pending', mode: 'package' });
    expect(tr.artifactSha256).toMatch(/^[0-9a-f]{64}$/);
    const a = await t.offCesg.assistance(t.as('regulatory_affairs'), transmissionId);
    expect(a).toMatchObject({ kind: 'portal', automated: false });
    expect(a.portalUrl).toBeUndefined();
    expect(a.checklist.map((c) => c.key)).toContain('login_official_representative');
    expect(a.acceptedProofKinds).toContain('portal_confirmation_pdf');
    expect(a.proofDueAt).toBeDefined();
  });

  it('@REQ-M6-029 la preuve exige un numéro de confirmation valide', async () => {
    const t = await bed();
    const { transmissionId, signer } = await queueOffCesg(t, {
      authority: 'HC_OCS',
      channel: 'portal',
      signerRoles: ['qp_rsd'],
    });
    await t.transmissions.dispatch(transmissionId);
    const file = await proofFile(t, '%PDF-1.7 SYNTH confirmation');
    const body = (confirmationNumber?: string) => ({
      sentAt: t.clock.now().toISOString(),
      proofs: [
        {
          kind: 'portal_confirmation_pdf' as const,
          file,
          ...(confirmationNumber ? { confirmationNumber } : {}),
        },
      ],
      ackFiles: [],
    });
    await expect(t.manual.record(signer, transmissionId, body())).rejects.toMatchObject({
      details: { reason: 'CONFIRMATION_NUMBER_REQUIRED' },
    });
    await expect(t.manual.record(signer, transmissionId, body('!!'))).rejects.toMatchObject({
      details: { reason: 'CONFIRMATION_NUMBER_REQUIRED' },
    });
    const done = await t.manual.record(signer, transmissionId, body('CSPS-2026-000123'));
    expect(done.transmission.status).toBe('manual_recorded');
    const proofs = await t.store.listProofs(transmissionId);
    expect(proofs[0]).toMatchObject({ confirmationNumber: 'CSPS-2026-000123' });
  });

  it('@REQ-M6-032 pénuries et INESSS : responsable regulatory_affairs, liste propre au portail', async () => {
    const t = await bed();
    const s = await queueOffCesg(t, {
      authority: 'HC_SHORTAGES',
      channel: 'portal',
      sourceModule: 'm4',
    });
    await t.transmissions.dispatch(s.transmissionId);
    const a = await t.offCesg.assistance(t.as('regulatory_affairs'), s.transmissionId);
    expect(a.checklist.map((c) => c.key)).toContain('check_password_age');
    const i = await queueOffCesg(t, { authority: 'INESSS', channel: 'portal', sourceModule: 'm5' });
    await t.transmissions.dispatch(i.transmissionId);
    const b = await t.offCesg.assistance(t.as('regulatory_affairs'), i.transmissionId);
    expect(b.checklist.map((c) => c.key)).not.toContain('check_password_age');
  });
});

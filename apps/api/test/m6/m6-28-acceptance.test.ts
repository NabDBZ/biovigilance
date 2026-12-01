// M6-28 — tests d'acceptation M6 : exigences `confirmé` qui n'avaient pas encore de test.
// REQ-M6-004, 020, 026, 027, 031, 033, 034, 035. Données synthétiques ; aucune adresse réelle.
import {
  M6_CHANNELS_BY_AUTHORITY,
  M6_CONTACT_ROLES,
  M6_ENROLLMENT_KINDS,
} from '@biovigil/contracts/m6';
import { missingEnrollments } from '@biovigil/gateway';
import { describe, expect, it } from 'vitest';
import { queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function bed() {
  const t = createM6TestBed('2027-02-10T15:00:00Z');
  await t.enrollments.seedDefaults(t.system());
  return t;
}

/** Aucune adresse ni numéro réel préréglé : destinataires vides, assistance à configurer. */
async function assertNothingPreset(t: Awaited<ReturnType<typeof bed>>, transmissionId: string) {
  const a = await t.offCesg.assistance(t.as('regulatory_affairs'), transmissionId as never);
  expect(a.recipients).toEqual([]);
  expect(a.automated).toBe(false);
  return a;
}

describe('M6-28 — exigences confirmées', () => {
  it('@REQ-M6-004 la lettre de non-répudiation est un préalable du mode direct (FDA seulement)', async () => {
    const t = await bed();
    const missing = missingEnrollments({
      channel: 'CESG_AS2',
      environment: 'production',
      enrollments: await t.store.listEnrollments(),
      now: t.clock.now(),
    });
    expect(missing).toContain('fda_lnr');
    // Aucune lettre d'autorisation n'est suivie pour Santé Canada : seule la démarche FDA existe.
    expect(M6_ENROLLMENT_KINDS.filter((k) => /lnr|letter|authorization/.test(k))).toEqual([
      'fda_lnr',
    ]);
    const gate = await t.enrollments.evaluateGate('CESG_AS2', 'HC_MHPD', 'production');
    expect(gate.allowed).toBe(false);
    expect(gate.missing).toContain('enrollment_in_production');
  });

  it('@REQ-M6-020 les lignes directrices ne sont fournies que sur demande : réception suivie, sans courriel automatique', async () => {
    const t = await bed();
    const e = await t.store.getEnrollment('guidance_documents_received', undefined);
    expect(e).toMatchObject({ status: 'not_started', evidenceDocumentIds: [] });
    // Passer à « production » exige une preuve (le courriel de réponse) : aucun contournement.
    await expect(
      t.enrollments.update(t.as('regulatory_affairs'), 'guidance_documents_received', {
        status: 'production',
        reason: 'Reçues',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    // Aucun envoi de courriel à Santé Canada au démarrage : transport désactivé, aucun canal ouvert.
    expect((await t.store.listChannels()).every((c) => !c.enabled)).toBe(true);
  });

  it('@REQ-M6-026 ASR : par le CESG avec le REP, jamais par courriel ; délai de la lettre porté par M2', async () => {
    const t = await bed();
    for (const authority of ['HC_MHPD', 'HC_PDD'] as const) {
      expect(M6_CHANNELS_BY_AUTHORITY[authority].some((c) => c.startsWith('CESG_'))).toBe(true);
    }
    expect(M6_CHANNELS_BY_AUTHORITY.HC_MHPD).not.toContain('email');
    const q = await t.submissions.request(t.service('m2'), {
      sourceModule: 'm2',
      sourceRef: 'asr:synth:2027',
      authority: 'HC_PDD',
      documentVersionIds: [
        await t.documents.add({
          bytes: new TextEncoder().encode('%PDF-1.7 SYNTH asr'),
          filename: 'asr.pdf',
          mime: 'application/pdf',
        }),
      ],
    });
    expect(q.body.submission.channel).toBe('CESG_USP');
    expect(q.body.deliveryMode).toBe('package');
    // Le paquet attend le XML REP (RT) : action suivante « numéro de dossier » puis « XML REP ».
    const board = await t.board.board(t.as('regulatory_affairs'), { section: 'submissions' });
    expect(board.items[0]).toMatchObject({ nextAction: 'request_dossier_id', authority: 'HC_PDD' });
  });

  it('@REQ-M6-027 avis de changement important : CESG avec le REP, sans courriel ni lettre', async () => {
    const t = await bed();
    await expect(
      t.submissions.request(t.service('m2'), {
        sourceModule: 'm2',
        sourceRef: 'sccr:synth:1',
        authority: 'HC_MHPD',
        channelHint: 'email',
        documentVersionIds: [
          await t.documents.add({
            bytes: new TextEncoder().encode('%PDF-1.7 SYNTH avis'),
            filename: 'avis.pdf',
            mime: 'application/pdf',
          }),
        ],
      }),
    ).rejects.toMatchObject({ details: { reason: 'CHANNEL_NOT_ALLOWED' } });
  });

  it('@REQ-M6-031 rappel : formulaire FRM-0356 par courriel à l’Unité Est, sans adresse préréglée', async () => {
    const t = await bed();
    expect(M6_CHANNELS_BY_AUTHORITY.HC_ROEB).toEqual(['email', 'fax', 'mail']);
    const q = await queueOffCesg(t, {
      authority: 'HC_ROEB',
      channel: 'email',
      signerRoles: ['qp_rsd'],
    });
    await t.transmissions.dispatch(q.transmissionId);
    const a = await assertNothingPreset(t, q.transmissionId);
    expect(a.kind).toBe('email');
    expect(a.checklist.map((c) => c.key)).toContain('configure_recipients');
    const tr = (await t.store.getTransmission(q.transmissionId))!;
    expect(tr.status).toBe('manual_pending');
    expect(tr.artifactSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('@REQ-M6-033 INESSS : dépôt par le portail, gestionnaire des accès désigné, démarche suivie', async () => {
    const t = await bed();
    expect(M6_CHANNELS_BY_AUTHORITY.INESSS[0]).toBe('portal');
    expect(await t.store.getEnrollment('inesss_portal', undefined)).toMatchObject({
      status: 'not_started',
    });
    const q = await queueOffCesg(t, { authority: 'INESSS', channel: 'portal', sourceModule: 'm5' });
    await t.transmissions.dispatch(q.transmissionId);
    const a = await assertNothingPreset(t, q.transmissionId);
    expect(a).toMatchObject({ kind: 'portal' });
    expect(a.portalUrl).toBeUndefined();
    expect(a.checklist.map((c) => c.key)).toContain('record_confirmation_number');
    // Le gestionnaire des accès est un rôle de contact réglementaire désigné.
    expect(M6_CONTACT_ROLES).toContain('inesss_access_manager');
  });

  it('@REQ-M6-034 RAMQ : formulaires 4081 et 4081-1 par courriel (Excel en pièce jointe), aucun envoi réel', async () => {
    const t = await bed();
    expect(M6_CHANNELS_BY_AUTHORITY.RAMQ).toContain('email');
    const q = await queueOffCesg(t, { authority: 'RAMQ', channel: 'email', sourceModule: 'm5' });
    await t.transmissions.dispatch(q.transmissionId);
    const a = await assertNothingPreset(t, q.transmissionId);
    expect(a.acceptedProofKinds).toEqual(['eml', 'email_headers', 'auto_reply']);
    expect(a.artifact?.mime).toBe('message/rfc822');
    // Échéance de preuve : un jour ouvrable (la date limite du 1er mars est portée par M5).
    expect(a.proofDueAt).toBeDefined();
  });

  it('@REQ-M6-035 APP (pCPA) puis INESSS : soumission d’abord à l’APP par courriel, repli courriel INESSS', async () => {
    const t = await bed();
    expect(M6_CHANNELS_BY_AUTHORITY.pCPA).toEqual(['email']);
    expect(M6_CHANNELS_BY_AUTHORITY.INESSS).toContain('email');
    const q = await queueOffCesg(t, { authority: 'pCPA', channel: 'email', sourceModule: 'm5' });
    await t.transmissions.dispatch(q.transmissionId);
    const a = await assertNothingPreset(t, q.transmissionId);
    expect(a.kind).toBe('email');
    expect((await t.store.getTransmission(q.transmissionId))?.messageId).toMatch(
      /^<m6-[0-9a-f]{32}@biovigil\.invalid>$/,
    );
  });
});

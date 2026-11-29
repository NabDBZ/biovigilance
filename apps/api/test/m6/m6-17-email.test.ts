// M6-17 — canal courriel : .eml préparé (aucun envoi réel par défaut, QO-52), destinataires
// vides par défaut et validés, envoi par la doublure seulement si le flag est approuvé,
// réponse automatique rapprochée, alerte sans réponse après 1 h. REQ-M6-028, REQ-M6-024.
import { M6_FLAG_EMAIL_ENABLED } from '@biovigil/contracts/m6';
import { RecordingEmailTransport } from '@biovigil/gateway';
import { describe, expect, it } from 'vitest';
import { queueOffCesg } from '../../src/m6-submissions/test-support/fixtures.js';
import { createM6TestBed } from '../../src/m6-submissions/test-support/setup.js';

const BSC = { authority: 'HC_OCS' as const, channel: 'email' as const, signerRoles: ['qp_rsd'] };

async function bed(email?: RecordingEmailTransport) {
  const t = createM6TestBed('2026-12-04T15:00:00Z', email ? { emailTransport: email } : {});
  await t.enrollments.seedDefaults(t.system());
  return t;
}

describe('M6-17 — canal courriel', () => {
  it('@REQ-M6-028 par défaut : .eml préparé en WORM, Message-ID, tâche et preuve attendue ; aucun envoi', async () => {
    const t = await bed();
    const { transmissionId } = await queueOffCesg(t, BSC);
    expect(await t.transmissions.dispatch(transmissionId)).toMatchObject({ kind: 'manual' });
    const tr = (await t.store.getTransmission(transmissionId))!;
    expect(tr).toMatchObject({ status: 'manual_pending', mode: 'package' });
    expect(tr.messageId).toMatch(/^<m6-[0-9a-f]{32}@biovigil\.invalid>$/);
    expect(tr.artifactSha256).toMatch(/^[0-9a-f]{64}$/);
    const a = await t.offCesg.assistance(t.as('regulatory_affairs'), transmissionId);
    expect(a).toMatchObject({ kind: 'email', automated: false, recipients: [] });
    expect(a.checklist.find((c) => c.key === 'configure_recipients')?.done).toBe(false);
    expect(a.proofDueAt).toBeDefined();
    const eml = Buffer.from(
      await new Response(
        (await t.core.storage.get(t.system(), tr.artifactRef as never)).stream,
      ).arrayBuffer(),
    ).toString();
    const text =
      /charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/.exec(eml)?.[1] ??
      '';
    expect(Buffer.from(text.replace(/\r\n/g, ''), 'base64').toString('utf8')).toContain(
      'Aucun renseignement personnel',
    );
    expect(eml).not.toMatch(/^To:/m);
  });

  it('@REQ-M6-028 destinataires validés ; envoi par la doublure seulement avec le flag ; réponse automatique rapprochée', async () => {
    const email = new RecordingEmailTransport();
    const t = await bed(email);
    const cfg = (await t.store.listChannels()).find(
      (c) => c.channel === 'email' && c.authority === 'HC_OCS' && c.environment === 'production',
    )!;
    const admin = t.as('admin_system');
    await expect(
      t.channelConfig.update(admin, cfg.id, {
        recipients: { emails: ['pas-une-adresse'] },
        reason: 'r',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await t.channelConfig.update(admin, cfg.id, {
      recipients: { emails: ['licences.synth@exemple.test'] },
      reason: 'Adresse confirmée par écrit (démarche 9, synthétique)',
    });
    // Flag non approuvé : rien n'est envoyé.
    const first = await queueOffCesg(t, BSC);
    await t.transmissions.dispatch(first.transmissionId);
    expect(email.sent).toHaveLength(0);
    // Flag approuvé : la doublure reçoit le courriel, preuve .eml consignée.
    t.core.settings.setFlagForTest(M6_FLAG_EMAIL_ENABLED, true);
    const second = await queueOffCesg(t, BSC);
    await t.transmissions.dispatch(second.transmissionId);
    expect(email.sent).toHaveLength(1);
    const tr = (await t.store.getTransmission(second.transmissionId))!;
    expect(tr.status).toBe('manual_recorded');
    expect((await t.store.listProofs(tr.id)).map((p) => p.kind)).toEqual(['eml']);
    // Réponse automatique : rapprochée par In-Reply-To.
    const reply = `From: auto@exemple.test\r\nSubject: Accusé automatique\r\nMessage-ID: <r@exemple.test>\r\nIn-Reply-To: ${tr.messageId}\r\n\r\nReçu.`;
    const file = await t.core.storage.put(t.system(), {
      bytes: new TextEncoder().encode(reply),
      mime: 'message/rfc822',
      filename: 'reponse.eml',
    });
    const res = await t.acks.importFile(t.as('regulatory_affairs'), file);
    expect(res.ack).toMatchObject({ type: 'email_auto_reply', transmissionId: tr.id });
  });

  it('@REQ-M6-028 sans réponse automatique après 1 h : une alerte, une seule fois', async () => {
    const t = await bed(new RecordingEmailTransport());
    const cfg = (await t.store.listChannels()).find(
      (c) => c.channel === 'email' && c.authority === 'HC_OCS' && c.environment === 'production',
    )!;
    await t.channelConfig.update(t.as('admin_system'), cfg.id, {
      recipients: { emails: ['licences.synth@exemple.test'] },
      reason: 'r',
    });
    t.core.settings.setFlagForTest(M6_FLAG_EMAIL_ENABLED, true);
    const { transmissionId } = await queueOffCesg(t, BSC);
    await t.transmissions.dispatch(transmissionId);
    expect(await t.offCesg.checkEmailAutoReplies(t.system())).toEqual([]);
    t.clock.advance(61 * 60 * 1000);
    expect(await t.offCesg.checkEmailAutoReplies(t.system())).toEqual([transmissionId]);
    t.clock.advance(60 * 60 * 1000);
    expect(await t.offCesg.checkEmailAutoReplies(t.system())).toEqual([]);
  });

  it('@REQ-M6-024 courriel refusé pour Canada Vigilance', async () => {
    const t = await bed();
    await expect(
      queueOffCesg(t, { authority: 'HC_CV', channel: 'email', sourceModule: 'm1' }),
    ).rejects.toMatchObject({
      details: { reason: 'CHANNEL_NOT_ALLOWED' },
    });
  });
});

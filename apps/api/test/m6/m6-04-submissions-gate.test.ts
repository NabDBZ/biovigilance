// M6-04 : registre des démarches externes, barrière du mode direct (§11.1) et demande de
// soumission `POST /api/v1/m6/submissions` (INT-02). Données 100 % synthétiques.
import type { UUID } from '@biovigil/contracts';
import {
  M6_DIRECT_MODE_FLAG,
  m6CreateSubmissionResponseSchema,
  type M6CreateSubmissionBody,
} from '@biovigil/contracts/m6';
import { beforeEach, describe, expect, it } from 'vitest';
import { createM6TestBed, type M6TestBed } from '../../src/m6-submissions/test-support/setup.js';

async function rejects(
  p: Promise<unknown>,
): Promise<{ code: string; i18nKey: string; details: Record<string, unknown> }> {
  try {
    await p;
  } catch (e) {
    return e as { code: string; i18nKey: string; details: Record<string, unknown> };
  }
  throw new Error('rejet attendu');
}

describe('M6-04 — barrière du mode direct et demande de soumission', () => {
  let t: M6TestBed;
  let docId: UUID;

  beforeEach(async () => {
    t = createM6TestBed();
    await t.enrollments.seedDefaults(t.system());
    docId = await t.documents.add({
      bytes: new TextEncoder().encode('%PDF-1.7 SYNTH rapport'),
      filename: 'rapport.pdf',
      mime: 'application/pdf',
    });
  });

  const asr = (over: Partial<M6CreateSubmissionBody> = {}): M6CreateSubmissionBody => ({
    sourceModule: 'm2',
    sourceRef: 'asr:BIO-ASR-2026-000001',
    authority: 'HC_MHPD',
    documentVersionIds: [docId],
    ...over,
  });

  it('@REQ-M6-002 @REQ-M6-007 Scénario: Mode direct interdit sans inscription en production', async () => {
    // Étant donné l'inscription "fda_esg_account_prod" au statut "test_passed"
    await t.enrollments.update(t.as('regulatory_affairs'), 'fda_esg_account_prod', {
      status: 'test_passed',
      evidenceDocumentIds: [docId],
      reason: 'Envoi d’essai réussi (synthétique)',
    });
    const cfg = await t.store.findChannel('CESG_AS2', 'HC_MHPD', 'production');
    // Quand regulatory_affairs demande le mode "direct" pour "cesg_as2"
    const err = await rejects(
      t.enrollments.requestDirectMode(t.as('regulatory_affairs'), cfg!.id, 'Passage en direct'),
    );
    // Alors la demande est refusée avec la clé "m6.errors.enrollment_not_production"
    expect(err.i18nKey).toBe('m6.errors.enrollment_not_production');
    expect(err.details.reason).toBe('DIRECT_MODE_BLOCKED');
    expect(err.details.missing).toContain('enrollment_in_production');
    // Et le canal reste en mode "package"
    expect((await t.store.getChannel(cfg!.id))!.mode).toBe('package');
    expect(
      t.core.audit.all().some((e) => e.entityId === cfg!.id && e.action === 'config_change'),
    ).toBe(true);
  });

  it('@REQ-M6-022 la barrière tient sans qualification M7 même si P-01 et le flag sont levés', async () => {
    for (const kind of ['fda_esg_account_prod', 'fda_lnr', 'hc_rep_company_id'] as const) {
      await t.enrollments.update(t.as('regulatory_affairs'), kind, {
        status: 'production',
        evidenceDocumentIds: [docId],
        reason: 'Démarche terminée (synthétique)',
      });
    }
    t.core.settings.setFlagForTest(M6_DIRECT_MODE_FLAG, true);
    const gate = await t.enrollments.evaluateGate('CESG_AS2', 'HC_MHPD', 'production');
    expect(gate.allowed).toBe(false);
    expect(gate.missing).toEqual(['certificate_active', 'connector_qualified', 'dual_approval']);
    const cfg = await t.store.findChannel('CESG_AS2', 'HC_MHPD', 'production');
    const err = await rejects(
      t.enrollments.requestDirectMode(t.as('regulatory_affairs'), cfg!.id, 'Passage en direct'),
    );
    expect(err.i18nKey).toBe('m6.errors.certificate_not_active');
  });

  it('@REQ-M6-022 données de départ : canaux en mode package, désactivés, sans URL', async () => {
    const channels = await t.store.listChannels();
    expect(channels.length).toBeGreaterThan(20);
    expect(channels.every((c) => c.mode === 'package' && !c.enabled && !c.endpointUrl)).toBe(true);
    expect((await t.enrollments.seedDefaults(t.system())).channels).toBe(0);
  });

  it('INT-02 : demande par compte de service, mode paquet, idempotente sur sourceModule + sourceRef', async () => {
    const out = await t.submissions.request(t.service('m2'), asr());
    expect(out.status).toBe(201);
    const body = m6CreateSubmissionResponseSchema.parse(out.body);
    expect(body.deliveryMode).toBe('package');
    expect(body.directModeGate.allowed).toBe(false);
    expect(body.submission.channel).toBe('CESG_USP');
    expect(body.package.status).toBe('draft');
    expect(body.replayed).toBe(false);
    // REQ-M6-016 : sans dossier, tâche « Demander un numéro de dossier ».
    expect(body.dossierTaskId).toBeDefined();
    const events = t.core.events.published().map((e) => e.name);
    expect(events).toContain('submission.request.received');

    const again = await t.submissions.request(t.service('m2'), asr());
    expect(again.status).toBe(200);
    expect(again.body.replayed).toBe(true);
    expect(again.body.submission.id).toBe(body.submission.id);

    const conflict = await rejects(
      t.submissions.request(t.service('m2'), asr({ authority: 'HC_PDD' })),
    );
    expect(conflict.code).toBe('CONFLICT');
    expect(conflict.details.reason).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('INT-02 : réservé aux comptes de service du module source', async () => {
    const other = await rejects(t.submissions.request(t.service('m4'), asr()));
    expect(other.details.reason).toBe('SOURCE_MODULE_MISMATCH');
    const user = await rejects(t.submissions.request(t.as('regulatory_affairs'), asr()));
    expect(user.details.reason).toBe('SOURCE_MODULE_MISMATCH');
    const noPerm = await rejects(t.submissions.request(t.as('pv_specialist'), asr()));
    expect(noPerm.code).toBe('FORBIDDEN');
    const own = await t.submissions.request(
      t.as('regulatory_affairs'),
      asr({ sourceModule: 'm6', sourceRef: 'rep-co:2026-12' }),
    );
    expect(own.status).toBe(201);
  });

  it('refuse une version de document non figée', async () => {
    const draft = await t.documents.add({
      bytes: new Uint8Array([1, 2, 3]),
      filename: 'brouillon.pdf',
      mime: 'application/pdf',
      status: 'draft',
    });
    const err = await rejects(
      t.submissions.request(t.service('m2'), asr({ documentVersionIds: [draft] })),
    );
    expect(err.details.reason).toBe('DOCUMENT_VERSION_NOT_SIGNED');
  });

  it('@REQ-M6-024 @REQ-M6-025 Scénario: Repli télécopieur pour un ICSR sans inscription E2B', async () => {
    // Étant donné l'inscription "tpmo_e2b_prod" au statut "not_started"
    const sig = await t.biz.esign.createChallenge(t.as('pv_head'), {
      target: {
        kind: 'entity_snapshot',
        entity: { module: 'm6', type: 'submission', id: docId },
        snapshot: { icsrMessage: 'SYNTH', sha256: 'a'.repeat(64) },
      },
      meaning: 'submitted',
    });
    const idToken = t.biz.oidc.issueIdToken({
      sub: t.as('pv_head').actor.id,
      nonce: t.biz.esign.nonceOf(sig.challengeId) ?? '',
    });
    const signed = await t.biz.esign.sign(t.as('pv_head'), {
      challengeId: sig.challengeId,
      idToken,
    });
    // Quand M1 appelle POST /api/v1/m6/submissions pour un message E2B (autorité "HC_CV")
    const out = await t.submissions.request(t.service('m1'), {
      sourceModule: 'm1',
      sourceRef: 'icsr-message:019acb00-0000-7000-9000-00000000e2b1',
      authority: 'HC_CV',
      documentVersionIds: [docId],
      icsrMessageId: '019acb00-0000-7000-9000-00000000e2b1' as UUID,
      submittedSignatureId: signed.id,
    });
    // Alors une transmission "fax" vers Canada Vigilance est proposée
    expect(out.body.submission.channel).toBe('fax');
    expect(out.body.deliveryMode).toBe('package');
    // Et le canal "email" est refusé pour l'autorité "HC_CV"
    const err = await rejects(
      t.submissions.request(t.service('m1'), {
        sourceModule: 'm1',
        sourceRef: 'icsr-message:019acb00-0000-7000-9000-00000000e2b2',
        authority: 'HC_CV',
        channelHint: 'email',
        documentVersionIds: [docId],
      }),
    );
    expect(err.details.reason).toBe('CHANNEL_NOT_ALLOWED');
  });
});

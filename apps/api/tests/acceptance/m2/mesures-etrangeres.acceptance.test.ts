// Tests d'acceptation M2 (spec §13) — mesures prises à l'étranger (lot M2-16). Titres identiques à
// `mesures-etrangeres.feature`. Données 100 % synthétiques.
import { isBiovigilError, type RequestContext, type UUID } from '@biovigil/contracts';
import { m2DeadlineRule, m2ForeignActionSchema } from '@biovigil/contracts/m2';
import { describe, expect, it } from 'vitest';
import {
  createM2TestBed,
  SYNTH,
  type M2TestBed,
} from '../../../src/m2-safety/test-support/setup.js';

const ref = (id: string) => ({ module: 'm2' as const, type: 'm2_foreign_action', id: id as UUID });

async function authority(t: M2TestBed, code: string): Promise<UUID> {
  const id = `019ac700-0000-7000-8000-${code.length.toString(16).padStart(12, '0')}` as UUID;
  await t.core.transaction(t.as('pv_head'), (tctx) =>
    t.store.insert(tctx, 'foreignAuthority', {
      id,
      code,
      name: `SYNTH ${code}`,
      country: code === 'FDA' ? 'US' : 'EU',
      partA: true,
      partB: true,
      partC: true,
      humanDrugs: true,
      method: 'manual_web_review',
      sourceUrls: [],
      checkEveryHours: 24,
      hcListVersion: '2026-10-01',
      active: true,
      inactiveJustification: null,
      updatedAt: '2026-10-01T00:00:00.000Z',
      deletedAt: null,
      deletedReason: null,
    }),
  );
  return id;
}

async function measure(t: M2TestBed, code: string, awarenessAt: string) {
  return t.foreignActions.create(t.as('pv_specialist'), {
    authorityId: await authority(t, code),
    part: 'A',
    actionType: 'risk_communication',
    title: 'SYNTH : communication de risque fictive',
    country: code === 'FDA' ? 'US' : 'DE',
    substanceId: SYNTH.oxycodone,
    awarenessAt,
    awarenessSource: 'watch_run',
  });
}

async function signDoc(t: M2TestBed, ctx: RequestContext, documentId: UUID) {
  const v = (await t.biz.documents.get(ctx, documentId)).currentVersion;
  await t.biz.documents.submitForReview(ctx, v.id);
  const ch = await t.platform.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: v.id },
    meaning: 'approved',
  });
  await t.platform.esign.sign(ctx, t.proof(ctx, ch));
}

/** Mesure en portée, évaluée par le PSQ (risque grave lié à l'innocuité). */
async function inScope(t: M2TestBed, awarenessAt: string, isSignificantChange = false) {
  const fa = await measure(t, 'FDA', awarenessAt);
  await t.foreignActions.triage(t.as('pv_specialist'), fa.id as UUID, {
    applicability: 'in_scope',
    affectedPresentationIds: [SYNTH.din99999902],
  });
  await t.foreignActions.qhpAssessment(t.as('medical_reviewer'), fa.id as UUID, {
    seriousRisk: true,
    safetyRelated: true,
    gmpOrQuality: false,
    isSignificantChange,
    assessment: 'SYNTH : risque grave pertinent pour le Canada.',
  });
  return fa.id as UUID;
}

describe("Fonctionnalité: Mesures prises à l'étranger", () => {
  it("@REQ-M2-021 Scénario: Délai de 72 heures pendant le passage à l'heure d'été", async () => {
    const t = createM2TestBed('2027-03-12T15:30:00Z');
    // Étant donné une mesure FDA de partie A sur l'oxycodone connue le "2027-03-12T10:00:00-05:00"
    // Quand la mesure est créée
    const fa = await measure(t, 'FDA', '2027-03-12T15:00:00.000Z');
    expect(() => m2ForeignActionSchema.parse(fa)).not.toThrow();
    // Alors l'échéance "M2_HC_FOREIGN_ACTION_72H" est le "2027-03-15T11:00:00-04:00"
    const [dl] = await t.platform.deadlines.listForEntity(ref(fa.id));
    expect(dl?.rule).toBe('M2_HC_FOREIGN_ACTION_72H');
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-03-15T11:00:00-04:00'));
    // Et des rappels sont planifiés à H+24, H+48, H+60 et H+68
    const reminders = (m2DeadlineRule('M2_HC_FOREIGN_ACTION_72H')?.reminders ?? []).map((r) =>
      'afterDay0' in r ? r.afterDay0 : undefined,
    );
    expect(reminders).toEqual(expect.arrayContaining(['PT24H', 'PT48H', 'PT60H', 'PT68H']));
  });

  it('@REQ-M2-020 @REQ-M2-023 Scénario: Hors portée seulement avec motif et contre-signature', async () => {
    const t = createM2TestBed('2027-03-12T15:30:00Z');
    // Étant donné une mesure EMA qui vise un ingrédient actif différent
    const fa = await measure(t, 'EMA', '2027-03-12T15:00:00.000Z');
    const spec = t.as('pv_specialist');
    // Quand un "pv_specialist" la classe "out_of_scope" sans motif
    const err = await t.foreignActions
      .triage(spec, fa.id as UUID, { applicability: 'out_of_scope', affectedPresentationIds: [] })
      .catch((e: unknown) => e);
    // Alors la réponse est "422 VALIDATION"
    expect(isBiovigilError(err) && err.code).toBe('VALIDATION');
    // Quand il fournit le motif "different_active_ingredient" et une justification
    const ch = await t.foreignActions.signChallenge(spec, fa.id as UUID);
    const triaged = await t.foreignActions.triage(spec, fa.id as UUID, {
      applicability: 'out_of_scope',
      outOfScopeReason: 'different_active_ingredient',
      rationale: 'SYNTH : ingrédient actif différent de celui de nos produits.',
      affectedPresentationIds: [],
      esign: t.proof(spec, ch),
    });
    // Alors le statut reste "triaged" jusqu'à la contre-signature d'un PSQ
    expect(triaged.status).toBe('triaged');
    const psq = t.as('medical_reviewer');
    const ch2 = await t.foreignActions.signChallenge(psq, fa.id as UUID);
    const countersigned = await t.foreignActions.triage(psq, fa.id as UUID, {
      applicability: 'out_of_scope',
      outOfScopeReason: 'different_active_ingredient',
      rationale: 'SYNTH : contre-signature du PSQ.',
      affectedPresentationIds: [],
      esign: t.proof(psq, ch2),
    });
    expect(countersigned.status).toBe('not_applicable');
  });

  it('@REQ-M2-025 Scénario: Avis transmis même sans décision de suivi', async () => {
    const t = createM2TestBed('2027-05-01T14:00:00Z');
    // Étant donné une mesure en portée à 66 heures de son heure 0 sans décision de suivi
    const id = await inScope(t, '2027-05-01T13:00:00.000Z');
    t.clock.set(new Date('2027-05-04T07:00:00Z'));
    // Quand le pv_head approuve l'avis avec "followUpDecisionPending" à vrai
    const { documentId } = await t.foreignActions.notice(t.as('pv_specialist'), id, {
      followUpDecisionPending: true,
      combineWithSigChange: false,
    });
    await signDoc(t, t.as('pv_head'), documentId as UUID);
    // Alors l'avis contient la mention "décision à venir"
    const v = (await t.biz.documents.get(t.as('pv_head'), documentId as UUID)).currentVersion;
    expect(JSON.stringify(t.biz.documents.versionContent(v.id))).toContain('Décision à venir.');
    // Et après la soumission une échéance "M2_HC_FOREIGN_FOLLOWUP" est créée
    const out = await t.foreignActions.submit(t.as('regulatory_affairs'), id, {
      channel: 'esg_form',
    });
    expect(out.submissionId).toBeTruthy();
    const deadlines = await t.platform.deadlines.listForEntity(ref(id));
    expect(deadlines.map((d) => d.rule)).toContain('M2_HC_FOREIGN_FOLLOWUP');
    expect((await t.store.get('foreignAction', id))?.status).toBe('follow_up_pending');
    const notified = t.core.events.published('safety.foreign_action.notified');
    expect((notified[0]?.payload as { withinDeadline: boolean }).withinDeadline).toBe(true);
  });

  it('@REQ-M2-026 Scénario: Avis combiné avec le changement important', async () => {
    const t = createM2TestBed('2027-05-01T14:00:00Z');
    // Étant donné une mesure en portée que le PSQ qualifie aussi de changement important
    const id = await inScope(t, '2027-05-01T13:00:00.000Z', true);
    // Quand je génère l'avis avec "combineWithSigChange"
    const { documentId } = await t.foreignActions.notice(t.as('pv_specialist'), id, {
      followUpDecisionPending: false,
      combineWithSigChange: true,
    });
    // Alors un seul document est produit
    const [notice] = await t.store.find('notice', { foreignActionId: id });
    expect(notice?.documentId).toBe(documentId);
    expect(t.biz.documents.listAll().filter((d) => d.module === 'm2')).toHaveLength(1);
    // Et les deux échéances sont satisfaites par la même soumission
    await signDoc(t, t.as('pv_head'), documentId as UUID);
    const { submissionId } = await t.foreignActions.submit(t.as('regulatory_affairs'), id, {
      channel: 'esg_form',
    });
    expect((await t.store.get('notice', notice!.id))?.submissionId).toBe(submissionId);
    expect(t.m6Fake.requests).toHaveLength(1);
  });
});

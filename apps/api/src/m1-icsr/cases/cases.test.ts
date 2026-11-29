// M1-19 : service des cas versionné — machine à états §3.3 testée de façon exhaustive, copie à
// l'écriture, signatures reviewed/approved (OIDC frais), verrouillage immuable, suivis et
// amendements. REQ-M1-007, REQ-M1-008, REQ-M1-014, REQ-M1-015, REQ-M1-031, REQ-M1-032,
// REQ-M1-037. Données synthétiques.
import { CASE_STATUSES, type CaseStatus } from '@biovigil/contracts/m1';
import { describe, expect, it } from 'vitest';
import { containsCanary, dump } from '../test-support/canary.js';
import {
  SYNTH_MEDDRA,
  caseWithSections,
  fullSections,
  recordDecision,
  signVersion,
  toMedicalReview,
  validIntake,
} from '../test-support/cases.js';
import { createM1TestBed, type M1TestBed } from '../test-support/setup.js';
import { buildSnapshot, canonicalJson, snapshotHash } from './snapshot.js';
import {
  CASE_TRANSITIONS,
  EDITABLE_STATUSES,
  VERSIONABLE_STATUSES,
  findTransition,
  versionStatusFor,
} from './state-machine.js';

/** Transitions du §3.3 (source : tableau de la spec), sous la forme « de→vers ». */
const SPEC_EDGES = [
  'data_entry→coding',
  'coding→triage',
  'triage→medical_review',
  'medical_review→approval',
  'medical_review→data_entry',
  'approval→closed_pending_followup',
  'approval→submission_pending',
  'submission_pending→submitted',
  'submitted→acknowledged',
  'submitted→submission_rejected',
  'submission_rejected→submission_pending',
  'acknowledged→data_entry',
  'closed_pending_followup→data_entry',
  'acknowledged→nullification_pending',
  'nullification_pending→nullified',
  'acknowledged→closed',
  'closed_pending_followup→closed',
  'closed→data_entry',
];

async function errorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return dump(e);
  }
  throw new Error('aurait dû échouer');
}

/** Cas approuvé et verrouillé, puis soumis et accusé (transitions système). */
async function acknowledgedCase(t: M1TestBed) {
  const st = await caseWithSections(t);
  await toMedicalReview(t, st.case.id);
  await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
  await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
  const system = t.core.context({ actor: { kind: 'system', roles: [] } });
  await t.cases.systemTransition(system, st.case.id, 'submitted', 'M6 sent');
  await t.cases.systemTransition(system, st.case.id, 'acknowledged', 'ACK AA/CA');
  return st.case.id;
}

describe('M1-19 machine à états du cas (table, exhaustive)', () => {
  it('contient exactement les 18 transitions du §3.3', () => {
    expect(CASE_TRANSITIONS.map((d) => `${d.from}→${d.to}`).sort()).toEqual([...SPEC_EDGES].sort());
  });

  it('refuse toutes les autres paires d’états (13 × 13)', () => {
    let refused = 0;
    for (const from of CASE_STATUSES) {
      for (const to of CASE_STATUSES) {
        const def = findTransition(from, to);
        expect(Boolean(def), `${from}→${to}`).toBe(SPEC_EDGES.includes(`${from}→${to}`));
        if (!def) refused += 1;
      }
    }
    expect(refused).toBe(13 * 13 - SPEC_EDGES.length);
  });

  it('réserve les transitions M6 et ACK au système et exige une permission ailleurs', () => {
    for (const d of CASE_TRANSITIONS) {
      if (d.mode === 'system') expect(d.permission, `${d.from}→${d.to}`).toBeNull();
      else expect(d.permission, `${d.from}→${d.to}`).toMatch(/^m1\./);
    }
    expect([...VERSIONABLE_STATUSES].sort()).toEqual([
      'acknowledged',
      'closed',
      'closed_pending_followup',
    ]);
    expect(EDITABLE_STATUSES).not.toContain('approval');
    const statuses = CASE_STATUSES.map((s) => versionStatusFor(s as CaseStatus));
    expect(statuses.filter((s) => s === 'draft')).toHaveLength(3);
  });
});

describe('M1-19 service des cas', () => {
  it('@REQ-M1-037 crée le cas depuis un intake valide : numéro, C.1.1, C.1.8.1, version 1 initiale', async () => {
    const t = createM1TestBed();
    const intakeId = await validIntake(t, { specialSituations: ['overdose'] });
    const st = await t.cases.createFromIntake(t.as('pv_specialist'), intakeId, {
      meddraVersion: SYNTH_MEDDRA,
    });
    expect(st.case.caseNumber).toBe('BIO-ICSR-2027-000001');
    expect(st.case.safetyReportId).toMatch(/^CA-BIOMED-[0-9]{10}$/);
    expect(st.case.worldwideUid).toBe(st.case.safetyReportId);
    expect(st.version).toMatchObject({ versionNo: 1, kind: 'initial', status: 'draft' });
    expect(st.version.day0At).toBe(st.case.day0At);
    expect(st.sections.flags).toEqual([{ situation: 'overdose' }]);
    expect((await t.repo.getIntake(intakeId))?.status).toBe('linked_new_case');
    await expect(
      t.cases.createFromIntake(t.as('pv_specialist'), intakeId, { meddraVersion: SYNTH_MEDDRA }),
    ).rejects.toThrow();
    await t.core.flush();
    expect(t.core.events.published('icsr.case.created')[0]?.payload).toMatchObject({
      caseId: st.case.id,
      caseNumber: 'BIO-ICSR-2027-000001',
    });
  });

  it('conserve le C.1.8.1 d’un partenaire', async () => {
    const t = createM1TestBed();
    const intakeId = await validIntake(t, { channel: 'partner' });
    const st = await t.cases.createFromIntake(t.as('pv_specialist'), intakeId, {
      meddraVersion: SYNTH_MEDDRA,
      worldwideUid: 'IN-SYNTHPHARMA-000042',
      firstSender: 2,
    });
    expect(st.case.worldwideUid).toBe('IN-SYNTHPHARMA-000042');
  });

  it('chiffre les PII des sections ; audit et événements sans PII en clair', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    expect(st.sections.patient?.initialsHmac).toMatch(/^[0-9a-f]{64}$/);
    expect(Buffer.from(st.sections.reporters[0]!.givenName!).toString()).not.toContain(
      'SYNTHCANARY',
    );
    await t.core.flush();
    expect(containsCanary(t.core.audit.all())).toBe(false);
    expect(containsCanary(t.core.events.outboxEntries())).toBe(false);
    expect(t.core.events.published('icsr.case.updated')[0]?.payload).toMatchObject({
      changedSections: ['C', 'D', 'E', 'G', 'H'],
    });
  });

  it('@REQ-M1-007 Interdiction de déclasser la gravité du déclarant (opinion de Biomed en H.4)', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    const msg = await errorOf(
      t.cases.patchVersion(t.as('medical_reviewer'), st.case.id, 1, {
        reactions: [
          {
            seq: 1,
            verbatim: 'SYNTH somnolence importante',
            verbatimLanguage: 'fre',
            term: (fullSections().reactions as { term: unknown }[])[0]!.term,
            seriousHospital: false,
            seriousnessSource: 'company',
          },
        ],
      }),
    );
    expect(msg).toContain('reporter_seriousness_downgrade');
    expect(msg).toContain('H.4');
  });

  it('contrôle les champs E2B obligatoires et le codage MedDRA avant de progresser', async () => {
    const t = createM1TestBed();
    const intakeId = await validIntake(t);
    const st = await t.cases.createFromIntake(t.as('pv_specialist'), intakeId, {
      meddraVersion: SYNTH_MEDDRA,
    });
    expect(
      await errorOf(t.cases.transition(t.as('pv_specialist'), st.case.id, 1, 'coding')),
    ).toContain('e2b_required_fields');
    await t.cases.patchVersion(
      t.as('pv_specialist'),
      st.case.id,
      1,
      fullSections({
        reactions: [
          {
            seq: 1,
            verbatim: 'SYNTH',
            verbatimLanguage: 'fre',
            term: {
              meddraVersion: '28.1',
              lltCode: 10041349,
              ptCode: 10041349,
              primarySocCode: 10029205,
            },
            seriousnessSource: 'reporter',
          },
        ],
      }),
    );
    await t.cases.transition(t.as('pv_specialist'), st.case.id, 1, 'coding');
    expect(
      await errorOf(t.cases.transition(t.as('pv_specialist'), st.case.id, 1, 'triage')),
    ).toContain('meddra_not_fully_coded');
    // Saut d'état interdit.
    expect(await errorOf(t.cases.transition(t.as('pv_head'), st.case.id, 1, 'approval'))).toContain(
      'case_transition',
    );
  });

  it('@REQ-M1-031 @REQ-M1-032 parcours complet : revue, approbation signées, verrouillage immuable', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toMedicalReview(t, st.case.id);
    expect((await t.cases.state(st.case.id)).version.status).toBe('in_review');
    // Un spécialiste ne peut pas signer la revue.
    await expect(
      signVersion(t, t.as('pv_specialist'), st.case.id, 1, 'reviewed'),
    ).rejects.toThrow();
    const reviewed = await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
    expect(reviewed).toMatchObject({ locked: false, status: 'approval' });
    await expect(
      signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'approved'),
    ).rejects.toThrow();
    const approved = await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
    expect(approved).toMatchObject({ locked: true, status: 'submission_pending' });
    const locked = await t.cases.state(st.case.id);
    expect(locked.version.status).toBe('locked');
    expect(locked.version.snapshotSha256).toBe(
      snapshotHash(buildSnapshot(locked.case, { ...locked.version }, locked.sections)),
    );
    expect(canonicalJson(locked.version.snapshot as never)).not.toContain('SYNTHCANARY');
    // Immuable : aucun correctif, aucune transition manuelle de saisie.
    expect(
      await errorOf(t.cases.patchVersion(t.as('pv_specialist'), st.case.id, 1, fullSections())),
    ).toMatch(/version_locked|case_not_editable/);
    await t.core.flush();
    const [evt] = t.core.events.published('icsr.case.version_locked');
    expect(evt?.payload).toMatchObject({
      caseId: st.case.id,
      versionNo: 1,
      meddraVersion: SYNTH_MEDDRA,
      ptCodes: [10041349],
    });
  });

  it('refuse une signature si la version a changé depuis le défi (HASH_MISMATCH)', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toMedicalReview(t, st.case.id);
    const ctx = t.as('medical_reviewer');
    const challenge = await t.cases.signChallenge(ctx, st.case.id, 1, 'reviewed');
    await t.cases.patchVersion(ctx, st.case.id, 1, {
      narrative: { narrativeEn: 'SYNTH narrative modified after the challenge.' },
    });
    const idToken = t.biz.oidc.issueIdToken({
      sub: ctx.actor.id,
      nonce: t.biz.esign.nonceOf(challenge.challengeId) ?? '',
    });
    expect(
      await errorOf(
        t.cases.sign(ctx, st.case.id, 1, {
          meaning: 'reviewed',
          esign: { challengeId: challenge.challengeId, idToken },
        }),
      ),
    ).toContain('HASH_MISMATCH');
  });

  it('refuse une signature sans MFA ou avec une authentification trop ancienne', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toMedicalReview(t, st.case.id);
    const ctx = t.as('medical_reviewer');
    for (const bad of [{ amr: ['pwd'] }, { authAgeSeconds: 600 }]) {
      const c = await t.cases.signChallenge(ctx, st.case.id, 1, 'reviewed');
      const idToken = t.biz.oidc.issueIdToken({
        sub: ctx.actor.id,
        nonce: t.biz.esign.nonceOf(c.challengeId) ?? '',
        ...bad,
      });
      await expect(
        t.cases.sign(ctx, st.case.id, 1, {
          meaning: 'reviewed',
          esign: { challengeId: c.challengeId, idToken },
        }),
      ).rejects.toThrow();
    }
    expect((await t.cases.state(st.case.id)).case.status).toBe('medical_review');
  });

  it('@REQ-M1-008 Cas sollicité sans causalité : la transition vers « approval » est refusée', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(
      t,
      fullSections({ sourceNature: 'solicited', reportType: 'study' }),
      {
        channel: 'patient_support_program',
        sourceNature: 'solicited',
      },
    );
    await toMedicalReview(t, st.case.id);
    expect(
      await errorOf(signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed')),
    ).toContain('causality_required_for_solicited');
    expect((await t.cases.state(st.case.id)).case.status).toBe('medical_review');
  });

  it('renvoi en saisie avec motif ; cas non déclarable clos après approbation justifiée', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toMedicalReview(t, st.case.id, false);
    expect(
      await errorOf(t.cases.transition(t.as('medical_reviewer'), st.case.id, 1, 'data_entry')),
    ).toContain('REASON_REQUIRED');
    await t.cases.transition(
      t.as('medical_reviewer'),
      st.case.id,
      1,
      'data_entry',
      'SYNTH compléter D',
    );
    expect((await t.cases.state(st.case.id)).version.status).toBe('draft');
    await t.cases.transition(t.as('pv_specialist'), st.case.id, 1, 'coding');
    await t.cases.transition(t.as('pv_specialist'), st.case.id, 1, 'triage');
    await recordDecision(t, st.case.id, false);
    await t.cases.transition(t.as('medical_reviewer'), st.case.id, 1, 'medical_review');
    await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
    expect(await errorOf(signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved'))).toContain(
      'non_reportable_justification_required',
    );
    const r = await signVersion(
      t,
      t.as('pv_head'),
      st.case.id,
      1,
      'approved',
      'SYNTH non grave, non déclarable',
    );
    expect(r.status).toBe('closed_pending_followup');
  });

  it('@REQ-M1-014 Suivi important : nouvelle version followup avec nouveau jour 0, sections clonées', async () => {
    const t = createM1TestBed();
    const caseId = await acknowledgedCase(t);
    const v1 = await t.cases.state(caseId, 1);
    const v2 = await t.cases.createVersion(t.as('pv_specialist'), caseId, {
      kind: 'followup',
      significantNewInfo: true,
      latestInfoAt: '2027-05-10T15:00:00Z',
      changeSummary: 'SYNTH suivi : décès du patient',
    });
    expect(v2.version).toMatchObject({
      versionNo: 2,
      kind: 'followup',
      day0At: '2027-05-10T15:00:00.000Z',
    });
    expect(v2.case.status).toBe('data_entry');
    expect(v2.sections.reactions).toEqual(v1.sections.reactions);
    expect(v2.sections.decisions).toEqual([]);
    // La version 1 reste verrouillée et inchangée.
    expect((await t.cases.state(caseId, 1)).version.snapshotSha256).toBe(v1.version.snapshotSha256);
    await t.core.flush();
    expect(t.core.events.published('icsr.case.followup_received')[0]?.payload).toEqual({
      caseId,
      versionNo: 2,
      significantNewInfo: true,
      day0At: '2027-05-10T15:00:00.000Z',
    });
  });

  it('@REQ-M1-015 Correction sans information nouvelle : version amendment sans jour 0', async () => {
    const t = createM1TestBed();
    const caseId = await acknowledgedCase(t);
    await expect(
      t.cases.createVersion(t.as('pv_specialist'), caseId, {
        kind: 'amendment',
        significantNewInfo: true,
        latestInfoAt: '2027-03-04T15:00:00Z',
        changeSummary: 'SYNTH',
      }),
    ).rejects.toThrow();
    const v2 = await t.cases.createVersion(t.as('pv_specialist'), caseId, {
      kind: 'amendment',
      significantNewInfo: false,
      latestInfoAt: '2027-03-04T15:00:00Z',
      changeSummary: 'SYNTH faute de frappe dans le lot',
    });
    expect(v2.version.kind).toBe('amendment');
    expect(v2.version.day0At).toBeUndefined();
    expect(v2.case.day0At).toBe((await t.cases.state(caseId, 1)).version.day0At);
  });

  it('refuse une nouvelle version tant que la version courante n’est pas verrouillée', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await expect(
      t.cases.createVersion(t.as('pv_specialist'), st.case.id, {
        kind: 'followup',
        significantNewInfo: true,
        latestInfoAt: '2027-03-04T15:00:00Z',
        changeSummary: 'SYNTH',
      }),
    ).rejects.toThrow();
  });

  it('clôture justifiée puis réouverture auditée par un nouveau renseignement', async () => {
    const t = createM1TestBed();
    const caseId = await acknowledgedCase(t);
    expect(await errorOf(t.cases.transition(t.as('pv_specialist'), caseId, 1, 'closed'))).toContain(
      'REASON_REQUIRED',
    );
    await t.cases.transition(
      t.as('pv_specialist'),
      caseId,
      1,
      'closed',
      'SYNTH suivi arrêté après 3 relances',
    );
    expect((await t.cases.state(caseId)).case).toMatchObject({
      status: 'closed',
      closureReason: 'SYNTH suivi arrêté après 3 relances',
    });
    const v2 = await t.cases.createVersion(t.as('pv_specialist'), caseId, {
      kind: 'followup',
      significantNewInfo: true,
      latestInfoAt: '2027-03-04T15:00:00Z',
      changeSummary: 'SYNTH nouveau renseignement',
    });
    expect(v2.case.status).toBe('data_entry');
    expect(v2.case.closedAt).toBeUndefined();
    expect(dump(t.core.audit.all())).toContain('reopen:SYNTH nouveau renseignement');
  });

  it('transitions système réservées à un acteur non humain ; rejet puis nouvel envoi', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    await toMedicalReview(t, st.case.id);
    await signVersion(t, t.as('medical_reviewer'), st.case.id, 1, 'reviewed');
    await signVersion(t, t.as('pv_head'), st.case.id, 1, 'approved');
    await expect(
      t.cases.systemTransition(t.as('pv_head'), st.case.id, 'submitted', 'x'),
    ).rejects.toThrow();
    const system = t.core.context({ actor: { kind: 'system', roles: [] } });
    await t.cases.systemTransition(system, st.case.id, 'submitted', 'M6 sent');
    await t.cases.systemTransition(system, st.case.id, 'submission_rejected', 'ACK AE/CR');
    await t.cases.transition(
      t.as('pv_head'),
      st.case.id,
      1,
      'submission_pending',
      'SYNTH message corrigé',
    );
    expect((await t.cases.state(st.case.id)).case.status).toBe('submission_pending');
  });

  it('suivi rattaché depuis un intake valide', async () => {
    const t = createM1TestBed();
    const caseId = await acknowledgedCase(t);
    const intakeId = await validIntake(t, { receivedAt: '2027-03-04T14:30:00Z' });
    const v2 = await t.cases.linkFollowup(
      t.as('pv_specialist'),
      intakeId,
      caseId,
      true,
      'SYNTH suivi du déclarant',
    );
    expect(v2.version.day0At).toBe('2027-03-04T14:30:00.000Z');
    expect((await t.repo.getIntake(intakeId))?.status).toBe('linked_followup');
  });
});

// Tests d'acceptation M7 — inventaire, risques et tests manuels (lots M7-09, M7-12).
// Titres identiques à `systems-manual-tests.feature`. Données 100 % synthétiques.
import { describe, expect, it } from 'vitest';
import { candidate, seed, syncSynth } from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const OWNER_P = '01900000-0000-7000-8000-000000000a01';
const OWNER_S = '01900000-0000-7000-8000-000000000a02';
const FILE = '01900000-0000-7000-8000-000000000a03';
const ADMIN = '01900000-0000-7000-8000-000000000a04';

const sys = {
  name: 'SYNTH BioVigil',
  gampCategory: 'cat5',
  gxpImpact: true,
  personalInfo: true,
  hostingRegion: 'Canada Est (Québec)',
  ownerProcessId: OWNER_P,
  ownerSystemId: OWNER_S,
};

describe('Fonctionnalité: Inventaire, évaluation des risques et tests manuels', () => {
  it("@REQ-M7-006 @REQ-M7-003 @REQ-M7-042 Scénario: L'inventaire décrit chaque système et ses détenteurs", async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    // Étant donné un système GAMP catégorie 5 à impact GxP qui traite des renseignements personnels
    // Quand qa l'inscrit à l'inventaire avec deux détenteurs distincts
    const s = await t.svc.systems.create(qa, sys);
    // Alors il est "not_validated" et l'événement "validation.system.updated" est publié
    expect(s).toMatchObject({ validationStatus: 'not_validated', gampCategory: 'cat5' });
    expect(t.core.events.published('validation.system.updated')).toHaveLength(1);
    // Et un système dont le détenteur du processus est aussi celui du système est refusé
    await expect(
      t.svc.systems.create(qa, { ...sys, ownerSystemId: OWNER_P }),
    ).rejects.toMatchObject({
      details: { reason: 'invalid_input', cause: 'same_owner' },
    });
    // Quand sa région d'hébergement change après la validation
    await t.core.transactions.run(t.core.context(), (tctx) =>
      t.store.update(tctx, 'm7SystemInventoryItem', s.id, { validationStatus: 'validated' }),
    );
    const moved = await t.svc.systems.patch(qa, s.id, { hostingRegion: 'Canada Centre (Toronto)' });
    // Alors il doit être revalidé
    expect(moved.validationStatus).toBe('revalidation_required');
  });

  it('@REQ-M7-002 @REQ-M7-042 Scénario: La classe de risque déclarée ne peut pas sous-estimer le risque calculé', async () => {
    const t = createM7TestBed();
    const qa = t.as(['qa']);
    const s = await t.svc.systems.create(qa, sys);
    // Étant donné la fonction "M1.submission" de gravité 5
    const r = {
      functionRef: 'M1.submission',
      hazard: 'ICSR grave non transmis dans les 15 jours',
      severity: 5,
      probability: 2,
      detectability: 2,
      controls: 'Échéancier M1, rappels, tests d’acceptation',
      reqCodes: ['REQ-M1-002'],
    };
    // Quand l'évaluation la déclare de risque "low"
    // Alors l'évaluation est refusée
    await expect(
      t.svc.systems.risks.create(qa, s.id, { ...r, riskClass: 'low' }),
    ).rejects.toMatchObject({
      details: { reason: 'invalid_input', computed: 'high' },
    });
    // Quand elle la déclare de risque "high"
    const ok = await t.svc.systems.risks.create(qa, s.id, { ...r, riskClass: 'high' });
    // Alors l'effort de test exige des tests négatifs, des limites et un OQ manuel
    expect(ok.testEffort).toEqual({
      acceptance: true,
      negative: true,
      boundaries: true,
      manualOq: true,
    });
    expect((await t.svc.systems.risks.list(qa, s.id)).items).toHaveLength(1);
  });

  it("@REQ-M7-005 @REQ-M7-009 @REQ-M7-010 @REQ-M7-042 Scénario: Un OQ manuel en échec ouvre une déviation et l'exécutant ne revoit pas son test", async () => {
    const t = createM7TestBed();
    await syncSynth(t);
    const rel = await candidate(t);
    // Étant donné un script OQ manuel de migration des données antérieures
    const tc = await seed(t, 'm7TestCase', {
      key: 'docs/validation/oq/migration.md::oq::migration',
      type: 'oq',
      filePath: 'docs/validation/oq/migration.md',
      title: 'OQ migration de la documentation antérieure (valeur et signification préservées)',
      reqCodes: ['REQ-M7-010'],
      active: true,
    });
    // Quand admin_system l'exécute en échec avec ses preuves
    const admin = t.as(['admin_system'], ADMIN);
    const ex = await t.svc.manualTests.create(admin, {
      testCaseId: tc.id,
      releaseId: rel,
      environment: 'validation',
      result: 'fail',
      evidenceFileIds: [FILE],
      comment: '2 documents sur 120 sans date d’effet après import (synthétique)',
    });
    // Alors une déviation de source "validation" est ouverte
    expect(ex.deviationId).not.toBeNull();
    expect((await t.svc.deviations.get(t.as(['qa']), ex.deviationId!)).source).toBe('validation');
    // Et l'exécutant ne peut pas revoir sa propre exécution
    await expect(
      t.svc.manualTests.patch(t.as(['admin_system', 'qa'], ADMIN), ex.id, {}),
    ).rejects.toMatchObject({
      details: { reason: 'self_approval' },
    });
    // Et une autre personne consigne la revue, sans modifier l'exécution
    const qa = t.as(['qa']);
    await expect(t.svc.manualTests.patch(qa, ex.id, { result: 'pass' })).rejects.toMatchObject({
      details: { reason: 'invalid_transition' },
    });
    const reviewed = await t.svc.manualTests.patch(qa, ex.id, {});
    expect(reviewed).toMatchObject({
      result: 'fail',
      reviewedById: qa.actor.id,
      evidenceRefs: [`file:${FILE}`],
    });
    expect((await t.svc.manualTests.list(qa, { releaseId: rel })).items).toHaveLength(1);
  });
});

// Tests d'acceptation M7 (spec §13) — traçabilité et barrière de déploiement (lots M7-07, M7-10).
// Titres identiques à `validation.feature`. Données 100 % synthétiques.
import {
  buildMatrix,
  evaluateGate,
  gitBlobHash,
  parseSpecRequirements,
} from '@biovigil/tools-traceability';
import { describe, expect, it } from 'vitest';
import {
  CI_PERMISSIONS,
  SHA,
  candidate,
  inventoryWithEfvp,
  seed,
  syncSynth,
  vsrProof,
} from '../../../src/m7-quality/test-support/fixtures.js';
import { createM7TestBed } from '../../../src/m7-quality/test-support/setup.js';

const SPEC_M4 = [
  '## 2. Exigences réglementaires',
  '| REQ | Exigence | Base | Délai | Source | Statut |',
  '|---|---|---|---|---|---|',
  '| REQ-M4-012 | Pénurie déclarée sur le site. | RAD | — | https://exemple.test | confirmé |',
].join('\n');

describe('Fonctionnalité: Traçabilité et barrière de déploiement', () => {
  it('@REQ-M7-007 @REQ-M7-005 Scénario: Échec de la CI pour un REQ confirmé sans test', () => {
    // Étant donné la spec M4 qui contient "REQ-M4-012" au statut "confirmé"
    const spec = parseSpecRequirements(
      'docs/specs/modules/M4_synth.md',
      SPEC_M4,
      gitBlobHash(SPEC_M4),
    );
    expect(spec.requirements[0]).toMatchObject({ code: 'REQ-M4-012', status: 'confirmed' });
    // Et aucun fichier .feature étiqueté "@REQ-M4-012"
    // Quand la CI exécute la synchronisation des exigences et des tests
    const matrix = buildMatrix({
      requirements: spec.requirements,
      tests: [],
      specs: [],
      scopeModules: ['m4'],
    });
    const gate = evaluateGate(matrix, { specErrors: spec.errors });
    // Alors la barrière de traçabilité échoue avec "REQ-M4-012 non couvert"
    expect(gate.ok).toBe(false);
    expect(gate.failures.map((f) => f.message)).toEqual(['REQ-M4-012 non couvert']);
  });

  it('@REQ-M7-001 @REQ-M7-025 Scénario: Déploiement refusé sans rapport de validation approuvé', async () => {
    const t = createM7TestBed();
    const pipeline = t.service(CI_PERMISSIONS);
    await syncSynth(t);
    await inventoryWithEfvp(t);
    // Étant donné la version "1.4.0" au statut "candidate"
    const id = await candidate(t, '1.4.0');
    await t.validation.generateTraceability(pipeline, id);
    // Et aucun VSR signé "approved"
    // Quand le pipeline interroge la barrière de déploiement
    const gate = await t.validation.gate(pipeline, id);
    // Alors la réponse est allowed=false avec la raison "vsr_not_approved"
    expect(gate).toEqual({ releaseId: id, allowed: false, reasons: ['vsr_not_approved'] });
  });

  it('@REQ-M7-036 @REQ-M7-040 Scénario: Déploiement refusé sans EFVP approuvée pour un système qui traite des renseignements personnels', async () => {
    const t = createM7TestBed();
    const pipeline = t.service(CI_PERMISSIONS);
    const qa = t.as(['qa']);
    await syncSynth(t);
    // Et le système "BioVigil" de l'inventaire avec personalInfo=true sans EFVP approuvée
    await inventoryWithEfvp(t, false);
    // Étant donné la version "1.4.0" validée par un VSR signé "approved"
    const id = await candidate(t, '1.4.0');
    await t.validation.generateTraceability(pipeline, id);
    await t.validation.signVsr(qa, id, await vsrProof(t, qa));
    // Quand le pipeline interroge la barrière de déploiement
    const gate = await t.validation.gate(pipeline, id);
    // Alors la réponse est allowed=false avec la raison "efvp_not_approved"
    expect(gate).toEqual({ releaseId: id, allowed: false, reasons: ['efvp_not_approved'] });
  });

  it("@REQ-M7-008 @REQ-M7-015 Scénario: Qualification d'un connecteur M6 seulement par une signature de l'AQ", async () => {
    const t = createM7TestBed();
    await syncSynth(t);
    // Étant donné une exécution OQ réussie du canal "CVP_AS2" faite par un exécutant désigné
    const tc = await seed(t, 'm7TestCase', {
      key: 'oq::cvp',
      type: 'oq',
      filePath: 'docs/validation/oq/cvp.md',
      title: 'OQ CVP AS2',
      reqCodes: [],
      active: true,
    });
    const rel = await candidate(t);
    const ex = await seed(t, 'm7TestExecution', {
      testCaseId: tc.id,
      releaseId: rel,
      environment: 'validation',
      result: 'pass',
      executedAt: t.clock.now(),
      executedById: '01900000-0000-7000-8000-0000000000e1',
      commitSha: SHA,
      evidenceRefs: [],
    });
    // Quand aucune personne de l'AQ ne signe la qualification
    // Alors aucun événement "validation.connector.qualified" n'est publié
    expect(t.core.events.published('validation.connector.qualified')).toHaveLength(0);
    // Quand qa signe la qualification
    const qa = t.as(['qa']);
    await t.validation.qualifyConnector(qa, 'CVP_AS2', {
      authority: 'HC_CV',
      environment: 'validation',
      oqExecutionIds: [ex.id],
      esign: await t.esign(qa, { snapshot: { channel: 'CVP_AS2' } }),
    });
    // Alors l'événement "validation.connector.qualified" est publié une fois
    expect(t.core.events.published('validation.connector.qualified')).toHaveLength(1);
  });
});

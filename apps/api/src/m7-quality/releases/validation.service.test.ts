// M7-10 : versions, barrière de déploiement (M7_RELEASE_GATE, M7_EFVP_BEFORE_GO_LIVE), VSR et
// qualification des connecteurs M6. Données synthétiques.
import { isBiovigilError } from '@biovigil/contracts';
import { gitBlobHash } from '@biovigil/tools-traceability';
import { describe, expect, it } from 'vitest';
import {
  CI_PERMISSIONS,
  SHA,
  SYNTH_SPEC,
  SYNTH_SPEC_PATH,
  candidate,
  inventoryWithEfvp,
  seed,
  syncSynth,
  vsrProof,
} from '../test-support/fixtures.js';
import { createM7TestBed } from '../test-support/setup.js';

async function reason(p: Promise<unknown>): Promise<string> {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  return isBiovigilError(e) ? String(e.details?.reason ?? e.code) : String(e);
}

describe('M7-10 versions et barrière de déploiement', () => {
  it('@REQ-M7-001 @REQ-M7-025 la barrière refuse tant que VSR, EFVP, matrice et couverture manquent', async () => {
    const t = createM7TestBed();
    const ci = t.service(CI_PERMISSIONS);
    await syncSynth(t, []);
    const id = await candidate(t);
    expect(await t.validation.gate(ci, id)).toEqual({
      releaseId: id,
      allowed: false,
      reasons: ['vsr_not_approved', 'efvp_not_approved', 'uncovered_requirements'],
    });
  });

  it('@REQ-M7-001 @REQ-M7-036 autorise la version validée (VSR approuvé, EFVP, matrice, tests)', async () => {
    const t = createM7TestBed();
    const ci = t.service(CI_PERMISSIONS);
    const qa = t.as(['qa']);
    await syncSynth(t);
    await inventoryWithEfvp(t);
    const id = await candidate(t);
    const snap = await t.validation.generateTraceability(ci, id);
    expect(snap.stats).toEqual({ reqTotal: 3, covered: 2, failing: 0, uncovered: 1, toConfirm: 1 });
    expect(snap.sha256).toMatch(/^[0-9a-f]{64}$/);
    const proof = await vsrProof(t, qa);
    const rel = await t.validation.signVsr(qa, id, proof);
    expect(rel).toMatchObject({ status: 'validated', vsrVersionId: proof.vsrVersionId });
    expect(await t.validation.gate(ci, id)).toEqual({ releaseId: id, allowed: true, reasons: [] });
    expect(t.core.events.published('validation.release.approved')).toHaveLength(1);
    expect(t.core.audit.all().map((e) => `${e.entityType}:${e.action}`)).toEqual(
      expect.arrayContaining(['release:create', 'traceability_snapshot:create', 'release:sign']),
    );
    expect((await t.core.audit.verifyChain()).ok).toBe(true);
  });

  it('@REQ-M7-036 @REQ-M7-040 M7_EFVP_BEFORE_GO_LIVE : système à PII sans EFVP approuvée → refus', async () => {
    const t = createM7TestBed();
    const ci = t.service(CI_PERMISSIONS);
    await syncSynth(t);
    await inventoryWithEfvp(t, false);
    const id = await candidate(t);
    await t.validation.generateTraceability(ci, id);
    expect((await t.validation.gate(ci, id)).reasons).toEqual([
      'vsr_not_approved',
      'efvp_not_approved',
    ]);
    // Changement de la version avec impact sur la vie privée, sans EFVP propre : refus.
    const t2 = createM7TestBed();
    await syncSynth(t2);
    await inventoryWithEfvp(t2);
    const id2 = await candidate(t2);
    await seed(t2, 'm7ChangeRequest', {
      number: 'BIO-CR-2026-0001',
      targetReleaseId: id2,
      privacyImpact: true,
    });
    expect((await t2.validation.gate(t2.service(CI_PERMISSIONS), id2)).reasons).toContain(
      'efvp_not_approved',
    );
  });

  it('@REQ-M7-009 un test en échec ou bloqué pour la version ferme la barrière', async () => {
    const t = createM7TestBed();
    const ci = t.service(CI_PERMISSIONS);
    await syncSynth(t);
    await inventoryWithEfvp(t);
    const id = await candidate(t);
    const tc = (await t.store.list<{ id: string }>('m7TestCase'))[0]!;
    await seed(t, 'm7TestExecution', {
      testCaseId: tc.id,
      releaseId: id,
      environment: 'validation',
      result: 'blocked',
      executedAt: t.clock.now(),
      executedById: null,
      commitSha: SHA,
      evidenceRefs: [],
    });
    await t.validation.generateTraceability(ci, id);
    expect((await t.validation.gate(ci, id)).reasons).toEqual([
      'vsr_not_approved',
      'failing_tests',
    ]);
  });

  it('VSR : version candidate, matrice, version figée et signature `approved` sur le VSR', async () => {
    const t = createM7TestBed();
    const ci = t.service(CI_PERMISSIONS);
    const qa = t.as(['qa']);
    await syncSynth(t);
    const id = await candidate(t);
    const proof = await vsrProof(t, qa);
    expect(await reason(t.validation.signVsr(qa, id, proof))).toBe('matrix_missing');
    await t.validation.generateTraceability(ci, id);
    expect(
      await reason(
        t.validation.signVsr(qa, id, {
          ...proof,
          vsrVersionId: '01900000-0000-7000-8000-000000000001',
        }),
      ),
    ).toBe('vsr_version_not_signed');
    expect(await reason(t.validation.signVsr(t.as(['pv_head']), id, proof))).toBe('FORBIDDEN');
    const other = await vsrProof(t, qa);
    expect(
      await reason(t.validation.signVsr(qa, id, { ...other, vsrVersionId: proof.vsrVersionId })),
    ).toBe('vsr_signature_mismatch');
    await t.validation.signVsr(qa, id, proof);
    const again = await vsrProof(t, qa);
    expect(await reason(t.validation.signVsr(qa, id, again))).toBe('release_not_candidate');
    expect(await reason(candidate(t))).toBe('release_exists');
  });

  it('@REQ-M7-005 synchronisation : REQ inconnu refusé, disparition sans retrait refusée, retrait explicite publié', async () => {
    const t = createM7TestBed();
    const ci = t.service(CI_PERMISSIONS);
    await syncSynth(t);
    expect(t.core.events.published('validation.requirement.changed')).toHaveLength(3);
    expect(
      await reason(
        t.validation.syncTests(ci, {
          commitSha: SHA,
          testCases: [
            { key: 'k', type: 'unit', filePath: 'a.test.ts', title: 'x', reqCodes: ['REQ-M7-777'] },
          ],
          junitReports: [],
        }),
      ),
    ).toBe('unknown_requirement');
    const removed = SYNTH_SPEC.replace(/^\| REQ-M7-025 .*$/m, '');
    expect(
      await reason(
        t.validation.syncRequirements(ci, {
          specFiles: [{ path: SYNTH_SPEC_PATH, gitBlob: gitBlobHash(removed), content: removed }],
        }),
      ),
    ).toBe('requirement_disappeared');
    const withdrawn = SYNTH_SPEC.replace('| REQ-M7-025 |', '| ~~REQ-M7-025~~ |');
    const res = await t.validation.syncRequirements(ci, {
      specFiles: [{ path: SYNTH_SPEC_PATH, gitBlob: gitBlobHash(withdrawn), content: withdrawn }],
    });
    expect(res).toEqual({ added: [], changed: [], withdrawn: ['REQ-M7-025'] });
    const bad = '## 2. X\n| REQ | Exigence | Base | Délai | Source | Statut |\n| REQ-M7-001 | a |';
    expect(
      await reason(
        t.validation.syncRequirements(ci, {
          specFiles: [{ path: SYNTH_SPEC_PATH, gitBlob: gitBlobHash(bad), content: bad }],
        }),
      ),
    ).toBe('spec_malformed');
    const page = await t.validation.listRequirements(t.as(['read_only_auditor']), {
      coverage: 'covered',
    });
    expect(page.items.map((r) => r.code)).toEqual(['REQ-M7-001']);
    expect(
      await reason(
        t.validation.syncRequirements(t.as(['qa']), {
          specFiles: [
            { path: SYNTH_SPEC_PATH, gitBlob: gitBlobHash(SYNTH_SPEC), content: SYNTH_SPEC },
          ],
        }),
      ),
    ).toBe('FORBIDDEN');
  });
});

describe('M7-10 qualification des connecteurs M6 (jamais automatique)', () => {
  async function oqExecution(
    t: ReturnType<typeof createM7TestBed>,
    result: string,
    by: string | null,
  ) {
    const tc = await seed(t, 'm7TestCase', {
      key: `oq::${result}::${by}`,
      type: 'oq',
      filePath: 'docs/validation/oq/cvp.md',
      title: 'OQ CVP AS2',
      reqCodes: [],
      active: true,
    });
    const rel = await candidate(t, `1.0.${Math.floor(Math.random() * 1e6)}`);
    const ex = await seed(t, 'm7TestExecution', {
      testCaseId: tc.id,
      releaseId: rel,
      environment: 'validation',
      result,
      executedAt: t.clock.now(),
      executedById: by,
      commitSha: SHA,
      evidenceRefs: [],
    });
    return String(ex.id);
  }

  it('@REQ-M7-004 @REQ-M7-011 seule l’AQ qualifie, après des OQ réussies exécutées par une autre personne', async () => {
    const t = createM7TestBed();
    const qaId = '01900000-0000-7000-8000-0000000000aa';
    const qa = t.as(['qa'], qaId);
    await syncSynth(t);
    const ok = await oqExecution(t, 'pass', '01900000-0000-7000-8000-0000000000bb');
    const failed = await oqExecution(t, 'fail', null);
    const mine = await oqExecution(t, 'pass', qaId);
    const proof = async () => t.esign(qa, { snapshot: { channel: 'CVP_AS2' } });
    const body = async (ids: string[]) => ({
      authority: 'HC_CV',
      environment: 'validation',
      oqExecutionIds: ids,
      esign: await proof(),
    });
    expect(await reason(t.validation.qualifyConnector(qa, 'CVP_AS2', await body([failed])))).toBe(
      'connector_oq_failed',
    );
    expect(await reason(t.validation.qualifyConnector(qa, 'CVP_AS2', await body([mine])))).toBe(
      'connector_self_approval',
    );
    expect(
      await reason(
        t.validation.qualifyConnector(t.as(['admin_system']), 'CVP_AS2', await body([ok])),
      ),
    ).toBe('FORBIDDEN');
    expect(t.core.events.published('validation.connector.qualified')).toHaveLength(0);
    const q = await t.validation.qualifyConnector(qa, 'CVP_AS2', await body([ok]));
    expect(q).toMatchObject({ channel: 'CVP_AS2', authority: 'HC_CV', environment: 'validation' });
    expect(t.core.events.published('validation.connector.qualified')).toHaveLength(1);
    expect(await t.validation.isQualified(q.validationRecordId)).toBe(true);
  });
});

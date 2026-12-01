/**
 * Données synthétiques de M7 : spec de référence, cas de test, version candidate, inventaire et
 * EFVP, pour amener une version jusqu'à la barrière. Aucune donnée réelle.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import { gitBlobHash } from '@biovigil/tools-traceability';
import { newId } from '../common/platform.js';
import type { M7TestBed } from './setup.js';

/** Spec synthétique (2 REQ confirmés, 1 à confirmer). */
export const SYNTH_SPEC = [
  '# M7 — spec synthétique',
  '',
  '## 2. Exigences réglementaires',
  '',
  '| REQ | Exigence | Base | Délai | Source | Statut |',
  '|---|---|---|---|---|---|',
  '| REQ-M7-001 | Application validée. | Annexe 11 | Avant la production | https://exemple.test/a11 | confirmé |',
  '| REQ-M7-025 | Validation selon la criticité. | GUI-0102 | Chaque version | idem | confirmé |',
  '| REQ-M7-099 | Exigence à préciser. | — | — | idem | à confirmer |',
  '',
].join('\n');

export const SYNTH_SPEC_PATH = 'docs/specs/modules/M7_synth.md';
export const SHA = 'c'.repeat(40);

/** Permissions du compte CI et du pipeline. */
export const CI_PERMISSIONS = ['m7.ci.sync', 'm7.release.gate', 'm7.validation.read'];

/** Synchronise la spec synthétique et des tests (par défaut : tous les REQ confirmés couverts). */
export async function syncSynth(
  t: M7TestBed,
  tests: { key: string; reqCodes: string[]; type?: 'acceptance' | 'unit' | 'oq' }[] = [
    {
      key: 'apps/api/tests/acceptance/m7/x.acceptance.test.ts::it::REQ-M7-001',
      reqCodes: ['REQ-M7-001'],
    },
    {
      key: 'apps/api/tests/acceptance/m7/x.acceptance.test.ts::it::REQ-M7-025',
      reqCodes: ['REQ-M7-025'],
    },
  ],
): Promise<void> {
  const ci = t.service(CI_PERMISSIONS);
  await t.validation.syncRequirements(ci, {
    specFiles: [{ path: SYNTH_SPEC_PATH, gitBlob: gitBlobHash(SYNTH_SPEC), content: SYNTH_SPEC }],
  });
  await t.validation.syncTests(ci, {
    commitSha: SHA,
    testCases: tests.map((x) => ({
      key: x.key,
      type: x.type ?? 'acceptance',
      filePath: x.key.split('::')[0] ?? x.key,
      title: x.key.split('::').pop() ?? x.key,
      reqCodes: x.reqCodes,
    })),
    junitReports: [],
  });
}

/** Version candidate. */
export async function candidate(t: M7TestBed, version = '1.4.0'): Promise<UUID> {
  const r = await t.validation.createRelease(t.service(CI_PERMISSIONS), {
    version,
    commitSha: SHA,
    imageDigests: { api: `sha256:${'d'.repeat(64)}` },
  });
  return r.id as UUID;
}

/** Écrit directement une ligne dans le dépôt (préparation de test). */
export async function seed(
  t: M7TestBed,
  table: Parameters<M7TestBed['store']['insert']>[1],
  row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return t.core.transactions.run(t.core.context(), (tctx: TxRequestContext) =>
    t.store.insert(tctx, table, { id: newId(t.clock), ...row }),
  );
}

/** Inventaire : BioVigil (PII) avec, au choix, une EFVP approuvée. */
export async function inventoryWithEfvp(t: M7TestBed, approved = true): Promise<string> {
  const sys = await seed(t, 'm7SystemInventoryItem', {
    name: 'SYNTH BioVigil',
    gampCategory: 'cat5',
    gxpImpact: true,
    personalInfo: true,
    ownerProcessId: newId(t.clock),
    ownerSystemId: newId(t.clock),
    validationStatus: 'not_validated',
  });
  await seed(t, 'm7PrivacyImpactAssessment', {
    number: 'BIO-EFVP-2026-001',
    trigger: 'new_system',
    subjectRef: 'SYNTH BioVigil',
    systemId: sys.id,
    dataCategories: ['health'],
    destinations: [],
    risks: [],
    measures: [],
    status: approved ? 'approved' : 'draft',
    approvedAt: approved ? t.clock.now() : null,
    nextReviewAt: null,
  });
  return String(sys.id);
}

/** VSR revu par `pv_head`, puis preuve de signature `approved` par `qa`. */
export async function vsrProof(
  t: M7TestBed,
  qa: RequestContext,
): Promise<{ vsrVersionId: UUID; esign: { challengeId: UUID; idToken: string } }> {
  const author = t.as(['regulatory_affairs'], '01900000-0000-7000-8000-0000000000a1');
  const vsrVersionId = await t.documents.vsr(author);
  const reviewer = t.as(['pv_head'], '01900000-0000-7000-8000-0000000000a2');
  const r = await t.esign(reviewer, { documentVersionId: vsrVersionId }, 'reviewed');
  await t.biz.esign.sign(reviewer, r);
  return { vsrVersionId, esign: await t.esign(qa, { documentVersionId: vsrVersionId }) };
}

/** Version de document signée (revue `pv_head`, approbation `qa`) : PNF, rapport, avis. */
export async function signedVersion(t: M7TestBed, title = 'SYNTH document'): Promise<UUID> {
  const author = t.as(['regulatory_affairs'], '01900000-0000-7000-8000-0000000000a1');
  const id = await t.documents.vsr(author, title);
  const reviewer = t.as(['pv_head'], '01900000-0000-7000-8000-0000000000a2');
  await t.biz.esign.sign(reviewer, await t.esign(reviewer, { documentVersionId: id }, 'reviewed'));
  const qa = t.as(['qa'], '01900000-0000-7000-8000-0000000000a3');
  await t.biz.esign.sign(qa, await t.esign(qa, { documentVersionId: id }, 'approved'));
  return id;
}

// M5-26, M5-27 (routes de la veille) : liste de veille, produits observés, alertes et échéance de
// tri, veille réglementaire (présélection, évaluation signée par QA d'un `critical`, plan,
// clôture), questions aux autorités. Données synthétiques. REQ-M5-026, REQ-M5-027.
import { describe, expect, it } from 'vitest';
import type { IngestionRunInput } from '../sources/ingestion.service.js';
import { createM5TestBed } from '../test-support/setup.js';

const DOC = '019acb00-0000-7000-9000-00000000d002';

const run = (changes: IngestionRunInput['changes']): IngestionRunInput => ({
  status: 'success',
  connectorKey: 'gazette',
  trigger: 'schedule',
  rawObjects: [],
  changes,
  itemsFetched: changes.length,
  itemsNew: changes.length,
  itemsChanged: 0,
});

const item = (over: Record<string, unknown> = {}) => ({
  observation: {
    table: 'regulatoryItems',
    key: 'gz-1',
    normalized: {
      externalId: 'gz-1',
      title: 'SYNTH Règlement modifiant le RSD',
      url: 'https://exemple.test/gz-1',
      docKind: 'regulation_final',
      publishedAt: '2027-03-01',
      effectiveDate: '2027-04-15',
      ...over,
    },
    contentHash: 'c'.repeat(64),
  },
  change: { kind: 'new' as const },
});

describe('Veille réglementaire (API)', () => {
  it('@REQ-M5-026 présélection, évaluation `critical` signée par QA, plan, clôture', async () => {
    const t = createM5TestBed('2027-03-02T15:00:00Z');
    await t.ingestion.applyRun(t.as('admin_system'), 'S11', run([item()]));
    const list = await t.regchanges.list(t.as('read_only_auditor'), { source: 'S11' });
    expect(list.total).toBe(1);
    const id = list.items[0]!.id;
    const ra = t.as('regulatory_affairs');
    await expect(t.regchanges.act(ra, id, 'screen', { scope: 3 })).rejects.toMatchObject({
      code: 'REASON_REQUIRED',
    });
    const screened = await t.regchanges.act(ra, id, 'screen', {
      scope: 3,
      reason: 'Touche notre licence RSD',
    });
    expect(screened).toMatchObject({ status: 'screened', score: 7, impact: 'critical' });
    const dls = await t.platform.deadlines.listForEntity({
      module: 'm5',
      type: 'regulatory_item',
      id: id as never,
    });
    expect(dls.map((d) => d.rule)).toContain('M5_REGCHANGE_ASSESS');
    await expect(
      t.regchanges.act(ra, id, 'assess', { affectedModules: ['m4'] }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const qa = t.as('qa');
    const ch = await t.regchanges.reviewChallenge(qa, id, { affectedModules: ['m4'] });
    const idToken = t.biz.oidc.issueIdToken({
      sub: qa.actor.id,
      nonce: t.biz.esign.nonceOf(ch.challengeId) ?? '',
    });
    const assessed = await t.regchanges.act(qa, id, 'assess', {
      affectedModules: ['m4'],
      esign: { challengeId: ch.challengeId, idToken },
    });
    expect(assessed.status).toBe('assessed');
    const planned = await t.regchanges.act(ra, id, 'plan', {
      tasks: [{ kind: 'revise_sop', assigneeRole: 'qa' }],
    });
    expect(planned.status).toBe('action_plan');
    expect(await t.store.regulatoryItemTasks.list({ regulatoryItemId: id })).toHaveLength(2);
    await expect(t.regchanges.act(ra, id, 'screen', {})).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('élément sans objet : clôture motivée depuis la présélection', async () => {
    const t = createM5TestBed('2027-03-02T15:00:00Z');
    await t.ingestion.applyRun(
      t.as('admin_system'),
      'S11',
      run([item({ docKind: 'notice', effectiveDate: undefined })]),
    );
    const id = (await t.regchanges.list(t.as('qa'))).items[0]!.id;
    const ra = t.as('regulatory_affairs');
    await expect(t.regchanges.act(ra, id, 'close', {})).rejects.toMatchObject({
      code: 'REASON_REQUIRED',
    });
    const closed = await t.regchanges.act(ra, id, 'close', { reason: 'Sans objet pour Biomed' });
    expect(closed.status).toBe('not_applicable');
    expect((await t.regchanges.get(ra, id)).status).toBe('not_applicable');
  });
});

describe('Veille concurrentielle (API)', () => {
  it('@REQ-M5-027 liste de veille, produits observés, alertes et échéance de tri', async () => {
    const t = createM5TestBed('2027-03-02T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    const w = await t.watch.addEntry(ra, {
      kind: 'ingredient',
      value: 'synthetamine',
      label: 'Synthétamine',
      role: 'our_molecule',
    });
    await t.ingestion.applyRun(t.as('admin_system'), 'S01', {
      ...run([
        {
          observation: {
            table: 'externalProducts',
            key: '900001',
            normalized: {
              drugCode: 900001,
              din: '99000901',
              brandName: 'SYNTH-GEN',
              companyName: 'SYNTH PHARMA',
              status: 'Marketed',
              ingredients: [{ name: 'SYNTHETAMINE', strength: '30', unit: 'MG' }],
            },
            contentHash: 'd'.repeat(64),
          },
          change: { kind: 'new' },
        },
      ]),
      connectorKey: 'dpd_api',
    });
    const products = await t.watch.products(t.as('qa'), { ingredient: 'synthet' });
    expect(products.items[0]).toMatchObject({
      din: '99000901',
      ingredients: [{ name: 'SYNTHETAMINE' }],
    });
    const alerts = await t.watch.alerts(t.as('qa'), { type: 'new_din' });
    expect(alerts.items[0]?.triageDueAt).toBeTruthy();
    const triaged = await t.watch.triage(ra, alerts.items[0]!.id, { decision: 'watch' });
    const v = await t.watch.alertView(triaged);
    expect(v.status).toBe('watch');
    const due = await t.platform.deadlines.listForEntity({
      module: 'm5',
      type: 'alert',
      id: triaged.id as never,
    });
    expect(due.find((d) => d.rule === 'M5_ALERT_TRIAGE')?.status).toBe('met');
    const patched = await t.watch.patchEntry(ra, w.id, { active: false });
    expect(patched.active).toBe(false);
    expect(await t.watch.listEntries(t.as('qa'))).toHaveLength(1);
    await expect(t.watch.patchEntry(t.as('qa'), w.id, { active: true })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});

describe('Questions aux autorités (E13)', () => {
  it('brouillon → envoyée → répondue (réponse jointe) → close', async () => {
    const t = createM5TestBed('2027-03-02T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    const q = await t.questions.create(ra, {
      code: 'M5-Q-SYNTH-1',
      authority: 'HC_PDD',
      question: 'Question synthétique',
    });
    await expect(
      t.questions.create(ra, { code: 'M5-Q-SYNTH-1', authority: 'HC_PDD', question: 'x' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(t.questions.patch(ra, q.id, { status: 'answered' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      t.questions.patch(ra, q.id, { status: 'answered', answerDocumentId: DOC }),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await t.questions.patch(ra, q.id, { status: 'sent' });
    const answered = await t.questions.patch(ra, q.id, {
      status: 'answered',
      answerDocumentId: DOC,
      answerSummary: 'Réponse synthétique',
    });
    expect(answered).toMatchObject({ status: 'answered', answerDocumentId: DOC });
    expect((await t.questions.list(t.as('qa'))).total).toBe(1);
    expect((await t.questions.get(t.as('qa'), q.id)).code).toBe('M5-Q-SYNTH-1');
  });
});

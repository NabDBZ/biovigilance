// Tests d'acceptation M3 (spec §13) — stratégies et exécutions (lot M3-16). Titres identiques à
// `strategies-executions.feature`. Données 100 % synthétiques ; aucun appel réseau.
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { PubmedError } from '../../../src/m3-literature/connectors/pubmed/connector.js';
import { EutilsPubmedConnector } from '../../../src/m3-literature/connectors/pubmed/eutils.js';
import { startM3TestApp } from '../../../src/m3-literature/test-support/http.js';
import {
  SYNTH_SOURCES,
  SYNTH_SUBSTANCES,
  approvedStrategy,
  at,
  createM3TestBed,
  draftStrategy,
  errorOf,
  pubmedOnly,
} from './support.js';

const ox = SYNTH_SUBSTANCES.oxycodone;
const runRef = (id: string) => ({ module: 'm3' as const, type: 'm3_lit_run', id: id as UUID });

describe('Fonctionnalité: Stratégies et exécutions', () => {
  it('@REQ-M3-001 @REQ-M3-019 Scénario: Fréquence de plus de 14 jours refusée sans justification', async () => {
    const t = await createM3TestBed();
    const app = await startM3TestApp(t);
    try {
      // Étant donné une stratégie en brouillon pour "oxycodone"
      const author = { roles: ['pv_specialist'], id: '019ad400-0000-7000-8000-000000000001' };
      const headers = {
        'content-type': 'application/json',
        'x-test-actor': JSON.stringify(author),
      };
      const created = await fetch(`${app.url}/api/v1/m3/strategies`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ substanceId: ox }),
      });
      expect(created.status).toBe(201);
      const s = (await created.json()) as { id: string; frequencyDays: number };
      expect(s.frequencyDays).toBe(7); // REQ-M3-019 : hebdomadaire par défaut (GVP VI)
      // Quand je fixe la fréquence à 21 jours sans justification
      const bad = await fetch(`${app.url}/api/v1/m3/strategies/${s.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ frequencyDays: 21 }),
      });
      // Alors la réponse est "VALIDATION" (HTTP 400 selon ERROR_HTTP_STATUS du socle ; la spec écrit 422)
      expect(bad.status).toBe(400);
      expect(((await bad.json()) as { error: { code: string } }).error.code).toBe('VALIDATION');
      // Quand j'ajoute une justification fondée sur le risque
      const ok = await fetch(`${app.url}/api/v1/m3/strategies/${s.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          frequencyDays: 21,
          riskJustification: 'SYNTH risque faible documenté',
          relevanceCriteria: 'SYNTH',
          effectiveFrom: '2027-01-01',
        }),
      });
      expect([ok.status, ok.status === 200 ? null : await ok.text()]).toEqual([200, null]);
      // Alors la stratégie peut être soumise à l'approbation
      const ctx = t.as('pv_specialist');
      void ctx;
      await fetch(`${app.url}/api/v1/m3/strategies/${s.id}/terms`, {
        method: 'PUT',
        headers,
        body: JSON.stringify([
          { category: 'inn', value: 'oxycodone' },
          { category: 'indexed_term', value: 'Oxycodone[MeSH]' },
          { category: 'brand_name', value: 'Bio-Oxycodone' },
          { category: 'drug_class', value: 'Opioids' },
        ]),
      });
      await fetch(`${app.url}/api/v1/m3/strategies/${s.id}/queries`, {
        method: 'PUT',
        headers,
        body: JSON.stringify([
          { sourceId: SYNTH_SOURCES.pubmed, queryText: 'oxycodone[tiab]' },
          { sourceId: SYNTH_SOURCES.embase, queryText: "'oxycodone'/exp" },
        ]),
      });
      const submitted = await fetch(`${app.url}/api/v1/m3/strategies/${s.id}/submit`, {
        method: 'POST',
        headers: { 'x-test-actor': headers['x-test-actor'] },
      });
      expect(submitted.status).toBe(200);
      expect(((await submitted.json()) as { status: string }).status).toBe('in_review');
    } finally {
      await app.close();
    }
  });

  it('@REQ-M3-003 @REQ-M3-004 Scénario: Termes obligatoires par catégorie', async () => {
    const t = await createM3TestBed();
    const { id, author } = await draftStrategy(t, ox);
    await t.strategies.putTerms(author, id, [
      { category: 'inn', value: 'oxycodone' },
      { category: 'indexed_term', value: 'Oxycodone[MeSH]' },
      { category: 'brand_name', value: 'Bio-Oxycodone' },
    ]);
    expect(await errorOf(t.strategies.submit(author, id))).toEqual({
      code: 'VALIDATION',
      key: 'm3.errors.missingTermCategory',
    });
  });

  it('@REQ-M3-001 Scénario: Échéance du cycle de recherche', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, ox, { effectiveFrom: '2027-01-01', frequencyDays: 14 });
    at(t, '2027-01-15');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(run).toMatchObject({
      windowFrom: '2027-01-01',
      windowTo: '2027-01-14',
      status: 'completed',
    });
    const dl = (await t.biz.deadlines.listForEntity(runRef(run.id))).find(
      (d) => d.rule === 'M3_LIT_SEARCH_CYCLE',
    );
    expect(Date.parse(dl!.dueAt)).toBe(Date.parse('2027-01-28T23:59:59-05:00'));
  });

  it('@REQ-M3-008 Scénario: Fenêtres contiguës sans écart', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, ox, { effectiveFrom: '2027-01-01' });
    at(t, '2027-01-15');
    await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    at(t, '2027-01-21');
    t.pubmed.failures.push(new PubmedError('pubmed.http_503', true));
    const failed = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(failed.status).toBe('failed');
    at(t, '2027-01-23');
    await t.runs.retry(t.as('pv_specialist'), failed.id);
    const cov = await t.coverage.get(t.as('qa'), {
      substanceId: ox,
      from: '2027-01-01',
      to: '2027-01-22',
    });
    expect(cov.gaps).toEqual([]);
  });

  it('@REQ-M3-008 @REQ-M3-005 Scénario: Exécution sans résultat consignée', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, ox);
    at(t, '2027-01-08');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    expect(t.searchRecords.get(run.searchRecordId as UUID)?.resultsCount).toBe(0);
    expect(run.status).toBe('completed');
  });

  it('@REQ-M3-020 Scénario: Plus de 10 000 notices', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    await pubmedOnly(t);
    const s = await approvedStrategy(t, ox, { effectiveFrom: '2027-01-01' });
    t.pubmed.countFor = (w) =>
      w.to === '2027-01-31' && w.from <= '2027-01-01' ? 15_000 : undefined;
    at(t, '2027-02-01');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.pubmed,
    });
    const children = (await t.store.list('runs', { splitParentRunId: run.id })).sort((a, b) =>
      a.windowFrom.localeCompare(b.windowFrom),
    );
    expect(children.length).toBeGreaterThan(1);
    expect(children[0]?.windowFrom).toBe('2027-01-01');
    expect(children.at(-1)?.windowTo).toBe('2027-01-31');
    for (let i = 1; i < children.length; i++) {
      const prev = new Date(`${children[i - 1]!.windowTo}T00:00:00Z`).getTime() + 86_400_000;
      expect(new Date(`${children[i]!.windowFrom}T00:00:00Z`).getTime()).toBe(prev);
    }
  });

  it('@REQ-M3-020 Scénario: Respect des limites du NCBI', async () => {
    let now = 0;
    const stamps: number[] = [];
    const bodies: URLSearchParams[] = [];
    const c = new EutilsPubmedConnector(
      { tool: 'biovigil', email: 'dev-synth@exemple.test', apiKey: 'SYNTHKEY' },
      {
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
        fetch: async (_url, init) => {
          stamps.push(now);
          bodies.push(init.body);
          now += 1;
          return { status: 200, text: async () => '<PubmedArticleSet/>' };
        },
      },
    );
    for (let i = 0; i < 500; i++)
      await c.efetch({ count: 100_000, webEnv: 'W', queryKey: '1' }, i * 200, 200);
    for (const s of stamps)
      expect(stamps.filter((x) => x >= s && x < s + 1000).length).toBeLessThanOrEqual(8);
    expect(bodies.every((b) => b.get('tool') && b.get('email') && b.get('api_key'))).toBe(true);
  });

  it('@REQ-M3-021 @REQ-M3-008 Scénario: Import manuel Embase avec preuve', async () => {
    const t = await createM3TestBed('2027-01-01T15:00:00Z');
    const s = await approvedStrategy(t, ox);
    at(t, '2027-01-08');
    const run = await t.runs.create(t.as('pv_specialist'), {
      strategyId: s.strategy.id,
      sourceId: SYNTH_SOURCES.embase,
    });
    expect(run.status).toBe('manual_pending');
    const ris = Array.from(
      { length: 42 },
      (_, i) =>
        `TY  - JOUR\nTI  - Synthetic Embase ${i}\nAU  - Synth, A.\nPY  - 2027\nAN  - L2027${String(i).padStart(6, '0')}\nER  - \n`,
    ).join('\n');
    const put = async (text: string) =>
      (
        await t.core.storage.put(t.core.ctx, {
          bytes: new TextEncoder().encode(text),
          mime: 'text/plain',
          filename: 'synth',
        })
      ).fileId;
    const fileId = await put(ris);
    t.clock.set(new Date('2027-01-08T16:00:00Z'));
    const spec = t.as('pv_specialist');
    expect(
      (
        await errorOf(
          t.imports.importRun(spec, run.id, {
            fileId,
            format: 'ris',
            reportedCount: 42,
            executedAt: '2027-01-08T14:00:00Z',
          }),
        )
      ).code,
    ).toBe('VALIDATION');
    const done = await t.imports.importRun(spec, run.id, {
      fileId,
      format: 'ris',
      reportedCount: 42,
      executedAt: '2027-01-08T14:00:00Z',
      evidenceFileId: await put('capture synthétique'),
    });
    expect(done.status).toBe('completed');
    expect(t.searchRecords.get(done.searchRecordId as UUID)).toMatchObject({ resultsCount: 42 });
  });

  it('@REQ-M3-002 @REQ-M3-022 Scénario: Revue d’une source locale sans résultat', async () => {
    const t = await createM3TestBed('2027-01-04T15:00:00Z');
    const r = await t.localSources.review(t.as('pv_specialist'), SYNTH_SOURCES.localJournal, {
      issueLabel: 'vol. 74 n° 1',
      articlesFound: 0,
    });
    expect(t.searchRecords.get(r.searchRecordId)?.resultsCount).toBe(0);
    const dls = await t.biz.deadlines.listForEntity({
      module: 'm3',
      type: 'm3_lit_source',
      id: SYNTH_SOURCES.localJournal,
    });
    expect(dls.some((d) => d.rule === 'M3_LIT_LOCAL_SOURCE_REVIEW' && d.status === 'open')).toBe(
      true,
    );
    const api = (await t.store.list('sources'))
      .filter((s) => s.accessMode === 'api')
      .map((s) => s.code);
    expect(api).toEqual(['pubmed']);
  });
});

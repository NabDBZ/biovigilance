// Tests d'acceptation M5 (spec §13) — veille. Titres identiques à `veille.feature`.
// Exécutions synthétiques de la forme produite par le moteur du travailleur.
import { describe, expect, it } from 'vitest';
import { torontoDay } from '../../../src/m5-regwatch/common/dates.js';
import type { IngestionRunInput } from '../../../src/m5-regwatch/sources/ingestion.service.js';
import { createM5TestBed } from '../../../src/m5-regwatch/test-support/setup.js';

const SHA = 'a'.repeat(64);
const product = (over: Record<string, unknown> = {}) => ({
  drugCode: 900001,
  din: '99000901',
  brandName: 'SYNTH-GEN',
  companyName: 'SYNTH PHARMA',
  status: 'Marketed',
  statusDate: '2028-01-05',
  lastUpdateDate: '2028-01-10',
  ingredients: [{ name: 'LISDEXAMFETAMINE', strength: '30', unit: 'MG' }],
  ...over,
});
const run = (over: Partial<IngestionRunInput>): IngestionRunInput => ({
  status: 'success',
  connectorKey: 'dpd_api',
  trigger: 'schedule',
  rawObjects: [{ objectKey: 'm5/raw/drug-900001.json', sha256: SHA }],
  changes: [],
  itemsFetched: 1,
  itemsNew: 1,
  itemsChanged: 0,
  searchRecord: {
    source: 'bdpp',
    sourceDetail: 'bdpp_api',
    query: 'activeingredient: lisdexamfetamine',
    resultsCount: 1,
    resultSummary: '1 produit',
  },
  ...over,
});
const sys = (t: ReturnType<typeof createM5TestBed>) => t.as('admin_system');

describe('Fonctionnalité: Veille concurrentielle et réglementaire du module M5', () => {
  it('@REQ-M5-001 @REQ-M5-027 Scénario: Nouveau générique concurrent dans la BDPP', async () => {
    const t = createM5TestBed('2028-01-15T15:00:00Z');
    await t.watch.addEntry(t.as('regulatory_affairs'), {
      kind: 'ingredient',
      value: 'lisdexamfetamine',
      label: 'Lisdexamfétamine',
      role: 'our_molecule',
    });
    const change = {
      observation: {
        table: 'externalProducts',
        key: '900001',
        normalized: product(),
        contentHash: SHA,
      },
      change: { kind: 'new' as const },
    };
    const r1 = await t.ingestion.applyRun(sys(t), 'S01', run({ changes: [change] }));
    await t.ingestion.applyRun(sys(t), 'S01', run({ changes: [change] }));
    const alerts = await t.store.alerts.list({ type: 'new_din' });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.severity).toBe('high');
    const detail = (await t.store.searchDetails.list({ searchRecordId: r1.searchRecordId }))[0];
    expect(detail?.responseSha256).toBe(SHA);
    expect(detail?.performedBy).toBe('connector:dpd_api');
    expect(t.searchRecords.rows.filter((s) => s.source === 'bdpp')).toHaveLength(2);
  });

  it('@REQ-M5-002 Scénario: Mise à jour des étiquettes du titulaire', async () => {
    const t = createM5TestBed('2028-08-31T15:00:00Z');
    const ra = t.as('regulatory_affairs');
    await t.watch.addEntry(ra, {
      kind: 'din',
      value: '02513889',
      label: 'DIN du concédant',
      role: 'licensor',
    });
    await t.ingestion.applyRun(
      sys(t),
      'S01',
      run({
        changes: [
          {
            observation: {
              table: 'externalProducts',
              key: '900002',
              normalized: product({
                drugCode: 900002,
                din: '02513889',
                lastUpdateDate: '2028-08-30',
              }),
              contentHash: SHA,
            },
            change: {
              kind: 'changed',
              fields: [{ field: 'lastUpdateDate', old: '2028-01-10', new: '2028-08-30' }],
            },
          },
        ],
      }),
    );
    const alert = (await t.store.alerts.list({ type: 'label_update' }))[0];
    expect(alert).toBeDefined();
    t.clock.set(new Date('2028-09-01T15:00:00Z'));
    await t.watch.triage(ra, alert?.id ?? '', { decision: 'actionable' });
    const dl = (
      await t.platform.deadlines.listForEntity({
        module: 'm5',
        type: 'alert',
        id: (alert?.id ?? '') as never,
      })
    ).find((d) => d.rule === 'M5_LABEL_SYNC_LICENSOR_30D');
    expect(dl?.rule).toBe('M5_LABEL_SYNC_LICENSOR_30D');
    expect(torontoDay(dl?.dueAt ?? '')).toBe('2028-10-01');
  });

  it('@REQ-M5-024 @REQ-M5-027 Scénario: Rappel de type I sur une de nos molécules', async () => {
    const t = createM5TestBed('2028-02-01T15:00:00Z');
    await t.watch.addEntry(t.as('regulatory_affairs'), {
      kind: 'ingredient',
      value: 'hydromorphone',
      label: 'Hydromorphone',
      role: 'our_molecule',
    });
    await t.ingestion.applyRun(
      sys(t),
      'S09',
      run({
        connectorKey: 'recalls',
        searchRecord: {
          source: 'recalls',
          sourceDetail: 'recalls',
          query: 'Organization',
          resultsCount: 1,
          resultSummary: '1',
        },
        changes: [
          {
            observation: {
              table: 'recalls',
              key: 'SYN-1',
              contentHash: SHA,
              normalized: {
                nid: 'SYN-1',
                title: 'SYNTH Hydromorphone injectable : rappel',
                url: 'https://exemple.test/r1',
                organization: 'Médicaments et produits de santé',
                product: 'Hydromorphone (synthétique)',
                issue: 'Contamination',
                category: 'Médicaments',
                recallClass: 'Type I',
                lastUpdated: '2028-02-01',
                archived: false,
                lang: 'fr',
              },
            },
            change: { kind: 'new' },
          },
        ],
      }),
    );
    const a = (await t.store.alerts.list({ type: 'recall' }))[0];
    expect(a?.severity).toBe('critical');
    await t.core.flush();
    const published = t.core.events.published?.() ?? [];
    expect(JSON.stringify(published)).toContain('regwatch.recall.detected');
  });

  it('@REQ-M5-027 Scénario: Échec d’un connecteur et mode dégradé', async () => {
    const t = createM5TestBed('2028-02-01T15:00:00Z');
    const failed = run({
      status: 'failed',
      connectorKey: 'gsur',
      rawObjects: [],
      itemsFetched: 0,
      itemsNew: 0,
      error: 'format_changed',
      searchRecord: undefined,
    });
    await t.ingestion.applyRun(sys(t), 'S05', failed);
    expect(await t.store.alerts.list({ type: 'connector_failure' })).toHaveLength(0);
    await t.ingestion.applyRun(sys(t), 'S05', failed);
    expect(await t.store.alerts.list({ type: 'connector_failure' })).toHaveLength(1);
    const ra = t.as('regulatory_affairs');
    const manual = await t.ingestion.applyRun(
      ra,
      'S05',
      run({
        status: 'manual',
        connectorKey: 'gsur',
        trigger: 'upload',
        searchRecord: {
          source: 'gsur',
          sourceDetail: 'gsur',
          query: 'téléversement XLSX',
          resultsCount: 0,
          resultSummary: 'fichier téléversé',
        },
      }),
    );
    expect(manual.status).toBe('manual');
    const detail = (await t.store.searchDetails.list({ searchRecordId: manual.searchRecordId }))[0];
    expect(detail?.performedBy).toBe('user');
    const rec = t.core.audit.all().find((e) => e.entityId === manual.id);
    expect(rec?.actorId).toBe(ra.actor.id);
    // Le téléversement exige `m5.source.upload`.
    await expect(
      t.ingestion.applyRun(t.as('qa'), 'S05', run({ trigger: 'upload' })),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('@REQ-M5-026 Scénario: Classement d’un projet de règlement', async () => {
    const t = createM5TestBed('2027-02-06T15:00:00Z');
    await t.ingestion.applyRun(
      sys(t),
      'S11',
      run({
        connectorKey: 'gazette',
        searchRecord: {
          source: 'gazette',
          sourceDetail: 'gazette',
          query: 'RSS',
          resultsCount: 1,
          resultSummary: '1',
        },
        changes: [
          {
            observation: {
              table: 'regulatoryItems',
              key: 'p1-a1',
              contentHash: SHA,
              normalized: {
                externalId: 'p1-a1',
                title: 'Règlement modifiant le Règlement sur les substances désignées (SYNTH)',
                url: 'https://exemple.test/p1/a1',
                part: 'I',
                docKind: 'regulation_proposed',
                publishedAt: '2027-02-06',
                effectiveDate: null,
                commentDeadline: '2027-03-03',
                matchedKeywords: ['substances désignées'],
              },
            },
            change: { kind: 'new' },
          },
        ],
      }),
    );
    const item = (await t.store.regulatoryItems.list())[0];
    expect(item).toMatchObject({ scope: 2, nature: 2, urgency: 1, score: 5, impact: 'high' });
    const dl = (
      await t.platform.deadlines.listForEntity({
        module: 'm5',
        type: 'regulatory_item',
        id: (item?.id ?? '') as never,
      })
    )[0];
    expect(dl?.rule).toBe('M5_REGCHANGE_COMMENT');
    expect(torontoDay(dl?.dueAt ?? '')).toBe('2027-02-24');
  });
  it('@REQ-M5-027 Scénario: Disparition d’une entrée de la GSUR', async () => {
    const t = createM5TestBed('2026-10-31T15:00:00Z');
    await t.watch.addEntry(t.as('regulatory_affairs'), {
      kind: 'ingredient',
      value: 'semaglutide',
      label: 'Sémaglutide',
      role: 'our_molecule',
    });
    const entry = {
      rowHash: 'f'.repeat(64),
      ingredients: 'Semaglutide',
      companyName: 'SYNTH Pharmacare Canada Inc.',
      therapeuticArea: 'A10',
      acceptedYearMonth: '2026-09',
      listAsOf: '2026-09-30',
    };
    const obs = (kind: 'new' | 'removed') => ({
      observation: {
        table: 'genericsUnderReview',
        key: entry.rowHash,
        normalized: entry,
        contentHash: SHA,
      },
      change: { kind },
    });
    await t.ingestion.applyRun(sys(t), 'S05', run({ connectorKey: 'gsur', changes: [obs('new')] }));
    const loaded = (await t.store.genericsUnderReview.list())[0];
    expect(loaded?.firstListAsOf.toISOString().slice(0, 10)).toBe('2026-09-30');
    expect(await t.store.alerts.list({ type: 'gsur_added' })).toHaveLength(1);
    // Liste suivante (moteur : liste complète, clé précédente absente → `removed`).
    await t.ingestion.applyRun(
      sys(t),
      'S05',
      run({ connectorKey: 'gsur', changes: [obs('removed')] }),
    );
    const removed = (await t.store.genericsUnderReview.list())[0];
    expect(removed?.removedFromListAsOf).toBeInstanceOf(Date);
    const alerts = await t.store.alerts.list({ type: 'gsur_removed' });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.severity).toBe('high');
  });

  it('@REQ-M5-004 @REQ-M5-028 Scénario: Changement de frais détecté', async () => {
    const t = createM5TestBed('2027-03-20T15:00:00Z');
    await t.seedReference();
    const before = await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-04-02');
    const url = 'https://www.canada.ca/fr/sante-canada/frais-synth.html';
    await t.ingestion.applyRun(
      sys(t),
      'S14',
      run({
        connectorKey: 'html_watch',
        changes: [
          {
            observation: {
              table: 'regulatoryItems',
              key: url,
              contentHash: 'e'.repeat(64),
              normalized: {
                externalId: url,
                title: "Frais d'examen des présentations de drogues",
                url,
                docKind: 'fee',
                publishedAt: '2027-03-20',
                matchedKeywords: ['frais'],
                referenceProposals: [
                  {
                    kind: 'fee',
                    code: 'HC_FEE_ADMIN_SUB',
                    amountCad: '1099.00',
                    effectiveFrom: '2027-04-01',
                    sourceUrl: url,
                  },
                ],
              },
            },
            change: { kind: 'changed' },
          },
        ],
      }),
    );
    const versions = await t.store.feeSchedules.list({ code: 'HC_FEE_ADMIN_SUB' });
    const proposed = versions.find((v) => v.status === 'proposed');
    expect(proposed?.amountCad).toBe(1099);
    expect(proposed?.verification).toBe('to_confirm');
    // Non utilisée dans les calculs tant qu'une 2e personne ne l'a pas vérifiée.
    const after = await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-04-02');
    expect(after?.id).toBe(before?.id);
    expect(after?.amountCad).not.toBe(1099);
    await t.reference.verify(t.as('qa'), 'fees', proposed?.id ?? '', { decision: 'confirmed' });
    expect((await t.reference.feeAt('HC_FEE_ADMIN_SUB', '2027-04-02'))?.amountCad).toBe(1099);
  });
});

// Dépôts PostgreSQL des lots « M1 fin 2 » : aller-retour des doublons, suivis, échanges,
// réconciliations, mode dégradé et index AER. M0 simulé : clés `*_xfk` vers le socle retirées.
import { PrismaClient } from '@prisma/client';
import type { UUID } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DuplicateService } from '../duplicates/duplicate.service.js';
import { FallbackService } from '../fallback/fallback.service.js';
import { FollowUpService } from '../followup/followup.service.js';
import { PartnerService } from '../partners/partner.service.js';
import { createD2TestBed, type D2TestBed } from '../submission/test-support/bed.js';
import { caseWithSections } from '../test-support/cases.js';
import {
  createMigratedDb,
  dropCoreForeignKeys,
  hasDatabase,
  type ScratchDb,
} from '../test-support/scratch-db.js';
import {
  PrismaCvExtractIndex,
  PrismaDuplicateStore,
  PrismaFallbackStore,
  PrismaFollowUpStore,
  PrismaPartnerStore,
} from './prisma-fin-stores.js';

const PARTNER = '019acb00-0000-7000-9000-0000000b3001' as UUID;

describe.skipIf(!hasDatabase)('Dépôts PostgreSQL de M1 fin 2', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let t: D2TestBed;

  beforeAll(async () => {
    db = await createMigratedDb('fin2');
    await dropCoreForeignKeys(db.client);
    prisma = new PrismaClient({ datasourceUrl: db.url });
    t = createD2TestBed('2027-03-04T15:00:00Z', { prisma });
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    await db?.close();
  });

  it('@REQ-M1-016 doublons : candidat, première approbation et décision à deux personnes', async () => {
    const svc = new DuplicateService(
      t.platform,
      t.repo,
      new PrismaDuplicateStore(prisma),
      t.cases,
      t.intakes,
    );
    const a = await caseWithSections(t);
    const b = await caseWithSections(t);
    const [c] = await svc.screenCase(t.as('pv_specialist'), b.case.id);
    expect(c).toMatchObject({ caseAId: b.case.id, caseBId: a.case.id, decision: 'pending' });
    const body = {
      decision: 'duplicate' as const,
      masterCaseId: a.case.id,
      rationale: 'SYNTH même patient',
    };
    await svc.decide(t.as('pv_specialist'), c!.id, body);
    const { rows } = await db.client.query(
      'SELECT first_approval, decision FROM icsr_duplicate_candidate WHERE id = $1',
      [c!.id],
    );
    expect(rows[0].decision).toBe('pending');
    expect(rows[0].first_approval.userId).toBeTruthy();
    const done = await svc.decide(t.as('medical_reviewer', 'pv_specialist'), c!.id, body);
    expect(done).toMatchObject({ decision: 'duplicate', masterCaseId: a.case.id });
    expect((await svc.list(t.as('pv_specialist'), { decision: ['duplicate'] })).items).toHaveLength(
      1,
    );
  });

  it('@REQ-M1-014 suivis : tentatives, arrêt justifié', async () => {
    const svc = new FollowUpService(t.platform, t.cases, new PrismaFollowUpStore(prisma));
    const st = await caseWithSections(t);
    await t.core.transactions.run(t.as('pv_head'), async (tctx) => {
      await t.repo.updateCase(tctx, {
        ...(await t.cases.requireCase(st.case.id)),
        isSerious: true,
        isUnexpectedAnySuspect: true,
      });
    });
    const ctx = t.as('pv_specialist');
    const r = await svc.create(ctx, st.case.id, {
      channel: 'email',
      templateKey: 'standard',
      questionCodes: ['outcome', 'lot_number'],
      language: 'en',
    });
    expect(r).toMatchObject({ attemptNo: 1, status: 'planned' });
    await svc.update(ctx, r.id, {
      status: 'closed',
      at: '2027-03-04T15:00:00Z',
      stopReason: 'SYNTH injoignable',
    });
    const list = await svc.list(ctx, st.case.id);
    expect(list.items[0]).toMatchObject({ status: 'closed', stopReason: 'SYNTH injoignable' });
    const { rows } = await db.client.query(
      'SELECT questions, language FROM icsr_follow_up_request WHERE id = $1',
      [r.id],
    );
    expect(rows[0]).toMatchObject({ questions: ['outcome', 'lot_number'], language: 'en' });
  });

  it('@REQ-M1-017 échanges et réconciliation signée', async () => {
    const store = new PrismaPartnerStore(prisma);
    const svc = new PartnerService(t.platform, t.repo, t.cases, {
      store,
      directory: { organizationOf: async () => undefined },
      files: { read: async () => new TextEncoder().encode('partner_case_no\nRUSAN-9\n') },
    });
    const st = await caseWithSections(t);
    const ex = await svc.createExchange(t.as('pv_specialist'), st.case.id, {
      partnerId: PARTNER,
      direction: 'inbound',
      method: 'e2b',
      partnerCaseNo: 'RUSAN-1',
      partnerAwareAt: '2027-03-04T10:00:00.000Z',
      exchangedAt: '2027-03-04T12:00:00.000Z',
    });
    expect(ex).toMatchObject({ direction: 'inbound', versionNo: 1 });
    const rec = await svc.reconcile(t.as('pv_head'), PARTNER, {
      periodStart: '2027-03-01',
      periodEnd: '2027-03-31',
      partnerListFileId: '019acb00-0000-7000-9000-0000000e8001',
    });
    expect(rec.discrepancies.map((d) => d.issue).sort()).toEqual([
      'missing_at_biomed',
      'missing_at_partner',
    ]);
    const again = await store.getReconciliation(rec.id as UUID);
    expect(again).toMatchObject({
      periodStart: '2027-03-01',
      periodEnd: '2027-03-31',
      biomedCount: 1,
    });
    expect((await svc.listReconciliations(t.as('pv_head'), PARTNER)).items).toHaveLength(1);
  });

  it('@REQ-M1-022 mode dégradé : épisode, saisie a posteriori à la date réelle, rapport', async () => {
    const svc = new FallbackService(
      t.platform,
      t.intakes,
      t.cases,
      new PrismaFallbackStore(prisma),
    );
    const ep = await svc.declare(t.as('pv_head'), {
      reason: 'SYNTH panne',
      startedAt: '2027-03-03T09:00:00Z',
    });
    const res = await svc.recordPaperIntake(t.as('pv_specialist'), ep.id, {
      receivedAt: '2027-03-03T14:00:00Z',
      channel: 'fax',
      summary: 'SYNTH télécopie',
    });
    expect(Date.parse((await t.intakes.require(res.id)).receivedAt)).toBe(
      Date.parse('2027-03-03T14:00:00Z'),
    );
    const report = await svc.close(t.as('pv_head'), ep.id);
    expect(report).toMatchObject({ paperIntakes: 1, ciomsSent: 0, pendingValidation: 1 });
    expect((await svc.state(t.as('pv_specialist'))).open).toBeNull();
  });

  it('@REQ-M1-012 index AER : cumulatif', async () => {
    const idx = new PrismaCvExtractIndex(prisma);
    const run = '019acb00-0000-7000-9000-0000000f3001' as UUID;
    await t.core.transactions.run(t.as('pv_head'), (tctx) => idx.merge(tctx, run, ['A-1', 'A-2']));
    await t.core.transactions.run(t.as('pv_head'), (tctx) => idx.merge(tctx, run, ['A-2', 'A-3']));
    expect(await idx.count()).toBe(3);
    expect(await idx.has('A-1')).toBe(true);
    expect(await idx.has('A-3')).toBe(true);
  });
});

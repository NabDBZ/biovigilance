// IA-01 L7 sur une base jetable migrée depuis 0001_core : brouillon FakeProvider injecté (L4 × L5),
// suggestions acceptées par le dépôt documentaire, citations ouvertes, « Relue » puis « QA faite »
// par deux personnes (dépôt Prisma réel), barrière levée ; tables de relecture en ajout seulement
// (déclencheurs) et contraintes CHECK. Données 100 % synthétiques (produit fictif « Velquorastat »).
import { createHash } from 'node:crypto';
import { FakeProvider, OutboundGuard } from '@biovigil/ai';
import {
  BiovigilError,
  type JsonValue,
  type TransferGuard,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { listCitations } from '@biovigil/documents/editor/ai-draft';
import { DocumentRepository } from '@biovigil/documents/repository';
import { createStructuredLogger } from '@biovigil/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DRAFTING_CONFIG } from '../drafting/config/drafting.config.js';
import { DocumentDraftSink, type DocumentSinkDb } from '../drafting/document-sink.js';
import { AiDraftingService } from '../drafting/drafting.service.js';
import { PrismaAiDraftSourceRepository, PrismaAiReportReader } from '../drafting/readers.js';
import { PrismaAiDraftStore } from '../drafting/store.js';
import { fakeDraftPlatform } from '../drafting/test-support/memory.js';
import {
  createAiScratchDb,
  hasDatabase,
  type AiScratchDb,
} from '../sources/test-support/scratch-db.js';
import { PrismaReviewDocuments, type ReviewDocumentsDb } from './ports.js';
import { AiReviewService } from './review.service.js';
import { PrismaAiReviewStore } from './store.js';
import { QA_PERSON, REVIEWER, acceptAllSuggestions, asrTemplate } from './test-support/memory.js';

const id = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const R = {
  substance: id(0xa1900),
  node: id(0xa1901),
  rsiDoc: id(0xa1902),
  rsiVersion: id(0xa1903),
  reportDoc: id(0xa1904),
  reportVersion: id(0xa1905),
  report: id(0xa1906),
  snapshot: id(0xa1907),
  source: id(0xa1910),
  page: id(0xa1911),
  passage: id(0xa1912),
};
const TEXT =
  'Velquorastat exposure was higher in elderly patients with hepatic impairment. Dose adjustment is not required.';

const transferGuard = {
  assertAllowed: async () => {
    throw new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'errors.transfer');
  },
} as unknown as TransferGuard;

describe.skipIf(!hasDatabase)('IA-01 L7 : relecture et QA sur PostgreSQL', () => {
  let db: AiScratchDb;
  let drafting: AiDraftingService;
  let review: AiReviewService;
  let repo: DocumentRepository;
  let fake: ReturnType<typeof fakeDraftPlatform>;

  beforeAll(async () => {
    db = await createAiScratchDb('l7');
    const q = (sql: string, params: unknown[] = []) => db.client.query(sql, params);
    for (const [u, n] of [
      [REVIEWER.actor.id, 'r'],
      [QA_PERSON.actor.id, 'q'],
    ] as const) {
      await q(
        `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
         VALUES ($1, 'https://login.example.test', $2, $3, 'SYNTH IA', now())`,
        [u, `synth-ia7-${n}`, `synth-ia7-${n}@exemple.test`],
      );
    }
    const USER = REVIEWER.actor.id;
    await q(
      `INSERT INTO substances (id, inn_fr, inn_en, rsd_schedule, symbol, updated_at)
       VALUES ($1, 'velquorastat', 'velquorastat', 'none', 'none', now())`,
      [R.substance],
    );
    await q(
      `INSERT INTO classification_nodes (id, code, title_fr, title_en, default_retention_class,
         default_confidentiality)
       VALUES ($1, 'TEST-IA7', 'Nœud test', 'Test node', 'DEFAULT_UNCLASSIFIED', 'internal')`,
      [R.node],
    );
    for (const [doc, ver, n, type, content] of [
      [R.rsiDoc, R.rsiVersion, 1, 'publication', null],
      [R.reportDoc, R.reportVersion, 2, 'report', JSON.stringify(asrTemplate('en'))],
    ] as const) {
      await q(
        `INSERT INTO documents (id, number, type, title, module, language, confidentiality,
           classification_node_id, retention_class_code, owner_user_id, created_by, updated_at)
         VALUES ($1, $2, $3::"DocumentType", 'Synthetic', 'm2', 'en', 'internal', $4,
           'DEFAULT_UNCLASSIFIED', $5, $5, now())`,
        [doc, `BIO-DOC-2026-99700${n}`, type, R.node, USER],
      );
      await q(
        `INSERT INTO document_versions (id, document_id, version, major, minor, status,
           content_format, content_ref, created_by, updated_at)
         VALUES ($1, $2, '1.0', 1, 0, 'draft'::"DocumentVersionStatus", 'tiptap_json', $3::jsonb, $4, now())`,
        [ver, doc, content, USER],
      );
      await q(`UPDATE documents SET current_version_id = $1 WHERE id = $2`, [ver, doc]);
    }
    await q(
      `INSERT INTO m2_periodic_report (id, number, type, substance_id, format, period_start,
         period_end, status, language, document_id, rsi_document_version_id, updated_at)
       VALUES ($1, 'BIO-ASR-2026-0097', 'asr', $2, 'hc_asr', '2025-01-01', '2025-12-31',
         'drafting', 'en', $3, $4, now())`,
      [R.report, R.substance, R.reportDoc, R.rsiVersion],
    );
    await q(
      `INSERT INTO m2_compilation_snapshot (id, report_id, created_by_id, m1_query, m1_case_ids,
         interval_case_count, cumulative_case_count, tabulations, special_situations,
         exposure_dataset_ids, literature_summary, signals_summary, foreign_actions_summary,
         meddra_version, sha256)
       VALUES ($1, $2, $3, '{}', '{}', 0, 0, '{}', '{}', '{}', '{}', '[]', '{}', '27.1', $4)`,
      [R.snapshot, R.report, USER, sha('snapshot')],
    );
    await q(
      `INSERT INTO ai_source_document (id, type, document_version_id, title, language, licence,
         sha256, page_count, extractor, retrieved_at, created_by)
       VALUES ($1, 'monograph', $2, 'Velquorastat product monograph (synthetic)', 'en',
         'synthetic', $3, 1, 'text-v1', now(), $4)`,
      [R.source, R.rsiVersion, sha(R.source), USER],
    );
    await q(
      `INSERT INTO ai_source_page (id, document_id, page_number, text, sha256)
       VALUES ($1, $2, 1, $3, $4)`,
      [R.page, R.source, TEXT, sha(TEXT)],
    );
    await q(
      `INSERT INTO ai_source_passage (id, document_id, ordinal, section_path, page_start,
         page_end, char_start, char_end, text, sha256)
       VALUES ($1, $2, 0, '{PART I,Special Populations,Geriatrics}', 1, 1, 0, $3, $4, $5)`,
      [R.passage, R.source, TEXT.length, TEXT, sha(TEXT)],
    );

    fake = fakeDraftPlatform();
    const prisma = db.prisma;
    const platform = {
      ...fake.platform,
      transactions: {
        run: <T>(
          ctx: Parameters<typeof fake.platform.transactions.run>[0],
          fn: (t: TxRequestContext) => Promise<T>,
        ) =>
          prisma.$transaction((tx) =>
            fn({ ...ctx, tx: tx as unknown as TxClient } as TxRequestContext),
          ),
      },
    };
    repo = new DocumentRepository({
      prisma,
      audit: fake.platform.audit as never,
      events: { publish: async () => undefined } as never,
      authz: { assert: async () => undefined, can: async () => true } as never,
      signatures: {} as never,
    });
    drafting = new AiDraftingService({
      platform: platform as never,
      store: new PrismaAiDraftStore(prisma),
      reports: new PrismaAiReportReader(prisma),
      sources: new PrismaAiDraftSourceRepository(prisma),
      guard: new OutboundGuard({
        transferGuard,
        logger: createStructuredLogger({ sink: () => undefined }),
      }),
      provider: () => new FakeProvider(),
      sink: new DocumentDraftSink({ db: prisma as unknown as DocumentSinkDb, documents: repo }),
      config: DRAFTING_CONFIG,
      serviceContext: () => ({
        ...REVIEWER,
        actor: { kind: 'service', id: USER as UUID, roles: [], permissions: new Set() },
      }),
    });
    review = new AiReviewService({
      platform: platform as never,
      store: new PrismaAiReviewStore(prisma),
      drafts: new PrismaAiDraftStore(prisma),
      reports: new PrismaAiReportReader(prisma),
      sources: new PrismaAiDraftSourceRepository(prisma),
      documents: new PrismaReviewDocuments(prisma as unknown as ReviewDocumentsDb, repo),
    });
  }, 240_000);

  afterAll(async () => {
    await db?.close();
  });

  it('brouillon → suggestions acceptées → Relue (A) → QA faite (B) → barrière levée', async () => {
    await drafting.request(REVIEWER, R.report, { sections: ['asr.6.5'] });
    const res = await drafting.process({
      ...REVIEWER,
      actor: { ...REVIEWER.actor, kind: 'service' },
    });
    expect(res.counts).toMatchObject({ completed: 1, generated: 1 });
    let v = await review.view(REVIEWER, R.report);
    expect(v.sections.map((s) => [s.sectionId, s.status])).toEqual([['asr.6.5', 'ai_draft']]);
    expect(v.gate.ready).toBe(false);

    // L'éditeur enregistre le brouillon après acceptation des suggestions (jsonb : clés réordonnées).
    const { tiptapJson, revision } = await repo.getContent(REVIEWER, R.reportVersion as UUID);
    await repo.updateContent(REVIEWER, R.reportVersion as UUID, {
      tiptapJson: acceptAllSuggestions(tiptapJson) as JsonValue,
      revision,
    });
    const doc = (await repo.getContent(REVIEWER, R.reportVersion as UUID)).tiptapJson;
    for (const c of listCitations(doc as never)) {
      await review.logCitationOpened(REVIEWER, R.report, {
        passageId: c.attrs.passageId,
        sourceDocumentId: c.attrs.sourceDocumentId,
        sourceType: c.attrs.sourceType,
        sha256: c.attrs.sha256,
        sectionId: 'asr.6.5',
      });
    }
    await review.setStatus(REVIEWER, R.report, 'asr.6.5', { status: 'reviewed' });
    v = await review.setStatus(QA_PERSON, R.report, 'asr.6.5', {
      status: 'qa_done',
      confirmedItems: ai.AI_QA_DEFAULT_CHECKLIST.map((i) => i.code),
    });
    expect(v.sections[0]).toMatchObject({
      status: 'qa_done',
      reviewedBy: REVIEWER.actor.id,
      qaBy: QA_PERSON.actor.id,
      changedSinceQa: false,
    });
    expect(v.gate).toEqual({ ready: true, blockers: [] });
    expect(v.disclosure?.text).toMatch(/^AI-assisted drafting: yes, model .+, instructions /);
  });

  it('tables de relecture en ajout seulement ; contraintes CHECK', async () => {
    const q = (sql: string, params: unknown[] = []) => db.client.query(sql, params);
    await expect(q(`UPDATE ai_review_event SET status = 'in_review'`)).rejects.toThrow();
    await expect(q(`DELETE FROM ai_review_event`)).rejects.toThrow();
    await expect(q(`DELETE FROM ai_citation_open`)).rejects.toThrow();
    await expect(q(`TRUNCATE ai_citation_open`)).rejects.toThrow();
    const ev = await q(`SELECT draft_section_id FROM ai_review_event LIMIT 1`);
    const draftSection = (ev.rows[0] as { draft_section_id: string }).draft_section_id;
    await expect(
      q(
        `INSERT INTO ai_review_event (id, report_id, section_id, draft_section_id, status, actor_id)
         VALUES ($1, $2, 'asr.6.5', $3, 'ai_draft', $4)`,
        [id(0xa1990), R.report, draftSection, REVIEWER.actor.id],
      ),
    ).rejects.toThrow(/check/i);
    await expect(
      q(
        `INSERT INTO ai_review_event (id, report_id, section_id, draft_section_id, status, actor_id)
         VALUES ($1, $2, 'asr.6.5', $3, 'reviewed', $4)`,
        [id(0xa1991), R.report, draftSection, REVIEWER.actor.id],
      ),
    ).rejects.toThrow(/check/i);
    await expect(
      q(
        `INSERT INTO ai_citation_open (id, report_id, user_id, passage_id, source_document_id,
           source_type, sha256) VALUES ($1, $2, $3, NULL, NULL, 'monograph', $4)`,
        [id(0xa1992), R.report, REVIEWER.actor.id, 'a'.repeat(64)],
      ),
    ).rejects.toThrow(/check/i);
  });
});

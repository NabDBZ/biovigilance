// IA-01 L4 × L5 : chaîne complète sur une base jetable migrée depuis 0001_core —
// sélection (règles + FTS, lecteurs Prisma réels) → OutboundGuard → FakeProvider (aucun appel
// réel) → vérificateur → `applyAiDraft` + `applyBibliography` (L5) → brouillon du rapport
// enregistré par le dépôt documentaire (révision, vérification des citations, audit).
// Données 100 % synthétiques (produit fictif « Velquorastat »).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FakeProvider, OutboundGuard } from '@biovigil/ai';
import {
  BiovigilError,
  type TransferGuard,
  type TxClient,
  type TxRequestContext,
} from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { AI_ASSISTANT_AUTHOR_ID, listCitations } from '@biovigil/documents/editor/ai-draft';
import { DocumentRepository } from '@biovigil/documents/repository';
import { createStructuredLogger } from '@biovigil/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAiScratchDb,
  hasDatabase,
  type AiScratchDb,
} from '../sources/test-support/scratch-db.js';
import { DRAFTING_CONFIG } from './config/drafting.config.js';
import { DocumentDraftSink, type DocumentSinkDb } from './document-sink.js';
import { AiDraftingService } from './drafting.service.js';
import { PrismaAiDraftSourceRepository, PrismaAiReportReader } from './readers.js';
import { PrismaAiDraftStore } from './store.js';
import { fakeDraftPlatform, userCtx } from './test-support/memory.js';

/** Nœud TipTap (sous-ensemble lu par le test). */
interface JSONContent {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: JSONContent[];
}

const id = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const USER = userCtx([]).actor.id;
const R = {
  substance: id(0xa1600),
  node: id(0xa1601),
  rsiDoc: id(0xa1602),
  rsiVersion: id(0xa1603),
  reportDoc: id(0xa1604),
  reportVersion: id(0xa1605),
  report: id(0xa1606),
  snapshot: id(0xa1607),
  article: id(0xa1608),
  outcome: id(0xa1609),
  srcMonograph: id(0xa1610),
  srcArticle: id(0xa1611),
};
const MONO_TEXT =
  'Velquorastat exposure was higher in elderly patients with hepatic impairment. Dose adjustment is not required.';
const ART_TEXT =
  'Elderly patients treated with velquorastat showed transient elevations of hepatic transaminases. All cases resolved.';
const ART_TITLE = 'Velquorastat in elderly patients: a synthetic cohort';

const transferGuard = {
  assertAllowed: async () => {
    throw new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'errors.transfer');
  },
} as unknown as TransferGuard;

function template(): JSONContent {
  const raw = readFileSync(
    new URL(
      '../../../../../packages/documents/templates/m2/asr/TPL-M2-ASR-HC.en.json',
      import.meta.url,
    ),
    'utf8',
  );
  return (JSON.parse(raw) as { content: JSONContent }).content;
}

const marksOf = (node: JSONContent | undefined, out: NonNullable<JSONContent['marks']> = []) => {
  if (!node) return out;
  out.push(...(node.marks ?? []));
  for (const c of node.content ?? []) marksOf(c, out);
  return out;
};
const textOf = (n: JSONContent): string => (n.text ?? '') + (n.content ?? []).map(textOf).join('');

describe.skipIf(!hasDatabase)('IA-01 L4 × L5 : injection dans le brouillon du rapport', () => {
  let db: AiScratchDb;
  let service: AiDraftingService;
  let fake: ReturnType<typeof fakeDraftPlatform>;
  let provider: FakeProvider;

  beforeAll(async () => {
    db = await createAiScratchDb('l4');
    const q = (sql: string, params: unknown[] = []) => db.client.query(sql, params);
    await q(
      `INSERT INTO users (id, oidc_issuer, oidc_subject, email, display_name, updated_at)
       VALUES ($1, 'https://login.example.test', 'synth-ia4', 'synth-ia4@exemple.test', 'SYNTH IA', now())`,
      [USER],
    );
    await q(
      `INSERT INTO substances (id, inn_fr, inn_en, rsd_schedule, symbol, updated_at)
       VALUES ($1, 'velquorastat', 'velquorastat', 'none', 'none', now())`,
      [R.substance],
    );
    await q(
      `INSERT INTO classification_nodes (id, code, title_fr, title_en, default_retention_class,
         default_confidentiality)
       VALUES ($1, 'TEST-IA4', 'Nœud test', 'Test node', 'DEFAULT_UNCLASSIFIED', 'internal')`,
      [R.node],
    );
    for (const [doc, ver, n, type, status, content] of [
      [R.rsiDoc, R.rsiVersion, 1, 'publication', 'draft', null],
      [R.reportDoc, R.reportVersion, 2, 'report', 'draft', JSON.stringify(template())],
    ] as const) {
      await q(
        `INSERT INTO documents (id, number, type, title, module, language, confidentiality,
           classification_node_id, retention_class_code, owner_user_id, created_by, updated_at)
         VALUES ($1, $2, $3::"DocumentType", 'Synthetic', 'm2', 'en', 'internal', $4,
           'DEFAULT_UNCLASSIFIED', $5, $5, now())`,
        [doc, `BIO-DOC-2026-99400${n}`, type, R.node, USER],
      );
      await q(
        `INSERT INTO document_versions (id, document_id, version, major, minor, status,
           content_format, content_ref, created_by, updated_at)
         VALUES ($1, $2, '1.0', 1, 0, $3::"DocumentVersionStatus", 'tiptap_json', $4::jsonb, $5, now())`,
        [ver, doc, status, content, USER],
      );
      await q(`UPDATE documents SET current_version_id = $1 WHERE id = $2`, [ver, doc]);
    }
    await q(
      `INSERT INTO m2_periodic_report (id, number, type, substance_id, format, period_start,
         period_end, status, language, document_id, rsi_document_version_id, updated_at)
       VALUES ($1, 'BIO-ASR-2026-0094', 'asr', $2, 'hc_asr', '2025-01-01', '2025-12-31',
         'compiled', 'en', $3, $4, now())`,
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
      `INSERT INTO m3_article (id, pmid, fingerprint, title, abstract, authors, language,
         first_retrieved_at, updated_at)
       VALUES ($1, '90000094', $2, $3, $4, '[]', 'eng', now(), now())`,
      [R.article, 'e'.repeat(64), ART_TITLE, ART_TEXT],
    );
    await q(
      `INSERT INTO m3_article_outcome (id, article_id, substance_id, type, proposed_by_id,
         confirmed_by_id, confirmed_at, updated_at)
       VALUES ($1, $2, $3, 'asr_relevant', $4, $4, '2025-06-01T12:00:00Z', now())`,
      [R.outcome, R.article, R.substance, USER],
    );
    const source = async (
      docId: string,
      type: string,
      title: string,
      text: string,
      path: string,
      extra: { pmid?: string; article?: string; version?: string },
    ) => {
      await q(
        `INSERT INTO ai_source_document (id, type, pmid, m3_article_id, document_version_id, title,
           language, licence, sha256, page_count, extractor, retrieved_at, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, 'en', 'synthetic', $7, 1, 'text-v1', now(), $8)`,
        [
          docId,
          type,
          extra.pmid ?? null,
          extra.article ?? null,
          extra.version ?? null,
          title,
          sha(docId),
          USER,
        ],
      );
      await q(
        `INSERT INTO ai_source_page (id, document_id, page_number, text, sha256)
         VALUES ($1, $2, 1, $3, $4)`,
        [id(Number.parseInt(docId.slice(-5), 16) + 0x100), docId, text, sha(text)],
      );
      await q(
        `INSERT INTO ai_source_passage (id, document_id, ordinal, section_path, page_start,
           page_end, char_start, char_end, text, sha256)
         VALUES ($1, $2, 0, $3::text[], 1, 1, 0, $4, $5, $6)`,
        [
          id(Number.parseInt(docId.slice(-5), 16) + 0x200),
          docId,
          path,
          text.length,
          text,
          sha(text),
        ],
      );
    };
    await source(
      R.srcMonograph,
      'monograph',
      'Velquorastat product monograph (synthetic)',
      MONO_TEXT,
      '{PART I,Special Populations,Geriatrics}',
      { version: R.rsiVersion },
    );
    await source(R.srcArticle, 'pubmed_abstract', ART_TITLE, ART_TEXT, '{Abstract,Results}', {
      pmid: '90000094',
      article: R.article,
    });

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
    const documents = new DocumentRepository({
      prisma,
      audit: fake.platform.audit as never,
      events: { publish: async () => undefined } as never,
      authz: { assert: async () => undefined, can: async () => true } as never,
      signatures: {} as never,
    });
    provider = new FakeProvider();
    service = new AiDraftingService({
      platform: platform as never,
      store: new PrismaAiDraftStore(prisma),
      reports: new PrismaAiReportReader(prisma),
      sources: new PrismaAiDraftSourceRepository(prisma),
      guard: new OutboundGuard({
        transferGuard,
        logger: createStructuredLogger({ sink: () => undefined }),
      }),
      provider: () => provider,
      sink: new DocumentDraftSink({
        db: prisma as unknown as DocumentSinkDb,
        documents,
        now: () => new Date('2026-12-04T15:00:00Z'),
      }),
      config: DRAFTING_CONFIG,
      serviceContext: () => ({
        ...userCtx([]),
        actor: { kind: 'service', id: USER, roles: ['svc_m2_safety'], permissions: new Set() },
      }),
    });
  }, 240_000);

  afterAll(async () => {
    await db?.close();
  });

  it('FakeProvider → vérificateur → applyAiDraft → document enregistré avec suggestions et citations', async () => {
    const ctx = userCtx([ai.AI_DRAFT_REQUEST_PERMISSION, ai.AI_DRAFT_READ_PERMISSION]);
    const queued = await service.request(ctx, R.report, { sections: ['asr.6.5'] });
    expect(queued.state).toBe('queued');
    const svc = { ...ctx, actor: { ...ctx.actor, kind: 'service' as const } };
    const res = await service.process(svc);
    expect(res.counts).toMatchObject({ claimed: 1, completed: 1, generated: 1 });
    expect(provider.calls).toHaveLength(1);

    // FakeProvider : consignes reçues seulement (aucun appel réel).
    expect(JSON.stringify(provider.calls[0])).toContain('6.5 Special populations');

    const version = await db.prisma.documentVersion.findUniqueOrThrow({
      where: { id: R.reportVersion },
    });
    expect(version.revision).toBe(1);
    const doc = version.contentRef as JSONContent;
    const marks = marksOf(doc);
    const insertions = marks.filter(
      (m) => m.type === 'insertion' && m.attrs?.['author'] === AI_ASSISTANT_AUTHOR_ID,
    );
    expect(insertions.length).toBeGreaterThan(0);
    const citations = listCitations(doc as never);
    expect(citations.map((c) => c.attrs.sourceDocumentId).sort()).toEqual(
      [R.srcArticle, R.srcMonograph].sort(),
    );
    const article = citations.find((c) => c.attrs.sourceDocumentId === R.srcArticle);
    expect(article?.attrs.label).toBe('[1]');
    expect(article?.attrs.sha256).toBe(sha(ART_TEXT));

    // Annexe 7 : référence Vancouver de l'article cité.
    const blocks = doc.content ?? [];
    const annex = blocks.findIndex((b) => b.attrs?.['sectionId'] === 'asr.appendix.7');
    expect(annex).toBeGreaterThanOrEqual(0);
    expect(
      blocks
        .slice(annex + 1)
        .map(textOf)
        .join('\n'),
    ).toContain(ART_TITLE);

    // Audits : point de sauvegarde du document et injection tracée par le pipeline.
    const events = fake.audits.map((a) => a.metadata?.['event'] ?? a.reason);
    expect(events).toContain('draft_checkpoint');
    const injected = fake.audits.find((a) => a.metadata?.['event'] === 'ai_draft.injected');
    expect(injected?.metadata).toMatchObject({
      documentVersionId: R.reportVersion,
      revision: 1,
      citations: 2,
      bibliographyEntries: 1,
    });
    // Aucune trace du texte des passages dans les audits.
    expect(JSON.stringify(fake.audits)).not.toContain('Velquorastat exposure was higher');
  });

  it('régénération : les suggestions IA non résolues de la section sont remplacées', async () => {
    const ctx = userCtx([ai.AI_DRAFT_REQUEST_PERMISSION, ai.AI_DRAFT_READ_PERMISSION]);
    const before = listCitations(
      (await db.prisma.documentVersion.findUniqueOrThrow({ where: { id: R.reportVersion } }))
        .contentRef as never,
    ).length;
    await service.regenerate(ctx, R.report, 'asr.6.5', { instruction: 'Be more concise.' });
    const version = await db.prisma.documentVersion.findUniqueOrThrow({
      where: { id: R.reportVersion },
    });
    expect(version.revision).toBe(2);
    expect(listCitations(version.contentRef as never)).toHaveLength(before);
    const injected = fake.audits.filter((a) => a.metadata?.['event'] === 'ai_draft.injected');
    expect(injected.at(-1)?.metadata?.['removedSuggestions']).toBeGreaterThan(0);
  });

  it('version figée : injection refusée par le dépôt, échec audité, section conservée', async () => {
    await db.client.query(`UPDATE document_versions SET locked_at = now() WHERE id = $1`, [
      R.reportVersion,
    ]);
    const ctx = userCtx([ai.AI_DRAFT_REQUEST_PERMISSION, ai.AI_DRAFT_READ_PERMISSION]);
    const run = await service.regenerate(ctx, R.report, 'asr.6.5', { instruction: 'Shorter.' });
    expect(run.results[0]?.state).toBe('generated');
    const failed = fake.audits.filter((a) => a.metadata?.['event'] === 'ai_draft.sink_failed');
    expect(failed.at(-1)?.metadata?.['code']).toBe('locked');
  });
});

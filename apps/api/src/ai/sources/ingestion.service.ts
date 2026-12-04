/**
 * Service d'ingestion et de lecture des sources IA (IA-01 §5.2, §6 ; lot L3).
 *
 * - **Flag** : tout appel exige `m2.ai.asr_drafting.enabled` (valeur prudente `false`), lu par
 *   `SettingsService.flag` à chaque appel ; désactivé ⇒ refus `INVALID_STATE`.
 * - **Liste blanche** : seuls les types de `AI_SOURCE_TYPES` sont admis (zod), et la base refuse
 *   tout autre type (CHECK).
 * - **Idempotence** : une source est identifiée par (`type`, `sha256` du contenu) ; une seconde
 *   ingestion du même contenu renvoie la source existante (`created: false`), sans écriture ni
 *   audit. Une course entre deux ingestions est tranchée par l'index unique.
 * - **Audit** : chaque création est journalisée dans la transaction (`audit.record`), sans texte
 *   de source dans l'audit (empreintes et compteurs seulement).
 * - **Aucune PII** : M3 n'est lu que pour le titre et le résumé (`readers.ts`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import {
  BiovigilError,
  type AuditService,
  type AuthzService,
  type Clock,
  type PageRequest,
  type RequestContext,
  type SettingsService,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import * as aiSources from '@biovigil/contracts/ai';
import type { z } from 'zod';
import type { AiSourcesConfig } from './config/sources.config.js';
import type { PdfTextExtractor } from './extract/pdf-text.js';
import type { M3ArticleReader, M5NoticeReader } from './readers.js';
import { splitMonograph } from './split/monograph.js';
import type { PassageDraft } from './split/passages.js';
import { splitAbstract, splitNotice } from './split/text-sources.js';
import type { AiSourceStore, SourceDocumentRow, SourcePassageRow } from './store.js';

type AiSourceDocument = aiSources.AiSourceDocument;
type AiSourcePassage = aiSources.AiSourcePassage;
type AiIngestResult = aiSources.AiIngestResult;

/** Exécuteur de transactions de la plateforme (jeton `CORE_SERVICE_TOKENS.transactions`). */
export interface AiTransactionRunner {
  run<T>(ctx: RequestContext, fn: (tctx: TxRequestContext) => Promise<T>): Promise<T>;
}

/** Services du socle utilisés. */
export interface AiSourcesPlatform {
  clock: Clock;
  transactions: AiTransactionRunner;
  audit: AuditService;
  authz: Pick<AuthzService, 'assert'>;
  settings: Pick<SettingsService, 'flag'>;
}

/** Dépendances du service. */
export interface AiSourcesDeps {
  platform: AiSourcesPlatform;
  store: AiSourceStore;
  extractor: PdfTextExtractor;
  m3: M3ArticleReader;
  m5: M5NoticeReader;
  config: AiSourcesConfig;
}

/** Source prête à enregistrer (après extraction et découpe). */
export interface SourceDraft {
  type: string;
  origin: aiSources.AiSourceOrigin;
  title: string;
  language: string;
  licence: string;
  url: string | null;
  sha256: string;
  extractor: string;
  /** Texte des pages (`pages[0]` = page 1). */
  pages: string[];
  passages: PassageDraft[];
}

/** Empreinte SHA-256 hexadécimale. */
export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Texte canonique d'une source textuelle : identité d'origine et contenu (idempotence). */
function canonicalHash(origin: aiSources.AiSourceOrigin, pageText: string): string {
  const keys = Object.keys(origin).sort() as (keyof typeof origin)[];
  const ref = keys.map((k) => `${k}=${origin[k] ?? ''}`).join('&');
  return sha256(`${ref}\n${pageText}`);
}

const TEXT_EXTRACTOR = `text;${aiSources.AI_PAGE_TEXT_RULE}`;

function fail(code: 'VALIDATION' | 'NOT_FOUND' | 'INVALID_STATE', key: string): never {
  throw new BiovigilError(code, `m2.errors.ai_${key}`);
}

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw new BiovigilError('VALIDATION', 'm2.errors.ai_invalid_input', {
    issues: r.error.issues.map((i) => `${i.path.map(String).join('.')}:${i.code}`),
  });
}

/** Service des sources IA. */
export class AiSourcesService {
  constructor(private readonly deps: AiSourcesDeps) {}

  private async enabled(): Promise<void> {
    if (!(await this.deps.platform.settings.flag(aiSources.AI_ASR_DRAFTING_FLAG))) {
      fail('INVALID_STATE', 'disabled');
    }
  }

  private async guard(ctx: RequestContext, permission: string): Promise<void> {
    await this.enabled();
    await this.deps.platform.authz.assert(ctx, permission);
  }

  // ───────────────────────────── Ingestion ─────────────────────────────

  /** Monographie (RSI M1) : extraction PDF avec pages et décalages, découpe par titres. */
  async ingestMonograph(
    ctx: RequestContext,
    input: aiSources.AiIngestMonographInput,
    pdf: Uint8Array,
  ): Promise<AiIngestResult> {
    await this.guard(ctx, aiSources.AI_SOURCE_INGEST_PERMISSION);
    const i = parse(aiSources.aiIngestMonographInputSchema, input);
    const hash = sha256(pdf);
    const existing = await this.deps.store.findByHash('monograph', hash);
    if (existing) return this.existing(existing);
    const { pages, extractor } = await this.deps.extractor.extract(pdf);
    if (pages.length === 0) fail('VALIDATION', 'empty_pdf');
    const { config } = this.deps;
    const split = splitMonograph(pages, config.monograph, {
      target: config.targetPassageChars,
      max: config.maxPassageChars,
    });
    return this.record(ctx, {
      type: 'monograph',
      origin: { documentVersionId: i.documentVersionId },
      title: i.title,
      language: i.language,
      licence: i.licence,
      url: i.url ?? null,
      sha256: hash,
      extractor,
      pages: pages.map((p) => p.text),
      passages: split.passages,
    });
  }

  /** Résumé PubMed lu depuis M3 (titre et résumé seulement). */
  async ingestPubmedAbstract(
    ctx: RequestContext,
    input: aiSources.AiIngestPubmedInput,
  ): Promise<AiIngestResult> {
    await this.guard(ctx, aiSources.AI_SOURCE_INGEST_PERMISSION);
    const i = parse(aiSources.aiIngestPubmedInputSchema, input);
    const article = await this.deps.m3.get(i.m3ArticleId);
    if (!article) fail('NOT_FOUND', 'source_not_found');
    const cfg = this.deps.config.abstract;
    const split = splitAbstract(article, cfg);
    const origin: aiSources.AiSourceOrigin = {
      m3ArticleId: article.id as UUID,
      ...(article.pmid ? { pmid: article.pmid } : {}),
      ...(article.doi ? { doi: article.doi } : {}),
    };
    const lang = (article.language ?? '').toLowerCase();
    return this.record(ctx, {
      type: 'pubmed_abstract',
      origin,
      title: article.title,
      language: cfg.languageMap[lang] ?? (/^[a-z]{2,3}$/.test(lang) ? lang : 'und'),
      licence: cfg.licence,
      url: article.pmid ? cfg.urlTemplate.replace('{pmid}', article.pmid) : null,
      sha256: canonicalHash(origin, split.pageText),
      extractor: TEXT_EXTRACTOR,
      pages: [split.pageText],
      passages: split.passages,
    });
  }

  /** Avis public de Santé Canada (M5 : rappel ou avis) : un passage par paragraphe. */
  async ingestNotice(
    ctx: RequestContext,
    input: aiSources.AiIngestNoticeInput,
  ): Promise<AiIngestResult> {
    await this.guard(ctx, aiSources.AI_SOURCE_INGEST_PERMISSION);
    const i = parse(aiSources.aiIngestNoticeInputSchema, input);
    const notice = await this.deps.m5.get(i.m5NoticeRef);
    if (!notice) fail('NOT_FOUND', 'source_not_found');
    const cfg = this.deps.config.notice;
    const lang = notice.language === 'fr' ? 'fr' : 'en';
    const labels = cfg.recallFieldLabels[lang] ?? cfg.recallFieldLabels.en;
    if (!labels) fail('INVALID_STATE', 'notice_labels_missing');
    const split = splitNotice(
      cfg.kindLabels[notice.kind][lang] ?? notice.kind,
      notice.fields
        .filter((f): f is { key: typeof f.key; text: string } => Boolean(f.text))
        .map((f) => ({ label: labels[f.key], text: f.text })),
    );
    const origin: aiSources.AiSourceOrigin = { m5NoticeRef: notice.ref };
    return this.record(ctx, {
      type: 'hc_public_notice',
      origin,
      title: notice.title,
      language: notice.language,
      licence: i.licence,
      url: notice.url,
      sha256: canonicalHash(origin, split.pageText),
      extractor: TEXT_EXTRACTOR,
      pages: [split.pageText],
      passages: split.passages,
    });
  }

  /**
   * Enregistre une source déjà découpée (point d'entrée commun). Refuse tout type hors liste
   * blanche et toute localisation qui ne reconstruit pas exactement le texte du passage.
   */
  async ingest(ctx: RequestContext, draft: SourceDraft): Promise<AiIngestResult> {
    await this.guard(ctx, aiSources.AI_SOURCE_INGEST_PERMISSION);
    return this.record(ctx, draft);
  }

  private async record(ctx: RequestContext, draft: SourceDraft): Promise<AiIngestResult> {
    const type = aiSources.aiSourceTypeSchema.safeParse(draft.type);
    if (!type.success) fail('VALIDATION', 'source_type_not_allowed');
    const origin = parse(aiSources.aiSourceOriginSchema, draft.origin);
    if (!/^[0-9a-f]{64}$/.test(draft.sha256)) fail('VALIDATION', 'invalid_hash');
    if (draft.pages.length === 0) fail('VALIDATION', 'no_page');
    for (const p of draft.passages) {
      if (aiSources.sliceSourceText(draft.pages, p) !== p.text || p.text.trim() === '') {
        fail('VALIDATION', 'passage_offsets_mismatch');
      }
    }
    const { store, platform } = this.deps;
    const before = await store.findByHash(type.data, draft.sha256);
    if (before) return this.existing(before);
    try {
      return await platform.transactions.run(ctx, async (tctx) => {
        const again = await store.findByHash(type.data, draft.sha256, tctx.tx);
        if (again) return this.existing(again, tctx);
        const created = await store.create(
          {
            type: type.data,
            pmid: origin.pmid ?? null,
            doi: origin.doi ?? null,
            m3ArticleId: origin.m3ArticleId ?? null,
            documentVersionId: origin.documentVersionId ?? null,
            m5NoticeRef: origin.m5NoticeRef ?? null,
            title: draft.title,
            language: draft.language,
            licence: draft.licence,
            url: draft.url,
            sha256: draft.sha256,
            extractor: draft.extractor,
            retrievedAt: platform.clock.now(),
            createdBy: ctx.actor.id,
            pages: draft.pages.map((text, i) => ({
              pageNumber: i + 1,
              text,
              sha256: sha256(text),
            })),
            passages: draft.passages.map((p, ordinal) => ({
              ...p,
              ordinal,
              sha256: sha256(p.text),
            })),
          },
          tctx.tx,
        );
        await platform.audit.record(tctx, {
          action: 'create',
          entity: { module: 'm2', type: aiSources.AI_SOURCE_ENTITY_TYPE, id: created.id as UUID },
          after: {
            type: created.type,
            sha256: created.sha256,
            pageCount: created.pageCount,
            passageCount: draft.passages.length,
            extractor: created.extractor,
            licence: created.licence,
          },
          metadata: { origin: { ...origin } },
        });
        return {
          document: toDocument(created),
          passageCount: draft.passages.length,
          created: true,
        };
      });
    } catch (e) {
      // Course : une autre ingestion du même contenu a gagné (index unique).
      const winner = await store.findByHash(type.data, draft.sha256);
      if (winner && (e as { code?: string }).code === 'P2002') return this.existing(winner);
      throw e;
    }
  }

  private async existing(row: SourceDocumentRow, tctx?: TxRequestContext): Promise<AiIngestResult> {
    return {
      document: toDocument(row),
      passageCount: await this.deps.store.countPassages(row.id, tctx?.tx),
      created: false,
    };
  }

  // ───────────────────────────── Lecture ─────────────────────────────

  /** Passages d'une source, dans l'ordre (curseur = dernier ordinal lu). */
  async listPassages(
    ctx: RequestContext,
    documentId: string,
    page: PageRequest = {},
  ): Promise<aiSources.AiSourcePassageList> {
    await this.guard(ctx, aiSources.AI_SOURCE_READ_PERMISSION);
    const id = parse(aiSources.aiSourceDocumentParamsSchema, { documentId }).documentId;
    const doc = await this.deps.store.getDocument(id);
    if (!doc) fail('NOT_FOUND', 'source_not_found');
    const limit = page.limit ?? 50;
    const after = page.cursor === undefined ? -1 : Number.parseInt(page.cursor, 10);
    if (!Number.isInteger(after) || after < -1) fail('VALIDATION', 'invalid_cursor');
    const rows = await this.deps.store.listPassages(id, after, limit + 1);
    const items = rows.slice(0, limit).map(toPassage);
    const last = items[items.length - 1];
    return {
      items,
      ...(rows.length > limit && last ? { nextCursor: String(last.ordinal) } : {}),
    };
  }

  /** Passage, sa source et le texte des pages couvertes, avec contrôle d'intégrité. */
  async getPassage(
    ctx: RequestContext,
    passageId: string,
  ): Promise<aiSources.AiSourcePassageDetail> {
    await this.guard(ctx, aiSources.AI_SOURCE_READ_PERMISSION);
    const id = parse(aiSources.aiSourcePassageParamsSchema, { passageId }).passageId;
    const passage = await this.deps.store.getPassage(id);
    if (!passage) fail('NOT_FOUND', 'passage_not_found');
    const doc = await this.deps.store.getDocument(passage.documentId);
    if (!doc) fail('NOT_FOUND', 'source_not_found');
    const pages = await this.deps.store.getPages(doc.id, passage.pageStart, passage.pageEnd);
    const texts: string[] = [];
    for (const p of pages) texts[p.pageNumber - 1] = p.text;
    let rebuilt: string | null = null;
    try {
      rebuilt = aiSources.sliceSourceText(texts, passage);
    } catch {
      rebuilt = null;
    }
    const integrityOk =
      rebuilt === passage.text &&
      sha256(passage.text) === passage.sha256 &&
      pages.every((p) => sha256(p.text) === p.sha256);
    return { passage: toPassage(passage), document: toDocument(doc), pages, integrityOk };
  }
}

function toDocument(r: SourceDocumentRow): AiSourceDocument {
  return {
    id: r.id as UUID,
    type: r.type as aiSources.AiSourceType,
    origin: {
      ...(r.pmid ? { pmid: r.pmid } : {}),
      ...(r.doi ? { doi: r.doi } : {}),
      ...(r.m3ArticleId ? { m3ArticleId: r.m3ArticleId as UUID } : {}),
      ...(r.documentVersionId ? { documentVersionId: r.documentVersionId as UUID } : {}),
      ...(r.m5NoticeRef ? { m5NoticeRef: r.m5NoticeRef } : {}),
    },
    title: r.title,
    language: r.language,
    licence: r.licence,
    url: r.url,
    sha256: r.sha256,
    pageCount: r.pageCount,
    extractor: r.extractor,
    retrievedAt: r.retrievedAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
  };
}

function toPassage(r: SourcePassageRow): AiSourcePassage {
  return {
    id: r.id as UUID,
    documentId: r.documentId as UUID,
    ordinal: r.ordinal,
    sectionPath: r.sectionPath,
    pageStart: r.pageStart,
    pageEnd: r.pageEnd,
    charStart: r.charStart,
    charEnd: r.charEnd,
    text: r.text,
    sha256: r.sha256,
  };
}

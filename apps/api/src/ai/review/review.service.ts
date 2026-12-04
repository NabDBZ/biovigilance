/**
 * Relecture, contrôle qualité et approbation du brouillon de l'assistant (IA-01 §1 étapes 2 et 4
 * à 7, §7 ; lot L7).
 *
 * - **Statut par section** : *Brouillon IA* → *En relecture* → *Relue* → *QA faite*, en ajout
 *   seulement (`ai_review_event`, un événement par changement, audité dans la transaction). Le
 *   statut porte sur une **génération** précise (`ai_draft_section`) : une régénération ramène la
 *   section à *Brouillon IA*.
 * - **Relue** (`m2.ai_draft.review`) : aucune suggestion non résolue dans la section.
 * - **QA faite** (`m2.ai_draft.qa`) : depuis *Relue* seulement ; **séparation des tâches** (pas
 *   la personne qui a marqué *Relue*) ; section inchangée depuis la relecture ; liste de contrôle
 *   du registre (`m2.ai.review.qa_checklist`) entièrement confirmée et contrôles automatiques
 *   réussis (chiffres, « [À JUSTIFIER] », citations ouvertes par le relecteur).
 * - **Barrière avant `in_review`** ({@link AiReviewService.assertReadyForReview}, appelée par le
 *   workflow de M2) : toutes les sections IA *QA faite* et inchangées depuis ; aucune suggestion
 *   non résolue ; bibliographie (annexe 7) réappliquée ; aucune exécution en cours.
 * - **Manifeste de signature** ({@link AiReviewService.signatureDisclosure}) : « Rédaction
 *   assistée par IA : oui, modèle X, consignes Y » si une exécution existe. L'IA ne signe jamais.
 *   Inscrite à l'enregistrement de signature seulement (QO-IA-07) : jamais dans le rapport final.
 *
 * La relecture d'un brouillon existant reste possible quand le flag est désactivé (le travail
 * humain doit pouvoir aboutir) ; seule la liste des sources (préparation d'un nouveau brouillon)
 * exige le flag.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type AuditService,
  type AuthzService,
  type Clock,
  type JsonValue,
  type Locale,
  type RequestContext,
  type SettingsService,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import { applyBibliography } from '@biovigil/documents/editor/ai-draft';
import { messages } from '@biovigil/i18n';
import type { z } from 'zod';
import { snapshotAggregates } from '../drafting/aggregates.js';
import type { AiDraftSourceRepository, AiReportReader, DraftReport } from '../drafting/ports.js';
import type { AiDraftStore, RunRow, SectionRow } from '../drafting/store.js';
import type { ReviewDocuments } from './ports.js';
import {
  canonicalJson,
  citationsIn,
  countSuggestions,
  countToJustify,
  sectionBody,
  sectionFingerprint,
  unsupportedFigures,
  type TiptapNode,
} from './section-content.js';
import type { AiReviewStore, ReviewEventRow } from './store.js';

/** Exécuteur de transactions de la plateforme. */
export interface ReviewTransactionRunner {
  run<T>(ctx: RequestContext, fn: (tctx: TxRequestContext) => Promise<T>): Promise<T>;
}

/** Services du socle utilisés. */
export interface ReviewPlatform {
  clock: Clock;
  transactions: ReviewTransactionRunner;
  audit: AuditService;
  authz: Pick<AuthzService, 'assert'>;
  settings: Pick<SettingsService, 'flag' | 'value'>;
}

/** Dépendances de la relecture. */
export interface ReviewDeps {
  platform: ReviewPlatform;
  store: AiReviewStore;
  drafts: Pick<AiDraftStore, 'listRuns' | 'sections' | 'activeRun'>;
  reports: Pick<AiReportReader, 'getReport' | 'latestSnapshot'>;
  sources: Pick<AiDraftSourceRepository, 'candidates' | 'passages'>;
  documents: ReviewDocuments;
}

type Fail = 'VALIDATION' | 'NOT_FOUND' | 'INVALID_STATE' | 'FORBIDDEN';
function fail(code: Fail, key: string, details?: Record<string, JsonValue>): never {
  throw new BiovigilError(code, `m2.errors.ai_${key}`, details);
}

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw new BiovigilError('VALIDATION', 'm2.errors.ai_invalid_input', {
    issues: r.error.issues.map((i) => `${i.path.map(String).join('.')}:${i.code}`),
  });
}

const eventRef = (id: string) => ({
  module: 'm2' as const,
  type: ai.AI_REVIEW_EVENT_ENTITY_TYPE,
  id: id as UUID,
});
const openRef = (id: string) => ({
  module: 'm2' as const,
  type: ai.AI_CITATION_OPEN_ENTITY_TYPE,
  id: id as UUID,
});
const reportRef = (id: string) => ({
  module: 'm2' as const,
  type: 'm2_periodic_report',
  id: id as UUID,
});

/** États du rapport où le brouillon se relit encore (après : version figée par M0). */
const EDITABLE = ai.AI_DRAFT_REPORT_STATUSES as readonly string[];

/** Brouillon lu. */
interface LoadedDoc {
  versionId: UUID;
  doc: TiptapNode;
  revision: number;
}

/** État calculé d'une section IA. */
interface SectionState {
  sectionId: ai.AsrHcAiSectionId;
  latest: SectionRow | null;
  generated: SectionRow | null;
  /** Événements portant sur la dernière génération. */
  events: ReviewEventRow[];
  status: ai.AiReviewSectionStatus | null;
  reviewed: ReviewEventRow | null;
  qa: ReviewEventRow | null;
}

/** Contexte de relecture d'un rapport. */
interface ReviewContext {
  report: DraftReport;
  runs: RunRow[];
  sections: SectionState[];
}

/** Relecture et QA. */
export class AiReviewService {
  constructor(private readonly deps: ReviewDeps) {}

  // ───────────────────────────── Lecture ─────────────────────────────

  private async report(reportId: string): Promise<DraftReport> {
    const report = await this.deps.reports.getReport(reportId);
    if (!report) fail('NOT_FOUND', 'report_not_found');
    return report;
  }

  private async runs(reportId: string): Promise<RunRow[]> {
    const out: RunRow[] = [];
    for (let offset = 0; ; offset += 100) {
      const page = await this.deps.drafts.listRuns(reportId, offset, 100);
      out.push(...page);
      if (page.length < 100) return out;
    }
  }

  private async context(reportId: string): Promise<ReviewContext> {
    const report = await this.report(reportId);
    const runs = await this.runs(report.id);
    const rows = (await Promise.all(runs.map((r) => this.deps.drafts.sections(r.id)))).flat();
    rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const events = await this.deps.store.events(report.id);
    const sections = ai.ASR_HC_AI_SECTION_IDS.map((sectionId): SectionState => {
      const mine = rows.filter((r) => r.sectionId === sectionId);
      const latest = mine.at(-1) ?? null;
      const generated = mine.filter((r) => r.state === 'generated').at(-1) ?? null;
      const evs = generated ? events.filter((e) => e.draftSectionId === generated.id) : [];
      const last = evs.at(-1);
      const status: ai.AiReviewSectionStatus | null = generated
        ? (last?.status ?? 'ai_draft')
        : null;
      const reviewed = [...evs].reverse().find((e) => e.status === 'reviewed') ?? null;
      const qa = status === 'qa_done' ? (last ?? null) : null;
      return { sectionId, latest, generated, events: evs, status, reviewed, qa };
    });
    return { report, runs, sections };
  }

  private async loadDoc(ctx: RequestContext, reportId: string): Promise<LoadedDoc | null> {
    const versionId = await this.deps.documents.currentVersion(reportId);
    if (!versionId) return null;
    const { tiptapJson, revision } = await this.deps.documents.getContent(ctx, versionId);
    return { versionId, doc: tiptapJson as TiptapNode, revision };
  }

  /** Liste de contrôle du registre ; valeur prudente si absente ou invalide. */
  private async checklist(): Promise<readonly ai.AiQaChecklistItem[]> {
    try {
      const v = await this.deps.platform.settings.value(ai.AI_QA_CHECKLIST_SETTING);
      const r = ai.aiQaChecklistSchema.safeParse(v);
      if (r.success) return r.data;
    } catch {
      // Valeur prudente.
    }
    return ai.AI_QA_DEFAULT_CHECKLIST;
  }

  private async enabled(): Promise<boolean> {
    try {
      return (await this.deps.platform.settings.flag(ai.AI_ASR_DRAFTING_FLAG)) === true;
    } catch {
      return false;
    }
  }

  /** Textes qui justifient les nombres d'une section : agrégats et passages cités. */
  private async supportTexts(report: DraftReport, body: TiptapNode[]): Promise<string[]> {
    const texts: string[] = [];
    const snapshot = await this.deps.reports.latestSnapshot(report.id);
    if (snapshot) {
      for (const a of snapshotAggregates({ report, snapshot })) texts.push(String(a.value));
    }
    const cites = citationsIn(body);
    for (const c of cites) texts.push(c.quote);
    const passageIds = new Set(cites.flatMap((c) => (c.passageId ? [c.passageId] : [])));
    const docIds = [
      ...new Set(cites.flatMap((c) => (c.sourceDocumentId ? [c.sourceDocumentId] : []))),
    ];
    if (docIds.length > 0) {
      for (const p of await this.deps.sources.passages(docIds)) {
        if (passageIds.has(p.id)) texts.push(p.text);
      }
    }
    return texts;
  }

  /** Évalue la liste de contrôle d'une section. */
  private async evaluate(
    report: DraftReport,
    s: SectionState,
    body: TiptapNode[] | null,
    opened: ReadonlySet<string>,
  ): Promise<ai.AiQaChecklistResult[]> {
    const items = await this.checklist();
    const out: ai.AiQaChecklistResult[] = [];
    for (const item of items) {
      const base = { code: item.code, auto: item.auto ?? null, label: item.label ?? null };
      if (!item.auto || !body || !s.generated) {
        out.push({ ...base, state: 'manual', details: [] });
        continue;
      }
      let details: string[] = [];
      if (item.auto === 'to_justify') {
        const n = countToJustify(body);
        details = n > 0 ? [String(n)] : [];
      } else if (item.auto === 'figures') {
        details = unsupportedFigures(body, await this.supportTexts(report, body)).slice(0, 50);
      } else {
        const missing = citationsIn(body).filter((c) => !opened.has(citationKey(c)));
        details = missing.length > 0 ? [String(missing.length)] : [];
      }
      out.push({ ...base, state: details.length === 0 ? 'passed' : 'failed', details });
    }
    return out;
  }

  /** Clés des citations ouvertes par un utilisateur. */
  private async openedBy(reportId: string, userId: string | null): Promise<Set<string>> {
    if (!userId) return new Set();
    return new Set((await this.deps.store.opens(reportId, userId)).map(citationKey));
  }

  private async sectionView(
    report: DraftReport,
    s: SectionState,
    doc: LoadedDoc | null,
    viewerId: string,
  ): Promise<ai.AiReviewSectionView> {
    const body = doc ? sectionBody(doc.doc, s.sectionId) : null;
    // Citations ouvertes : par le relecteur une fois *Relue*, sinon par la personne qui consulte.
    const reader = s.reviewed?.actorId ?? viewerId;
    const opened = await this.openedBy(report.id, reader);
    const cites = body ? citationsIn(body) : [];
    const fingerprint = doc ? sectionFingerprint(doc.doc, s.sectionId) : null;
    const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
    return {
      sectionId: s.sectionId,
      status: s.status,
      lastGeneratedAt: iso(s.generated?.createdAt),
      lastGenerationState: s.latest?.state ?? null,
      reviewedBy: (s.reviewed?.actorId ?? null) as UUID | null,
      reviewedAt: iso(s.reviewed?.createdAt),
      qaBy: (s.qa?.actorId ?? null) as UUID | null,
      qaAt: iso(s.qa?.createdAt),
      unresolvedSuggestions: body ? countSuggestions(body) : 0,
      citations: {
        total: cites.length,
        opened: cites.filter((c) => opened.has(citationKey(c))).length,
      },
      changedSinceQa: !!s.qa && fingerprint !== s.qa.sectionSha256,
      checklist: s.generated ? await this.evaluate(report, s, body, opened) : [],
      history: s.events.map((e) => ({
        id: e.id as UUID,
        status: e.status,
        actorId: e.actorId as UUID,
        at: e.createdAt.toISOString(),
      })),
    };
  }

  /** Barrière avant `in_review` (calcul). */
  private async computeGate(c: ReviewContext, doc: LoadedDoc | null): Promise<ai.AiReviewGate> {
    const blockers: ai.AiReviewGate['blockers'] = [];
    if (c.runs.length === 0) return { ready: true, blockers };
    if (c.runs.some((r) => r.state === 'queued' || r.state === 'running')) {
      blockers.push({ code: 'draft_in_progress' });
    }
    if (!doc) {
      blockers.push({ code: 'document_missing' });
      return { ready: false, blockers };
    }
    for (const s of c.sections) {
      if (!s.generated) continue;
      if (s.status !== 'qa_done') {
        blockers.push({ code: 'section_not_qa_done', sectionId: s.sectionId });
      } else if (sectionFingerprint(doc.doc, s.sectionId) !== s.qa?.sectionSha256) {
        blockers.push({ code: 'section_changed_since_qa', sectionId: s.sectionId });
      }
    }
    if (countSuggestions([doc.doc]) > 0) blockers.push({ code: 'unresolved_suggestions' });
    if (
      canonicalJson((await this.bibliography(doc, c.report.language)).doc) !==
      canonicalJson(doc.doc)
    ) {
      blockers.push({ code: 'bibliography_stale' });
    }
    return { ready: blockers.length === 0, blockers };
  }

  private async bibliography(doc: LoadedDoc, language: Locale) {
    const ids = [
      ...new Set(
        citationsIn([doc.doc]).flatMap((c) => (c.sourceDocumentId ? [c.sourceDocumentId] : [])),
      ),
    ];
    const sources = await this.deps.documents.bibliographicSources(ids);
    return applyBibliography(doc.doc as never, sources, language);
  }

  /** Mention de l'assistance IA (langue du rapport) ; `null` sans exécution. */
  private disclosureOf(report: DraftReport, runs: RunRow[]): ai.AiDisclosure | null {
    if (runs.length === 0) return null;
    const ordered = [...runs].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const modelIds = [...new Set(ordered.map((r) => r.modelId).filter((m) => m.length > 0))];
    const promptVersions = [...new Set(ordered.map((r) => r.promptVersion))];
    const m = messages[report.language].m2.ai_review.disclosure;
    const text = m.text
      .replace('{models}', modelIds.length > 0 ? modelIds.join(', ') : m.unknownModel)
      .replace('{prompts}', promptVersions.join(', '));
    return { modelIds, promptVersions, text, language: report.language };
  }

  /** `GET /reports/:id/ai-review`. */
  async view(ctx: RequestContext, reportId: string): Promise<ai.AiReviewView> {
    await this.deps.platform.authz.assert(ctx, ai.AI_REVIEW_READ_PERMISSION);
    const { reportId: id } = parse(ai.aiDraftReportParamsSchema, { reportId });
    return this.buildView(ctx, id);
  }

  private async buildView(ctx: RequestContext, reportId: string): Promise<ai.AiReviewView> {
    const c = await this.context(reportId);
    const doc = c.runs.length > 0 ? await this.loadDoc(ctx, c.report.id) : null;
    const latest = c.runs[0] ?? null;
    const done = latest ? (await this.deps.drafts.sections(latest.id)).map((s) => s.sectionId) : [];
    return ai.aiReviewViewSchema.parse({
      reportId: c.report.id,
      enabled: await this.enabled(),
      aiAssisted: c.runs.length > 0,
      latestRun: latest
        ? {
            id: latest.id,
            kind: latest.kind,
            state: latest.state,
            sections: latest.sections,
            done,
          }
        : null,
      disclosure: this.disclosureOf(c.report, c.runs),
      sections: await Promise.all(
        c.sections
          .filter((s) => s.latest)
          .map((s) => this.sectionView(c.report, s, doc, ctx.actor.id)),
      ),
      gate: await this.computeGate(c, doc),
    });
  }

  /** `GET /reports/:id/ai-draft-sources` : sources que l'assistant lira (écran de confirmation). */
  async previewSources(ctx: RequestContext, reportId: string): Promise<ai.AiDraftSourcePreview> {
    if (!(await this.enabled())) fail('INVALID_STATE', 'disabled');
    await this.deps.platform.authz.assert(ctx, ai.AI_SOURCE_PREVIEW_PERMISSION);
    const { reportId: id } = parse(ai.aiDraftReportParamsSchema, { reportId });
    const report = await this.report(id);
    if (report.format !== ai.AI_DRAFT_REPORT_FORMAT) {
      fail('INVALID_STATE', 'report_format_not_allowed', { format: report.format });
    }
    if (!EDITABLE.includes(report.status)) {
      fail('INVALID_STATE', 'report_status_not_allowed', { status: report.status });
    }
    const docs = await this.deps.sources.candidates(report);
    return ai.aiDraftSourcePreviewSchema.parse({
      items: docs.map((d) => ({
        id: d.id,
        type: d.type,
        title: d.title,
        language: d.language,
        publishedOn: d.publishedOn,
      })),
    });
  }

  // ───────────────────────────── Statut d'une section ─────────────────────────────

  /** `POST /reports/:id/ai-review/sections/:sectionId/status`. */
  async setStatus(
    ctx: RequestContext,
    reportId: string,
    sectionId: string,
    body: unknown,
  ): Promise<ai.AiReviewView> {
    const p = parse(ai.aiReviewSectionParamsSchema, { reportId, sectionId });
    const b = parse(ai.aiReviewStatusBodySchema, body ?? {});
    const rule = ai.AI_REVIEW_TRANSITIONS[b.status];
    await this.deps.platform.authz.assert(ctx, rule.permission);
    const c = await this.context(p.reportId);
    if (!EDITABLE.includes(c.report.status)) {
      fail('INVALID_STATE', 'report_status_not_allowed', { status: c.report.status });
    }
    const s = c.sections.find((x) => x.sectionId === p.sectionId);
    if (!s?.generated || !s.status) fail('INVALID_STATE', 'review_section_not_drafted');
    const generatedId = s.generated.id;
    if (!rule.from.includes(s.status)) {
      fail('INVALID_STATE', 'review_transition_not_allowed', { from: s.status, to: b.status });
    }
    const doc = await this.loadDoc(ctx, c.report.id);
    if (!doc) fail('INVALID_STATE', 'document_missing', { reportId: c.report.id });
    const body0 = sectionBody(doc.doc, s.sectionId);
    if (!body0) fail('INVALID_STATE', 'review_section_missing', { sectionId: s.sectionId });
    const fingerprint = sectionFingerprint(doc.doc, s.sectionId);
    let checklist: JsonValue = [];
    let reviewedBy: UUID | null = null;
    if (b.status === 'reviewed') {
      const n = countSuggestions(body0);
      if (n > 0) fail('VALIDATION', 'review_unresolved_suggestions', { count: n });
    }
    if (b.status === 'qa_done') {
      const reviewer = s.reviewed;
      if (!reviewer) fail('INVALID_STATE', 'review_transition_not_allowed', { to: 'qa_done' });
      reviewedBy = reviewer.actorId as UUID;
      // Séparation des tâches : la QA est faite par une autre personne que le relecteur.
      if (reviewer.actorId === ctx.actor.id) {
        fail('FORBIDDEN', 'segregation_of_duties', { status: 'qa_done' });
      }
      if (fingerprint !== reviewer.sectionSha256) {
        fail('VALIDATION', 'review_changed_since_review', { sectionId: s.sectionId });
      }
      const opened = await this.openedBy(c.report.id, reviewer.actorId);
      const results = await this.evaluate(c.report, s, body0, opened);
      const confirmed = new Set(b.confirmedItems ?? []);
      const failed = results.filter((r) => r.state === 'failed').map((r) => r.code);
      const unconfirmed = results.filter((r) => !confirmed.has(r.code)).map((r) => r.code);
      if (failed.length > 0 || unconfirmed.length > 0) {
        fail('VALIDATION', 'review_checklist_incomplete', { failed, unconfirmed });
      }
      checklist = results.map((r) => ({
        code: r.code,
        auto: r.auto,
        state: r.state,
        confirmed: true,
        details: r.details,
      }));
    }
    await this.deps.platform.transactions.run(ctx, async (tctx) => {
      const row = await this.deps.store.insertEvent(
        {
          reportId: c.report.id,
          sectionId: s.sectionId,
          draftSectionId: generatedId,
          status: b.status,
          actorId: ctx.actor.id,
          documentVersionId: doc.versionId,
          sectionSha256: fingerprint,
          checklist,
        },
        tctx.tx,
      );
      await this.deps.platform.audit.record(tctx, {
        action: 'status_change',
        entity: eventRef(row.id),
        before: { status: s.status },
        after: {
          reportId: row.reportId,
          sectionId: row.sectionId,
          draftSectionId: row.draftSectionId,
          status: row.status,
          documentVersionId: row.documentVersionId,
          sectionSha256: row.sectionSha256,
        },
        metadata: {
          event: 'ai_review.section_status_changed',
          ...(b.status === 'qa_done' ? { checklist, reviewedBy } : {}),
        },
      });
    });
    return this.buildView(ctx, c.report.id);
  }

  // ───────────────────────────── Citations ─────────────────────────────

  /** `POST /reports/:id/ai-review/citations/opened` (visionneuse, lot L6). */
  async logCitationOpened(
    ctx: RequestContext,
    reportId: string,
    body: unknown,
  ): Promise<{ id: UUID; openedAt: string }> {
    await this.deps.platform.authz.assert(ctx, ai.AI_REVIEW_PERMISSION);
    const { reportId: id } = parse(ai.aiDraftReportParamsSchema, { reportId });
    const b = parse(ai.aiCitationOpenedBodySchema, body);
    const report = await this.report(id);
    return this.deps.platform.transactions.run(ctx, async (tctx) => {
      const row = await this.deps.store.insertOpen(
        {
          reportId: report.id,
          userId: ctx.actor.id,
          passageId: b.passageId,
          sourceDocumentId: b.sourceDocumentId,
          sourceType: b.sourceType,
          sha256: b.sha256,
          sectionId: b.sectionId ?? null,
        },
        tctx.tx,
      );
      await this.deps.platform.audit.record(tctx, {
        action: 'create',
        entity: openRef(row.id),
        after: {
          reportId: row.reportId,
          passageId: row.passageId,
          sourceDocumentId: row.sourceDocumentId,
          sourceType: row.sourceType,
          sha256: row.sha256,
          sectionId: row.sectionId,
        },
        metadata: { event: 'ai_review.citation_opened' },
      });
      return { id: row.id as UUID, openedAt: row.createdAt.toISOString() };
    });
  }

  // ───────────────────────────── Bibliographie ─────────────────────────────

  /** `POST /reports/:id/ai-review/bibliography` : renumérotation et annexe 7 à jour. */
  async reapplyBibliography(ctx: RequestContext, reportId: string): Promise<ai.AiReviewView> {
    await this.deps.platform.authz.assert(ctx, ai.AI_REVIEW_PERMISSION);
    const { reportId: id } = parse(ai.aiDraftReportParamsSchema, { reportId });
    const report = await this.report(id);
    if (!EDITABLE.includes(report.status)) {
      fail('INVALID_STATE', 'report_status_not_allowed', { status: report.status });
    }
    const doc = await this.loadDoc(ctx, report.id);
    if (!doc) fail('INVALID_STATE', 'document_missing', { reportId: report.id });
    const result = await this.bibliography(doc, report.language);
    if (canonicalJson(result.doc) !== canonicalJson(doc.doc)) {
      const saved = await this.deps.documents.updateContent(ctx, doc.versionId, {
        tiptapJson: result.doc as JsonValue,
        revision: doc.revision,
      });
      await this.deps.platform.transactions.run(ctx, (tctx) =>
        this.deps.platform.audit.record(tctx, {
          action: 'update',
          entity: reportRef(report.id),
          metadata: {
            event: 'ai_review.bibliography_reapplied',
            documentVersionId: doc.versionId,
            revision: saved.revision,
            entries: result.entries.length,
          },
        }),
      );
    }
    return this.buildView(ctx, report.id);
  }

  // ───────────────────────────── Workflow de M2 ─────────────────────────────

  /** Barrière avant `in_review` ; état calculé (sans contrôle de permission : appel de M2). */
  async gate(ctx: RequestContext, reportId: string): Promise<ai.AiReviewGate> {
    const c = await this.context(reportId);
    if (c.runs.length === 0) return { ready: true, blockers: [] };
    return this.computeGate(c, await this.loadDoc(ctx, c.report.id));
  }

  /**
   * Refuse la mise en revue d'un rapport rédigé avec l'assistant tant que la barrière n'est pas
   * levée (`VALIDATION` `m2.errors.ai_review_gate_blocked`, motifs en détail).
   */
  async assertReadyForReview(ctx: RequestContext, reportId: string): Promise<void> {
    const g = await this.gate(ctx, reportId);
    if (!g.ready) {
      fail('VALIDATION', 'review_gate_blocked', {
        blockers: g.blockers.map((x) => (x.sectionId ? `${x.code}:${x.sectionId}` : x.code)),
      });
    }
  }

  /** Mention à inscrire au manifeste de signature ; `null` si aucune exécution IA. */
  async signatureDisclosure(reportId: string): Promise<string | null> {
    const report = await this.deps.reports.getReport(reportId);
    if (!report) return null;
    return this.disclosureOf(report, await this.runs(report.id))?.text ?? null;
  }
}

/** Clé d'une citation (passage, ou empreinte d'une donnée d'instantané). */
function citationKey(c: { passageId: string | null; sha256: string }): string {
  return c.passageId ?? `sha:${c.sha256}`;
}

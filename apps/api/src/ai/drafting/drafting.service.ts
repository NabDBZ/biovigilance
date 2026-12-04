/**
 * Pipeline de génération du RSA par section (IA-01 §5.3, §5.4, §7 ; lot L4).
 *
 * Pour chaque section demandée : **sélection** des passages (règles, puis plein texte) →
 * **paquet** (consignes versionnées, passages `P1…Pn`, agrégats sans PII) → **garde sortante**
 * (`OutboundGuard`, obligatoire avant tout appel) → **fournisseur** configuré (`LlmProvider` ;
 * `FakeProvider` en test et en CI, aucun appel réel) → **vérificateur** déterministe →
 * **enregistrement** (ajout seulement, empreintes seulement) et **audit** dans la transaction →
 * **`DraftSink`** (injection dans le document, lot L5 ; no-op par défaut).
 *
 * Règles :
 * - flag `m2.ai.asr_drafting.enabled` lu à chaque appel (valeur prudente : désactivé) ;
 * - rapport `hc_asr` à l'état `compiled` ou `drafting` ; une seule exécution active par rapport ;
 * - plafonds de jetons par rapport et par mois (registre ; 0 = aucun appel) ;
 * - l'IA ne change jamais le statut du rapport, ne signe rien et ne transmet rien ;
 * - la consigne de régénération est une **donnée** du paquet, contrôlée par la garde ; seule son
 *   empreinte est conservée.
 *
 * @packageDocumentation
 */
import {
  aiErrorReason,
  estimateTokens,
  loadAiSettings,
  packageToMessages,
  type AiEnv,
  type LlmGenerateResult,
  type LlmProvider,
  type OutboundCheckResult,
  type OutboundGuard,
} from '@biovigil/ai';
import {
  BiovigilError,
  pageRequestQuerySchema,
  type AuditService,
  type AuthzService,
  type Clock,
  type JsonValue,
  type RequestContext,
  type SettingsService,
  type TaskService,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import * as ai from '@biovigil/contracts/ai';
import type { z } from 'zod';
import { snapshotAggregates, aggregatesFor, type NamedAggregate } from './aggregates.js';
import type { DraftingConfig } from './config/drafting.config.js';
import { buildPackage, sha256 } from './input-package.js';
import type {
  AiDraftSourceRepository,
  AiReportReader,
  DraftReport,
  DraftSink,
  DraftSnapshot,
} from './ports.js';
import { resolvePrompts, type ResolvedPrompts } from './prompts/index.js';
import { buildPool, selectPassages, type SelectionPool } from './selection.js';
import type { AiDraftStore, RunRow, SectionRow } from './store.js';
import { verifySection } from './verifier/verifier.js';

/** Exécuteur de transactions de la plateforme. */
export interface DraftTransactionRunner {
  run<T>(ctx: RequestContext, fn: (tctx: TxRequestContext) => Promise<T>): Promise<T>;
}

/** Services du socle utilisés. */
export interface DraftingPlatform {
  clock: Clock;
  transactions: DraftTransactionRunner;
  audit: AuditService;
  authz: Pick<AuthzService, 'assert'>;
  settings: Pick<SettingsService, 'flag' | 'value'>;
  /**
   * Service des tâches (tâche de relecture `m2.ai_draft_review`). Facultatif comme pour les autres
   * modules métier : sans lui, un brouillon complet est refusé (`m2.errors.ai_tasks_unavailable`)
   * avant toute exécution, pour qu'aucun brouillon ne soit prêt sans sa tâche de relecture.
   */
  tasks?: Pick<TaskService, 'create'> | undefined;
}

/** Dépendances du pipeline. */
export interface DraftingDeps {
  platform: DraftingPlatform;
  store: AiDraftStore;
  reports: AiReportReader;
  sources: AiDraftSourceRepository;
  guard: Pick<OutboundGuard, 'check'>;
  /** Fournisseur selon la configuration (`createLlmProvider` ; `FakeProvider` en test). */
  provider: (settings: ai.AiSettings) => LlmProvider;
  sink: DraftSink;
  config: DraftingConfig;
  /** Interrupteur d'exploitation (`AI_DRAFTING_KILL_SWITCH`). */
  env?: AiEnv;
  /** Version des consignes (la version active par défaut). */
  promptVersion?: string;
  /** Contexte du compte de service qui exécute les brouillons en file. */
  serviceContext: () => RequestContext;
}

type Fail = 'VALIDATION' | 'NOT_FOUND' | 'INVALID_STATE' | 'CONFLICT' | 'FORBIDDEN';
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

const runRef = (id: string) => ({
  module: 'm2' as const,
  type: ai.AI_DRAFT_RUN_ENTITY_TYPE,
  id: id as UUID,
});
const sectionRef = (id: string) => ({
  module: 'm2' as const,
  type: ai.AI_DRAFT_SECTION_ENTITY_TYPE,
  id: id as UUID,
});
const reportRef = (id: string) => ({
  module: 'm2' as const,
  type: 'm2_periodic_report',
  id: id as UUID,
});

const FAILURE = /^[a-z][a-z0-9_]{0,63}$/;
const failureCode = (e: unknown, fallback: string): string => {
  const r = aiErrorReason(e);
  if (r) return r;
  if (e instanceof BiovigilError) {
    const k = e.i18nKey.replace(/^m2\.errors\.(?:ai_)?/, '');
    if (FAILURE.test(k)) return k;
  }
  // `AiDraftInjectionError` (L5) et autres erreurs à code (`LOCKED`, `CONFLICT`…).
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && FAILURE.test(code.toLowerCase())) return code.toLowerCase();
  return fallback;
};

/** Début du mois civil (UTC) d'un instant : fenêtre du plafond mensuel. */
const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/** Bilan d'une section traitée. */
interface SectionOutcome {
  row: SectionRow;
  inputTokens: number;
  outputTokens: number;
  modelId?: string;
}

/** Budget de jetons d'une exécution. */
interface Budget {
  reportUsed: number;
  monthUsed: number;
  run: { input: number; output: number };
}

/** Pipeline de génération. */
export class AiDraftingService {
  private readonly prompts: ResolvedPrompts;

  constructor(private readonly deps: DraftingDeps) {
    this.prompts = resolvePrompts(deps.promptVersion);
  }

  // ───────────────────────────── Contrôles ─────────────────────────────

  private async enabled(): Promise<void> {
    if (!(await this.deps.platform.settings.flag(ai.AI_ASR_DRAFTING_FLAG))) {
      fail('INVALID_STATE', 'disabled');
    }
  }

  /** Service des tâches exigé par un brouillon complet (tâche de relecture, §5.4). */
  private tasks(): Pick<TaskService, 'create'> {
    const tasks = this.deps.platform.tasks;
    if (!tasks) fail('INVALID_STATE', 'tasks_unavailable');
    return tasks;
  }

  private async settings(): Promise<ai.AiSettings> {
    const { settings } = await loadAiSettings(this.deps.platform.settings, this.deps.env);
    return settings;
  }

  /** Rapport admissible et son dernier instantané. */
  private async admissible(
    reportId: string,
  ): Promise<{ report: DraftReport; snapshot: DraftSnapshot }> {
    const report = await this.deps.reports.getReport(reportId);
    if (!report) fail('NOT_FOUND', 'report_not_found');
    if (report.format !== ai.AI_DRAFT_REPORT_FORMAT) {
      fail('INVALID_STATE', 'report_format_not_allowed', { format: report.format });
    }
    if (!(ai.AI_DRAFT_REPORT_STATUSES as readonly string[]).includes(report.status)) {
      fail('INVALID_STATE', 'report_status_not_allowed', { status: report.status });
    }
    const snapshot = await this.deps.reports.latestSnapshot(report.id);
    if (!snapshot) fail('INVALID_STATE', 'snapshot_missing');
    return { report, snapshot };
  }

  private async configured(): Promise<ai.AiSettings> {
    const settings = await this.settings();
    if (!settings.enabled || settings.provider === 'disabled') fail('INVALID_STATE', 'disabled');
    return settings;
  }

  // ───────────────────────────── Demande ─────────────────────────────

  /** `POST /reports/:id/ai-drafts` : crée une exécution en file. */
  async request(ctx: RequestContext, reportId: string, body: unknown): Promise<ai.AiDraftRunView> {
    await this.enabled();
    await this.deps.platform.authz.assert(ctx, ai.AI_DRAFT_REQUEST_PERMISSION);
    const { reportId: id } = parse(ai.aiDraftReportParamsSchema, { reportId });
    const b = parse(ai.aiDraftRequestBodySchema, body ?? {});
    const { report, snapshot } = await this.admissible(id);
    const settings = await this.configured();
    this.tasks();
    const sections = ai.ASR_HC_AI_SECTION_IDS.filter((s) => !b.sections || b.sections.includes(s));
    const run = await this.createRun(ctx, report, snapshot, settings, {
      kind: 'full',
      sections,
      exclude: b.excludeSourceDocumentIds ?? [],
      hintSha256: null,
    });
    return this.view(run, []);
  }

  /**
   * `POST /reports/:id/ai-drafts/sections/:sectionId/regenerate` : régénère une section,
   * immédiatement (une section, demandée par le relecteur), avec sa consigne libre.
   */
  async regenerate(
    ctx: RequestContext,
    reportId: string,
    sectionId: string,
    body: unknown,
  ): Promise<ai.AiDraftRunView> {
    await this.enabled();
    await this.deps.platform.authz.assert(ctx, ai.AI_DRAFT_REQUEST_PERMISSION);
    const p = parse(ai.aiDraftSectionParamsSchema, { reportId, sectionId });
    const b = parse(ai.aiDraftRegenerateBodySchema, body);
    const { report, snapshot } = await this.admissible(p.reportId);
    const settings = await this.configured();
    const queued = await this.createRun(ctx, report, snapshot, settings, {
      kind: 'regenerate',
      sections: [p.sectionId],
      exclude: b.excludeSourceDocumentIds ?? [],
      hintSha256: sha256(b.instruction),
      hintLength: b.instruction.length,
    });
    const run = await this.deps.store.claim(this.deps.platform.clock.now(), queued.id);
    if (!run) fail('CONFLICT', 'run_in_progress');
    const done = await this.execute(ctx, run, b.instruction);
    return this.view(done, await this.deps.store.sections(done.id));
  }

  private async createRun(
    ctx: RequestContext,
    report: DraftReport,
    snapshot: DraftSnapshot,
    settings: ai.AiSettings,
    o: {
      kind: ai.AiDraftRunKind;
      sections: ai.AsrHcAiSectionId[];
      exclude: string[];
      hintSha256: string | null;
      hintLength?: number;
    },
  ): Promise<RunRow> {
    if (await this.deps.store.activeRun(report.id)) fail('CONFLICT', 'run_in_progress');
    try {
      return await this.deps.platform.transactions.run(ctx, async (tctx) => {
        const run = await this.deps.store.createRun(
          {
            reportId: report.id,
            snapshotId: snapshot.id,
            snapshotSha256: snapshot.sha256,
            kind: o.kind,
            sections: o.sections,
            excludedSourceIds: o.exclude,
            requestedBy: ctx.actor.id,
            provider: settings.provider,
            modelId: settings.modelId,
            promptVersion: this.prompts.version,
            promptsSha256: this.prompts.sha256,
            regenerationHintSha256: o.hintSha256,
          },
          tctx.tx,
        );
        await this.deps.platform.audit.record(tctx, {
          action: 'create',
          entity: runRef(run.id),
          after: {
            reportId: run.reportId,
            kind: run.kind,
            state: run.state,
            sections: run.sections,
            provider: run.provider,
            modelId: run.modelId,
            promptVersion: run.promptVersion,
            promptsSha256: run.promptsSha256,
            snapshotSha256: run.snapshotSha256,
          },
          metadata: {
            event: 'ai_draft.requested',
            excludedSourceDocumentIds: o.exclude,
            ...(o.hintSha256
              ? { regenerationHintSha256: o.hintSha256, regenerationHintLength: o.hintLength ?? 0 }
              : {}),
          },
        });
        return run;
      });
    } catch (e) {
      // Course : l'index unique partiel « une exécution active par rapport » a tranché.
      if ((e as { code?: string }).code === 'P2002') fail('CONFLICT', 'run_in_progress');
      throw e;
    }
  }

  // ───────────────────────────── Exécution (travailleur) ─────────────────────────────

  /**
   * `POST /ai-drafts/process` (compte de service du travailleur, file `m2.ai_draft`) : exécute
   * les brouillons en file, au plus `maxRunsPerProcess`.
   */
  async process(ctx: RequestContext): Promise<ai.AiDraftProcessResult> {
    if (ctx.actor.kind === 'user') fail('FORBIDDEN', 'service_account_only');
    const counts = {
      claimed: 0,
      completed: 0,
      failed: 0,
      generated: 0,
      manualRequired: 0,
      sectionsFailed: 0,
    };
    for (let i = 0; i < this.deps.config.maxRunsPerProcess; i += 1) {
      const run = await this.deps.store.claim(this.deps.platform.clock.now());
      if (!run) break;
      counts.claimed += 1;
      // Le compte de service agit pour le demandeur : il est l'initiateur de tous les audits.
      const svc = this.deps.serviceContext();
      const onBehalf: RequestContext = {
        ...svc,
        actor: { ...svc.actor, onBehalfOf: run.requestedBy as UUID },
      };
      const done = await this.execute(onBehalf, run);
      counts[done.state === 'completed' ? 'completed' : 'failed'] += 1;
      for (const s of await this.deps.store.sections(done.id)) {
        if (s.state === 'generated') counts.generated += 1;
        else if (s.state === 'manual_required') counts.manualRequired += 1;
        else counts.sectionsFailed += 1;
      }
    }
    return { ranAt: this.deps.platform.clock.now().toISOString(), counts };
  }

  /** Exécute une exécution `running` ; ne lève pas (l'échec est enregistré). */
  private async execute(ctx: RequestContext, run: RunRow, hint?: string): Promise<RunRow> {
    const { platform, store } = this.deps;
    const started = platform.clock.now();
    const budget: Budget = { reportUsed: 0, monthUsed: 0, run: { input: 0, output: 0 } };
    let modelId: string | undefined;
    try {
      await this.enabled();
      const settings = await this.configured();
      const report = await this.deps.reports.getReport(run.reportId);
      const snapshot = await this.deps.reports.getSnapshot(run.snapshotId);
      if (!report) fail('NOT_FOUND', 'report_not_found');
      if (!snapshot) fail('INVALID_STATE', 'snapshot_missing');
      const provider = this.deps.provider(settings);
      const prompts = resolvePrompts(run.promptVersion);
      const aggregates = snapshotAggregates({ report, snapshot });
      const pool = await buildPool(
        this.deps.sources,
        report,
        await this.deps.reports.substanceNames(report.substanceId),
        this.deps.config,
        new Set(run.excludedSourceIds),
      );
      budget.reportUsed = await store.reportTokens(report.id);
      budget.monthUsed = await store.tokensSince(monthStart(started));
      for (const section of run.sections) {
        const out = await this.section(ctx, {
          run,
          report,
          snapshot,
          settings,
          provider,
          prompts,
          aggregates,
          pool,
          section,
          budget,
          ...(hint ? { hint } : {}),
        });
        modelId = out.modelId ?? modelId;
      }
      return await this.finish(ctx, run, report, 'completed', null, budget, started, modelId);
    } catch (e) {
      return this.finish(
        ctx,
        run,
        null,
        'failed',
        failureCode(e, 'unexpected'),
        budget,
        started,
        modelId,
      );
    }
  }

  private async finish(
    ctx: RequestContext,
    run: RunRow,
    report: DraftReport | null,
    state: 'completed' | 'failed',
    failureReason: string | null,
    budget: Budget,
    started: Date,
    modelId: string | undefined,
  ): Promise<RunRow> {
    const { platform, store } = this.deps;
    const finishedAt = platform.clock.now();
    return platform.transactions.run(ctx, async (tctx) => {
      const done = await store.finishRun(
        run.id,
        {
          state,
          ...(modelId ? { modelId } : {}),
          inputTokens: budget.run.input,
          outputTokens: budget.run.output,
          durationMs: Math.max(0, finishedAt.getTime() - started.getTime()),
          failureReason,
          finishedAt,
        },
        tctx.tx,
      );
      await platform.audit.record(tctx, {
        action: 'status_change',
        entity: runRef(run.id),
        before: { state: run.state },
        after: {
          state: done.state,
          modelId: done.modelId,
          inputTokens: done.inputTokens,
          outputTokens: done.outputTokens,
          durationMs: done.durationMs,
          failureReason: done.failureReason,
        },
        metadata: { event: state === 'completed' ? 'ai_draft.completed' : 'ai_draft.failed' },
      });
      // Tâche de relecture pour le spécialiste PV quand un brouillon complet est prêt (§5.4).
      if (state === 'completed' && run.kind === 'full' && report) {
        await this.tasks().create(tctx, {
          type: ai.AI_DRAFT_REVIEW_TASK_TYPE,
          entity: reportRef(report.id),
          titleParams: { report: report.number },
          assigneeRole: 'pv_specialist',
        });
      }
      return done;
    });
  }

  /** Traite une section : sélection, paquet, garde, appel, vérification, enregistrement. */
  private async section(
    ctx: RequestContext,
    s: {
      run: RunRow;
      report: DraftReport;
      snapshot: DraftSnapshot;
      settings: ai.AiSettings;
      provider: LlmProvider;
      prompts: ResolvedPrompts;
      aggregates: NamedAggregate[];
      pool: SelectionPool;
      section: ai.AsrHcAiSectionId;
      budget: Budget;
      hint?: string;
    },
  ): Promise<SectionOutcome> {
    const { config } = this.deps;
    const instr = s.prompts.instructions(s.section, s.report.language);
    const selection = await selectPassages(s.section, s.pool, this.deps.sources, config);
    const pkg = buildPackage({
      reportId: s.report.id,
      section: s.section,
      language: s.report.language,
      promptVersion: s.prompts.version,
      instructions: instr.text,
      ...(s.hint ? { regenerationHint: s.hint } : {}),
      passages: selection.passages,
      docs: new Map(s.pool.docs.map((d) => [d.id, d] as const)),
      aggregates: aggregatesFor(s.aggregates, config.sections[s.section].aggregates),
      snapshotSha256: s.snapshot.sha256,
    });
    const base = {
      runId: s.run.id,
      reportId: s.report.id,
      sectionId: s.section,
      inputs: pkg.refs,
      inputSha256: pkg.sha256,
      instructionsSha256: instr.sha256,
      modelId: s.settings.modelId,
    };
    const selectionMeta = {
      fromRules: selection.fromRules,
      fromSearch: selection.fromSearch,
      excludedForPii: selection.excludedForPii,
      truncated: selection.truncated,
    };
    const failed = (reason: string) =>
      this.record(
        ctx,
        {
          ...base,
          state: 'failed',
          output: null,
          rejected: [],
          sentenceCount: 0,
          rejectedCount: 0,
          failureReason: reason,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
        },
        selectionMeta,
      ).then((row) => ({ row, inputTokens: 0, outputTokens: 0 }));

    // 1. Garde sortante : obligatoire avant tout appel (liste blanche, PII, TransferGuard).
    let checked: OutboundCheckResult;
    try {
      checked = await this.deps.guard.check(ctx, pkg.raw, {
        provider: s.provider,
        providerOrganizationId: s.settings.providerOrganizationId,
      });
    } catch (e) {
      return failed(failureCode(e, 'invalid_package'));
    }
    // 2. Plafonds de jetons (par rapport et par mois ; 0 = aucun appel).
    const messages = packageToMessages(checked.package);
    const inputEstimate = estimateTokens(
      [checked.package.instructions, ...messages.map((m) => m.content)].join('\n'),
    );
    const used = s.budget.run.input + s.budget.run.output;
    const reportLeft = s.settings.maxTokensPerReport - s.budget.reportUsed - used;
    const monthLeft = s.settings.maxTokensPerMonth - s.budget.monthUsed - used;
    const maxOutputTokens = Math.min(
      config.maxOutputTokens,
      reportLeft - inputEstimate,
      monthLeft - inputEstimate,
    );
    if (maxOutputTokens <= 0) return failed('token_cap_exceeded');
    // 3. Appel du fournisseur configuré.
    let result: LlmGenerateResult<ai.AiSectionOutput>;
    try {
      result = await s.provider.generate({
        system: checked.package.instructions,
        messages,
        schema: ai.aiSectionOutputSchema,
        maxOutputTokens,
      });
    } catch (e) {
      if (aiErrorReason(e) === 'invalid_output') {
        // Sortie non conforme au schéma après les reprises bornées du fournisseur : échec propre,
        // la section est à rédiger manuellement. Les jetons consommés restent comptés.
        const d = (e as BiovigilError).details ?? {};
        const tokens = (k: string) => {
          const v = d[k];
          return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;
        };
        const spent = { input: tokens('inputTokens'), output: tokens('outputTokens') };
        s.budget.run.input += spent.input;
        s.budget.run.output += spent.output;
        const row = await this.record(
          ctx,
          {
            ...base,
            state: 'manual_required',
            output: null,
            rejected: [],
            sentenceCount: 0,
            rejectedCount: 0,
            failureReason: 'invalid_output',
            inputTokens: spent.input,
            outputTokens: spent.output,
            latencyMs: 0,
          },
          selectionMeta,
        );
        return { row, inputTokens: spent.input, outputTokens: spent.output };
      }
      return failed(failureCode(e, 'provider_failure'));
    }
    s.budget.run.input += result.usage.inputTokens;
    s.budget.run.output += result.usage.outputTokens;
    const usage = {
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      latencyMs: Math.max(0, Math.round(result.latencyMs)),
      modelId: result.modelId,
    };
    // 4. Vérificateur déterministe.
    const v = verifySection({
      section: s.section,
      output: result.output,
      items: checked.package.items,
      maxRejectedRatio: s.settings.maxRejectedSentenceRatio,
    });
    const row =
      v.state === 'failed'
        ? await this.record(
            ctx,
            {
              ...base,
              ...usage,
              state: 'failed',
              output: null,
              rejected: [],
              sentenceCount: 0,
              rejectedCount: 0,
              failureReason: v.failureReason,
            },
            selectionMeta,
          )
        : await this.record(
            ctx,
            {
              ...base,
              ...usage,
              state: v.state,
              output: v.output,
              rejected: v.rejected,
              sentenceCount: v.sentenceCount,
              rejectedCount: v.rejectedCount,
              failureReason: v.state === 'manual_required' ? (v.manualReason ?? null) : null,
            },
            selectionMeta,
          );
    // 5. Injection dans le document (lot L5), seulement pour une section validée.
    if (row.state === 'generated' && row.output) {
      let event: Record<string, JsonValue>;
      try {
        const r = await this.deps.sink.apply(ctx, {
          runId: s.run.id,
          reportId: s.report.id,
          sectionId: s.section,
          language: s.report.language,
          output: row.output,
          passages: pkg.sinkPassages,
          aggregates: pkg.sinkAggregates,
          items: checked.package.items,
          requestedBy: s.run.requestedBy,
          regeneration: s.run.kind === 'regenerate',
        });
        event = r.applied
          ? {
              event: 'ai_draft.injected',
              ...Object.fromEntries(
                Object.entries(r).filter(([k, v]) => k !== 'applied' && v !== undefined),
              ),
            }
          : { event: 'ai_draft.not_injected' };
      } catch (e) {
        event = { event: 'ai_draft.sink_failed', code: failureCode(e, 'sink_failed') };
      }
      if (event['event'] !== 'ai_draft.not_injected') {
        await this.deps.platform.transactions.run(ctx, (tctx) =>
          this.deps.platform.audit.record(tctx, {
            action: 'create',
            entity: sectionRef(row.id),
            metadata: event,
          }),
        );
      }
    }
    return {
      row,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      modelId: usage.modelId,
    };
  }

  /** Enregistre une section et ses audits (section, puis chaque phrase rejetée) dans une transaction. */
  private record(
    ctx: RequestContext,
    input: Omit<SectionRow, 'id' | 'createdAt'>,
    selection: Record<string, number>,
  ): Promise<SectionRow> {
    const { platform, store } = this.deps;
    return platform.transactions.run(ctx, async (tctx) => {
      const row = await store.insertSection(input, tctx.tx);
      const inputTypes: Record<string, number> = {};
      for (const r of row.inputs) {
        const k = r.kind === 'aggregate' ? 'snapshot_aggregate' : 'passage';
        inputTypes[k] = (inputTypes[k] ?? 0) + 1;
      }
      await platform.audit.record(tctx, {
        action: 'create',
        entity: sectionRef(row.id),
        after: {
          runId: row.runId,
          reportId: row.reportId,
          sectionId: row.sectionId,
          state: row.state,
          sentenceCount: row.sentenceCount,
          rejectedCount: row.rejectedCount,
          failureReason: row.failureReason,
          modelId: row.modelId,
          inputTokens: row.inputTokens,
          outputTokens: row.outputTokens,
          latencyMs: row.latencyMs,
        },
        metadata: {
          event: 'ai_draft.section_recorded',
          inputSha256: row.inputSha256,
          instructionsSha256: row.instructionsSha256,
          // Paquet envoyé : identifiants et empreintes des passages, jamais leur texte (§7).
          inputs: row.inputs.map((r) => ({
            label: r.label,
            kind: r.kind,
            ...(r.passageId ? { passageId: r.passageId } : {}),
            ...(r.aggregate ? { aggregate: r.aggregate } : {}),
            sha256: r.sha256,
          })),
          inputTypes,
          selection,
        },
      });
      for (const rej of row.rejected) {
        await platform.audit.record(tctx, {
          action: 'create',
          entity: sectionRef(row.id),
          metadata: {
            event: 'ai_draft.sentence_rejected',
            paragraph: rej.paragraph,
            sentence: rej.sentence,
            textSha256: sha256(rej.text),
            reasons: rej.reasons.map((r) => r.reason),
          },
        });
      }
      return row;
    });
  }

  // ───────────────────────────── Lecture ─────────────────────────────

  /** `GET /reports/:id/ai-drafts` : exécutions du rapport, plus récentes d'abord. */
  async list(ctx: RequestContext, reportId: string, query: unknown): Promise<ai.AiDraftRunList> {
    await this.enabled();
    await this.deps.platform.authz.assert(ctx, ai.AI_DRAFT_READ_PERMISSION);
    const { reportId: id } = parse(ai.aiDraftReportParamsSchema, { reportId });
    const page = parse(pageRequestQuerySchema, query ?? {});
    if (!(await this.deps.reports.getReport(id))) fail('NOT_FOUND', 'report_not_found');
    const offset = page.cursor === undefined ? 0 : Number.parseInt(page.cursor, 10);
    if (!Number.isInteger(offset) || offset < 0) fail('VALIDATION', 'invalid_cursor');
    const limit = page.limit ?? 20;
    const rows = await this.deps.store.listRuns(id, offset, limit + 1);
    const items = await Promise.all(
      rows.slice(0, limit).map(async (r) => this.view(r, await this.deps.store.sections(r.id))),
    );
    return { items, ...(rows.length > limit ? { nextCursor: String(offset + limit) } : {}) };
  }

  /** `GET /reports/:id/ai-drafts/:runId` : état d'une exécution. */
  async get(ctx: RequestContext, reportId: string, runId: string): Promise<ai.AiDraftRunView> {
    await this.enabled();
    await this.deps.platform.authz.assert(ctx, ai.AI_DRAFT_READ_PERMISSION);
    const p = parse(ai.aiDraftRunParamsSchema, { reportId, runId });
    const run = await this.deps.store.getRun(p.runId);
    if (!run || run.reportId !== p.reportId) fail('NOT_FOUND', 'run_not_found');
    return this.view(run, await this.deps.store.sections(run.id));
  }

  private view(run: RunRow, sections: SectionRow[]): ai.AiDraftRunView {
    const iso = (d: Date | null) => (d ? d.toISOString() : null);
    return ai.aiDraftRunViewSchema.parse({
      id: run.id,
      reportId: run.reportId,
      kind: run.kind,
      state: run.state,
      sections: run.sections,
      excludedSourceDocumentIds: run.excludedSourceIds,
      requestedBy: run.requestedBy,
      provider: run.provider,
      modelId: run.modelId,
      promptVersion: run.promptVersion,
      snapshotId: run.snapshotId,
      snapshotSha256: run.snapshotSha256,
      regenerationHintSha256: run.regenerationHintSha256,
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      durationMs: run.durationMs,
      failureReason: run.failureReason,
      createdAt: run.createdAt.toISOString(),
      startedAt: iso(run.startedAt),
      finishedAt: iso(run.finishedAt),
      results: sections.map((s) => ({
        id: s.id,
        runId: s.runId,
        sectionId: s.sectionId,
        state: s.state,
        output: s.output,
        rejected: s.rejected,
        sentenceCount: s.sentenceCount,
        rejectedCount: s.rejectedCount,
        failureReason: s.failureReason,
        inputs: s.inputs,
        inputSha256: s.inputSha256,
        instructionsSha256: s.instructionsSha256,
        inputTokens: s.inputTokens,
        outputTokens: s.outputTokens,
        createdAt: s.createdAt.toISOString(),
      })),
    });
  }
}

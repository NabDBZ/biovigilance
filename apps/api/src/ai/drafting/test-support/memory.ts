/**
 * Doublures des tests du pipeline : dépôt en mémoire (ajout seulement, une exécution active par
 * rapport, transitions d'état contrôlées comme en base), sources en mémoire, plateforme factice
 * (audit, transactions, flag, paramètres, tâches) et jeu de données **synthétique** (produit fictif
 * « Velquorastat »).
 *
 * @packageDocumentation
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  BiovigilError,
  type AuditRecordInput,
  type CreateTaskInput,
  type JsonValue,
  type RequestContext,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { DraftingPlatform } from '../drafting.service.js';
import type {
  AiDraftSourceRepository,
  AiReportReader,
  CandidateDoc,
  CandidatePassage,
  DraftReport,
  DraftSink,
  DraftSinkInput,
  DraftSnapshot,
} from '../ports.js';
import type {
  AiDraftStore,
  RunCreate,
  RunFinish,
  RunRow,
  SectionCreate,
  SectionRow,
} from '../store.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** Dépôt en mémoire. */
export class MemoryAiDraftStore implements AiDraftStore {
  runs: RunRow[] = [];
  rows: SectionRow[] = [];
  private tick = 0;

  private at() {
    this.tick += 1;
    return new Date(Date.UTC(2026, 11, 4, 15, 0, 0, this.tick));
  }

  async createRun(input: RunCreate, _tx: TxClient) {
    if (
      this.runs.some(
        (r) => r.reportId === input.reportId && ['queued', 'running'].includes(r.state),
      )
    ) {
      throw Object.assign(new Error('unique'), { code: 'P2002' });
    }
    const row: RunRow = {
      ...input,
      id: randomUUID(),
      state: 'queued',
      inputTokens: 0,
      outputTokens: 0,
      durationMs: null,
      failureReason: null,
      createdAt: this.at(),
      startedAt: null,
      finishedAt: null,
    };
    this.runs.push(row);
    return { ...row };
  }

  async getRun(id: string) {
    const r = this.runs.find((x) => x.id === id);
    return r ? { ...r } : null;
  }

  async activeRun(reportId: string) {
    return (
      this.runs.find((r) => r.reportId === reportId && ['queued', 'running'].includes(r.state)) ??
      null
    );
  }

  async listRuns(reportId: string, offset: number, limit: number) {
    return this.runs
      .filter((r) => r.reportId === reportId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(offset, offset + limit);
  }

  async claim(startedAt: Date, id?: string) {
    const r = this.runs
      .filter((x) => x.state === 'queued' && (!id || x.id === id))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
    if (!r) return null;
    r.state = 'running';
    r.startedAt = startedAt;
    return { ...r };
  }

  async finishRun(id: string, f: RunFinish, _tx: TxClient) {
    const r = this.runs.find((x) => x.id === id);
    if (!r) throw new Error('run absente');
    if (r.state !== 'running' && !(r.state === 'queued' && f.state === 'failed')) {
      throw new Error(`transition ${r.state} -> ${f.state} interdite`);
    }
    Object.assign(r, { ...f, modelId: f.modelId ?? r.modelId });
    return { ...r };
  }

  async insertSection(input: SectionCreate, _tx: TxClient) {
    if (this.rows.some((s) => s.runId === input.runId && s.sectionId === input.sectionId)) {
      throw Object.assign(new Error('unique'), { code: 'P2002' });
    }
    const row: SectionRow = structuredClone({ ...input, id: randomUUID(), createdAt: this.at() });
    this.rows.push(row);
    return structuredClone(row);
  }

  async sections(runId: string) {
    return this.rows.filter((s) => s.runId === runId).map((s) => structuredClone(s));
  }

  async reportTokens(reportId: string) {
    return this.runs
      .filter((r) => r.reportId === reportId)
      .reduce((n, r) => n + r.inputTokens + r.outputTokens, 0);
  }

  async tokensSince(since: Date) {
    return this.runs
      .filter((r) => r.createdAt >= since)
      .reduce((n, r) => n + r.inputTokens + r.outputTokens, 0);
  }
}

/** Sources en mémoire ; recherche = présence d'un terme de la requête (insensible à la casse). */
export class MemorySourceRepository implements AiDraftSourceRepository {
  searches: { documentIds: readonly string[]; limit: number }[] = [];

  constructor(
    public docs: CandidateDoc[],
    public all: CandidatePassage[],
  ) {}

  async candidates(_report: DraftReport) {
    return this.docs.map((d) => ({ ...d }));
  }

  async passages(ids: readonly string[]) {
    return this.all.filter((p) => ids.includes(p.documentId));
  }

  async search(ids: readonly string[], query: { en: string; fr: string }, limit: number) {
    this.searches.push({ documentIds: ids, limit });
    const terms = `${query.en} OR ${query.fr}`
      .split(/\s+OR\s+/i)
      .map((t) => t.replace(/"/g, '').trim().toLowerCase())
      .filter(Boolean);
    return this.all
      .filter((p) => ids.includes(p.documentId))
      .filter((p) => terms.some((t) => p.text.toLowerCase().includes(t)))
      .slice(0, limit)
      .map((p) => p.id);
  }
}

/** Sortie vers le document qui enregistre les appels (tests). */
export class RecordingDraftSink implements DraftSink {
  calls: DraftSinkInput[] = [];
  async apply(_ctx: RequestContext, input: DraftSinkInput) {
    this.calls.push(structuredClone(input));
    return { applied: true };
  }
}

/** Paramètres du registre (valeurs prudentes remplacées pour la CI : faux fournisseur). */
export const FAKE_SETTINGS: Record<string, JsonValue> = {
  'm2.ai.provider': 'fake',
  'm2.ai.model_id': '',
  'm2.ai.bedrock.region': '',
  'm2.ai.bedrock.inference_profile': '',
  'm2.ai.provider_organization_id': '',
  'm2.ai.tokens.max_per_report': 1_000_000,
  'm2.ai.tokens.max_per_month': 10_000_000,
  'm2.ai.verifier.max_rejected_sentence_ratio': 0.2,
};

/** Plateforme factice. */
export function fakeDraftPlatform(
  opts: { enabled?: boolean; settings?: Record<string, JsonValue> } = {},
) {
  const audits: (AuditRecordInput & { actorId: string })[] = [];
  const tasks: CreateTaskInput[] = [];
  const state = { enabled: opts.enabled ?? true, settings: { ...FAKE_SETTINGS, ...opts.settings } };
  const platform: DraftingPlatform = {
    clock: { now: () => new Date('2026-12-04T15:00:00Z') },
    transactions: { run: (ctx, fn) => fn({ ...ctx, tx: {} as TxClient } as TxRequestContext) },
    audit: {
      record: async (ctx, input) => {
        if (!ctx.tx) throw new Error('audit hors transaction');
        audits.push({ ...structuredClone(input), actorId: ctx.actor.id });
        return { id: randomUUID() as UUID, seq: BigInt(audits.length), hash: 'h', at: 'now' };
      },
    } as DraftingPlatform['audit'],
    authz: {
      assert: async (ctx, permission) => {
        if (!ctx.actor.permissions?.has(permission)) {
          throw new BiovigilError('FORBIDDEN', 'errors.forbidden', { permission });
        }
      },
    },
    settings: {
      flag: async () => state.enabled,
      value: async (key) => state.settings[key] ?? null,
    },
    tasks: {
      create: async (ctx, input) => {
        if (!ctx.tx) throw new Error('tâche hors transaction');
        tasks.push(structuredClone(input));
        return { id: randomUUID() as UUID } as never;
      },
    },
  };
  return { platform, audits, tasks, state };
}

/** Contexte utilisateur synthétique. */
export function userCtx(permissions: string[]): RequestContext {
  return {
    actor: {
      kind: 'user',
      id: '019acb00-0000-7000-9000-0000000a1401' as UUID,
      roles: ['pv_specialist'],
      permissions: new Set(permissions),
    },
    locale: 'fr',
    correlationId: 'test-ia-l4',
  };
}

// ───────────────────────────── Jeu synthétique ─────────────────────────────

const id = (n: number) => `019acb00-0000-7000-9000-${n.toString(16).padStart(12, '0')}`;

export const IDS = {
  report: id(0xa1500),
  snapshot: id(0xa1501),
  substance: id(0xa1502),
  rsi: id(0xa1503),
  monograph: id(0xa1510),
  articlePeds: id(0xa1511),
  articlePreg: id(0xa1512),
  articleWithPii: id(0xa1513),
  noticeIn: id(0xa1514),
  noticeOut: id(0xa1515),
  noticeOther: id(0xa1516),
};

export const REPORT: DraftReport = {
  id: IDS.report,
  number: 'BIO-ASR-2026-0001',
  format: 'hc_asr',
  status: 'compiled',
  language: 'fr',
  substanceId: IDS.substance,
  periodStart: '2025-01-01',
  periodEnd: '2025-12-31',
  rsiDocumentVersionId: IDS.rsi,
};

export const SNAPSHOT: DraftSnapshot = {
  id: IDS.snapshot,
  sha256: 'e'.repeat(64),
  intervalCaseCount: 17,
  cumulativeCaseCount: 112,
  tabulations: {
    rows: [],
    totals: {
      interval: { cases: 17, serious: 4, fatal: 0, canadian: 9 },
      cumulative: { cases: 112, serious: 21, fatal: 1, canadian: 60 },
    },
    // Line listing : jamais lu par le pipeline (sexe, groupe d'âge).
    lineListing: [{ caseId: id(0xdead), sex: 'F', ageGroup: 'adult', serious: true }],
  },
  specialSituations: {
    pregnancy_exposure: { interval: 2, cumulative: 5 },
    overdose: { interval: 1, cumulative: 3 },
  },
  literatureSummary: {
    available: true,
    casesIdentified: 3,
    findings: [{}, {}],
    secondaryStudies: 1,
  },
  signalsSummary: [
    {
      signalId: id(1),
      number: 'BIO-SIG-2025-0001',
      title: 'Hepatotoxicity (synthetic)',
      category: 'new',
      status: 'open',
    },
  ],
  meddraVersion: '27.1',
};

let n = 0;
function passage(
  documentId: string,
  sectionPath: string[],
  text: string,
  page = 1,
): CandidatePassage {
  n += 1;
  return {
    id: id(0xb0000 + n),
    documentId,
    ordinal: n,
    sectionPath,
    pageStart: page,
    pageEnd: page,
    text,
    sha256: sha(text),
  };
}

/** Sources et passages synthétiques. */
export function syntheticSources() {
  const docs: CandidateDoc[] = [
    {
      id: IDS.monograph,
      type: 'monograph',
      title: 'Velquorastat — monographie synthétique',
      language: 'en',
      publishedOn: null,
    },
    {
      id: IDS.articlePeds,
      type: 'pubmed_abstract',
      title: 'Velquorastat in pediatric patients: a synthetic cohort',
      language: 'en',
      publishedOn: null,
    },
    {
      id: IDS.articlePreg,
      type: 'pubmed_abstract',
      title: 'Velquorastat exposure during pregnancy (synthetic)',
      language: 'en',
      publishedOn: null,
    },
    {
      id: IDS.articleWithPii,
      type: 'pubmed_abstract',
      title: 'Overdose with velquorastat: synthetic case',
      language: 'en',
      publishedOn: null,
    },
    {
      id: IDS.noticeIn,
      type: 'hc_public_notice',
      title: 'Rappel de Velquorastat 10 mg (synthétique)',
      language: 'fr',
      publishedOn: '2025-06-30',
    },
    {
      id: IDS.noticeOut,
      type: 'hc_public_notice',
      title: 'Rappel de Velquorastat 20 mg (synthétique)',
      language: 'fr',
      publishedOn: '2024-11-02',
    },
    {
      id: IDS.noticeOther,
      type: 'hc_public_notice',
      title: 'Rappel de Zentrafimab (synthétique)',
      language: 'fr',
      publishedOn: '2025-03-01',
    },
  ];
  const all = [
    passage(
      IDS.monograph,
      ['PART I', 'INDICATIONS AND CLINICAL USE'],
      'VELQUORASTAT is indicated for the treatment of fictional condition X in adults. It is a synthetic test product.',
      3,
    ),
    passage(
      IDS.monograph,
      ['PART I', 'ACTION AND CLINICAL PHARMACOLOGY'],
      'Velquorastat inhibits the fictional enzyme Q. Its half-life is 12 hours.',
      7,
    ),
    passage(
      IDS.monograph,
      ['PART I', 'WARNINGS AND PRECAUTIONS', 'Special Populations'],
      'Pediatrics: the safety of velquorastat in children has not been established.',
      4,
    ),
    passage(
      IDS.monograph,
      ['PART I', 'OVERDOSAGE'],
      'Doses up to 200 mg/day were tolerated in healthy volunteers.',
      6,
    ),
    passage(IDS.articlePeds, ['Title'], 'Velquorastat in pediatric patients: a synthetic cohort'),
    passage(
      IDS.articlePeds,
      ['Abstract', 'Results'],
      'Among 40 synthetic pediatric subjects, 3 developed transient rash.',
    ),
    passage(
      IDS.articlePreg,
      ['Abstract', 'Background'],
      'Exposure to velquorastat during pregnancy was reviewed in 12 synthetic pregnancies.',
    ),
    passage(
      IDS.articleWithPii,
      ['Abstract', 'Case presentation'],
      'A 45-year-old woman took an overdose of velquorastat.',
    ),
    passage(
      IDS.noticeIn,
      ['Rappel', 'Produit'],
      'Velquorastat 10 mg, lot SYN-01, rappelé le 2025-06-30.',
    ),
    passage(
      IDS.noticeOut,
      ['Rappel', 'Produit'],
      'Velquorastat 20 mg, lot SYN-02, rappelé en 2024.',
    ),
    passage(IDS.noticeOther, ['Rappel', 'Produit'], 'Zentrafimab 5 mg, lot SYN-03.'),
  ];
  return { docs, all };
}

/** Lecteur du rapport en mémoire. */
export function memoryReports(
  report: DraftReport = REPORT,
  snapshot: DraftSnapshot | null = SNAPSHOT,
): AiReportReader & { report: DraftReport } {
  const r = {
    report: { ...report },
    getReport: async (rid: string) => (rid === r.report.id ? { ...r.report } : null),
    latestSnapshot: async (rid: string) => (rid === r.report.id ? snapshot : null),
    getSnapshot: async (sid: string) => (snapshot && sid === snapshot.id ? snapshot : null),
    substanceNames: async () => ['velquorastat'],
  };
  return r;
}

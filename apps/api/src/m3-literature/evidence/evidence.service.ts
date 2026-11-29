/**
 * Paquet de preuves d'inspection (lot M3-15 ; spec §10, `TPL-M3-EVIDENCE-INDEX`, `TPL-M3-RUN-LOG`) :
 * stratégies en vigueur, exécutions avec `SearchRecord` (résultats nuls compris), imports manuels
 * avec leurs captures, revues locales, contrôles qualité. Les deux documents sont publiés dans le
 * dépôt de M0 (rendu PDF/A par son cycle de vie) ; l'archive ZIP (index et journaux JSON, liste
 * des pièces avec leur empreinte) est déposée dans le stockage WORM ; génération auditée
 * (`export`). Aucune PII ; aucun texte intégral (droits d'auteur).
 *
 * REQ-M3-008, REQ-M3-016.
 *
 * @packageDocumentation
 */
import type { IsoInstant, RequestContext, UUID } from '@biovigil/contracts';
import { m3EvidencePackageBodySchema, torontoDateOf } from '@biovigil/contracts/m3';
import {
  audit,
  jsonObject,
  m3Fail,
  m3Ref,
  newId,
  nowIso,
  parseM3Input,
  sha256Hex,
  write,
  type M3Platform,
} from '../common/platform.js';
import type { M3Store } from '../store/store.js';
import { buildZip } from './zip.js';

/** Travail de génération. */
export interface EvidenceJob {
  jobId: UUID;
  status: 'completed';
  fileId: UUID;
  sha256: string;
  indexVersionId: UUID;
  runLogVersionId: UUID;
  createdAt: IsoInstant;
}

/** Service du paquet de preuves. */
export class EvidenceService {
  private readonly jobs = new Map<UUID, EvidenceJob>();

  constructor(
    private readonly p: M3Platform,
    private readonly store: M3Store,
  ) {}

  /** `POST /evidence-packages` → `{jobId}` (génération immédiate ; statut par `get`). */
  async create(ctx: RequestContext, body: unknown): Promise<{ jobId: UUID }> {
    const input = parseM3Input(m3EvidencePackageBodySchema, body);
    if (input.to < input.from) m3Fail('VALIDATION', 'period_inverted');
    const job = await write(
      this.p,
      ctx,
      'm3.evidence_package.generate',
      undefined,
      async (tctx) => {
        const jobId = newId(this.p.clock);
        const strategies = (await this.store.list('strategies')).filter(
          (s) =>
            !s.deletedAt &&
            (!input.substanceId || s.substanceId === input.substanceId) &&
            (s.status === 'active' || s.status === 'retired') &&
            (s.effectiveFrom ?? '9999') <= input.to &&
            (s.effectiveTo ?? '9999') >= input.from,
        );
        const ids = new Set(strategies.map((s) => s.id));
        const runs = (await this.store.list('runs', { status: 'completed' }))
          .filter(
            (r) => ids.has(r.strategyId) && r.windowTo >= input.from && r.windowFrom <= input.to,
          )
          .sort((a, b) => a.windowFrom.localeCompare(b.windowFrom));
        const sources = new Map((await this.store.list('sources')).map((s) => [s.id, s]));
        const queries = new Map((await this.store.list('queries')).map((q) => [q.id, q]));
        const runLog = runs.map((r) => ({
          runId: r.id,
          source: sources.get(r.sourceId)?.code ?? null,
          queryHash: queries.get(r.queryId)?.queryHash ?? null,
          windowFrom: r.windowFrom,
          windowTo: r.windowTo,
          completedAt: r.completedAt,
          reportedCount: r.reportedCount,
          retrievedCount: r.retrievedCount,
          newCount: r.newCount,
          duplicateCount: r.duplicateCount,
          nullResult: (r.retrievedCount ?? 0) === 0,
          searchRecordId: r.searchRecordId,
          rawAttachmentId: r.rawAttachmentId,
          evidenceAttachmentId: r.evidenceAttachmentId,
          executedById: r.executedById,
          splitParentRunId: r.splitParentRunId,
        }));
        const local = (await this.store.list('localReviews')).filter(
          (l) =>
            torontoDateOf(l.reviewedAt) >= input.from && torontoDateOf(l.reviewedAt) <= input.to,
        );
        const qc = (await this.store.list('screenings')).filter(
          (s) =>
            s.qcSampled &&
            s.qcAt !== null &&
            torontoDateOf(s.qcAt) >= input.from &&
            torontoDateOf(s.qcAt) <= input.to,
        );
        const index = jsonObject({
          from: input.from,
          to: input.to,
          substanceId: input.substanceId ?? null,
          strategies: strategies.map((s) => ({
            id: s.id,
            substanceId: s.substanceId,
            version: s.version,
            status: s.status,
            effectiveFrom: s.effectiveFrom,
            effectiveTo: s.effectiveTo,
            frequencyDays: s.frequencyDays,
            approvedVersionId: s.approvedVersionId,
          })),
          runs: runLog.length,
          nullResults: runLog.filter((r) => r.nullResult).length,
          manualImports: runLog
            .filter((r) => r.evidenceAttachmentId)
            .map((r) => ({ runId: r.runId, evidenceAttachmentId: r.evidenceAttachmentId })),
          localReviews: local.map((l) => ({
            id: l.id,
            sourceId: l.sourceId,
            issueLabel: l.issueLabel,
            reviewedAt: l.reviewedAt,
            articlesFound: l.articlesFound,
            searchRecordId: l.searchRecordId,
          })),
          qualityControl: qc.map((s) => ({ screeningId: s.id, qcAgree: s.qcAgree, qcAt: s.qcAt })),
        });
        const ref = m3Ref('m3_evidence_package', jobId);
        const indexDoc = await this.p.documents.publish(tctx, {
          template: 'TPL-M3-EVIDENCE-INDEX',
          title: `Index du paquet de preuves ${input.from} → ${input.to}`,
          language: 'fr',
          content: index,
          entity: ref,
        });
        const logDoc = await this.p.documents.publish(tctx, {
          template: 'TPL-M3-RUN-LOG',
          title: `Journal d'exécution consolidé ${input.from} → ${input.to}`,
          language: 'fr',
          content: jsonObject({ runs: runLog }),
          entity: ref,
        });
        const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v, null, 2));
        const manifest = runLog.flatMap((r) =>
          [r.rawAttachmentId, r.evidenceAttachmentId].filter(Boolean),
        );
        const zip = buildZip(
          [
            { name: 'index.json', data: enc(index) },
            { name: 'journal-executions.json', data: enc(runLog) },
            {
              name: 'pieces.json',
              data: enc({
                fileIds: manifest,
                documents: { index: indexDoc.versionId, runLog: logDoc.versionId },
              }),
            },
          ],
          this.p.clock.now(),
        );
        const retainUntil = new Date(this.p.clock.now().getTime());
        retainUntil.setUTCFullYear(retainUntil.getUTCFullYear() + 25);
        const stored = await this.p.storage.put(tctx, {
          bytes: zip,
          mime: 'application/zip',
          filename: `m3-preuves-${input.from}-${input.to}.zip`,
          worm: { retainUntil: retainUntil.toISOString() as IsoInstant },
        });
        const job: EvidenceJob = {
          jobId,
          status: 'completed',
          fileId: stored.fileId as UUID,
          sha256: sha256Hex(zip),
          indexVersionId: indexDoc.versionId,
          runLogVersionId: logDoc.versionId,
          createdAt: nowIso(this.p),
        };
        await audit(this.p, tctx, {
          action: 'export',
          entity: ref,
          metadata: {
            kind: 'evidence_package',
            from: input.from,
            to: input.to,
            runs: runLog.length,
            sha256: job.sha256,
          },
        });
        return job;
      },
    );
    this.jobs.set(job.jobId, job);
    return { jobId: job.jobId };
  }

  /** Statut d'un travail (route locale). */
  async get(ctx: RequestContext, jobId: UUID): Promise<EvidenceJob> {
    await this.p.authz.assert(ctx, 'm3.evidence_package.generate');
    const j = this.jobs.get(jobId);
    if (!j) m3Fail('NOT_FOUND', 'evidence_job_not_found', { jobId });
    return j;
  }
}

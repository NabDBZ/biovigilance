/**
 * Document d'un rapport (lot M2-07 ; M2 §3.1 étape 6, §10) : génération à partir d'un gabarit
 * (`TPL-M2-ASR-CA`, addenda canadien, `TPL-M2-ASR-HC` ou `TPL-M2-IRSR-CA`) et du dernier instantané, création dans
 * le dépôt documentaire de M0 (`DocumentService.create`, source `generated`, éditeur TipTap) avec
 * le plan de signatures du §3.1 étape 8 (`authored` pv_specialist, `reviewed` medical_reviewer,
 * `approved` pv_head), rattachement au rapport et passage `compiled` → `drafting`.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type JsonValue,
  type Locale,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { m2ReportDocumentBodySchema } from '@biovigil/contracts/m2';
import { renderDocx } from '@biovigil/documents/render/docx';
import {
  audit,
  fail,
  m2Ref,
  nowIso,
  parseInput,
  write,
  type M2Platform,
} from '../common/platform.js';
import type { CompilationService } from '../compilation/compilation.service.js';
import type { ReportRecord } from '../store/model.js';
import type { M2Store } from '../store/store.js';
import {
  fillTemplate,
  loadTemplate,
  resolveMergeValues,
  type M2ReportTemplateCode,
  type MergeSources,
  type TiptapNode,
} from './merge-fields.js';

/** Gabarits permis par type et format de rapport. */
export function allowedTemplates(r: Pick<ReportRecord, 'type' | 'format'>): M2ReportTemplateCode[] {
  if (r.type === 'irsr') return ['TPL-M2-IRSR-CA'];
  // RSA au format Santé Canada de Biomed (IA-01 §2).
  if (r.format === 'hc_asr') return ['TPL-M2-ASR-HC'];
  return r.format === 'licensor_pbrer_with_ca_addendum'
    ? ['TPL-M2-ASR-CA-ADDENDUM', 'TPL-M2-ASR-CA']
    : ['TPL-M2-ASR-CA'];
}

/** Plan de signatures d'un RSA ou d'un RSSP (§3.1 étape 8). */
export const REPORT_SIGNATURE_PLAN = [
  { order: 1, meaning: 'authored' as const, assigneeRole: 'pv_specialist' },
  { order: 2, meaning: 'reviewed' as const, assigneeRole: 'medical_reviewer' },
  { order: 3, meaning: 'approved' as const, assigneeRole: 'pv_head' },
];

/** Classement documentaire des rapports de M2. */
export const M2_REPORT_CLASSIFICATION = 'PV-M2-REPORTS';

/** Service des documents de rapport. */
export class ReportDocumentService {
  constructor(
    private readonly p: M2Platform,
    private readonly store: M2Store,
    private readonly compilation: CompilationService,
  ) {}

  /** Sources des champs fusionnés d'un rapport (dernier instantané, IBD, demande liée). */
  async sources(r: ReportRecord, extra: Partial<MergeSources> = {}): Promise<MergeSources> {
    const [referenceDate] = await this.store.find('referenceDate', { substanceId: r.substanceId });
    const hcRequest = r.hcRequestId ? await this.store.get('hcRequest', r.hcRequestId) : undefined;
    return {
      report: r,
      snapshot: await this.compilation.latestSnapshot(r.id),
      referenceDate,
      hcRequest,
      ...extra,
    };
  }

  /** Contenu TipTap d'un gabarit rempli pour un rapport. */
  async build(
    r: ReportRecord,
    templateCode: string,
    language: Locale,
    extra: Partial<MergeSources> = {},
  ) {
    const template = loadTemplate(templateCode, language);
    const values = resolveMergeValues(await this.sources(r, extra), language);
    return { template, ...fillTemplate(template, values) };
  }

  /**
   * Note au réviseur (`TPL-M2-ASR-NTR`, REQ-M2-006) d'un rapport final lié à une demande : document
   * généré, à signer `approved` par le pv_head dans le dépôt documentaire avant la soumission.
   */
  async createNoteToReviewer(ctx: RequestContext, reportId: UUID, language?: Locale) {
    const entity = m2Ref('m2_periodic_report', reportId);
    await this.p.authz.assert(ctx, 'm2.submission.transmit', { entity });
    const r = await this.store.get('report', reportId);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'report_not_found', { reportId });
    if (!['final', 'submission_pending'].includes(r.status)) {
      fail('INVALID_STATE', 'report_not_final', { reportId, status: r.status });
    }
    if (!r.hcRequestId) {
      throw new BiovigilError('INVALID_STATE', 'm2.errors.asrRequiresRequest', { reportId });
    }
    if (r.noteToReviewerVersionId) fail('INVALID_STATE', 'ntr_exists', { reportId });
    const lang = language ?? (r.language as Locale);
    const signed = r.finalVersionId
      ? (await this.p.esign.listForTarget({ documentVersionId: r.finalVersionId as UUID })).find(
          (s) => s.meaning === 'approved',
        )?.signedAt
      : undefined;
    const built = await this.build(
      r,
      'TPL-M2-ASR-NTR',
      lang,
      signed ? { signedAt: signed.slice(0, 10) } : {},
    );
    return write(this.p, ctx, 'm2.submission.transmit', { entity }, async (tctx) => {
      const doc = await this.p.documents.create(tctx, {
        type: 'correspondence',
        title: `${r.number} — TPL-M2-ASR-NTR`,
        module: 'm2',
        language: lang,
        classificationCode: M2_REPORT_CLASSIFICATION,
        links: [{ entity, role: 'reference' }],
        source: { kind: 'generated', tiptapJson: built.content as unknown as JsonValue },
        signaturePlanOverride: NTR_SIGNATURE_PLAN,
      });
      const updated: ReportRecord = {
        ...r,
        noteToReviewerVersionId: doc.currentVersion.id,
        updatedAt: nowIso(this.p.clock),
      };
      await this.store.update(tctx, 'report', updated);
      await audit(this.p, tctx, {
        action: 'create',
        entity,
        after: { noteToReviewerDocumentId: doc.id, versionId: doc.currentVersion.id },
        metadata: { templateCode: 'TPL-M2-ASR-NTR', templateVersion: built.template.version },
      });
      return { documentId: doc.id, versionId: doc.currentVersion.id };
    });
  }

  /** Version signée de la note au réviseur, sinon `undefined`. */
  async signedNoteToReviewer(ctx: RequestContext, r: ReportRecord): Promise<UUID | undefined> {
    if (!r.noteToReviewerVersionId) return undefined;
    const docs = await this.p.documents.listForEntity(ctx, m2Ref('m2_periodic_report', r.id));
    const ntr = docs.find((d) => d.currentVersion.id === r.noteToReviewerVersionId);
    return ntr && ntr.currentVersion.status === 'signed' ? ntr.currentVersion.id : undefined;
  }

  /** `POST /reports/:id/document` : crée le document de travail du rapport. */
  async create(ctx: RequestContext, reportId: UUID, body: unknown): Promise<{ documentId: UUID }> {
    const input = parseInput(m2ReportDocumentBodySchema, body);
    const entity = m2Ref('m2_periodic_report', reportId);
    await this.p.authz.assert(ctx, 'm2.report.edit', { entity });
    const r = await this.store.get('report', reportId);
    if (!r || r.deletedAt) fail('NOT_FOUND', 'report_not_found', { reportId });
    if (r.status !== 'compiled')
      fail('INVALID_STATE', 'report_not_compiled', { reportId, status: r.status });
    if (r.documentId) fail('INVALID_STATE', 'report_document_exists', { reportId });
    if (!allowedTemplates(r).includes(input.templateCode as M2ReportTemplateCode)) {
      fail('VALIDATION', 'template_not_allowed', { templateCode: input.templateCode });
    }
    const built = await this.build(r, input.templateCode, input.language);
    return write(this.p, ctx, 'm2.report.edit', { entity }, async (tctx) => {
      const current = await this.store.get('report', reportId);
      if (!current || current.updatedAt !== r.updatedAt)
        fail('CONFLICT', 'report_changed', { reportId });
      const doc = await this.p.documents.create(tctx, {
        type: 'report',
        title: `${r.number} — ${input.templateCode}`,
        module: 'm2',
        language: input.language,
        classificationCode: M2_REPORT_CLASSIFICATION,
        links: [{ entity, role: 'subject' }],
        source: { kind: 'generated', tiptapJson: built.content as unknown as JsonValue },
        signaturePlanOverride: REPORT_SIGNATURE_PLAN,
      });
      const now = nowIso(this.p.clock);
      const updated: ReportRecord = {
        ...current,
        documentId: doc.id,
        language: input.language,
        status: 'drafting',
        updatedAt: now,
      };
      await this.store.update(tctx, 'report', updated);
      await audit(this.p, tctx, {
        action: 'status_change',
        entity,
        before: { status: current.status, documentId: null },
        after: { status: 'drafting', documentId: doc.id },
        reason: 'document_created',
        metadata: {
          templateCode: input.templateCode,
          templateVersion: built.template.version,
          unresolvedFields: built.unresolved.length,
        },
      });
      return { documentId: doc.id };
    });
  }
}

/** Plan de signature de la note au réviseur (`approved`, pv_head). */
export const NTR_SIGNATURE_PLAN = [
  { order: 1, meaning: 'approved' as const, assigneeRole: 'pv_head' },
];

/** Rendu DOCX d'un contenu de rapport (aperçu, contrôle du gabarit). */
export function renderReportDocx(
  content: TiptapNode,
  meta: { number: string; title: string; language: Locale },
) {
  return renderDocx({
    content,
    meta: {
      number: meta.number,
      version: '0.1',
      status: 'draft',
      title: meta.title,
      language: meta.language,
    },
  });
}

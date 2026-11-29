/**
 * Rendu final d'une version approuvée (lot M0-27 ; M0 §3.1 P2.5, §3.2 `approved → signed`) :
 *
 * 1. contenu figé + page de signatures (signatures valides de la version, via `esign`) ;
 * 2. DOCX (M0-26, sans filigrane : statut cible `signed`) puis PDF/A-2b (`PdfRenderer`) ;
 * 3. contrôle de conformité PDF/A (XMP `pdfaid`, chiffrement, polices) : un échec laisse la
 *    version `approved` (M0 §11) ;
 * 4. dans une transaction : DOCX et PDF/A écrits dans le stockage WORM (verrou jusqu'à la fin de
 *    la conservation), `DocumentRendition` (empreintes, rapport de conformité, version du
 *    générateur), audit, `core.export.generated`, puis `DocumentLifecycle.completeSigning`
 *    (`signed`, verrou, version précédente `superseded`).
 *
 * Exports à la demande (`POST /document-versions/{id}/exports`) : PDF/A d'une version signée
 * (rendu WORM existant) ; DOCX de toute version (filigrane si non signée).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  coreExportGenerated,
  type JsonValue,
  type Locale,
  type ObjectStore,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import type { Prisma } from '@prisma/client';
import type { DocumentLifecycle } from '../../lifecycle/lifecycle.js';
import { parseTiptapContent } from '../../repository/content.js';
import {
  DOCUMENT_ENTITY_TYPE,
  DOCUMENT_RENDITION_ENTITY_TYPE,
  DOCUMENT_VERSION_ENTITY_TYPE,
} from '../../repository/entity-types.js';
import { documentAttributes, type DocumentRepository } from '../../repository/repository.js';
import { addYears } from '../../repository/time.js';
import type { MergeSnapshot } from '../docx/merge-values.js';
import { DOCX_GENERATOR_VERSION, renderDocx, renderLocale } from '../docx/render.js';
import { checkPdfAConformance, type PdfAConformanceReport } from './conformance.js';
import { PDFA_PROFILE, PdfRenderError, type PdfRenderer } from './renderer.js';
import { withSignaturePage } from './signature-page.js';

/** Types MIME des rendus. */
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** Type MIME d'un PDF. */
export const PDF_MIME = 'application/pdf';

/** Durée WORM par défaut d'une version sans fin de conservation (classe permanente), en années. */
export const DEFAULT_WORM_YEARS = 25;

/** Dépendances du rendu. */
export interface PdfRenditionServiceDeps {
  repository: DocumentRepository;
  lifecycle: DocumentLifecycle;
  /** Stockage objet WORM (`PrismaObjectStore`). */
  store: ObjectStore;
  renderer: PdfRenderer;
  /** Contexte système (travailleur ou file en processus). */
  systemContext: () => RequestContext;
}

/** Résultat du rendu final. */
export interface FinalizeResult {
  versionId: UUID;
  pdf: { fileId: UUID; sha256: string; conformance: string };
  docx: { fileId: UUID; sha256: string };
  report: PdfAConformanceReport;
}

/** Rendu final et exports des versions. */
export class PdfRenditionService {
  constructor(readonly deps: PdfRenditionServiceDeps) {}

  private get repo(): DocumentRepository {
    return this.deps.repository;
  }

  /** Fin du verrou WORM : fin de conservation du document, sinon {@link DEFAULT_WORM_YEARS} ans. */
  wormRetainUntil(retentionUntil: Date | null): Date {
    const now = this.repo.now();
    const floor = addYears(now, DEFAULT_WORM_YEARS);
    return retentionUntil && retentionUntil > now ? retentionUntil : floor;
  }

  /**
   * Rendu final d'une version `approved` ; `null` si la version n'est pas (ou plus) approuvée
   * (transaction de signature pas encore validée, ou déjà signée). Lève en cas d'échec : la
   * version reste `approved`.
   */
  async finalize(versionId: UUID): Promise<FinalizeResult | null> {
    const ctx = this.deps.systemContext();
    const { version, document } = await this.repo.requireVersion(versionId);
    if (version.status !== 'approved') return null;
    if (version.contentFormat !== 'tiptap_json' || !version.frozenContent || !version.hashSha256) {
      // Fichier déposé (binaire) : conversion et page de signatures à livrer (écart signalé).
      throw new BiovigilError('INVALID_STATE', 'core.documents.errors.renderFailed', {
        reason: 'binary_not_supported',
      });
    }
    const locale: Locale = renderLocale({ language: document.language });
    const signatures = (
      await this.repo.deps.signatures.listForTarget({ documentVersionId: versionId })
    ).filter((s) => !s.invalidatedAt);
    const content = withSignaturePage(parseTiptapContent(version.frozenContent), {
      number: document.number,
      version: version.version,
      title: document.title,
      hashSha256: version.hashSha256,
      signatures,
      locale,
    });
    const docx = await renderDocx({
      content,
      meta: {
        number: document.number,
        version: version.version,
        status: 'signed',
        title: document.title,
        language: document.language,
      },
      mergeSnapshot: (version.mergeSnapshot ?? {}) as unknown as MergeSnapshot,
      language: locale,
    });
    const pdf = await this.deps.renderer.convertDocxToPdfA({
      docx: docx.bytes,
      fileName: docx.fileName,
    });
    const report = await checkPdfAConformance(pdf);
    if (!report.ok) {
      throw new PdfRenderError('bad_output', `PDF/A non conforme : ${report.problems.join(', ')}`);
    }
    const generatorVersion = `${DOCX_GENERATOR_VERSION} + ${this.deps.renderer.name} ${await this.deps.renderer.version()}`;
    const retainUntil = this.wormRetainUntil(document.retentionUntil).toISOString();
    const encryptionScope =
      document.confidentiality === 'restricted_pii'
        ? {
            encryptionScope: {
              module: 'm0' as const,
              type: DOCUMENT_ENTITY_TYPE,
              id: document.id as UUID,
            },
          }
        : {};
    return this.repo.inTx(ctx, async (tctx, tx) => {
      const pdfFile = await this.deps.store.put(tctx, {
        bytes: pdf,
        mime: PDF_MIME,
        filename: docx.fileName.replace(/\.docx$/, '.pdf'),
        worm: { retainUntil },
        ...encryptionScope,
      });
      const docxFile = await this.deps.store.put(tctx, {
        bytes: docx.bytes,
        mime: DOCX_MIME,
        filename: docx.fileName,
        worm: { retainUntil },
        ...encryptionScope,
      });
      const pdfRendition = await tx.documentRendition.create({
        data: {
          documentVersionId: versionId,
          format: 'pdfa',
          language: locale,
          fileId: pdfFile.fileId,
          conformance: PDFA_PROFILE,
          conformanceReport: report as unknown as Prisma.InputJsonValue,
          includesSignaturePage: true,
          generatorVersion,
        },
      });
      const docxRendition = await tx.documentRendition.create({
        data: {
          documentVersionId: versionId,
          format: 'docx',
          language: locale,
          fileId: docxFile.fileId,
          includesSignaturePage: true,
          generatorVersion: DOCX_GENERATOR_VERSION,
        },
      });
      for (const [r, file] of [
        [pdfRendition, pdfFile],
        [docxRendition, docxFile],
      ] as const) {
        await this.repo.deps.audit.record(tctx, {
          action: 'create',
          entity: { module: 'm0', type: DOCUMENT_RENDITION_ENTITY_TYPE, id: r.id as UUID },
          after: {
            documentVersionId: versionId,
            format: r.format,
            language: r.language,
            fileId: file.fileId,
            sha256: file.sha256,
            conformance: r.conformance,
            includesSignaturePage: true,
            wormRetainUntil: retainUntil,
            generatorVersion: r.generatorVersion,
          },
          metadata: {
            signatures: signatures.length,
            ...(r.format === 'pdfa'
              ? { conformanceOk: report.ok, veraPdf: report.veraPdf, fonts: report.fonts.length }
              : {}),
          },
        });
      }
      await this.deps.lifecycle.completeSigning(tctx, versionId, {
        pdfaFileId: pdfFile.fileId,
        pdfaSha256: pdfFile.sha256,
      });
      return {
        versionId,
        pdf: { fileId: pdfFile.fileId, sha256: pdfFile.sha256, conformance: PDFA_PROFILE },
        docx: docxFile,
        report,
      };
    });
  }

  /** Contrôle de l'export (permission `core.document.export`, conditions de l'inspecteur). */
  private async assertExport(ctx: RequestContext, versionId: UUID, format: 'pdfa' | 'docx') {
    const found = await this.repo.requireVersion(versionId);
    await this.repo.deps.authz.assert(ctx, 'core.document.export', {
      entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: versionId },
      attributes: documentAttributes(found.document, {
        format,
        versionSigned: ['signed', 'submitted', 'superseded', 'obsolete'].includes(
          found.version.status,
        ),
      }),
    });
    return found;
  }

  private async recordExport(
    tctx: TxRequestContext,
    versionId: UUID,
    file: { fileId: UUID; sha256: string },
    kind: 'pdfa' | 'docx',
    extra: Record<string, JsonValue> = {},
  ): Promise<void> {
    await this.repo.deps.audit.record(tctx, {
      action: 'export',
      entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: versionId },
      after: { format: kind, fileId: file.fileId, sha256: file.sha256 },
      metadata: extra,
    });
    await this.repo.deps.events.publish(tctx, coreExportGenerated, {
      exportId: file.fileId,
      kind,
      fileSha256: file.sha256,
    });
  }

  /** `ExportService.renderPdfA` : rendu PDF/A WORM d'une version signée (audité). */
  async exportPdfA(
    ctx: RequestContext,
    versionId: UUID,
  ): Promise<{ fileId: UUID; sha256: string; conformance: string }> {
    const { version } = await this.assertExport(ctx, versionId, 'pdfa');
    const rendition = version.renditions.find((r) => r.format === 'pdfa');
    if (!rendition) {
      throw new BiovigilError('INVALID_STATE', 'core.documents.errors.renditionMissing', {
        status: version.status,
      });
    }
    const out = {
      fileId: rendition.fileId as UUID,
      sha256: rendition.file.sha256,
      conformance: rendition.conformance ?? PDFA_PROFILE,
    };
    await this.repo.inTx(ctx, (tctx) =>
      this.recordExport(tctx, versionId, out, 'pdfa', { renditionId: rendition.id }),
    );
    return out;
  }

  /** `ExportService.renderDocx` : DOCX d'une version (filigrane si non signée), audité. */
  async exportDocx(
    ctx: RequestContext,
    versionId: UUID,
    opts: { language?: Locale } = {},
  ): Promise<{ fileId: UUID; sha256: string }> {
    const { version, document } = await this.assertExport(ctx, versionId, 'docx');
    if (version.contentFormat !== 'tiptap_json') {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.binaryContent');
    }
    const content = version.frozenContent ?? version.contentRef;
    const docx = await renderDocx({
      content: parseTiptapContent(content),
      meta: {
        number: document.number,
        version: version.version,
        status: version.status,
        title: document.title,
        language: document.language,
      },
      ...(version.mergeSnapshot
        ? { mergeSnapshot: version.mergeSnapshot as unknown as MergeSnapshot }
        : {}),
      ...(opts.language ? { language: opts.language } : {}),
    });
    return this.repo.inTx(ctx, async (tctx) => {
      const file = await this.deps.store.put(tctx, {
        bytes: docx.bytes,
        mime: DOCX_MIME,
        filename: docx.fileName,
        ...(document.confidentiality === 'restricted_pii'
          ? {
              encryptionScope: {
                module: 'm0' as const,
                type: DOCUMENT_ENTITY_TYPE,
                id: document.id as UUID,
              },
            }
          : {}),
      });
      await this.recordExport(tctx, versionId, file, 'docx', { status: version.status });
      return file;
    });
  }
}

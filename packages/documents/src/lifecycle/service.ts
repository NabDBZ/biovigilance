/**
 * `DocumentService` complet (contrat §7.1.7) : dépôt (M0-23) + cycle de vie (M0-24). Les gels
 * juridiques (M0-29) et la comparaison de versions (M0-33) relèvent d'autres lots : ils lèvent
 * `INVALID_STATE` (`core.documents.errors.notImplemented`) d'ici là.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type CreateDocumentInput,
  type DocumentService,
  type DocumentType,
  type DocumentView,
  type EntityRef,
  type JsonValue,
  type RequestContext,
  type TxClient,
  type UUID,
  type VersionDiff,
  type VersionStatus,
  type VersionView,
} from '@biovigil/contracts';
import { compareContents } from '../diff/index.js';
import { parseTiptapContent } from '../repository/content.js';
import type { DocumentRepository } from '../repository/repository.js';
import type { MergeSnapshot } from '../render/docx/merge-values.js';
import type { DocumentLifecycle } from './lifecycle.js';

function notImplemented(lot: string): never {
  throw new BiovigilError('INVALID_STATE', 'core.documents.errors.notImplemented', { lot });
}

/** Service documentaire de M0. */
export class PrismaDocumentService implements DocumentService {
  constructor(
    readonly repository: DocumentRepository,
    readonly lifecycle: DocumentLifecycle,
  ) {}

  create(ctx: RequestContext, input: CreateDocumentInput): Promise<DocumentView> {
    return this.repository.create(ctx, input);
  }

  get(ctx: RequestContext, id: UUID): Promise<DocumentView> {
    return this.repository.get(ctx, id);
  }

  getVersion(ctx: RequestContext, versionId: UUID): Promise<VersionView> {
    return this.repository.getVersion(ctx, versionId);
  }

  listForEntity(
    ctx: RequestContext,
    entity: EntityRef,
    filter?: { types?: DocumentType[]; status?: VersionStatus[] },
  ): Promise<DocumentView[]> {
    return this.repository.listForEntity(ctx, entity, filter);
  }

  updateContent(
    ctx: RequestContext,
    versionId: UUID,
    input: { tiptapJson: JsonValue; revision: number },
  ): Promise<{ revision: number }> {
    return this.repository.updateContent(ctx, versionId, input);
  }

  newVersion(
    ctx: RequestContext,
    documentId: UUID,
    input: { kind: 'minor' | 'major'; changeReason: string },
  ): Promise<VersionView> {
    return this.repository.newVersion(ctx, documentId, input);
  }

  submitForReview(ctx: RequestContext, versionId: UUID): Promise<VersionView> {
    return this.lifecycle.submitForReview(ctx, versionId);
  }

  reject(ctx: RequestContext, versionId: UUID, reason: string): Promise<VersionView> {
    return this.lifecycle.reject(ctx, versionId, reason);
  }

  onSignatureApplied(
    ctx: RequestContext & { tx: TxClient },
    versionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView> {
    return this.lifecycle.onSignatureApplied(ctx, versionId, signatureId);
  }

  markSubmitted(
    ctx: RequestContext,
    versionId: UUID,
    submissionId: UUID,
    signatureId: UUID,
  ): Promise<VersionView> {
    return this.lifecycle.markSubmitted(ctx, versionId, submissionId, signatureId);
  }

  retire(
    ctx: RequestContext,
    versionId: UUID,
    reason: string,
    signatureId: UUID,
  ): Promise<VersionView> {
    return this.lifecycle.retire(ctx, versionId, reason, signatureId);
  }

  link(ctx: RequestContext, documentId: UUID, entity: EntityRef, role?: string): Promise<void> {
    return this.repository.link(ctx, documentId, entity, role);
  }

  unlink(ctx: RequestContext, documentId: UUID, entity: EntityRef, reason: string): Promise<void> {
    return this.repository.unlink(ctx, documentId, entity, reason);
  }

  setLegalHold(): Promise<{ holdId: UUID }> {
    return Promise.resolve().then(() => notImplemented('M0-29'));
  }

  releaseLegalHold(): Promise<void> {
    return Promise.resolve().then(() => notImplemented('M0-29'));
  }

  /** Comparaison de deux versions d'un même document (M0-33), lecture contrôlée. */
  async compare(ctx: RequestContext, fromVersionId: UUID, toVersionId: UUID): Promise<VersionDiff> {
    const from = await this.repository.requireVersion(fromVersionId);
    const to = await this.repository.requireVersion(toVersionId);
    if (from.document.id !== to.document.id) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.compareDifferentDocuments');
    }
    await this.repository.assertRead(ctx, to.document);
    if (
      from.version.contentFormat !== 'tiptap_json' ||
      to.version.contentFormat !== 'tiptap_json'
    ) {
      throw new BiovigilError('VALIDATION', 'core.documents.errors.binaryContent');
    }
    const side = (v: typeof from.version) => ({
      doc: parseTiptapContent(v.frozenContent ?? v.contentRef),
      ...(v.mergeSnapshot ? { snapshot: v.mergeSnapshot as unknown as MergeSnapshot } : {}),
    });
    return compareContents(side(from.version), side(to.version));
  }
}

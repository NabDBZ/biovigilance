/**
 * Simulacre en mémoire d'`ExportService` (M0 §7.1.7, §10.4) : DOCX et PDF/A **factices**
 * (octets déterministes déposés dans le stockage du cœur, empreinte SHA-256), paquets ZIP
 * factices avec manifeste et `SHA256SUMS`, contrôle `TransferGuard` (Loi 25, art. 17) si la
 * destination est une organisation. Chaque export est audité (`export`) et publié
 * (`core.export.generated`).
 *
 * @packageDocumentation
 */
import {
  buildPackageInputSchema,
  coreExportGenerated,
  type BuildPackageInput,
  type ExportService,
  type Locale,
  type PackageManifest,
  type RequestContext,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';
import { canonicalize } from '../core/jcs.js';
import {
  fail,
  m0Ref,
  parseOrFail,
  requirePermission,
  resolveKit,
  type BusinessKit,
  type BusinessMockOptions,
} from '../business-support.js';
import type { InMemoryDocumentService } from '../documents/documents.js';

/** Conformance annoncée par le rendu PDF/A factice. */
export const FAKE_PDFA_CONFORMANCE = 'PDF/A-2u';

/**
 * Finalité déclarée au `TransferGuard` pour un paquet destiné à une organisation (l'autorisation
 * de communication hors Québec doit porter cette finalité).
 */
export const EXPORT_TRANSFER_PURPOSE = 'document_package_export';

/** Fichier produit par le simulacre (métadonnées). */
export interface FakeExportFile {
  fileId: UUID;
  kind: 'docx' | 'pdfa' | 'zip' | 'original' | 'xml';
  mime: string;
  filename: string;
  sha256: string;
  /** Texte des octets factices (outil de test). */
  text: string;
}

/** Options du simulacre d'export. */
export interface InMemoryExportOptions extends BusinessMockOptions {
  documents: InMemoryDocumentService;
}

const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdfa: 'application/pdf',
  zip: 'application/zip',
  original: 'application/octet-stream',
  xml: 'application/xml',
} as const;

const EXT = { docx: 'docx', pdfa: 'pdf', zip: 'zip', original: 'bin', xml: 'xml' } as const;

/** Simulacre d'`ExportService`. */
export class InMemoryExportService implements ExportService {
  readonly kit: BusinessKit;
  private readonly documents: InMemoryDocumentService;
  private readonly files = new Map<UUID, FakeExportFile>();

  constructor(options: InMemoryExportOptions) {
    this.kit = resolveKit(options);
    this.documents = options.documents;
  }

  /** Fichier produit (outil de test). */
  getFile(fileId: UUID): FakeExportFile | undefined {
    const f = this.files.get(fileId);
    return f ? { ...f } : undefined;
  }

  private async store(
    ctx: TxRequestContext,
    kind: FakeExportFile['kind'],
    filename: string,
    text: string,
  ): Promise<FakeExportFile> {
    const stored = await this.kit.core.storage.put(ctx, {
      bytes: new TextEncoder().encode(text),
      mime: MIME[kind],
      filename,
    });
    const file: FakeExportFile = {
      fileId: stored.fileId,
      kind,
      mime: MIME[kind],
      filename,
      sha256: stored.sha256,
      text,
    };
    this.files.set(file.fileId, file);
    this.kit.onRollback(ctx, () => this.files.delete(file.fileId));
    return file;
  }

  private describe(versionId: UUID) {
    const v = this.documents.getVersion(versionId);
    const d = this.documents.peek(this.documents.documentIdOfVersion(versionId));
    return { v, d };
  }

  private async record(
    ctx: TxRequestContext,
    kind: 'docx' | 'pdfa' | 'zip',
    file: FakeExportFile,
    entity: { type: string; id: UUID },
    destinationOrganizationId?: UUID,
  ): Promise<void> {
    await this.kit.audit(ctx, {
      action: 'export',
      entity: m0Ref(entity.type, entity.id),
      metadata: {
        format: kind,
        fileId: file.fileId,
        sha256: file.sha256,
        ...(destinationOrganizationId ? { destinationOrganizationId } : {}),
      },
    });
    await this.kit.publish(ctx, coreExportGenerated, {
      exportId: file.fileId,
      kind,
      fileSha256: file.sha256,
      ...(destinationOrganizationId ? { destinationOrganizationId } : {}),
    });
  }

  private docxText(versionId: UUID, language: Locale): string {
    const { v, d } = this.describe(versionId);
    return (
      `DOCX simulacre\n${d.number} v${v.version} ${language}\n` +
      `${canonicalize(this.documents.versionContent(versionId) ?? null)}\n`
    );
  }

  private pdfText(
    versionId: UUID,
    language: Locale,
    opts: { includeSignaturePage?: boolean; includeAuditSummary?: boolean },
  ): string {
    const { v, d } = this.describe(versionId);
    const signed = v.status === 'signed' || v.status === 'submitted';
    const lines = [
      '%PDF-1.7',
      `% BioVigil simulacre ${FAKE_PDFA_CONFORMANCE} ${d.number} v${v.version} ${language}`,
      `% statut ${v.status} ; sha256 ${v.hashSha256 ?? 'brouillon'}`,
    ];
    if (opts.includeSignaturePage ?? signed) {
      for (const s of v.signatures) {
        if (s.invalidatedAt) continue;
        lines.push(`% signature ${s.meaning} ${s.signerPrintedName} ${s.signedAt} ${s.signedHash}`);
      }
    }
    if (opts.includeAuditSummary) lines.push('% résumé de la piste d’audit');
    lines.push('%%EOF', '');
    return lines.join('\n');
  }

  async renderDocx(
    ctx: RequestContext,
    versionId: UUID,
    opts: { language?: Locale } = {},
  ): Promise<{ fileId: UUID; sha256: string }> {
    requirePermission(ctx, 'core.document.export');
    const { v, d } = this.describe(versionId);
    return this.kit.run(ctx, async (tctx) => {
      const file = await this.store(
        tctx,
        'docx',
        `${d.number}_v${v.version}.docx`,
        this.docxText(versionId, opts.language ?? ctx.locale),
      );
      await this.record(tctx, 'docx', file, { type: 'document_version', id: versionId });
      return { fileId: file.fileId, sha256: file.sha256 };
    });
  }

  async renderPdfA(
    ctx: RequestContext,
    versionId: UUID,
    opts: { language?: Locale; includeSignaturePage?: boolean; includeAuditSummary?: boolean } = {},
  ): Promise<{ fileId: UUID; sha256: string; conformance: string }> {
    requirePermission(ctx, 'core.document.export');
    const { v, d } = this.describe(versionId);
    return this.kit.run(ctx, async (tctx) => {
      const file = await this.store(
        tctx,
        'pdfa',
        `${d.number}_v${v.version}.pdf`,
        this.pdfText(versionId, opts.language ?? ctx.locale, opts),
      );
      await this.record(tctx, 'pdfa', file, { type: 'document_version', id: versionId });
      return { fileId: file.fileId, sha256: file.sha256, conformance: FAKE_PDFA_CONFORMANCE };
    });
  }

  async buildPackage(
    ctx: RequestContext,
    input: BuildPackageInput,
  ): Promise<{ fileId: UUID; sha256: string; manifest: PackageManifest }> {
    const parsed = parseOrFail(buildPackageInputSchema, input);
    requirePermission(ctx, 'core.document.export');
    const described = parsed.items.map((item) => ({ item, ...this.describe(item.versionId) }));
    const paths = new Set<string>();
    for (const { item, v, d } of described) {
      const path = item.pathInZip ?? `${d.number}_v${v.version}.${EXT[item.format]}`;
      if (path.startsWith('/') || path.split('/').includes('..')) {
        fail('VALIDATION', 'exports.errors.path_in_zip', { path });
      }
      if (paths.has(path)) fail('VALIDATION', 'exports.errors.duplicate_path', { path });
      paths.add(path);
    }
    if (parsed.destination) {
      // Loi 25, art. 17 : refus des PII hors Québec sans autorisation de communication.
      await this.kit.core.transferGuard.assertAllowed(ctx, {
        organizationId: parsed.destination.organizationId,
        containsPii: described.some((x) => x.d.confidentiality === 'restricted_pii'),
        purpose: EXPORT_TRANSFER_PURPOSE,
      });
    }
    return this.kit.run(ctx, async (tctx) => {
      const items: PackageManifest['items'] = [];
      for (const { item, v, d } of described) {
        const path = item.pathInZip ?? `${d.number}_v${v.version}.${EXT[item.format]}`;
        const text =
          item.format === 'pdfa'
            ? this.pdfText(item.versionId, ctx.locale, {})
            : item.format === 'docx'
              ? this.docxText(item.versionId, ctx.locale)
              : `${item.format} simulacre ${d.number} v${v.version}\n`;
        const file = await this.store(tctx, item.format, path.split('/').pop() ?? path, text);
        items.push({
          path,
          documentNumber: d.number,
          version: v.version,
          sha256: file.sha256,
          status: v.status,
        });
      }
      const manifest: PackageManifest = {
        packageId: this.kit.id(),
        createdAt: this.kit.now(),
        createdBy: ctx.actor.id,
        items,
      };
      const sums = items.map((i) => `${i.sha256}  ${i.path}`).join('\n');
      const zip = await this.store(
        tctx,
        'zip',
        `${parsed.name}.zip`,
        `ZIP simulacre\n--- manifest.json\n${canonicalize(manifest as never)}\n--- SHA256SUMS\n${sums}\n`,
      );
      await this.record(
        tctx,
        'zip',
        zip,
        { type: 'export_package', id: manifest.packageId },
        parsed.destination?.organizationId,
      );
      return { fileId: zip.fileId, sha256: zip.sha256, manifest };
    });
  }
}

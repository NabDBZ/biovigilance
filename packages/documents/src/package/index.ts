/**
 * Paquets ZIP et garde de transfert (lot M0-28 ; REQ-M0-058, Loi 25 art. 17).
 *
 * - {@link PrismaTransferGuard} (contrat `TransferGuard`) : une communication de PII vers une
 *   organisation **hors Québec** exige une `DataTransferAuthorization` en vigueur (EFVP et entente
 *   écrite), sinon `TRANSFER_NOT_AUTHORIZED`. Sans PII, ou vers une organisation au Québec, aucun
 *   contrôle supplémentaire. Une organisation sans province connue est traitée comme hors Québec
 *   (valeur prudente).
 * - {@link PackageBuilder} (`ExportService.buildPackage`) : chaque élément est contrôlé
 *   (`core.document.export`), lu (PDF/A WORM d'une version signée, DOCX rendu, original déposé),
 *   placé à un chemin sûr ; le ZIP contient `manifest.json` et `SHA256SUMS`, il est déposé dans le
 *   stockage objet (chiffré si des PII s'y trouvent), audité (`export`, destination comprise) et
 *   annoncé (`core.export.generated`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import {
  BiovigilError,
  buildPackageInputSchema,
  coreExportGenerated,
  packageManifestSchema,
  type BuildPackageInput,
  type ObjectStore,
  type PackageManifest,
  type RequestContext,
  type TransferGuard,
  type UUID,
  type VersionStatus,
} from '@biovigil/contracts';
import type { PrismaClient } from '@prisma/client';
import { parseTiptapContent } from '../repository/content.js';
import { DOCUMENT_VERSION_ENTITY_TYPE } from '../repository/entity-types.js';
import {
  documentAttributes,
  renditionFormatOfMime,
  type DocumentRepository,
} from '../repository/repository.js';
import type { MergeSnapshot } from '../render/docx/merge-values.js';
import { renderDocx } from '../render/docx/render.js';

/** Type d'entité auditée d'un paquet. */
export const PACKAGE_ENTITY_TYPE = 'package';

/** Date civile HE (`AAAA-MM-JJ`) d'un instant. */
export function torontoDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** Vrai si l'organisation est située au Québec. */
export function isInQuebec(org: { countryCode: string; provinceCode: string | null }): boolean {
  return org.countryCode.toUpperCase() === 'CA' && (org.provinceCode ?? '').toUpperCase() === 'QC';
}

/** Garde de transfert sur la base (`data_transfer_authorizations`). */
export class PrismaTransferGuard implements TransferGuard {
  constructor(
    private readonly deps: {
      db: Pick<PrismaClient, 'organization' | 'dataTransferAuthorization'>;
      now?: () => Date;
    },
  ) {}

  async assertAllowed(
    _ctx: RequestContext,
    input: { organizationId: UUID; containsPii: boolean; purpose: string },
  ): Promise<{ authorizationId?: UUID }> {
    const org = await this.deps.db.organization.findUnique({
      where: { id: input.organizationId },
      select: { id: true, countryCode: true, provinceCode: true, deletedAt: true },
    });
    if (!org || org.deletedAt) {
      throw new BiovigilError('NOT_FOUND', 'errors.referentials.not_found', {
        kind: 'organization',
      });
    }
    if (!input.containsPii || isInQuebec(org)) return {};
    const today = new Date(`${torontoDate(this.deps.now?.() ?? new Date())}T00:00:00.000Z`);
    const auth = await this.deps.db.dataTransferAuthorization.findFirst({
      where: {
        organizationId: org.id,
        validFrom: { lte: today },
        OR: [{ validTo: null }, { validTo: { gte: today } }],
      },
      orderBy: { validFrom: 'desc' },
    });
    if (!auth) {
      throw new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'errors.transfer.not_authorized', {
        organizationId: org.id,
      });
    }
    return { authorizationId: auth.id as UUID };
  }
}

/** Chemin sûr dans un ZIP (aucun chemin absolu, aucune remontée, caractères limités). */
export function safeZipPath(raw: string): string {
  const parts = raw
    .replace(/\\/g, '/')
    .split('/')
    .map((p) =>
      p
        .normalize('NFC')
        .replace(/[^\p{L}\p{N}._ -]/gu, '_')
        .trim(),
    )
    .filter((p) => p && p !== '.' && p !== '..');
  if (parts.length === 0) throw new BiovigilError('VALIDATION', 'errors.package.invalid_path');
  return parts.join('/').slice(0, 500);
}

/** Contenu du fichier `SHA256SUMS` (format `sha256sum`). */
export function sha256Sums(items: readonly { path: string; sha256: string }[]): string {
  return `${items.map((i) => `${i.sha256}  ${i.path}`).join('\n')}\n`;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function readAll(stream: ReadableStream): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value as Uint8Array);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

const SIGNED_STATUSES = ['signed', 'submitted', 'superseded', 'obsolete'];

/** Dépendances du constructeur de paquets. */
export interface PackageBuilderDeps {
  repository: DocumentRepository;
  store: ObjectStore;
  transferGuard: TransferGuard;
  now?: () => Date;
  newId?: () => UUID;
}

/** Constructeur de paquets ZIP. */
export class PackageBuilder {
  constructor(private readonly deps: PackageBuilderDeps) {}

  async buildPackage(
    ctx: RequestContext,
    raw: BuildPackageInput,
  ): Promise<{ fileId: UUID; sha256: string; manifest: PackageManifest }> {
    const input = buildPackageInputSchema.parse(raw);
    const repo = this.deps.repository;
    const files: {
      path: string;
      bytes: Uint8Array;
      sha256: string;
      number: string;
      version: string;
      status: VersionStatus;
    }[] = [];
    let containsPii = false;
    const used = new Set<string>();
    for (const item of input.items) {
      const { version, document } = await repo.requireVersion(item.versionId);
      const signed = SIGNED_STATUSES.includes(version.status);
      await repo.deps.authz.assert(ctx, 'core.document.export', {
        entity: { module: 'm0', type: DOCUMENT_VERSION_ENTITY_TYPE, id: item.versionId },
        attributes: documentAttributes(document, { format: item.format, versionSigned: signed }),
      });
      if (document.confidentiality === 'restricted_pii') containsPii = true;
      let bytes: Uint8Array;
      let ext: string;
      if (item.format === 'pdfa') {
        const rendition = version.renditions.find((r) => r.format === 'pdfa');
        if (!rendition) {
          throw new BiovigilError('INVALID_STATE', 'core.documents.errors.renditionMissing', {
            versionId: item.versionId,
          });
        }
        bytes = await readAll((await this.deps.store.get(ctx, rendition.fileId as UUID)).stream);
        ext = 'pdf';
      } else if (item.format === 'docx') {
        if (version.contentFormat !== 'tiptap_json') {
          throw new BiovigilError('VALIDATION', 'core.documents.errors.binaryContent');
        }
        const out = await renderDocx({
          content: parseTiptapContent(version.frozenContent ?? version.contentRef),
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
        });
        bytes = out.bytes;
        ext = 'docx';
      } else if (item.format === 'original') {
        // Fichier déposé : `sourceFileId` de la version (téléversement), sinon référence de
        // contenu `{ fileId, filename }` (versions antérieures).
        const ref = version.contentRef as { fileId?: unknown; filename?: unknown } | null;
        const fileId =
          version.sourceFileId ?? (typeof ref?.fileId === 'string' ? ref.fileId : undefined);
        if (version.contentFormat !== 'binary' || !fileId) {
          throw new BiovigilError('VALIDATION', 'errors.package.no_original', {
            versionId: item.versionId,
          });
        }
        const file = await repo.prisma.fileObject.findUnique({
          where: { id: fileId },
          select: { mime: true, purgedAt: true },
        });
        if (!file || file.purgedAt) {
          throw new BiovigilError('NOT_FOUND', 'errors.package.original_missing', {
            versionId: item.versionId,
          });
        }
        bytes = await readAll((await this.deps.store.get(ctx, fileId as UUID)).stream);
        ext =
          typeof ref?.filename === 'string' && ref.filename.includes('.')
            ? (ref.filename.split('.').pop() ?? 'bin')
            : (renditionFormatOfMime(file.mime) ?? 'bin');
      } else {
        throw new BiovigilError('VALIDATION', 'errors.package.format_unsupported', {
          format: item.format,
        });
      }
      const path = safeZipPath(item.pathInZip ?? `${document.number}_v${version.version}.${ext}`);
      if (path === 'manifest.json' || path === 'SHA256SUMS' || used.has(path)) {
        throw new BiovigilError('VALIDATION', 'errors.package.duplicate_path', { path });
      }
      used.add(path);
      files.push({
        path,
        bytes,
        sha256: sha256(bytes),
        number: document.number,
        version: version.version,
        status: version.status as VersionStatus,
      });
    }
    const authorization = input.destination
      ? await this.deps.transferGuard.assertAllowed(ctx, {
          organizationId: input.destination.organizationId,
          containsPii,
          purpose: input.name,
        })
      : undefined;
    const packageId = this.deps.newId?.() ?? (globalThis.crypto.randomUUID() as UUID);
    const now = this.deps.now?.() ?? repo.now();
    const manifest = packageManifestSchema.parse({
      packageId,
      createdAt: now.toISOString(),
      createdBy: ctx.actor.id,
      items: files.map((f) => ({
        path: f.path,
        documentNumber: f.number,
        version: f.version,
        sha256: f.sha256,
        status: f.status,
      })),
    });
    const zip = new JSZip();
    const date = new Date(now.getTime());
    for (const f of files) zip.file(f.path, f.bytes, { date });
    zip.file('manifest.json', `${JSON.stringify(manifest, null, 2)}\n`, { date });
    zip.file('SHA256SUMS', sha256Sums(files), { date });
    const zipBytes = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      platform: 'UNIX',
    });
    return repo.inTx(ctx, async (tctx) => {
      const stored = await this.deps.store.put(tctx, {
        bytes: zipBytes,
        mime: 'application/zip',
        filename: `${safeZipPath(input.name).replace(/\//g, '_')}.zip`,
        ...(containsPii
          ? { encryptionScope: { module: 'm0' as const, type: PACKAGE_ENTITY_TYPE, id: packageId } }
          : {}),
      });
      await repo.deps.audit.record(tctx, {
        action: 'export',
        entity: { module: 'm0', type: PACKAGE_ENTITY_TYPE, id: packageId },
        after: { fileId: stored.fileId, sha256: stored.sha256, items: files.length },
        metadata: {
          containsPii,
          ...(input.destination
            ? { destinationOrganizationId: input.destination.organizationId }
            : {}),
          ...(authorization?.authorizationId
            ? { transferAuthorizationId: authorization.authorizationId }
            : {}),
        },
      });
      await repo.deps.events.publish(tctx, coreExportGenerated, {
        exportId: packageId,
        kind: 'zip',
        fileSha256: stored.sha256,
        ...(input.destination
          ? { destinationOrganizationId: input.destination.organizationId }
          : {}),
      });
      return { fileId: stored.fileId, sha256: stored.sha256, manifest };
    });
  }
}

/**
 * Mode « paquet à télécharger » (lot M6-15 ; §3.1 étapes 5-7, §3.4, §10) : assemblage des versions
 * signées en archives déterministes (`.zip` de téléchargement, `.tar.gz` AS2), manifeste SHA-256
 * et MD5, contrôles BioVigil avant envoi, signature `submitted` du manifeste (`@biovigil/esign`,
 * une seule par `Submission`, INT-04), paquet signé immuable (WORM), téléchargement audité
 * (`export`). C'est le **seul mode actif** tant que la barrière du mode direct tient (§11.1).
 *
 * Sous-ensemble du lot M6-07 (assembleur) et M6-11 (signature) : le rendu PDF/A des versions
 * (M0 `documents`) et les règles non-eCTD v5.3 complètes (M6-08) restent à brancher.
 *
 * @packageDocumentation
 */
import type { EsignProof, RequestContext, SignatureChallenge, UUID } from '@biovigil/contracts';
import {
  m6AssemblePackageBodySchema,
  m6ImportEctdSequenceBodySchema,
  m6DownloadPackageQuerySchema,
  m6SignPackageBodySchema,
  submissionPackageAssembled,
  submissionPackageSigned,
  submissionPackageValidated,
  submissionPackageValidationFailed,
  type M6ArchiveFormat,
} from '@biovigil/contracts/m6';
import {
  buildTarGz,
  buildZip,
  digests,
  extractZip,
  inspectPdf,
  sequenceOf,
  wormRetainUntil,
  planPackageTree,
  type TreeEntry,
  type TreeInput,
} from '@biovigil/gateway';
import { biovigilRuleset } from '../../packages/biovigil-rules.js';
import { editablePackage } from '../../packages/editable.js';
import { repFileName } from '../../packages/rep.service.js';
import { persistRuns, runRulesets, type PackageRuleset } from '../../packages/validator.js';
import { assertSignableValidation } from '../../packages/sign.js';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  readAll,
  sha256Hex,
  write,
  type M6Platform,
} from '../../common/platform.js';
import { buildManifest, manifestSha256 } from '../../packages/manifest.js';
import type { DossierRow, PackageFileRow, PackageRow, SubmissionRow } from '../../store/model.js';
import type { M6Store } from '../../store/store.js';

/**
 * Canaux sans dossier réglementaire (avis par courriel au ROEB, au BSC, à la RAMQ, au ministre ;
 * décision 2026-11-29-m4-routes-ajoutees §5) : le paquet est assemblé sans `Dossier`.
 */
export const M6_DOSSIERLESS_CHANNELS: ReadonlySet<string> = new Set([
  'email',
  'fax',
  'mail',
  'portal',
]);

/** Dossier de tête d'un paquet sans dossier (stable : dérivé de la soumission, sans PII). */
export function dossierlessFolder(submissionId: string): string {
  return `sub-${submissionId.replace(/-/g, '')}`;
}

/** Conservation WORM des archives signées (25 ans, REQ-M6-036). */
const retainUntil = (now: Date): string => wormRetainUntil(now);

/** Paquets (assemblage, signature, téléchargement). */
export class PackageService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    /** Jeux de règles avant envoi (BioVigil par défaut ; non-eCTD, PDF, eCTD : M6-08 à M6-10). */
    private readonly rulesets: readonly PackageRuleset[] = [biovigilRuleset],
  ) {}

  private async requirePackage(id: UUID): Promise<PackageRow> {
    const pkg = await this.store.getPackage(id);
    if (!pkg) m6Fail('PACKAGE_NOT_FOUND', { packageId: id });
    return pkg;
  }

  /**
   * `POST /packages/{id}/assemble` : arborescence (M6-07), archives déterministes, manifeste,
   * puis validation avant envoi par les jeux de règles applicables (BioVigil, non-eCTD v5.3,
   * PDF, eCTD). Un paquet déjà assemblé reçoit une nouvelle version (aucune réécriture).
   */
  async assemble(ctx: RequestContext, packageId: UUID, raw: unknown): Promise<PackageRow> {
    const body = parseM6Input(m6AssemblePackageBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.package.prepare');
    const pkg = await this.requirePackage(packageId);
    if (pkg.lockedAt) m6Fail('PACKAGE_LOCKED', { packageId });
    const submission = await this.store.getSubmission(pkg.submissionId);
    if (!submission) m6Fail('SUBMISSION_NOT_FOUND', { submissionId: pkg.submissionId });
    const dossier = pkg.dossierId ? await this.store.getDossier(pkg.dossierId) : undefined;
    // Paquet sans dossier pour les canaux qui n'en ont pas (courriel, télécopie, courrier,
    // portail ; décision 2026-11-29-m4-routes-ajoutees §5) : dossier de tête dérivé de la
    // soumission. Un canal eCTD ou CESG exige toujours un dossier.
    if (!dossier && (!M6_DOSSIERLESS_CHANNELS.has(submission.channel) || body.format === 'ectd')) {
      m6Fail('DOSSIER_NOT_FOUND', { packageId });
    }
    const top = dossier ? dossier.dossierCode : dossierlessFolder(submission.id);
    const inputs: TreeInput[] = [];
    let n = 0;
    for (const versionId of submission.payloadDocumentVersionIds) {
      const version = await this.p.documents.getVersion(ctx, versionId);
      const rendition =
        version?.renditions.find((r) => r.format === 'pdfa') ?? version?.renditions[0];
      if (!version || !rendition)
        m6Fail('DOCUMENT_VERSION_NOT_FOUND', { documentVersionId: versionId });
      const stored = await this.p.storage.get(ctx, rendition.fileId);
      const bytes = await readAll(stored.stream);
      if (sha256Hex(bytes) !== rendition.sha256) {
        m6Fail(
          'PACKAGE_HASH_MISMATCH',
          { documentVersionId: versionId },
          'm6.errors.hash_mismatch',
        );
      }
      n += 1;
      inputs.push({
        sourceId: `${versionId}:${rendition.fileId}`,
        name: `doc-${String(n).padStart(3, '0')}-v${version.version.replace('.', '-')}`,
        mime: stored.mime,
        bytes,
      });
    }
    for (const [kind, ref] of [
      ['rt', pkg.repRtFileRef],
      ['pi', pkg.repPiFileRef],
    ] as const) {
      if (!ref) continue;
      const stored = await this.p.storage.get(ctx, ref as UUID);
      inputs.push({
        sourceId: `rep:${ref}`,
        name: repFileName(kind, top),
        mime: 'application/xml',
        bytes: await readAll(stored.stream),
      });
    }
    let entries: TreeEntry[];
    try {
      entries = planPackageTree(top, body.format, body.sequence, inputs);
    } catch {
      m6Fail('PACKAGE_INVALID_STATE', { packageId, reason: 'sequence_required' });
    }
    return this.finish(
      ctx,
      pkg,
      submission,
      dossier,
      top,
      body.format,
      body.sequence,
      entries,
      'Assemblage et validation du paquet',
    );
  }

  /**
   * `POST /packages/{id}/ectd-sequence` (lot M6-10) : séquence eCTD produite par un outil
   * externe (ZIP), reprise telle quelle (chemins `<dossier>/<nnnn>/…`), chaque fichier en WORM,
   * puis archives et validation (`HC_ECTD`, règles à confirmer sous flag).
   */
  async importEctdSequence(
    ctx: RequestContext,
    packageId: UUID,
    raw: unknown,
  ): Promise<PackageRow> {
    const body = parseM6Input(m6ImportEctdSequenceBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.package.prepare');
    const pkg = await this.requirePackage(packageId);
    if (pkg.lockedAt) m6Fail('PACKAGE_LOCKED', { packageId });
    const submission = await this.store.getSubmission(pkg.submissionId);
    if (!submission) m6Fail('SUBMISSION_NOT_FOUND', { submissionId: pkg.submissionId });
    const dossier = pkg.dossierId ? await this.store.getDossier(pkg.dossierId) : undefined;
    if (!dossier || dossier.format !== 'ectd')
      m6Fail('DOSSIER_NOT_FOUND', { packageId, format: 'ectd' });
    const stored = await this.p.storage.get(ctx, body.file.fileId as UUID);
    const zip = await readAll(stored.stream);
    if (sha256Hex(zip) !== body.file.sha256) {
      m6Fail('PACKAGE_HASH_MISMATCH', { fileId: body.file.fileId }, 'm6.errors.hash_mismatch');
    }
    let files: { path: string; bytes: Uint8Array }[];
    try {
      files = extractZip(zip);
    } catch {
      m6Fail('PACKAGE_INVALID_STATE', { packageId, reason: 'not_a_valid_zip' });
    }
    const sequence = sequenceOf({
      topLevelFolder: dossier.dossierCode,
      files: files.map((f) => ({ path: f.path, size: f.bytes.length })),
    });
    const now = this.p.clock.now();
    const entries: TreeEntry[] = [];
    for (const f of files) {
      const name = f.path.split('/').at(-1) ?? f.path;
      const mime = name.endsWith('.pdf')
        ? 'application/pdf'
        : name.endsWith('.xml')
          ? 'application/xml'
          : 'application/octet-stream';
      const put = await this.p.storage.put(ctx, {
        bytes: f.bytes,
        mime,
        filename: name,
        worm: { retainUntil: retainUntil(now) },
      });
      entries.push({
        path: f.path,
        bytes: f.bytes,
        sourceId: `ectd:${put.fileId}`,
        fileName: name,
        mime,
        ...digests(f.bytes),
      });
    }
    // XML REP importés (RT, PI) à la racine de la séquence s'ils n'y sont pas déjà (REQ-M6-015).
    for (const [kind, ref] of [
      ['rt', pkg.repRtFileRef],
      ['pi', pkg.repPiFileRef],
    ] as const) {
      if (!ref || !sequence || entries.some((e) => e.fileName.startsWith(`${kind}-`))) continue;
      const rep = await readAll((await this.p.storage.get(ctx, ref as UUID)).stream);
      const name = repFileName(kind, dossier.dossierCode);
      entries.push({
        path: `${dossier.dossierCode}/${sequence}/${name}`,
        bytes: rep,
        sourceId: `rep:${ref}`,
        fileName: name,
        mime: 'application/xml',
        ...digests(rep),
      });
    }
    entries.sort((x, y) => (x.path < y.path ? -1 : 1));
    return this.finish(
      ctx,
      pkg,
      submission,
      dossier,
      dossier.dossierCode,
      'ectd',
      sequence,
      entries,
      'Import de la séquence eCTD',
    );
  }

  /** Archives, fichiers, validation et événements (assemblage ou import). */
  private async finish(
    ctx: RequestContext,
    pkg: PackageRow,
    submission: SubmissionRow,
    dossier: DossierRow | undefined,
    top: string,
    format: 'ectd' | 'non_ectd',
    sequence: string | undefined,
    entries: TreeEntry[],
    reason: string,
  ): Promise<PackageRow> {
    const zip = buildZip(entries);
    const targz = buildTarGz(entries);
    const now = this.p.clock.now();
    const worm = { retainUntil: retainUntil(now) };
    const zipStored = await this.p.storage.put(ctx, {
      bytes: zip,
      mime: 'application/zip',
      filename: `${top}.zip`,
      worm,
    });
    const tarStored = await this.p.storage.put(ctx, {
      bytes: targz,
      mime: 'application/gzip',
      filename: `${top}.tar.gz`,
      worm,
    });
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const target = await editablePackage(this.p, this.store, tctx, pkg, reason);
      const files: PackageFileRow[] = entries.map((e) => {
        const [source, fileRef] = e.sourceId.split(':');
        const pdf = e.mime === 'application/pdf' ? inspectPdf(e.bytes) : undefined;
        return {
          id: newId(this.p.clock),
          packageId: target.id,
          relativePath: e.path.slice(0, 200),
          fileName: e.fileName.slice(0, 64),
          bytes: e.bytes.length,
          sha256: e.sha256,
          md5: e.md5,
          mime: e.mime,
          ...(fileRef ? { fileRef } : {}),
          ...(pdf?.version ? { pdfVersion: pdf.version } : {}),
          ...(pdf
            ? {
                pageCount: pdf.pageCount,
                hasBookmarks: pdf.hasBookmarks,
                isSearchable: pdf.isSearchable,
              }
            : {}),
          ...(source && source !== 'rep' && source !== 'ectd'
            ? { sourceDocumentVersionId: source as UUID }
            : {}),
        };
      });
      const assembled: PackageRow = {
        ...target,
        format,
        ...(sequence ? { sequence } : {}),
        topLevelFolder: top,
        zipRef: zipStored.fileId,
        tarGzRef: tarStored.fileId,
        archiveSha256: tarStored.sha256,
        totalBytes: files.reduce((sum, f) => sum + f.bytes, 0),
        fileCount: files.length,
        status: 'assembled',
      };
      const results = await runRulesets(this.rulesets, {
        ctx,
        pkg: assembled,
        submission,
        ...(dossier ? { dossier } : {}),
        topLevelFolder: top,
        format,
        entries,
      });
      const runs = await persistRuns(this.p, this.store, tctx, target.id, results);
      const errors = runs.reduce((sum, r) => sum + r.run.errorCount, 0);
      const warnings = runs.reduce((sum, r) => sum + r.run.warningCount, 0);
      const next: PackageRow = { ...assembled, status: errors ? 'validation_failed' : 'validated' };
      await this.store.insertPackageFiles(tctx, files);
      await this.store.updatePackage(tctx, next);
      await this.store.updateSubmission(tctx, { ...submission, status: 'packaging' });
      await audit(this.p, tctx, {
        action: 'update',
        entity: m6Ref('submission_package', next.id),
        before: { status: target.status },
        after: {
          status: next.status,
          fileCount: next.fileCount,
          archiveSha256: next.archiveSha256 ?? null,
          zipSha256: zipStored.sha256,
          rulesets: runs.map((r) => `${r.run.rulesetCode}@${r.run.rulesetVersion}:${r.run.result}`),
        },
        reason,
        metadata: { findings: runs.flatMap((r) => r.findings.map((f) => f.ruleCode)) },
      });
      const payload = {
        packageId: next.id,
        submissionId: next.submissionId,
        packageVersion: next.packageVersion,
        errorCount: errors,
        warningCount: warnings,
        ...(next.archiveSha256 ? { archiveSha256: next.archiveSha256 } : {}),
      };
      await publish(this.p, tctx, submissionPackageAssembled, payload);
      await publish(
        this.p,
        tctx,
        errors ? submissionPackageValidationFailed : submissionPackageValidated,
        payload,
      );
      return next;
    });
  }

  /** Instantané signé : manifeste canonique (calculé côté serveur). */
  private async snapshot(pkg: PackageRow) {
    const files = await this.store.listPackageFiles(pkg.id);
    return { files, manifest: buildManifest(pkg, files), sha: manifestSha256(pkg, files) };
  }

  /** Défi de signature `submitted` du manifeste (étape 1, `@biovigil/esign`). */
  async signChallenge(ctx: RequestContext, packageId: UUID): Promise<SignatureChallenge> {
    await this.p.authz.assert(ctx, 'm6.package.sign');
    const pkg = await this.requirePackage(packageId);
    await this.assertSignable(ctx, pkg);
    const { manifest } = await this.snapshot(pkg);
    return this.p.esign.createChallenge(ctx, {
      target: {
        kind: 'entity_snapshot',
        entity: m6Ref('submission_package', pkg.id),
        snapshot: manifest as never,
      },
      meaning: 'submitted',
    });
  }

  private async assertSignable(ctx: RequestContext, pkg: PackageRow): Promise<void> {
    const submission = await this.store.getSubmission(pkg.submissionId);
    const request = await this.store.getRequestForSubmission(pkg.submissionId);
    // INT-04 : une seule signature `submitted` par Submission (E2B : celle de M1).
    if (request?.submittedSignatureId)
      m6Fail('SUBMISSION_ALREADY_SIGNED', { submissionId: pkg.submissionId });
    for (const other of await this.store.listPackages(pkg.submissionId)) {
      if (other.signatureId && other.status === 'signed') {
        m6Fail('SUBMISSION_ALREADY_SIGNED', { submissionId: pkg.submissionId });
      }
    }
    if (pkg.lockedAt) m6Fail('PACKAGE_LOCKED', { packageId: pkg.id });
    // M6-11 : `validated`, aucune erreur, avertissements acceptés (dernières exécutions).
    await assertSignableValidation(this.store, pkg);
    // §4 : un envoi au BSC exige qp_rsd.
    if (submission?.authority === 'HC_OCS' && !ctx.actor.roles.includes('qp_rsd')) {
      m6Fail('SIGNER_NOT_AUTHORIZED', { authority: 'HC_OCS' });
    }
  }

  /** `POST /packages/{id}/sign` : signature `submitted`, paquet immuable. */
  async sign(ctx: RequestContext, packageId: UUID, raw: unknown): Promise<PackageRow> {
    const body = parseM6Input(m6SignPackageBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.package.sign');
    const pkg = await this.requirePackage(packageId);
    await this.assertSignable(ctx, pkg);
    const { sha } = await this.snapshot(pkg);
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const signature = await this.p.esign.sign(tctx, body.esign as EsignProof);
      const signed: PackageRow = {
        ...pkg,
        status: 'signed',
        signatureId: signature.id,
        lockedAt: this.p.clock.now(),
        manifestSha256: sha,
      };
      await this.store.updatePackage(tctx, signed);
      const submission = await this.store.getSubmission(pkg.submissionId);
      if (submission) await this.store.updateSubmission(tctx, { ...submission, status: 'ready' });
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m6Ref('submission_package', pkg.id),
        before: { status: pkg.status },
        after: { status: 'signed', manifestSha256: sha, signatureId: signature.id },
      });
      await publish(this.p, tctx, submissionPackageSigned, {
        packageId: pkg.id,
        submissionId: pkg.submissionId,
        packageVersion: pkg.packageVersion,
        ...(pkg.archiveSha256 ? { archiveSha256: pkg.archiveSha256 } : {}),
      });
      return signed;
    });
  }

  /** `GET /packages/{id}/download?format=zip|targz` : flux binaire, export audité. */
  async download(
    ctx: RequestContext,
    packageId: UUID,
    rawQuery: unknown,
  ): Promise<{
    bytes: Buffer;
    mime: string;
    fileName: string;
    sha256: string;
    format: M6ArchiveFormat;
  }> {
    const { format } = parseM6Input(m6DownloadPackageQuerySchema, rawQuery);
    await this.p.authz.assert(ctx, 'm6.package.download');
    const pkg = await this.requirePackage(packageId);
    const ref = format === 'zip' ? pkg.zipRef : pkg.tarGzRef;
    if (!ref) m6Fail('PACKAGE_INVALID_STATE', { packageId, status: pkg.status });
    const stored = await this.p.storage.get(ctx, ref as UUID);
    const bytes = await readAll(stored.stream);
    const sha256 = sha256Hex(bytes);
    if (format === 'targz' && pkg.archiveSha256 && sha256 !== pkg.archiveSha256) {
      m6Fail('PACKAGE_HASH_MISMATCH', { packageId }, 'm6.errors.hash_mismatch');
    }
    await this.p.transactions.run(ctx, (tctx) =>
      audit(this.p, tctx, {
        action: 'export',
        entity: m6Ref('submission_package', pkg.id),
        after: { format, sha256 },
      }),
    );
    const top = pkg.topLevelFolder ?? pkg.id;
    return {
      bytes,
      mime: format === 'zip' ? 'application/zip' : 'application/gzip',
      fileName: `${top}-v${pkg.packageVersion}.${format === 'zip' ? 'zip' : 'tar.gz'}`,
      sha256,
      format,
    };
  }
}

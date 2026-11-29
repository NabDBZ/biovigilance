/**
 * Canal E2B vers Canada Vigilance (lot M6-16 ; INT-02, INT-03, INT-04).
 *
 * 1. M1 demande la soumission par `POST /api/v1/m6/submissions` (compte de service M1, autorité
 *    `HC_CV`, `icsrMessageId` + `submittedSignatureId`, version de document = message E2B).
 * 2. {@link CvpChannelService.seal} : paquet E2B d'un seul fichier (le message de M1, tel quel),
 *    **scellé par son hachage** — la signature `submitted` du `pv_head` dans M1 vaut pour la
 *    `Submission` (INT-04) : M6 ne la redemande pas.
 * 3. {@link CvpChannelService.send} : mise en file `CVP_AS2` ; mode direct impossible tant que
 *    la démarche TPMO (P-03) et la qualification M7 ne sont pas levées ; en bac à sable, envoi
 *    au simulateur local.
 * 4. ACK E2B analysé par `@biovigil/e2b` (`AckService`) : `submission.e2b.ack_received` (M1),
 *    et pour `AA` `submission.receipt.confirmed` avec `hcOfficialReceiptAt` ; M1 appelle ensuite
 *    `deadlines.markMet` (INT-03).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { submissionPackageSigned } from '@biovigil/contracts/m6';
import { M6_E2B_CONTENT_TYPE, e2bEnvelopeOf } from '@biovigil/gateway';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  publish,
  readAll,
  sha256Hex,
  write,
  type M6Platform,
} from '../common/platform.js';
import { manifestSha256 } from '../packages/manifest.js';
import type { PackageFileRow, PackageRow, TransmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';
import type { TransmissionService } from '../transmissions/transmission.service.js';

/** Canal E2B vers Canada Vigilance. */
export class CvpChannelService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly transmissions: TransmissionService,
  ) {}

  /** Scelle le paquet E2B (un fichier, hachage seul, INT-04). Idempotent. */
  async seal(ctx: RequestContext, submissionId: UUID): Promise<PackageRow> {
    await this.p.authz.assert(ctx, 'm6.package.prepare');
    const submission = await this.store.getSubmission(submissionId);
    const request = submission ? await this.store.getRequestForSubmission(submissionId) : undefined;
    if (!submission || !request) m6Fail('SUBMISSION_NOT_FOUND', { submissionId });
    if (
      submission.authority !== 'HC_CV' ||
      !request.icsrMessageId ||
      !request.submittedSignatureId
    ) {
      m6Fail('SUBMITTED_SIGNATURE_NOT_ALLOWED', { submissionId });
    }
    const pkg = (await this.store.listPackages(submissionId)).at(-1);
    if (!pkg) m6Fail('PACKAGE_NOT_FOUND', { submissionId });
    if (pkg.status === 'signed') return pkg;
    if (pkg.status !== 'draft')
      m6Fail('PACKAGE_INVALID_STATE', { packageId: pkg.id, status: pkg.status });
    const versionId = submission.payloadDocumentVersionIds[0] as UUID;
    const version = await this.p.documents.getVersion(ctx, versionId);
    const rendition = version?.renditions[0];
    if (!version || !rendition)
      m6Fail('DOCUMENT_VERSION_NOT_FOUND', { documentVersionId: versionId });
    const stored = await this.p.storage.get(ctx, rendition.fileId);
    const xml = await readAll(stored.stream);
    const envelope = e2bEnvelopeOf(xml.toString('utf8'));
    if (!envelope) m6Fail('PACKAGE_INVALID_STATE', { packageId: pkg.id, cause: 'not_e2b' });
    const folder = `icsr-${request.icsrMessageId}`;
    const fileName = `${envelope.batchNumber.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 59)}.xml`;
    const file: PackageFileRow = {
      id: newId(this.p.clock),
      packageId: pkg.id,
      relativePath: `${folder}/${fileName}`,
      fileName,
      bytes: xml.length,
      sha256: sha256Hex(xml),
      md5: createHash('md5').update(xml).digest('hex'),
      mime: M6_E2B_CONTENT_TYPE,
      fileRef: rendition.fileId,
      sourceDocumentVersionId: versionId,
    };
    const now = this.p.clock.now();
    const base: PackageRow = {
      ...pkg,
      topLevelFolder: folder,
      archiveSha256: file.sha256,
      totalBytes: file.bytes,
      fileCount: 1,
      signatureId: request.submittedSignatureId,
    };
    const signed: PackageRow = {
      ...base,
      status: 'signed',
      lockedAt: now,
      manifestSha256: manifestSha256(base, [file]),
    };
    return write(this.p, ctx, null, undefined, async (tctx) => {
      await this.store.updatePackage(tctx, { ...base, status: 'assembled' });
      await this.store.insertPackageFiles(tctx, [file]);
      await this.store.updatePackage(tctx, signed);
      await this.store.updateSubmission(tctx, { ...submission, status: 'ready' });
      await audit(this.p, tctx, {
        action: 'sign',
        entity: m6Ref('submission_package', pkg.id),
        before: { status: pkg.status },
        after: {
          status: 'signed',
          sealedBy: 'hash',
          manifestSha256: signed.manifestSha256 ?? null,
          signatureId: request.submittedSignatureId ?? null,
        },
        metadata: { int04: 'signature submitted M1 (pv_head)' },
      });
      await publish(this.p, tctx, submissionPackageSigned, {
        packageId: pkg.id,
        submissionId,
        packageVersion: pkg.packageVersion,
        archiveSha256: file.sha256,
      });
      return signed;
    });
  }

  /** Scelle (si besoin) et met en file vers Canada Vigilance. */
  async send(
    ctx: RequestContext,
    submissionId: UUID,
    opts: { sandbox?: boolean } = {},
  ): Promise<TransmissionRow> {
    const pkg = await this.seal(ctx, submissionId);
    const out = await this.transmissions.queue(
      ctx,
      pkg.id,
      { channel: 'CVP_AS2', environment: opts.sandbox ? 'test' : 'production' },
      opts,
    );
    return out.transmission;
  }
}

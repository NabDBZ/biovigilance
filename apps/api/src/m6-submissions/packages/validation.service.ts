/**
 * Validation avant envoi (lots M6-08 à M6-10 ; §3.1 étape 6, §7) : relance des jeux de règles
 * sur un paquet assemblé (`POST /packages/{id}/validate`), acceptation motivée d'un
 * avertissement (`POST /packages/{id}/findings/{fid}/accept`), détail du paquet et historique.
 * Une erreur bloque ; un avertissement exige la justification d'un signataire autorisé.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  m6ReasonBodySchema,
  submissionPackageValidated,
  submissionPackageValidationFailed,
} from '@biovigil/contracts/m6';
import { digests, type TreeEntry } from '@biovigil/gateway';
import {
  audit,
  m6Fail,
  m6Ref,
  parseM6Input,
  publish,
  readAll,
  write,
  type M6Platform,
} from '../common/platform.js';
import type { PackageRow, ValidationFindingRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';
import { packageSummary } from '../submissions/views.js';
import { dossierlessFolder } from '../transmissions/manual/package.service.js';
import { persistRuns, runRulesets, type PackageRuleset } from './validator.js';
import { findingView, latestRuns, packageView, runView } from './views.js';

/** État des constats en attente (dernière exécution de chaque jeu). */
export interface PendingFindings {
  errors: ValidationFindingRow[];
  unacceptedWarnings: ValidationFindingRow[];
  runs: number;
}

/** Validation des paquets. */
export class ValidationService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly rulesets: readonly PackageRuleset[],
  ) {}

  private async requirePackage(id: UUID): Promise<PackageRow> {
    const pkg = await this.store.getPackage(id);
    if (!pkg) m6Fail('PACKAGE_NOT_FOUND', { packageId: id });
    return pkg;
  }

  /** Constats bloquants des dernières exécutions (signature, M6-11). */
  async pending(packageId: UUID): Promise<PendingFindings> {
    const runs = latestRuns(await this.store.listValidationRuns(packageId));
    const all = runs.flatMap((r) => r.findings);
    return {
      errors: all.filter((f) => f.severity === 'error'),
      unacceptedWarnings: all.filter((f) => f.severity === 'warning' && !f.acceptedById),
      runs: runs.length,
    };
  }

  /** `GET /packages/{id}`. */
  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm6.submission.read');
    const pkg = await this.requirePackage(id);
    return packageView(
      pkg,
      await this.store.listPackageFiles(id),
      await this.store.listValidationRuns(id),
    );
  }

  /** `GET /packages/{id}/validation-runs`. */
  async runs(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm6.submission.read');
    await this.requirePackage(id);
    return (await this.store.listValidationRuns(id)).map(({ run, findings }) =>
      runView(run, findings),
    );
  }

  /** Relit les fichiers assemblés (WORM) pour rejouer les règles. */
  private async entries(ctx: RequestContext, pkg: PackageRow): Promise<TreeEntry[]> {
    const out: TreeEntry[] = [];
    for (const f of await this.store.listPackageFiles(pkg.id)) {
      if (!f.fileRef)
        m6Fail('PACKAGE_INVALID_STATE', { packageId: pkg.id, reason: 'file_ref_missing' });
      const stored = await this.p.storage.get(ctx, f.fileRef as UUID);
      const bytes = await readAll(stored.stream);
      const d = digests(bytes);
      if (d.sha256 !== f.sha256) {
        m6Fail('PACKAGE_HASH_MISMATCH', { packageId: pkg.id }, 'm6.errors.hash_mismatch');
      }
      out.push({
        path: f.relativePath,
        bytes,
        sourceId: f.id,
        fileName: f.fileName,
        mime: f.mime,
        ...d,
      });
    }
    return out;
  }

  /** `POST /packages/{id}/validate` : nouvelle exécution des jeux applicables. */
  async validate(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm6.package.prepare');
    const pkg = await this.requirePackage(id);
    if (pkg.lockedAt) m6Fail('PACKAGE_LOCKED', { packageId: id });
    if (!['assembled', 'validated', 'validation_failed'].includes(pkg.status) || !pkg.format) {
      m6Fail('PACKAGE_INVALID_STATE', { packageId: id, status: pkg.status });
    }
    const submission = await this.store.getSubmission(pkg.submissionId);
    if (!submission) m6Fail('SUBMISSION_NOT_FOUND', { submissionId: pkg.submissionId });
    const dossier = pkg.dossierId ? await this.store.getDossier(pkg.dossierId) : undefined;
    const entries = await this.entries(ctx, pkg);
    const results = await runRulesets(this.rulesets, {
      ctx,
      pkg,
      submission,
      ...(dossier ? { dossier } : {}),
      topLevelFolder:
        pkg.topLevelFolder ?? dossier?.dossierCode ?? dossierlessFolder(submission.id),
      format: pkg.format,
      entries,
    });
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const runs = await persistRuns(this.p, this.store, tctx, pkg.id, results);
      const errors = runs.reduce((s, r) => s + r.run.errorCount, 0);
      const warnings = runs.reduce((s, r) => s + r.run.warningCount, 0);
      const next: PackageRow = { ...pkg, status: errors ? 'validation_failed' : 'validated' };
      await this.store.updatePackage(tctx, next);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m6Ref('submission_package', pkg.id),
        before: { status: pkg.status },
        after: {
          status: next.status,
          rulesets: runs.map((r) => `${r.run.rulesetCode}@${r.run.rulesetVersion}:${r.run.result}`),
        },
        reason: 'Validation avant envoi',
        metadata: { findings: runs.flatMap((r) => r.findings.map((f) => f.ruleCode)) },
      });
      await publish(
        this.p,
        tctx,
        errors ? submissionPackageValidationFailed : submissionPackageValidated,
        {
          packageId: pkg.id,
          submissionId: pkg.submissionId,
          packageVersion: pkg.packageVersion,
          errorCount: errors,
          warningCount: warnings,
          ...(pkg.archiveSha256 ? { archiveSha256: pkg.archiveSha256 } : {}),
        },
      );
      return {
        package: packageSummary(next),
        runs: runs.map(({ run, findings }) => runView(run, findings)),
      };
    });
  }

  /** `POST /packages/{id}/findings/{fid}/accept` : avertissement seulement, raison obligatoire. */
  async accept(ctx: RequestContext, packageId: UUID, findingId: UUID, raw: unknown) {
    const { reason } = parseM6Input(m6ReasonBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.finding.accept');
    const pkg = await this.requirePackage(packageId);
    if (pkg.lockedAt) m6Fail('PACKAGE_LOCKED', { packageId });
    const submission = await this.store.getSubmission(pkg.submissionId);
    if (submission?.authority === 'HC_OCS' && !ctx.actor.roles.includes('qp_rsd')) {
      m6Fail('SIGNER_NOT_AUTHORIZED', { authority: 'HC_OCS' });
    }
    const latest = latestRuns(await this.store.listValidationRuns(packageId)).flatMap(
      (r) => r.findings,
    );
    const finding = latest.find((f) => f.id === findingId);
    if (!finding) m6Fail('FINDING_NOT_FOUND', { findingId });
    if (finding.severity !== 'warning') m6Fail('FINDING_NOT_ACCEPTABLE', { findingId });
    const accepted = { acceptedById: ctx.actor.id as UUID, acceptedReason: reason };
    await write(this.p, ctx, null, undefined, async (tctx) => {
      await this.store.acceptFinding(tctx, findingId, accepted);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m6Ref('validation_finding', findingId),
        before: { accepted: false },
        after: { accepted: true, ruleCode: finding.ruleCode, packageId },
        reason,
      });
    });
    return findingView({ ...finding, ...accepted });
  }
}

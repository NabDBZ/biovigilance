/**
 * Import et contrôle du XML REP (lot M6-06 ; §3.1 étape 4, REQ-M6-015, REQ-M6-017). Le fichier
 * déjà téléversé dans M0 est relu (SHA-256 contrôlé), analysé par `@biovigil/gateway`
 * (`analyzeRepXml` : I06, I08, I09, I11) et rattaché au paquet ; les constats sont consignés
 * dans une exécution de validation (`HC_NONECTD`, part REP). Un paquet déjà assemblé reçoit une
 * nouvelle version.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { m6ImportRepXmlBodySchema } from '@biovigil/contracts/m6';
import { M6_REP_TEMPLATE_VERSIONS, analyzeRepXml, countBySeverity } from '@biovigil/gateway';
import type { M6ModuleOptions } from '../common/options.js';
import {
  audit,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  readAll,
  sha256Hex,
  write,
  type M6Platform,
} from '../common/platform.js';
import type { PackageRow, ValidationFindingRow, ValidationRunRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';
import { editablePackage } from './editable.js';
import { findingView } from './views.js';

/** `software_version` acceptées par défaut (versions des modèles au 2026-11-28, REQ-M6-015). */
export const M6_DEFAULT_ACCEPTED_REP_VERSIONS: readonly string[] = [
  M6_REP_TEMPLATE_VERSIONS.rt,
  M6_REP_TEMPLATE_VERSIONS.pi,
];

/** Version du jeu de règles non-eCTD appliqué (REQ-M6-017). */
export const M6_NONECTD_RULESET_VERSION = '5.3';

/** Nom du fichier REP dans le paquet (`rt-<dossier>.xml` faute de nom fourni). */
export function repFileName(kind: 'rt' | 'pi', dossierCode = 'dossier'): string {
  return `${kind}-${dossierCode}.xml`;
}

/** Import du XML REP. */
export class RepXmlService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly options: M6ModuleOptions = {},
  ) {}

  /** `software_version` acceptées (paramètre ; défaut : versions publiées). */
  acceptedVersions(): readonly string[] {
    return this.options.rep?.acceptedVersions ?? M6_DEFAULT_ACCEPTED_REP_VERSIONS;
  }

  /** Lit un fichier stocké et vérifie son condensé. */
  async readFile(ctx: RequestContext, fileId: UUID, sha256?: string, fileName?: string) {
    const stored = await this.p.storage.get(ctx, fileId);
    const bytes = await readAll(stored.stream);
    if (sha256 && sha256Hex(bytes) !== sha256) {
      m6Fail('PACKAGE_HASH_MISMATCH', { fileId }, 'm6.errors.hash_mismatch');
    }
    return { bytes, fileName: fileName ?? 'rep.xml', mime: stored.mime };
  }

  /** Analyse un XML REP pour un paquet (sans écrire). */
  async analyze(
    ctx: RequestContext,
    pkg: PackageRow,
    kind: 'rt' | 'pi',
    fileId: UUID,
    name?: string,
  ) {
    const dossier = pkg.dossierId ? await this.store.getDossier(pkg.dossierId) : undefined;
    const file = await this.readFile(
      ctx,
      fileId,
      undefined,
      name ?? repFileName(kind, dossier?.dossierCode),
    );
    const profile = await this.store.getCompanyProfile();
    return analyzeRepXml(file.bytes.toString('utf8'), {
      kind,
      fileName: file.fileName,
      ...(dossier ? { expectedDossierCode: dossier.dossierCode } : {}),
      acceptedVersions: this.acceptedVersions(),
      ...(profile?.hcCompanyId ? { profileCompanyId: profile.hcCompanyId } : {}),
      ...(this.options.rep?.fieldMap ? { fieldMap: this.options.rep.fieldMap } : {}),
    });
  }

  /** `POST /packages/{id}/rep-xml`. */
  async import(ctx: RequestContext, packageId: UUID, raw: unknown) {
    const body = parseM6Input(m6ImportRepXmlBodySchema, raw);
    await this.p.authz.assert(ctx, 'm6.package.prepare');
    const pkg = await this.store.getPackage(packageId);
    if (!pkg) m6Fail('PACKAGE_NOT_FOUND', { packageId });
    await this.readFile(ctx, body.file.fileId as UUID, body.file.sha256);
    const analysis = await this.analyze(
      ctx,
      pkg,
      body.kind,
      body.file.fileId as UUID,
      body.fileName,
    );
    if (!analysis.wellFormed) m6Fail('REP_XML_INVALID', { packageId, kind: body.kind });
    const now = this.p.clock.now();
    return write(this.p, ctx, null, undefined, async (tctx) => {
      const target = await editablePackage(this.p, this.store, tctx, pkg, 'Import du XML REP');
      const next: PackageRow = {
        ...target,
        ...(body.kind === 'rt'
          ? {
              repRtFileRef: body.file.fileId,
              ...(analysis.templateVersion ? { repTemplateVersion: analysis.templateVersion } : {}),
              ...(analysis.regulatoryActivityType
                ? { regulatoryActivityType: analysis.regulatoryActivityType }
                : {}),
              ...(analysis.transactionDescription
                ? { transactionDescription: analysis.transactionDescription }
                : {}),
            }
          : { repPiFileRef: body.file.fileId }),
      };
      await this.store.updatePackage(tctx, next);
      const counts = countBySeverity(analysis.findings);
      const run: ValidationRunRow = {
        id: newId(this.p.clock),
        packageId: next.id,
        rulesetCode: 'HC_NONECTD',
        rulesetVersion: M6_NONECTD_RULESET_VERSION,
        startedAt: now,
        finishedAt: now,
        errorCount: counts.errors,
        warningCount: counts.warnings,
        result: counts.errors ? 'fail' : 'pass',
      };
      const findings: ValidationFindingRow[] = analysis.findings.map((f) => ({
        id: newId(this.p.clock),
        runId: run.id,
        ruleCode: f.ruleCode,
        severity: f.severity,
        ...(f.filePath ? { filePath: f.filePath } : {}),
        messageKey: f.messageKey,
        ...(f.messageParams ? { messageParams: f.messageParams } : {}),
      }));
      await this.store.insertValidationRun(tctx, run, findings);
      await audit(this.p, tctx, {
        action: 'update',
        entity: m6Ref('submission_package', next.id),
        after: {
          repKind: body.kind,
          repFileSha256: body.file.sha256,
          templateVersion: analysis.templateVersion ?? null,
          errors: counts.errors,
          warnings: counts.warnings,
        },
        reason: 'Import du XML REP',
        metadata: { findings: analysis.findings.map((f) => f.ruleCode) },
      });
      return {
        packageId: next.id,
        kind: body.kind,
        ...(analysis.templateVersion ? { templateVersion: analysis.templateVersion } : {}),
        templateVersionAccepted: analysis.templateVersionAccepted,
        ...(analysis.dossierCode ? { dossierCode: analysis.dossierCode } : {}),
        ...(analysis.companyId ? { companyId: analysis.companyId } : {}),
        ...(analysis.productName ? { productName: analysis.productName } : {}),
        ...(analysis.regulatoryActivityType
          ? { regulatoryActivityType: analysis.regulatoryActivityType }
          : {}),
        ...(analysis.transactionDescription
          ? { transactionDescription: analysis.transactionDescription }
          : {}),
        findings: findings.map(findingView),
      };
    });
  }
}

/**
 * Demande de soumission `POST /api/v1/m6/submissions` (INT-02) : appel synchrone d'un module
 * amont par son **compte de service** (M0-15), idempotent sur `sourceModule` + `sourceRef`.
 * Crée la `Submission` (entité commune), la demande (`m6_submission_request`) et le paquet v1
 * (`draft`). Le mode de remise est `package` (paquet à télécharger) tant que la barrière du
 * mode direct n'est pas levée (§11.1, `EnrollmentService.evaluateGate`) ; aucune transmission
 * n'est lancée par cet appel.
 *
 * Règles :
 * - compte de service : son module (rôle `svc_<module>_…`) doit être le `sourceModule` ;
 *   utilisateur : seulement `sourceModule = m6` (`regulatory_affairs`), sinon
 *   `SOURCE_MODULE_MISMATCH` ;
 * - versions de documents figées (`approved`, `signed`, `submitted`) ;
 * - échéance amont : appartient au module source, non close (INT-03) ;
 * - E2B (M1 → `HC_CV`) : la signature `submitted` du `pv_head` dans M1 vaut pour la
 *   `Submission` (INT-04) ; M6 ne la redemande pas.
 *
 * @packageDocumentation
 */
import type { M6DeadlineHooks } from '../deadlines/deadlines.service.js';
import type {
  Actor,
  ModuleCode,
  RequestContext,
  SubmissionAuthority,
  SubmissionChannel,
  UUID,
} from '@biovigil/contracts';
import {
  M6_CHANNELS_BY_AUTHORITY,
  m6CreateSubmissionBodySchema,
  submissionRequestReceived,
  type M6CreateSubmissionBody,
  type M6CreateSubmissionResponse,
  type M6ErrorReason,
} from '@biovigil/contracts/m6';
import {
  audit,
  canonicalJson,
  m6Fail,
  m6Ref,
  newId,
  parseM6Input,
  publish,
  sha256Hex,
  write,
  type M6Platform,
} from '../common/platform.js';
import type { EnrollmentService } from '../enrollments/enrollment.service.js';
import type { PackageRow, SubmissionRequestRow, SubmissionRow } from '../store/model.js';
import type { M6Store } from '../store/store.js';
import { packageSummary, submissionView } from './views.js';

/** Statuts de version de document acceptés dans une soumission (contenu figé). */
const FROZEN_VERSION_STATUSES = new Set(['approved', 'signed', 'submitted']);
/** Statuts clos d'une échéance amont. */
const CLOSED_DEADLINE_STATUSES = new Set(['met', 'waived', 'superseded']);
/** Autorités du CESG (dossier REP requis, REQ-M6-016). */
const CESG_AUTHORITIES: readonly SubmissionAuthority[] = ['HC_MHPD', 'HC_PDD'];

/** Module d'un compte de service, d'après son rôle propre `svc_<module>_…` (M0-15). */
export function serviceAccountModule(actor: Actor): ModuleCode | undefined {
  for (const role of actor.roles) {
    const m = /^svc_(m[0-7])(?:_|$)/.exec(role);
    if (m) return m[1] as ModuleCode;
  }
  return undefined;
}

/** Motif typé d'une erreur de validation du corps, d'après le chemin. */
function reasonForPath(path: string): M6ErrorReason | undefined {
  if (path === 'channelHint') return 'CHANNEL_NOT_ALLOWED';
  if (path === 'submittedSignatureId' || path === 'icsrMessageId') {
    return 'SUBMITTED_SIGNATURE_NOT_ALLOWED';
  }
  return undefined;
}

/** Service des demandes de soumission. */
export class SubmissionService {
  constructor(
    private readonly p: M6Platform,
    private readonly store: M6Store,
    private readonly enrollments: EnrollmentService,
  ) {}

  private deadlineHooks?: M6DeadlineHooks;

  /** Crochets d'échéance (M6-22). */
  setDeadlineHooks(h: M6DeadlineHooks): void {
    this.deadlineHooks = h;
  }

  /** Canal effectif : indice du module amont, sinon canal par défaut de l'autorité. */
  private async chooseChannel(
    authority: SubmissionAuthority,
    hint: SubmissionChannel | undefined,
  ): Promise<SubmissionChannel> {
    if (hint) return hint;
    if (authority === 'HC_CV') {
      // REQ-M6-024 : sans inscription E2B au TPMO, CIOMS I par télécopieur (jamais de courriel).
      const prod = await this.store.getEnrollment('tpmo_e2b_prod', undefined);
      const prodEnv = await this.store.getEnrollment('tpmo_e2b_prod', 'production');
      const enrolled = [prod, prodEnv].some((e) => e?.status === 'production');
      return enrolled ? 'CVP_AS2' : 'fax';
    }
    if (CESG_AUTHORITIES.includes(authority)) return 'CESG_USP';
    return M6_CHANNELS_BY_AUTHORITY[authority][0] as SubmissionChannel;
  }

  private assertCaller(ctx: RequestContext, body: M6CreateSubmissionBody): void {
    if (ctx.actor.kind === 'service') {
      const module = serviceAccountModule(ctx.actor);
      if (module !== body.sourceModule) {
        m6Fail('SOURCE_MODULE_MISMATCH', { sourceModule: body.sourceModule });
      }
      return;
    }
    // Réservé aux comptes de service des modules amont ; un utilisateur (regulatory_affairs) ne
    // peut demander qu'une soumission propre à M6 (modèle CO, demande de numéro de dossier).
    if (body.sourceModule !== 'm6') {
      m6Fail('SOURCE_MODULE_MISMATCH', { sourceModule: body.sourceModule });
    }
  }

  private async checkReferences(ctx: RequestContext, body: M6CreateSubmissionBody) {
    for (const id of body.documentVersionIds) {
      const v = await this.p.documents.getVersion(ctx, id as UUID);
      if (!v) m6Fail('DOCUMENT_VERSION_NOT_FOUND', { documentVersionId: id });
      // E2B (M1 → HC_CV) : le XML est un fichier déposé, figé par la signature `submitted` de
      // M1 sur l'instantané du message (empreinte du XML, INT-04) et scellé par hachage au
      // paquet ; la signature est vérifiée ci-dessous.
      const e2b = Boolean(body.icsrMessageId && body.submittedSignatureId);
      if (!e2b && !FROZEN_VERSION_STATUSES.has(v.status)) {
        m6Fail('DOCUMENT_VERSION_NOT_SIGNED', { documentVersionId: id, status: v.status });
      }
    }
    if (body.deadlineId) {
      const d = await this.p.deadlines?.get(ctx, body.deadlineId as UUID);
      if (!d) m6Fail('DEADLINE_NOT_FOUND', { deadlineId: body.deadlineId });
      const owner = d.rule.split('_')[0]?.toLowerCase();
      if (d.entity.module !== body.sourceModule && owner !== body.sourceModule) {
        m6Fail('DEADLINE_NOT_OWNED', { deadlineId: body.deadlineId });
      }
      if (CLOSED_DEADLINE_STATUSES.has(d.status)) {
        m6Fail('DEADLINE_CLOSED', { deadlineId: body.deadlineId, status: d.status });
      }
    }
    if (body.dossierId && !(await this.store.getDossier(body.dossierId as UUID))) {
      m6Fail('DOSSIER_NOT_FOUND', { dossierId: body.dossierId });
    }
    if (body.submittedSignatureId) {
      const verification = await this.p.esign.verify(body.submittedSignatureId as UUID);
      if (!verification.valid) {
        m6Fail('SUBMITTED_SIGNATURE_NOT_ALLOWED', {
          submittedSignatureId: body.submittedSignatureId,
        });
      }
    }
  }

  private async response(
    submission: SubmissionRow,
    request: SubmissionRequestRow,
    replayed: boolean,
    dossierTaskId?: UUID,
  ): Promise<M6CreateSubmissionResponse> {
    const packages = await this.store.listPackages(submission.id);
    const current = packages[packages.length - 1] as PackageRow;
    const gate = await this.enrollments.evaluateGate(
      submission.channel,
      submission.authority,
      'production',
    );
    const deliveryMode = request.deliveryMode === 'direct' && gate.allowed ? 'direct' : 'package';
    return {
      submission: submissionView(submission, request, {
        deliveryMode,
        currentPackageId: current.id,
      }),
      package: packageSummary(current),
      deliveryMode,
      directModeGate: gate,
      ...(dossierTaskId ? { dossierTaskId } : {}),
      replayed,
    };
  }

  /** `POST /api/v1/m6/submissions`. */
  async request(
    ctx: RequestContext,
    raw: unknown,
  ): Promise<{ status: 200 | 201; body: M6CreateSubmissionResponse }> {
    const body = parseM6Input(m6CreateSubmissionBodySchema, raw, reasonForPath);
    await this.p.authz.assert(ctx, 'm6.submission.request');
    this.assertCaller(ctx, body);
    const requestSha256 = sha256Hex(canonicalJson(body));

    const existing = await this.store.findRequest(body.sourceModule, body.sourceRef);
    if (existing) {
      if (existing.requestSha256 !== requestSha256) {
        m6Fail('IDEMPOTENCY_CONFLICT', {
          sourceModule: body.sourceModule,
          submissionId: existing.submissionId,
        });
      }
      const submission = (await this.store.getSubmission(existing.submissionId)) as SubmissionRow;
      return { status: 200, body: await this.response(submission, existing, true) };
    }

    await this.checkReferences(ctx, body);
    const channel = await this.chooseChannel(body.authority, body.channelHint);
    const gate = await this.enrollments.evaluateGate(channel, body.authority, 'production');
    const deliveryMode = gate.allowed ? 'direct' : 'package';

    const out = await write(this.p, ctx, null, undefined, async (tctx) => {
      const now = this.p.clock.now();
      const dossier = body.dossierId
        ? await this.store.getDossier(body.dossierId as UUID)
        : undefined;
      const submission: SubmissionRow = {
        id: newId(this.p.clock),
        authority: body.authority,
        channel,
        payloadDocumentVersionIds: body.documentVersionIds as UUID[],
        ...(dossier ? { dossierId: dossier.dossierCode } : {}),
        status: 'draft',
        sourceModule: body.sourceModule,
        sourceRef: body.sourceRef,
        ...(body.deadlineId ? { deadlineId: body.deadlineId as UUID } : {}),
        createdAt: now,
      };
      const request: SubmissionRequestRow = {
        id: newId(this.p.clock),
        submissionId: submission.id,
        sourceModule: body.sourceModule,
        sourceRef: body.sourceRef,
        requestSha256,
        ...(body.sourceEntity ? { sourceEntity: body.sourceEntity } : {}),
        ...(body.icsrMessageId ? { icsrMessageId: body.icsrMessageId as UUID } : {}),
        ...(body.submittedSignatureId
          ? { submittedSignatureId: body.submittedSignatureId as UUID }
          : {}),
        deliveryMode,
        requestedById: ctx.actor.id,
        createdAt: now,
      };
      const pkg: PackageRow = {
        id: newId(this.p.clock),
        submissionId: submission.id,
        packageVersion: 1,
        ...(dossier
          ? { dossierId: dossier.id, format: dossier.format, topLevelFolder: dossier.dossierCode }
          : {}),
        totalBytes: 0,
        fileCount: 0,
        status: 'draft',
        createdById: ctx.actor.id,
        createdAt: now,
      };
      await this.store.insertSubmission(tctx, submission);
      await this.store.insertRequest(tctx, request);
      await this.store.insertPackage(tctx, pkg);
      await this.deadlineHooks?.scheduleCutoffRisk(tctx, submission);
      await audit(this.p, tctx, {
        action: 'create',
        entity: m6Ref('submission', submission.id),
        after: {
          authority: submission.authority,
          channel,
          sourceModule: body.sourceModule,
          sourceRef: body.sourceRef,
          deliveryMode,
          documentVersionIds: body.documentVersionIds,
        },
        metadata: { packageId: pkg.id, e2b: body.icsrMessageId !== undefined },
      });
      let dossierTaskId: UUID | undefined;
      if (!dossier && CESG_AUTHORITIES.includes(body.authority)) {
        // REQ-M6-016 : tâche « Demander un numéro de dossier » (≤ 8 semaines avant le dépôt).
        const task = await this.p.tasks.create(tctx, {
          type: 'm6.dossier_id.request',
          entity: m6Ref('submission', submission.id),
          assigneeRole: 'regulatory_affairs',
          ...(body.deadlineId ? { deadlineId: body.deadlineId as UUID } : {}),
        });
        dossierTaskId = task.id;
      }
      await publish(this.p, tctx, submissionRequestReceived, {
        submissionId: submission.id,
        authority: submission.authority,
        sourceModule: body.sourceModule,
        sourceRef: body.sourceRef,
        ...(body.deadlineId ? { deadlineId: body.deadlineId } : {}),
      });
      return { submission, request, dossierTaskId };
    });
    return {
      status: 201,
      body: await this.response(out.submission, out.request, false, out.dossierTaskId),
    };
  }

  /** `GET /submissions/{id}` (lecture). */
  async get(ctx: RequestContext, id: UUID) {
    await this.p.authz.assert(ctx, 'm6.submission.read');
    const submission = await this.store.getSubmission(id);
    const request = submission ? await this.store.getRequestForSubmission(id) : undefined;
    if (!submission || !request) m6Fail('SUBMISSION_NOT_FOUND', { submissionId: id });
    return { submission, request };
  }
}

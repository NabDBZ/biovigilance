/**
 * Annulation et correction (lot M1-28, REQ-M1-016, REQ-M1-040). Un doublon ou un cas erroné
 * **confirmé** est annulé par une version `nullification` (C.1.11.1 = 1, motif en C.1.11.2),
 * signée par `pv_head` (signification `approved` sur l'instantané de l'annulation), puis transmise
 * par le circuit normal (génération, signature `submitted`, M6) ; l'ACK d'acceptation fait passer
 * le cas à `nullified`. Une correction sans renseignement nouveau est un `amendment`
 * (C.1.11.1 = 2, sans nouveau jour 0 : `CaseService.createVersion`). La fusion avec le cas
 * principal garde le cas principal intact : le doublon n'est annulé que s'il est confirmé.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type JsonValue,
  type RequestContext,
  type SignatureChallenge,
  type UUID,
} from '@biovigil/contracts';
import {
  caseNullifyBodySchema,
  icsrCaseNullificationRequested,
  nullifySignChallengeBodySchema,
  type NULLIFICATION_REASON_CODES,
} from '@biovigil/contracts/m1';
import type { CaseService } from '../cases/case.service.js';
import { signedTargetHash } from '../cases/snapshot.js';
import {
  audit,
  fail,
  m1Ref,
  parseInput,
  publish,
  write,
  type M1Platform,
} from '../common/platform.js';
import type { MessageView } from '@biovigil/contracts/m1';

/** Tâche « proposition d'annulation » assignée à `pv_head` (REQ-M1-016). */
export const NULLIFICATION_TASK_TYPE = 'm1.nullification_proposed';

type ReasonCode = (typeof NULLIFICATION_REASON_CODES)[number];

/** Génération du message E2B de l'annulation (service de soumission). */
export interface NullificationMessagePort {
  generate(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    input: { destination: 'HC_CV' },
  ): Promise<MessageView>;
}

/** Service d'annulation. */
export class NullificationService {
  constructor(
    private readonly p: M1Platform,
    private readonly cases: CaseService,
    private readonly messages?: NullificationMessagePort,
  ) {}

  /** Instantané signé : le cas, sa version acceptée, le motif et le cas principal. */
  private async snapshot(caseId: UUID, reasonCode: ReasonCode, masterCaseId?: UUID) {
    const st = await this.cases.state(caseId);
    if (st.case.status !== 'acknowledged') {
      fail('INVALID_STATE', 'case_transition', {
        from: st.case.status,
        to: 'nullification_pending',
      });
    }
    return {
      st,
      snapshot: {
        caseNumber: st.case.caseNumber,
        versionNo: st.version.versionNo,
        snapshotSha256: st.version.snapshotSha256 ?? null,
        reasonCode,
        masterCaseId: masterCaseId ?? null,
      } as JsonValue,
    };
  }

  /** `POST /cases/{id}/nullify/sign-challenge`. */
  async signChallenge(
    ctx: RequestContext,
    caseId: UUID,
    input: unknown,
  ): Promise<SignatureChallenge> {
    const body = parseInput<{ reasonCode: ReasonCode; masterCaseId?: UUID }>(
      nullifySignChallengeBodySchema,
      input,
    );
    await this.p.authz.assert(ctx, 'm1.case.nullify', { entity: m1Ref('icsr_case', caseId) });
    const { snapshot } = await this.snapshot(caseId, body.reasonCode, body.masterCaseId);
    return this.p.esign.createChallenge(ctx, {
      target: { kind: 'entity_snapshot', entity: m1Ref('icsr_case', caseId), snapshot },
      meaning: 'approved',
    });
  }

  /** `POST /cases/{id}/nullify` : annulation signée ; génère le message d'annulation. */
  async nullify(
    ctx: RequestContext,
    caseId: UUID,
    input: unknown,
  ): Promise<{ caseId: UUID; versionNo: number; messageId?: UUID; signatureId: UUID }> {
    const body = parseInput<{
      reasonCode: ReasonCode;
      reason: string;
      masterCaseId?: UUID;
      esign: { challengeId: UUID; idToken: string };
    }>(caseNullifyBodySchema, input);
    const result = await write(
      this.p,
      ctx,
      'm1.case.nullify',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        if (body.masterCaseId) {
          if (body.masterCaseId === caseId) fail('VALIDATION', 'master_case_is_duplicate');
          const master = await this.cases.requireCase(body.masterCaseId);
          if (master.status === 'nullified' || master.status === 'nullification_pending') {
            fail('INVALID_STATE', 'master_case_nullified', { masterCaseId: master.id });
          }
        }
        const { snapshot } = await this.snapshot(caseId, body.reasonCode, body.masterCaseId);
        const entity = m1Ref('icsr_case', caseId);
        const signature = await this.p.esign.sign(tctx, {
          challengeId: body.esign.challengeId as never,
          idToken: body.esign.idToken as never,
          reason: body.reason,
        });
        if (signature.meaning !== 'approved') fail('VALIDATION', 'signature_meaning_mismatch');
        if (signature.signedHash !== signedTargetHash(entity, snapshot)) {
          throw new BiovigilError('HASH_MISMATCH', 'm1.errors.snapshot_changed', { caseId });
        }
        const st = await this.cases.createNullificationVersion(tctx, caseId, {
          reasonCode: body.reasonCode,
          reason: body.reason,
          ...(body.masterCaseId ? { masterCaseId: body.masterCaseId } : {}),
          signatureId: signature.id,
        });
        await audit(this.p, tctx, {
          action: 'sign',
          entity,
          reason: body.reason,
          metadata: {
            reasonCode: body.reasonCode,
            versionNo: st.version.versionNo,
            masterCaseId: body.masterCaseId ?? null,
            signatureId: signature.id,
          },
        });
        await publish(this.p, tctx, icsrCaseNullificationRequested, {
          caseId,
          reasonCode: body.reasonCode,
          ...(body.masterCaseId ? { masterCaseId: body.masterCaseId } : {}),
        });
        return { versionNo: st.version.versionNo, signatureId: signature.id };
      },
    );
    let messageId: UUID | undefined;
    if (this.messages) {
      messageId = (
        await this.messages.generate(ctx, caseId, result.versionNo, { destination: 'HC_CV' })
      ).id as UUID;
    }
    return {
      caseId,
      versionNo: result.versionNo,
      signatureId: result.signatureId,
      ...(messageId ? { messageId } : {}),
    };
  }

  /**
   * Proposition d'annulation (`m1.nullification.propose`, spécialiste PV) : tâche de signature
   * assignée à `pv_head` ; rien n'est annulé sans la signature du responsable PV.
   */
  async propose(
    ctx: RequestContext,
    caseId: UUID,
    input: { reasonCode: ReasonCode; reason: string; masterCaseId?: UUID },
  ): Promise<{ taskId: UUID }> {
    return write(
      this.p,
      ctx,
      'm1.nullification.propose',
      { entity: m1Ref('icsr_case', caseId) },
      async (tctx) => {
        if (!input.reason.trim()) fail('REASON_REQUIRED', 'reason_required');
        const st = await this.cases.state(caseId);
        const task = await this.p.tasks.create(tctx, {
          type: NULLIFICATION_TASK_TYPE,
          entity: m1Ref('icsr_case', caseId),
          titleParams: { caseNumber: st.case.caseNumber, reasonCode: input.reasonCode },
          assigneeRole: 'pv_head',
          priority: 'high',
        });
        await audit(this.p, tctx, {
          action: 'create',
          entity: m1Ref('icsr_case', caseId),
          reason: input.reason,
          metadata: { proposal: 'nullification', reasonCode: input.reasonCode, taskId: task.id },
        });
        return { taskId: task.id };
      },
    );
  }
}

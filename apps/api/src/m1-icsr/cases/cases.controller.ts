/**
 * Endpoints REST du cycle d'un cas (catalogue `M1_ROUTES`) : validité d'un intake, création du cas
 * (`link` en `new_case`), liste et fiche du cas (PII masquée), correctif des sections, transitions,
 * triage, défi et signature `reviewed` / `approved`. La fiche porte l'échéance la plus proche et la
 * prochaine action attendue (poste de travail, §9.4).
 *
 * @packageDocumentation
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { RequestContext, UUID } from '@biovigil/contracts';
import {
  M1_UNMASK_REASONS,
  caseGetQuerySchema,
  caseIdParamsSchema,
  caseListResultSchema,
  caseWorkspaceSchema,
  caseSignBodySchema,
  caseSignChallengeBodySchema,
  caseTransitionBodySchema,
  caseVersionParamsSchema,
  intakeLinkBodySchema,
  intakeValidityBodySchema,
  type CaseStatus,
  type M1UnmaskReason,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { compute } from '@biovigil/deadlines';
import { M1_DEADLINE_RULES, intakeListQuerySchema, intakeViewSchema } from '@biovigil/contracts/m1';
import { fail, m1Ref, type M1Platform } from '../common/platform.js';
import { torontoIsoDate } from '../common/time.js';
import type { IntakeRecord } from '../store/model.js';
import { caseScope } from '../crypto/pii-fields.js';
import { M1_TOKENS } from '../common/tokens.js';
import type { CaseRecord } from '../store/model.js';
import type { IcsrRepository } from '../store/repository.js';
import type { TriageInput, TriageService } from '../triage/triage.service.js';
import type { IntakeService } from '../validity/intake.service.js';
import type { CaseService, CaseVersionState } from './case.service.js';

const idParams = z.object({ id: z.string().uuid() });
const linkBody = z.object({
  meddraVersion: z
    .string()
    .regex(/^\d{1,2}\.\d$/)
    .optional(),
});
const listQuery = z.object({
  status: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
/** Version MedDRA par défaut si l'intégration n'en fournit pas (jeu synthétique). */
const DEFAULT_MEDDRA = '29.1';

/** Prochaine action attendue selon l'état (§3.3), en clé i18n `m1.next.<clé>`. */
export const NEXT_ACTION: Record<CaseStatus, string> = {
  data_entry: 'complete_data_entry',
  coding: 'code_meddra',
  triage: 'confirm_triage',
  medical_review: 'sign_review',
  approval: 'sign_approval',
  submission_pending: 'generate_and_submit',
  submitted: 'await_ack',
  submission_rejected: 'correct_and_resubmit',
  acknowledged: 'followup_or_close',
  closed_pending_followup: 'followup_or_close',
  nullification_pending: 'await_nullification_ack',
  nullified: 'none',
  closed: 'none',
};

/** Rôle responsable de la prochaine action selon l'état (§3.3, §4). */
export const NEXT_OWNER: Record<
  CaseStatus,
  'pv_specialist' | 'medical_reviewer' | 'pv_head' | 'none'
> = {
  data_entry: 'pv_specialist',
  coding: 'pv_specialist',
  triage: 'pv_specialist',
  medical_review: 'medical_reviewer',
  approval: 'pv_head',
  submission_pending: 'pv_head',
  submitted: 'pv_specialist',
  submission_rejected: 'pv_specialist',
  acknowledged: 'pv_specialist',
  closed_pending_followup: 'pv_specialist',
  nullification_pending: 'pv_specialist',
  nullified: 'none',
  closed: 'none',
};

/**
 * Déchiffre récursivement les champs PII (octets) d'une version (démasquage motivé : chaque
 * déchiffrement est audité `view_pii` par `PiiCrypto`, finalité `display_unmasked`).
 */
async function unmaskPii(
  p: M1Platform,
  ctx: RequestContext,
  caseId: UUID,
  value: unknown,
): Promise<unknown> {
  if (value instanceof Uint8Array) {
    return p.pii.decrypt(ctx, caseScope(caseId), value, 'display_unmasked');
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const v of value) out.push(await unmaskPii(p, ctx, caseId, v));
    return out;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (!k.endsWith('Hmac')) out[k] = await unmaskPii(p, ctx, caseId, v);
    }
    return out;
  }
  return value;
}

/** Remplace récursivement les champs chiffrés (octets) par un masque (PII masquée par défaut). */
export function maskPii(value: unknown): unknown {
  if (value instanceof Uint8Array) return { masked: true };
  if (Array.isArray(value)) return value.map(maskPii);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !k.endsWith('Hmac'))
        .map(([k, v]) => [k, maskPii(v)]),
    );
  }
  return value;
}

/** Résumé d'un cas (liste). */
function summary(c: CaseRecord) {
  return {
    id: c.id,
    caseNumber: c.caseNumber,
    safetyReportId: c.safetyReportId,
    status: c.status,
    isSerious: c.isSerious,
    isDomestic: c.isDomestic,
    reportType: c.reportType,
    day0At: c.day0At,
    initialReceiptAt: c.initialReceiptAt,
    occurrenceCountry: c.occurrenceCountry ?? null,
    nextAction: NEXT_ACTION[c.status],
    ownerRole: NEXT_OWNER[c.status],
    updatedAt: c.updatedAt,
  };
}

/** Règle la plus courte (15 j civils) : compte à rebours de la boîte de réception (§9.2). */
const INTAKE_CLOCK_RULE = M1_DEADLINE_RULES.find(
  (r) => r.code === 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
);

/** Vue d'une réception (PII masquée ; échéance indicative calculée par le moteur). */
export function intakeView(i: IntakeRecord) {
  const from = i.day0At ?? i.receivedAt;
  const dueAt = INTAKE_CLOCK_RULE
    ? compute(INTAKE_CLOCK_RULE, { day0: torontoIsoDate(from), day0At: from }).dueAt
    : undefined;
  return intakeViewSchema.parse({
    id: i.id,
    intakeNumber: i.intakeNumber,
    channel: i.channel,
    sourceNature: i.sourceNature,
    status: i.status,
    receivedAt: i.receivedAt,
    ...(i.receivedByUserId ? { receivedByUserId: i.receivedByUserId } : {}),
    awarenessPartyOrgId: i.awarenessPartyOrgId,
    ...(i.partnerReceivedAt ? { partnerReceivedAt: i.partnerReceivedAt } : {}),
    ...(i.day0At ? { day0At: i.day0At } : {}),
    ...(i.externalRef ? { externalRef: i.externalRef } : {}),
    ...(i.externalRefType ? { externalRefType: i.externalRefType } : {}),
    ...(i.rawAttachmentId ? { rawAttachmentId: i.rawAttachmentId } : {}),
    ...(i.summaryFree ? { summaryFree: { masked: true } } : {}),
    specialSituations: i.specialSituations,
    ...(i.exclusionRationale ? { exclusionRationale: i.exclusionRationale } : {}),
    ...(i.caseId ? { caseId: i.caseId } : {}),
    ...(dueAt && !i.caseId && i.status !== 'out_of_scope' ? { dueAt } : {}),
    createdAt: i.createdAt,
  });
}

/** Cycle de vie d'un cas. */
@Controller('api/v1/m1')
export class CasesController {
  constructor(
    @Inject(M1_TOKENS.platform) private readonly p: M1Platform,
    @Inject(M1_TOKENS.repository) private readonly repo: IcsrRepository,
    @Inject(M1_TOKENS.intakes) private readonly intakes: IntakeService,
    @Inject(M1_TOKENS.cases) private readonly cases: CaseService,
    @Inject(M1_TOKENS.triage) private readonly triage: TriageService,
  ) {}

  @Get('intakes')
  @RequirePermission('m1.intake.read')
  async listIntakes(@Query() query: unknown, @Req() req: unknown) {
    await this.p.authz.assert(toServiceContext(req), 'm1.intake.read');
    const q = intakeListQuerySchema.parse(query ?? {});
    const items = await this.repo.listIntakes({
      ...(q.status ? { status: q.status } : {}),
      ...(q.channel ? { channel: q.channel } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
    return { items: items.map(intakeView) };
  }

  @Post('intakes/:id/validity')
  @HttpCode(200)
  @RequirePermission('m1.intake.validate')
  async validity(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = idParams.parse(params);
    const input = intakeValidityBodySchema.parse(body);
    return this.intakes.checkValidity(toServiceContext(req), id as UUID, input as never);
  }

  @Post('intakes/:id/link')
  @HttpCode(201)
  @RequirePermission('m1.intake.validate')
  async link(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id } = idParams.parse(params);
    const raw = (body ?? {}) as Record<string, unknown>;
    const { meddraVersion, ...rest } = raw;
    const input = intakeLinkBodySchema.parse(rest);
    const opts = linkBody.parse({ meddraVersion });
    if (input.mode === 'duplicate') {
      // Une fusion se décide à deux personnes (`POST /duplicates/{id}/decision`, lot M1-18).
      fail('VALIDATION', 'link_use_duplicate_decision');
    }
    if (input.mode === 'followup') {
      const fu = await this.cases.linkFollowup(
        toServiceContext(req),
        id as UUID,
        input.caseId as UUID,
        input.significantNewInfo ?? false,
        input.reason ?? 'followup',
      );
      return {
        intakeId: id,
        status: 'linked_followup',
        caseId: fu.case.id,
        caseNumber: fu.case.caseNumber,
        versionNo: fu.version.versionNo,
        versionKind: fu.version.kind,
      };
    }
    const st = await this.cases.createFromIntake(toServiceContext(req), id as UUID, {
      meddraVersion: opts.meddraVersion ?? DEFAULT_MEDDRA,
    });
    return { caseId: st.case.id, caseNumber: st.case.caseNumber, versionNo: st.version.versionNo };
  }

  @Get('cases')
  @RequirePermission('m1.case.read')
  async list(@Query() query: unknown, @Req() req: unknown) {
    const ctx = toServiceContext(req);
    await this.p.authz.assert(ctx, 'm1.case.read');
    const q = listQuery.parse(query ?? {});
    const items = await this.repo.listCases({
      ...(q.status ? { status: q.status.split(',') } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
    const out = [];
    for (const c of items) out.push({ ...summary(c), deadline: await this.nearestDeadline(c.id) });
    return caseListResultSchema.parse({ items: out });
  }

  @Get('cases/:id')
  @RequirePermission('m1.case.read')
  async get(@Param() params: unknown, @Query() query: unknown, @Req() req: unknown) {
    const ctx = toServiceContext(req);
    const { id } = caseIdParamsSchema.parse(params);
    const q = caseGetQuerySchema.parse(query ?? {});
    await this.p.authz.assert(ctx, 'm1.case.read', { entity: m1Ref('icsr_case', id) });
    if (q.unmask === undefined)
      return caseWorkspaceSchema.parse(await this.view(await this.cases.state(id)));
    // Démasquage : motif d'une liste paramétrée, permission dédiée, audit de la consultation.
    if (!(M1_UNMASK_REASONS as readonly string[]).includes(q.unmask)) {
      fail('VALIDATION', 'unmask_reason_unknown', { reason: q.unmask });
    }
    const reason = q.unmask as M1UnmaskReason;
    const entity = m1Ref('icsr_case', id);
    await this.p.authz.assert(ctx, 'm1.pii.unmask', { entity });
    const st = await this.cases.state(id);
    const sections = await this.p.transactions.run(ctx, async (tctx) => {
      await this.p.audit.record(tctx, {
        action: 'view_pii',
        entity,
        reason: `unmask:${reason}`,
        metadata: { reason, versionNo: st.version.versionNo },
      });
      return unmaskPii(this.p, tctx, id, st.sections);
    });
    const base = await this.view(st);
    return caseWorkspaceSchema.parse({ ...base, sections, unmasked: true, unmaskReason: reason });
  }

  @Patch('cases/:id/versions/:v')
  @RequirePermission('m1.case.edit')
  async patch(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    const b = (body ?? {}) as { sections?: unknown; reason?: string };
    return this.cases.patchVersion(toServiceContext(req), id, v, b.sections ?? body, b.reason);
  }

  @Post('cases/:id/versions/:v/transition')
  @HttpCode(200)
  @RequirePermission('m1.case.transition')
  async transition(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    const b = caseTransitionBodySchema.parse(body);
    return this.cases.transition(toServiceContext(req), id, v, b.to, b.reason);
  }

  @Post('cases/:id/versions/:v/triage')
  @HttpCode(200)
  @RequirePermission('m1.assessment.confirm')
  async confirmTriage(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    const r = await this.triage.confirm(toServiceContext(req), id, v, body as TriageInput);
    return maskPii(r);
  }

  @Post('cases/:id/versions/:v/sign-challenge')
  @HttpCode(201)
  @RequirePermission('m1.case.review_sign')
  async challenge(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    const b = caseSignChallengeBodySchema.parse(body);
    return this.cases.signChallenge(toServiceContext(req), id, v, b.meaning);
  }

  @Post('cases/:id/versions/:v/sign')
  @HttpCode(200)
  @RequirePermission('m1.case.review_sign')
  async sign(@Param() params: unknown, @Body() body: unknown, @Req() req: unknown) {
    const { id, v } = caseVersionParamsSchema.parse(params);
    const raw = (body ?? {}) as Record<string, unknown>;
    const { reason, ...rest } = raw;
    const b = caseSignBodySchema.parse(rest);
    return this.cases.sign(toServiceContext(req), id, v, {
      ...b,
      ...(typeof reason === 'string' && reason ? { reason } : {}),
    });
  }

  private async nearestDeadline(caseId: UUID) {
    const ds = (await this.p.deadlines.listForEntity(m1Ref('icsr_case', caseId)))
      .filter((d) => d.status === 'open')
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    const d = ds[0];
    return d ? { id: d.id, rule: d.rule, dueAt: d.dueAt, status: d.status } : null;
  }

  private async view(st: CaseVersionState) {
    const deadlines = (await this.p.deadlines.listForEntity(m1Ref('icsr_case', st.case.id))).map(
      (d) => ({
        id: d.id,
        rule: d.rule,
        dueAt: d.dueAt,
        status: d.status,
        ...(d.metAt ? { metAt: d.metAt } : {}),
      }),
    );
    return {
      case: summary(st.case),
      version: maskPii({ ...st.version, snapshot: undefined }),
      sections: maskPii(st.sections),
      deadlines,
      nearestDeadline: await this.nearestDeadline(st.case.id),
      unmasked: false,
    };
  }
}

/** Contexte d'appel (tests). */
export type CasesRequestContext = RequestContext;

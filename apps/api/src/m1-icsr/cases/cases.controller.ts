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
  caseIdParamsSchema,
  caseSignBodySchema,
  caseSignChallengeBodySchema,
  caseTransitionBodySchema,
  caseVersionParamsSchema,
  intakeLinkBodySchema,
  intakeValidityBodySchema,
  type CaseStatus,
} from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { z } from 'zod';
import { fail, m1Ref, type M1Platform } from '../common/platform.js';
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
    updatedAt: c.updatedAt,
  };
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
    if (input.mode !== 'new_case')
      fail('VALIDATION', 'link_mode_not_supported', { mode: input.mode });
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
    return { items: out };
  }

  @Get('cases/:id')
  @RequirePermission('m1.case.read')
  async get(@Param() params: unknown, @Req() req: unknown) {
    const ctx = toServiceContext(req);
    const { id } = caseIdParamsSchema.parse(params);
    await this.p.authz.assert(ctx, 'm1.case.read', { entity: m1Ref('icsr_case', id) });
    return this.view(await this.cases.state(id));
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
    };
  }
}

/** Contexte d'appel (tests). */
export type CasesRequestContext = RequestContext;

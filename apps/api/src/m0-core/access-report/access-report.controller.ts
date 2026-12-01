/**
 * Utilisateurs et rapport d'accès (lot M0-14 ; REQ-M0-012) : `GET /users`, `GET /users/{id}`,
 * `GET /access-report?format=csv` (liste datée des personnes autorisées, exportée et auditée).
 *
 * Le format PDF/A du rapport attend le gabarit `TPL-CORE-ACCESS-REPORT` (M0-27/M0-34) : il est
 * refusé (`VALIDATION`) plutôt que produit sans gabarit signé (valeur prudente).
 *
 * @packageDocumentation
 */
import { Controller, Get, Inject, Optional, Param, Query, Req, Res } from '@nestjs/common';
import {
  BiovigilError,
  ROLE_CODES,
  m0Api,
  pageRequestQuerySchema,
  type AuditService,
  type AuthzService,
  type UUID,
} from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import { ACCESS_REPORT_DB } from './tokens.js';
import { CORE_SERVICE_TOKENS } from '../core.module/tokens.js';

type UserView = z.infer<typeof m0Api.userViewSchema>;

const RBAC_ROLES: ReadonlySet<string> = new Set(ROLE_CODES);

const userInclude = {
  roleAssignments: { orderBy: { validFrom: 'asc' } },
} satisfies Prisma.UserInclude;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

/** État d'une attribution à l'instant `now`. */
export function assignmentState(
  a: { approvedBy: string | null; revokedAt: Date | null; validTo: Date | null },
  now: Date,
  privileged: boolean,
): 'pending_approval' | 'active' | 'revoked' | 'expired' {
  if (a.revokedAt && a.revokedAt <= now) return 'revoked';
  if (a.validTo && a.validTo <= now) return 'expired';
  if (privileged && !a.approvedBy) return 'pending_approval';
  return 'active';
}

/** Échappe une cellule CSV (RFC 4180) et neutralise l'injection de formules (=, +, -, @). */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Utilisateurs et rapport d'accès. */
@Controller('api/v1/m0')
export class AccessReportController {
  constructor(
    @Inject(ACCESS_REPORT_DB) private readonly db: PrismaClient,
    @Inject(CORE_SERVICE_TOKENS.authz) private readonly authz: AuthzService,
    @Optional() @Inject(CORE_SERVICE_TOKENS.audit) private readonly audit?: AuditService,
  ) {}

  private privileged = new Map<string, boolean>();

  private async privilegedRoles(): Promise<Map<string, boolean>> {
    if (this.privileged.size === 0) {
      for (const r of await this.db.role.findMany({ select: { code: true, privileged: true } })) {
        this.privileged.set(r.code, r.privileged);
      }
    }
    return this.privileged;
  }

  private async view(u: UserRow): Promise<UserView> {
    const now = new Date();
    const privileged = await this.privilegedRoles();
    return m0Api.userViewSchema.parse({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      locale: u.locale,
      status: u.status,
      isServiceAccount: u.isServiceAccount,
      ...(u.accessExpiresAt ? { accessExpiresAt: u.accessExpiresAt.toISOString() } : {}),
      ...(u.lastLoginAt ? { lastLoginAt: u.lastLoginAt.toISOString() } : {}),
      // Rôles RBAC seulement : les rôles techniques des comptes de service (`svc_*`) ne sont pas
      // des rôles du contrat (le compte reste listé, `isServiceAccount`).
      roles: u.roleAssignments
        .filter((a) => RBAC_ROLES.has(a.roleCode))
        .map((a) => ({
          id: a.id,
          userId: a.userId,
          roleCode: a.roleCode,
          validFrom: a.validFrom.toISOString(),
          ...(a.validTo ? { validTo: a.validTo.toISOString() } : {}),
          requestedBy: a.requestedBy,
          ...(a.approvedBy ? { approvedBy: a.approvedBy } : {}),
          state: assignmentState(a, now, privileged.get(a.roleCode) ?? false),
        })),
    });
  }

  @Get('users')
  @RequirePermission('core.user.manage')
  async list(@Query() query: unknown) {
    const q = pageRequestQuerySchema.parse(query);
    const limit = Math.min(Math.max(q.limit ?? 50, 1), 200);
    const rows = await this.db.user.findMany({
      ...(q.cursor ? { where: { id: { gt: q.cursor } } } : {}),
      include: userInclude,
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const items = await Promise.all(rows.slice(0, limit).map((u) => this.view(u)));
    const last = items[items.length - 1];
    return { items, ...(rows.length > limit && last ? { nextCursor: last.id } : {}) };
  }

  @Get('users/:id')
  @RequirePermission('core.user.manage')
  async get(@Param() params: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    const u = await this.db.user.findUnique({ where: { id }, include: userInclude });
    if (!u) throw new BiovigilError('NOT_FOUND', 'errors.users.not_found');
    return this.view(u);
  }

  /** Rapport des personnes autorisées (REQ-M0-012), daté, exporté et audité. */
  @Get('access-report')
  @RequirePermission('core.access.report')
  async report(@Query() query: unknown, @Req() req: unknown, @Res() reply: FastifyReply) {
    const q = m0Api.accessReportQuerySchema.parse(query);
    if (q.format !== 'csv') {
      throw new BiovigilError('VALIDATION', 'errors.access_report.pdf_unavailable');
    }
    const audit = this.audit;
    if (!audit) throw new BiovigilError('INVALID_STATE', 'errors.audit.unavailable');
    const ctx = toServiceContext(req);
    const asOf = q.asOf ?? new Date().toISOString();
    const rows = await this.authz.listAuthorizedUsers(asOf);
    const header = [
      'user_id',
      'display_name',
      'email',
      'status',
      'role',
      'valid_from',
      'valid_to',
      'approved_by',
      'last_login_at',
    ];
    const lines = [
      `# BioVigil : personnes autorisées au ${asOf} (UTC) ; REQ-M0-012`,
      header.join(','),
    ];
    for (const r of rows) {
      const roles = r.roles.length > 0 ? r.roles : [undefined];
      for (const role of roles) {
        lines.push(
          [
            r.userId,
            r.displayName,
            r.email,
            r.status,
            role?.code ?? '',
            role?.validFrom ?? '',
            role?.validTo ?? '',
            role?.approvedBy ?? '',
            r.lastLoginAt ?? '',
          ]
            .map((v) => csvCell(String(v)))
            .join(','),
        );
      }
    }
    const body = `${lines.join('\r\n')}\r\n`;
    // Export d'enregistrements réglementés (dont des PII : noms, courriels) : audité.
    await this.db.$transaction(async (tx) => {
      await audit.record(
        { ...ctx, tx: tx as never },
        {
          action: 'export',
          entity: { module: 'm0', type: 'user', id: ctx.actor.id as UUID },
          after: { report: 'access_report', format: 'csv', asOf, users: rows.length },
          reason: 'Rapport des personnes autorisées (REQ-M0-012)',
        },
      );
    });
    const day = asOf.slice(0, 10);
    await reply
      .code(200)
      .header('content-type', 'text/csv; charset=utf-8')
      .header('cache-control', 'no-store')
      .header('content-disposition', `attachment; filename="biovigil-acces-${day}.csv"`)
      .send(`\uFEFF${body}`);
  }
}

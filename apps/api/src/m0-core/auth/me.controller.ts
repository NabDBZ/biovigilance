/**
 * `GET /me` et `PATCH /me` (M0 §7.2 ; lot M0-11) : utilisateur courant, rôles et permissions
 * effectifs (base), langue ; changement de langue audité. `flags` : valeur effective des seuls flags
 * déclarés `clientVisible` aux manifestes (liste blanche, `clientVisibleFlagKeys`) ; un flag
 * illisible vaut `false` (valeur prudente). `POST /me/esign-declaration` exige une
 * réauthentification : lot M0-25.
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, Inject, Optional, Patch, Req } from '@nestjs/common';
import {
  BiovigilError,
  clientVisibleFlagKeys,
  m0Api,
  roleCodeSchema,
  type AuditService,
  type SettingsService,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { RequireAccess, toServiceContext } from '@biovigil/identity/guard';
import type { PrismaClient, User } from '@prisma/client';
import type { z } from 'zod';
import { CORE_SERVICE_TOKENS } from '../core.module/tokens.js';
import { ManifestRegistry } from '../manifest-loader/manifest-registry.js';
import { DATABASE_CLIENT } from './tokens.js';

type Me = z.infer<typeof m0Api.meResponseSchema>;

/** Utilisateur courant. */
@Controller('api/v1/m0/me')
export class MeController {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly db: PrismaClient,
    @Optional() @Inject(CORE_SERVICE_TOKENS.audit) private readonly audit?: AuditService,
    @Optional() @Inject(ManifestRegistry) private readonly registry?: ManifestRegistry,
    @Optional() @Inject(CORE_SERVICE_TOKENS.settings) private readonly settings?: SettingsService,
  ) {}

  /** Flags publiés au navigateur : liste blanche des manifestes, valeur effective du registre. */
  async clientFlags(): Promise<Record<string, boolean>> {
    const keys = clientVisibleFlagKeys(this.registry?.all() ?? []);
    const settings = this.settings;
    const values = await Promise.all(
      keys.map(async (key) => {
        if (!settings) return false;
        try {
          return (await settings.flag(key)) === true;
        } catch {
          return false;
        }
      }),
    );
    return Object.fromEntries(keys.map((key, i) => [key, values[i] === true]));
  }

  private async view(
    user: User,
    roles: readonly string[],
    permissions: Iterable<string>,
  ): Promise<Me> {
    const flags = await this.clientFlags();
    return m0Api.meResponseSchema.parse({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      locale: user.locale,
      status: user.status,
      isServiceAccount: user.isServiceAccount,
      roles: roles.filter((r) => roleCodeSchema.safeParse(r).success).sort(),
      permissions: [...permissions].sort(),
      flags,
      ...(user.esignDeclarationVersion
        ? { esignDeclarationVersion: user.esignDeclarationVersion }
        : {}),
    });
  }

  private async current(
    req: unknown,
  ): Promise<{ user: User; ctx: ReturnType<typeof toServiceContext> }> {
    const ctx = toServiceContext(req);
    const user = await this.db.user.findUnique({ where: { id: ctx.actor.id } });
    if (!user) throw new BiovigilError('NOT_FOUND', 'errors.users.not_found');
    return { user, ctx };
  }

  @Get()
  @RequireAccess('session')
  async get(@Req() req: unknown): Promise<Me> {
    const { user, ctx } = await this.current(req);
    return this.view(user, ctx.actor.roles, ctx.actor.permissions);
  }

  @Patch()
  @RequireAccess('session')
  async patch(@Body() body: unknown, @Req() req: unknown): Promise<Me> {
    const { locale } = m0Api.patchMeBodySchema.parse(body);
    const { user, ctx } = await this.current(req);
    if (user.locale === locale) return this.view(user, ctx.actor.roles, ctx.actor.permissions);
    const audit = this.audit;
    // Aucune écriture d'un enregistrement réglementé sans audit (`CLAUDE.md` §2).
    if (!audit) throw new BiovigilError('INVALID_STATE', 'errors.audit.unavailable');
    const updated = await this.db.$transaction(async (tx) => {
      const u = await tx.user.update({ where: { id: user.id }, data: { locale } });
      await audit.record(
        { ...ctx, tx: tx as unknown as TxClient },
        {
          action: 'update',
          entity: { module: 'm0', type: 'user', id: user.id as UUID },
          before: { locale: user.locale },
          after: { locale },
          reason: 'Préférence de langue modifiée par l’utilisateur',
        },
      );
      return u;
    });
    return this.view(updated, ctx.actor.roles, ctx.actor.permissions);
  }
}

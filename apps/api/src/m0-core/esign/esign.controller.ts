/**
 * Endpoints de signature électronique (M0 §7.2 ; lot M0-25 ; DC-M0-ESIGN) :
 *
 * - `POST /esign/challenges` : défi d'une **version de document** (un instantané d'entité est
 *   toujours calculé côté serveur par l'endpoint `…/sign-challenge` du module, jamais fourni par le
 *   navigateur) ;
 * - `POST /esign/signatures` : signature avec le jeton OIDC frais ;
 * - `GET /esign/signatures/{id}/verify` : vérification (hachage, chaîne d'audit) ;
 * - `POST /esign/reauth/complete` : retour de l'IdP (code + état) → jeton à présenter, ou preuve
 *   fraîche pour la déclaration ;
 * - `GET /esign/declaration`, `POST /esign/declaration/reauth` : texte en vigueur et
 *   réauthentification préalable à `POST /me/esign-declaration`.
 *
 * Accès `esign.by_meaning` : la garde exige une session d'utilisateur humain ; la permission selon
 * la signification, les conditions ABAC, la séparation des tâches et les désignations sont
 * contrôlées par `PrismaEsignService` avec la cible (refus par défaut).
 *
 * @packageDocumentation
 */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  BiovigilError,
  createChallengeInputSchema,
  m0Api,
  signInputSchema,
  signatureChallengeSchema,
  signatureVerificationSchema,
  signatureViewSchema,
  type UUID,
} from '@biovigil/contracts';
import type {
  EsignDeclarationService,
  PrismaEsignService,
  ReauthCoordinator,
} from '@biovigil/esign';
import { RequireAccess, RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { reauthCompleteBodySchema } from './schemas.js';
import { ESIGN_DECLARATION_SERVICE, ESIGN_REAUTH, ESIGN_SERVICE } from './tokens.js';

/** Signatures électroniques. */
@Controller('api/v1/m0/esign')
export class EsignController {
  constructor(
    @Inject(ESIGN_SERVICE) private readonly esign: PrismaEsignService,
    @Inject(ESIGN_DECLARATION_SERVICE) private readonly declaration: EsignDeclarationService,
    @Inject(ESIGN_REAUTH) private readonly reauth: ReauthCoordinator,
  ) {}

  @Post('challenges')
  @HttpCode(201)
  @RequireAccess('session')
  async createChallenge(@Body() body: unknown, @Req() req: unknown) {
    const input = createChallengeInputSchema.parse(body);
    if (input.target.kind !== 'document_version') {
      // Convention DC-M0-ESIGN : jamais d'instantané fourni par le navigateur.
      throw new BiovigilError('FORBIDDEN', 'esign.errors.snapshot_from_client');
    }
    const challenge = await this.esign.createChallenge(toServiceContext(req), input);
    return signatureChallengeSchema.parse(challenge);
  }

  @Post('signatures')
  @HttpCode(201)
  @RequireAccess('session')
  async sign(@Body() body: unknown, @Req() req: unknown) {
    const input = signInputSchema.parse(body);
    const view = await this.esign.sign(toServiceContext(req), input);
    return signatureViewSchema.parse(view);
  }

  @Get('signatures/:id/verify')
  @RequirePermission('core.document.read')
  async verify(@Param() params: unknown) {
    const { id } = m0Api.idParamsSchema.parse(params);
    return signatureVerificationSchema.parse(await this.esign.verify(id as UUID));
  }

  @Post('reauth/complete')
  @HttpCode(200)
  @RequireAccess('session')
  async completeReauth(@Body() body: unknown, @Req() req: unknown) {
    const { state, code } = reauthCompleteBodySchema.parse(body);
    const ctx = toServiceContext(req);
    const done = await this.reauth.complete({ userId: ctx.actor.id, state, code });
    if (done.purpose === 'declaration') {
      const proof = await this.declaration.confirmReauth(ctx, done);
      return { purpose: 'declaration' as const, ...proof };
    }
    // Le nonce reste côté serveur ; le jeton est présenté tel quel à `POST /esign/signatures`.
    return { purpose: 'signature' as const, challengeId: done.challengeId, idToken: done.idToken };
  }

  @Get('declaration')
  @RequireAccess('session')
  currentDeclaration() {
    const d = this.declaration.current();
    return { declarationVersion: d.version, text: { ...d.text } };
  }

  @Post('declaration/reauth')
  @HttpCode(201)
  @RequireAccess('session')
  async beginDeclarationReauth(@Req() req: unknown) {
    return this.declaration.beginReauth(toServiceContext(req));
  }
}

/** `POST /me/esign-declaration` (M0 §7.2) : acceptation après réauthentification. */
@Controller('api/v1/m0/me/esign-declaration')
export class EsignDeclarationController {
  constructor(
    @Inject(ESIGN_DECLARATION_SERVICE) private readonly declaration: EsignDeclarationService,
  ) {}

  @Post()
  @HttpCode(200)
  @RequireAccess('session')
  async accept(@Body() body: unknown, @Req() req: unknown) {
    const input = m0Api.esignDeclarationBodySchema.parse(body);
    const result = await this.declaration.accept(toServiceContext(req), input);
    return m0Api.esignDeclarationResponseSchema.parse(result);
  }
}

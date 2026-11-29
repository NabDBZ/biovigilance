/**
 * Endpoints de réception de M1 (lot M1-15) : `POST /intakes` (`IntakeCreateDto`, tout employé
 * par le formulaire web), formulaire interne guidé, saisie d'un appel, saisie d'un courriel et
 * relève de la boîte PV (compte de service du travailleur). Réponse : accusé avec numéro
 * d'intake seulement (l'employé ne voit pas le cas ensuite).
 *
 * Non monté dans `main.ts` (agent d'intégration) : voir `M1_CONTROLLERS`.
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { intakeCreatedSchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import type { MailboxIngestService } from './mailbox.js';
import { M1_INTAKE_TOKENS } from './intake.providers.js';
import type { IntakeReceptionService } from './reception.service.js';

/** Réception. */
@Controller('api/v1/m1/intakes')
export class IntakeReceptionController {
  constructor(
    @Inject(M1_INTAKE_TOKENS.reception) private readonly reception: IntakeReceptionService,
    @Inject(M1_INTAKE_TOKENS.mailbox) private readonly mailbox: MailboxIngestService,
  ) {}

  @Post()
  @HttpCode(201)
  @RequirePermission('m1.intake.submit')
  async create(@Body() body: unknown, @Req() req: unknown) {
    return intakeCreatedSchema.parse(await this.reception.submitDto(toServiceContext(req), body));
  }

  @Post('internal-form')
  @HttpCode(201)
  @RequirePermission('m1.intake.submit')
  async internalForm(@Body() body: unknown, @Req() req: unknown) {
    return intakeCreatedSchema.parse(
      await this.reception.submitInternalForm(toServiceContext(req), body),
    );
  }

  @Post('phone')
  @HttpCode(201)
  @RequirePermission('m1.intake.import')
  async phone(@Body() body: unknown, @Req() req: unknown) {
    return intakeCreatedSchema.parse(
      await this.reception.recordPhoneCall(toServiceContext(req), body),
    );
  }

  @Post('email')
  @HttpCode(201)
  @RequirePermission('m1.intake.import')
  async email(@Body() body: unknown, @Req() req: unknown) {
    return intakeCreatedSchema.parse(await this.reception.recordEmail(toServiceContext(req), body));
  }

  @Post('mailbox/poll')
  @HttpCode(200)
  @RequirePermission('m1.intake.import')
  async poll(@Req() req: unknown) {
    return this.mailbox.poll(toServiceContext(req));
  }
}

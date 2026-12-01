/**
 * Imports de partenaires (lot M1-16) : `POST /intakes/import/e2b` et `POST /intakes/import/cioms`.
 *
 * @packageDocumentation
 */
import { Body, Controller, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { intakeCreatedSchema } from '@biovigil/contracts/m1';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';
import { M1_CONNECTOR_TOKENS } from './connectors.providers.js';
import type { IntakeConnectors } from './connectors.service.js';

/** Imports de partenaires. */
@Controller('api/v1/m1/intakes/import')
export class ConnectorsController {
  constructor(
    @Inject(M1_CONNECTOR_TOKENS.connectors) private readonly connectors: IntakeConnectors,
  ) {}

  @Post('e2b')
  @HttpCode(201)
  @RequirePermission('m1.intake.import')
  async e2b(@Body() body: unknown, @Req() req: unknown) {
    return this.connectors.importE2b(toServiceContext(req), body);
  }

  @Post('cioms')
  @HttpCode(201)
  @RequirePermission('m1.intake.import')
  async cioms(@Body() body: unknown, @Req() req: unknown) {
    return intakeCreatedSchema.parse(
      await this.connectors.importCioms(toServiceContext(req), body),
    );
  }
}

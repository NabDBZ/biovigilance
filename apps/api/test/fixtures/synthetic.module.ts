/**
 * Module factice (données synthétiques) enregistré par manifeste pour tester la coquille :
 * endpoint protégé, erreurs contenant une valeur « canari » qui ne doit jamais sortir.
 */
import { Body, Controller, Get, Module, Param, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { BiovigilError, defineManifest, type ApiRouteDef } from '@biovigil/contracts';
import { RequirePermission, toServiceContext } from '@biovigil/identity/guard';

/** Valeur synthétique qui ne doit jamais apparaître dans une réponse d'erreur. */
export const PII_CANARY = 'ZZ-CANARI-PATIENT-42';

export const syntheticManifest = defineManifest({
  module: 'm1',
  contractsVersion: '^0.2.0',
  permissions: [
    {
      code: 'm1.synthetic_case.read',
      labelKey: 'permissions.m1.synthetic_case.read',
      defaultRoles: ['pv_specialist', 'pv_head'],
    },
  ],
  entityTypes: [],
  deadlineRules: [],
  events: [],
});

const bodySchema = z.object({ seriousness: z.enum(['serious', 'non_serious']) }).strict();

export const syntheticRoutes: ApiRouteDef[] = [
  {
    module: 'm1',
    method: 'get',
    path: '/api/v1/m1/synthetic-cases/{id}',
    operationId: 'getSyntheticCase',
    summary: 'Cas synthétique (test de la coquille)',
    access: 'm1.synthetic_case.read',
    request: { params: z.object({ id: z.string() }) },
    responses: [{ status: 200, description: 'Cas', schema: z.object({ id: z.string() }) }],
  },
];

@Controller('api/v1/m1/synthetic-cases')
export class SyntheticController {
  @Get(':id')
  @RequirePermission('m1.synthetic_case.read')
  get(@Param('id') id: string, @Req() req: unknown) {
    const ctx = toServiceContext(req);
    return { id, actorId: ctx.actor.id, locale: ctx.locale, correlationId: ctx.correlationId };
  }

  @Post('crash')
  @RequirePermission('m1.synthetic_case.read')
  crash() {
    throw new Error(`échec en traitant le patient ${PII_CANARY}`);
  }

  @Post('validate')
  @RequirePermission('m1.synthetic_case.read')
  validate(@Body() body: unknown) {
    return bodySchema.parse(body);
  }

  @Post('business-error')
  @RequirePermission('m1.synthetic_case.read')
  businessError() {
    throw new BiovigilError('INVALID_STATE', 'errors.m1.synthetic_case.closed', {
      caseId: '0190b000-0000-7000-8000-000000000c01',
    });
  }

  @Get('undeclared/access')
  undeclared() {
    return { leaked: true };
  }
}

@Module({ controllers: [SyntheticController] })
export class SyntheticModule {}

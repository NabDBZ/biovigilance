// Module Nest de M1 : assemblage autonome sur CoreTestingModule (jetons de M0) et simulacres.
import 'reflect-metadata';
import type { AuditService, AuthzService, EventBus, PiiCrypto } from '@biovigil/contracts';
import { M1_DEADLINE_RULES, M1_MANIFEST } from '@biovigil/contracts/m1';
import { FakeClock, createInMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness } from '@biovigil/testing/business';
import { CORE_SERVICE_TOKENS, CoreTestingModule } from '@biovigil/testing/nest';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import type { M1Platform } from './common/platform.js';
import { M1_TOKENS } from './common/tokens.js';
import { M1IcsrModule } from './m1-icsr.module.js';
import { InMemoryNumberAllocator } from './numbering/numbering.js';
import { InMemoryIcsrRepository } from './store/repository.js';
import { SYNTH_BIOMED_ORG } from './test-support/setup.js';
import type { IntakeService } from './validity/intake.service.js';

describe('M1IcsrModule (Nest)', () => {
  it('assemble les services de M1 sur les jetons de M0 et crée un intake', async () => {
    const clock = new FakeClock(new Date('2027-03-04T15:00:00Z'));
    const core = createInMemoryCore({
      clock,
      manifests: [M1_MANIFEST],
      actor: { roles: ['pv_head'] },
    });
    const biz = createInMemoryBusiness({ core, rules: M1_DEADLINE_RULES });
    const moduleRef = await Test.createTestingModule({
      imports: [
        CoreTestingModule.forRoot({ core }),
        M1IcsrModule.forRoot({
          options: { biomedOrganizationId: SYNTH_BIOMED_ORG },
          platform: {
            inject: [
              CORE_SERVICE_TOKENS.audit,
              CORE_SERVICE_TOKENS.events,
              CORE_SERVICE_TOKENS.authz,
              CORE_SERVICE_TOKENS.pii,
            ],
            useFactory: (
              audit: AuditService,
              events: EventBus,
              authz: AuthzService,
              pii: PiiCrypto,
            ) =>
              ({
                clock,
                transactions: core.transactions,
                audit,
                events,
                authz,
                pii,
                esign: biz.esign,
                deadlines: biz.deadlines.forModule('m1'),
                tasks: biz.tasks,
              }) satisfies M1Platform,
          },
          repository: new InMemoryIcsrRepository((tx, fn) => core.transactions.onRollback(tx, fn)),
          numbers: new InMemoryNumberAllocator(),
        }),
      ],
    }).compile();
    const intakes = moduleRef.get<IntakeService>(M1_TOKENS.intakes);
    const r = await intakes.submit(core.context({ actor: { roles: ['employee'] } }), {
      channel: 'web_form',
      receivedAt: '2027-03-04T14:00:00Z',
      summaryFree: 'SYNTH',
    });
    expect(r.intakeNumber).toBe('BIO-INT-2027-000001');
    expect(core.audit.all().some((e) => e.entityId === r.id)).toBe(true);
  });
});

// Contrôleurs REST de M1 (lots M1-13, M1-14, M1-15) assemblés sur le module Nest de M1 : chaque
// contrôleur se résout, porte sa permission et appelle son service. Données synthétiques.
import 'reflect-metadata';
import type { RequestContext } from '@biovigil/contracts';
import { M1_ROUTES } from '@biovigil/contracts/m1';
import { ROUTE_ACCESS_METADATA, attachRequestContext } from '@biovigil/identity/guard';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import {
  InMemoryIntakeAttachmentStore,
  InMemoryIntakeIngestLedger,
  InMemoryMailbox,
} from './intake/mailbox.js';
import { IntakeReceptionController } from './intake/intake.controller.js';
import { M1_CONTROLLERS } from './m1-icsr.controllers.js';
import { M1IcsrModule } from './m1-icsr.module.js';
import { syntheticMeddraZip } from './meddra/fixtures/synthetic.js';
import { MeddraController } from './meddra/meddra.controller.js';
import { InMemoryMeddraFileSource } from './meddra/meddra.service.js';
import { InMemoryMeddraStore } from './meddra/store.js';
import { MeddraUpversionController } from './meddra/upversion/upversion.controller.js';
import { RepositoryMeddraUsageSource } from './meddra/upversion/usage.js';
import { InMemoryIcsrMessageRepository } from './submission/message-store.js';
import { SYNTH_BIOMED_ORG, createM1TestBed } from './test-support/setup.js';

function req(ctx: RequestContext) {
  const r = {};
  attachRequestContext(r, {
    correlationId: ctx.correlationId,
    locale: ctx.locale,
    receivedAt: '2027-03-04T15:00:00.000Z' as never,
    actor: ctx.actor,
  });
  return r;
}

describe('Contrôleurs REST de M1', () => {
  it('se résolvent sur M1IcsrModule et appellent leurs services', async () => {
    const t = createM1TestBed();
    const files = new InMemoryMeddraFileSource();
    const moduleRef = await Test.createTestingModule({
      imports: [
        M1IcsrModule.forRoot({
          options: { biomedOrganizationId: SYNTH_BIOMED_ORG },
          platform: t.platform,
          repository: t.repo,
          numbers: t.numbers,
          meddra: {
            store: new InMemoryMeddraStore(),
            files,
            usage: new RepositoryMeddraUsageSource(t.repo, async () => ({
              caseIds: [],
              productIds: [],
            })),
          },
          intake: {
            mailbox: new InMemoryMailbox(),
            attachments: new InMemoryIntakeAttachmentStore(t.platform),
            ledger: new InMemoryIntakeIngestLedger(),
          },
          submission: {
            messages: new InMemoryIcsrMessageRepository(),
            m6: {
              create: () => Promise.reject(new Error('M6 non branché')),
            },
            documents: { deposit: () => Promise.reject(new Error('dépôt non branché')) },
            ackFiles: { read: () => Promise.reject(new Error('lecture non branchée')) },
          },
        }),
      ],
      controllers: [...M1_CONTROLLERS],
    }).compile();

    const intake = moduleRef.get(IntakeReceptionController);
    const ack = await intake.internalForm(
      {
        awareAt: '2027-03-04T13:00:00Z',
        reporter: { isSelf: true },
        products: [{ name: 'SYNTH Bio-Oxycodone' }],
        event: { description: 'SYNTH effet' },
      },
      req(t.as('employee')),
    );
    expect(ack.intakeNumber).toBe('BIO-INT-2027-000001');

    const meddra = moduleRef.get(MeddraController);
    const ids = (['en', 'fr'] as const).map((lang, i) => {
      const id = `019acb00-0000-7000-9000-00000000f00${i}` as never;
      files.put(id, { name: `SYNTH_${lang}.zip`, bytes: syntheticMeddraZip('29.1', lang) });
      return id;
    });
    const view = await meddra.load(
      { version: '29.1', fileIds: ids, languages: ['en', 'fr'], releasedAt: '2026-09-01' },
      req(t.as('admin_system')),
    );
    expect(view).toMatchObject({ version: '29.1', active: false });
    expect(
      await meddra.search({ q: 'head pain', version: '29.1' }, req(t.as('pv_specialist'))),
    ).toHaveLength(1);

    const upversion = moduleRef.get(MeddraUpversionController);
    const challenge = await upversion.challenge({ version: '29.1' }, req(t.as('pv_head')));
    expect(challenge.challengeId).toBeDefined();

    // Permissions des endpoints : celles du catalogue `M1_ROUTES` quand la route y figure.
    const access = (c: object, m: string) =>
      Reflect.getMetadata(ROUTE_ACCESS_METADATA, (c as Record<string, unknown>)[m] as object);
    const catalogue = (method: string, path: string) =>
      M1_ROUTES.find((r) => r.method === method && r.path === `/api/v1/m1${path}`)?.access;
    expect(access(intake, 'create')).toBe(catalogue('post', '/intakes'));
    expect(access(meddra, 'search')).toBe(catalogue('get', '/meddra/search'));
    expect(access(meddra, 'load')).toBe(catalogue('post', '/meddra/versions'));
    expect(access(upversion, 'activate')).toBe(
      catalogue('post', '/meddra/versions/{version}/activate'),
    );
    expect(access(upversion, 'challenge')).toBe(
      catalogue('post', '/meddra/versions/{version}/sign-challenge'),
    );
  });
});

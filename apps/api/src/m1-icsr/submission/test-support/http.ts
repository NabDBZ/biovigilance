/**
 * Application HTTP du bac à sable D2 : contrôleurs de M1 (`/api/v1/m1`) et module de M6
 * (`/api/v1/m6`) sur le banc D2 (simulacres de plateforme), garde des permissions et filtre
 * d'erreurs de la coquille. L'acteur est fourni par l'en-tête `x-test-actor` (JSON
 * `{id?, kind?, roles?, permissions?}`) : jamais en dehors des tests et du bac à sable.
 *
 * @packageDocumentation
 */
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_GUARD, HttpAdapterHost, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { RequestContext } from '@biovigil/contracts';
import type { As2Transport } from '@biovigil/gateway';
import {
  AUTHZ_SERVICE_TOKEN,
  PermissionGuard,
  attachRequestContext,
} from '@biovigil/identity/guard';
import { BiovigilExceptionFilter } from '../../../m0-core/errors/index.js';
import { M6SubmissionsModule } from '../../../m6-submissions/m6-submissions.module.js';
import {
  InMemoryIntakeAttachmentStore,
  InMemoryIntakeIngestLedger,
  InMemoryMailbox,
} from '../../intake/mailbox.js';
import { M1_CONTROLLERS } from '../../m1-icsr.controllers.js';
import { M1IcsrModule } from '../../m1-icsr.module.js';
import { InMemoryMeddraFileSource } from '../../meddra/meddra.service.js';
import { InMemoryMeddraStore } from '../../meddra/store.js';
import { PrismaMeddraStore } from '../../meddra/prisma-store.js';
import { RepositoryMeddraUsageSource } from '../../meddra/upversion/usage.js';
import { SYNTH_BIOMED_ORG } from '../../test-support/setup.js';
import type { D2TestBed } from './bed.js';

/** Application D2 démarrée. */
export interface D2App {
  app: NestFastifyApplication;
  url: string;
  meddraFiles: InMemoryMeddraFileSource;
  /** En-tête d'acteur d'un contexte du banc (identifiant stable : signatures). */
  actorHeader(ctx: RequestContext): string;
  close(): Promise<void>;
}

/** Démarre l'application D2 sur un port libre de la boucle locale. */
export async function startD2App(t: D2TestBed, transport?: As2Transport): Promise<D2App> {
  const meddraFiles = new InMemoryMeddraFileSource();
  @Module({
    providers: [
      { provide: AUTHZ_SERVICE_TOKEN, useValue: t.core.authz },
      { provide: APP_GUARD, useClass: PermissionGuard },
    ],
  })
  class D2AuthModule {}

  @Module({
    imports: [
      D2AuthModule,
      M1IcsrModule.forRoot({
        options: { biomedOrganizationId: SYNTH_BIOMED_ORG },
        platform: t.platform,
        repository: t.repo,
        numbers: t.numbers,
        flagSource: t.flagSource,
        meddra: {
          store: t.prisma ? new PrismaMeddraStore(t.prisma) : new InMemoryMeddraStore(),
          files: meddraFiles,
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
        submission: t.submissionDeps,
      }),
      M6SubmissionsModule.forRoot({
        platform: t.m6Platform,
        store: t.m6Store,
        systemContext: t.system,
        services: t.m6,
        ...(transport ? { transport } : {}),
      }),
    ],
    controllers: [...M1_CONTROLLERS],
  })
  class D2RootModule {}

  const app = await NestFactory.create<NestFastifyApplication>(D2RootModule, new FastifyAdapter(), {
    logger: ['error'],
    abortOnError: false,
  });
  app.useGlobalFilters(new BiovigilExceptionFilter(app.get(HttpAdapterHost)));
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', (req, _reply, done) => {
    const header = req.headers['x-test-actor'];
    const input =
      typeof header === 'string'
        ? (JSON.parse(header) as Parameters<typeof t.core.actor>[0])
        : undefined;
    attachRequestContext(req.raw, {
      correlationId: 'd2-sandbox',
      locale: 'fr',
      receivedAt: t.clock.now().toISOString() as never,
      ...(input ? { actor: t.core.actor(input) } : {}),
    });
    done();
  });
  await app.init();
  await fastify.ready();
  await app.listen(0, '127.0.0.1');
  const address = fastify.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    app,
    url: `http://127.0.0.1:${port}`,
    meddraFiles,
    actorHeader: (ctx) =>
      JSON.stringify({
        id: ctx.actor.id,
        kind: ctx.actor.kind,
        roles: [...ctx.actor.roles],
        ...(ctx.actor.kind === 'service' ? { permissions: [...ctx.actor.permissions] } : {}),
      }),
    close: () => app.close(),
  };
}

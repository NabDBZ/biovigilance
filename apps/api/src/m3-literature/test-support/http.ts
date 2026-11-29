/**
 * Application HTTP de test de M3 (Nest + Fastify, boucle locale) : module M3 monté sur le banc
 * d'essai, garde des permissions de M0 (`PermissionGuard`), filtre d'erreurs de l'API, acteur
 * fourni par l'en-tête de test `x-test-actor` (JSON `ActorInput`). Modèle : M6.
 *
 * @packageDocumentation
 */
import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_GUARD, HttpAdapterHost, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  AUTHZ_SERVICE_TOKEN,
  PermissionGuard,
  attachRequestContext,
} from '@biovigil/identity/guard';
import { BiovigilExceptionFilter } from '../../m0-core/errors/index.js';
import { M3LiteratureModule } from '../m3-literature.module.js';
import type { M3TestBed } from './setup.js';

/** Application de test démarrée. */
export interface M3TestApp {
  app: NestFastifyApplication;
  url: string;
  close(): Promise<void>;
}

/** Démarre l'application HTTP de test sur un port libre. */
export async function startM3TestApp(t: M3TestBed): Promise<M3TestApp> {
  @Module({
    providers: [
      { provide: AUTHZ_SERVICE_TOKEN, useValue: t.core.authz },
      { provide: APP_GUARD, useClass: PermissionGuard },
    ],
  })
  class TestAuthModule {}

  @Module({
    imports: [
      TestAuthModule,
      M3LiteratureModule.forRoot({
        platform: t.platform,
        store: t.store,
        systemContext: t.system,
        services: t,
      }),
    ],
  })
  class TestRootModule {}

  const app = await NestFactory.create<NestFastifyApplication>(
    TestRootModule,
    new FastifyAdapter(),
    {
      logger: ['error'],
      abortOnError: false,
    },
  );
  app.useGlobalFilters(new BiovigilExceptionFilter(app.get(HttpAdapterHost)));
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', (req, _reply, done) => {
    const header = req.headers['x-test-actor'];
    const input =
      typeof header === 'string'
        ? (JSON.parse(header) as Parameters<typeof t.core.actor>[0])
        : undefined;
    attachRequestContext(req.raw, {
      correlationId: 'test-corr',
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
  return { app, url: `http://127.0.0.1:${port}`, close: () => app.close() };
}

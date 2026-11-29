/**
 * Application HTTP de test de M4 (Nest + Fastify sur la boucle locale) : module M4 monté sur le
 * banc d'essai, garde des permissions de M0, filtre d'erreurs de l'API, acteur fourni par
 * l'en-tête de test `x-test-actor` (JSON `ActorInput`). Données synthétiques.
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
import { M4RecallsModule } from '../m4-recalls.module.js';
import type { M4TestBed } from './setup.js';

/** Application de test démarrée. */
export interface M4TestApp {
  url: string;
  /** Requête JSON avec l'acteur du contexte donné (rôles). */
  call(
    method: string,
    path: string,
    roles: string[] | null,
    body?: unknown,
  ): Promise<{ status: number; json: unknown }>;
  close(): Promise<void>;
}

/** Démarre l'application HTTP de test sur un port libre. */
export async function startM4TestApp(t: M4TestBed): Promise<M4TestApp> {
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
      M4RecallsModule.forRoot({
        platform: t.platform,
        store: t.store,
        numbers: { next: async () => 'unused' } as never,
        systemContext: t.system,
        services: t,
      }),
    ],
  })
  class TestRootModule {}

  const app = await NestFactory.create<NestFastifyApplication>(
    TestRootModule,
    new FastifyAdapter(),
    { logger: ['error'], abortOnError: false },
  );
  app.useGlobalFilters(new BiovigilExceptionFilter(app.get(HttpAdapterHost)));
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook('onRequest', (req, _reply, done) => {
    const header = req.headers['x-test-actor'];
    const roles = typeof header === 'string' ? (JSON.parse(header) as string[]) : undefined;
    attachRequestContext(req.raw, {
      correlationId: 'test-corr',
      locale: 'fr',
      receivedAt: t.clock.now().toISOString() as never,
      ...(roles ? { actor: t.as(...roles).actor } : {}),
    });
    done();
  });
  await app.init();
  await fastify.ready();
  await app.listen(0, '127.0.0.1');
  const address = fastify.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const url = `http://127.0.0.1:${port}`;
  return {
    url,
    call: async (method, path, roles, body) => {
      const res = await fetch(`${url}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(roles ? { 'x-test-actor': JSON.stringify(roles) } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      return { status: res.status, json: text ? (JSON.parse(text) as unknown) : null };
    },
    close: () => app.close(),
  };
}

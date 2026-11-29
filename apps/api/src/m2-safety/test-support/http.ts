/**
 * Application HTTP de test de M2 (Nest + Fastify, boucle locale) : module M2 monté sur le banc
 * d'essai, garde des permissions de M0, filtre d'erreurs de l'API et acteur fourni par l'en-tête
 * de test `x-test-actor` (JSON `ActorInput`).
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
import { M2SafetyModule } from '../m2-safety.module.js';
import type { M2TestBed } from './setup.js';

/** Application de test démarrée. */
export interface M2TestApp {
  url: string;
  /** Requête JSON avec l'acteur donné (rôles, identité facultative). */
  call(
    method: string,
    path: string,
    actor: { roles: string[]; id?: string },
    body?: unknown,
  ): Promise<{ status: number; body: Record<string, unknown> }>;
  close(): Promise<void>;
}

/** Démarre l'application HTTP de test sur un port libre. */
export async function startM2TestApp(t: M2TestBed): Promise<M2TestApp> {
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
      M2SafetyModule.forRoot({ platform: t.platform, store: t.store, services: t }),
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
  const url = `http://127.0.0.1:${port}`;
  return {
    url,
    async call(method, path, actor, body) {
      const res = await fetch(`${url}${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          'x-test-actor': JSON.stringify(actor),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await res.text();
      return {
        status: res.status,
        body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
      };
    },
    close: () => app.close(),
  };
}

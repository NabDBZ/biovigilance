import 'reflect-metadata';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BiovigilError, type RequestContext } from '@biovigil/contracts';
import { sha256Hex } from '../bytes.js';
import { LocalFsObjectBackend } from '../local-backend.js';
import { FilesModule } from '../nest/index.js';
import { PrismaObjectStore } from '../object-store.js';
import { SpyAudit, createMigratedDb, hasDatabase, userContext, type ScratchDb } from './helpers.js';

/** Résolveur synthétique : en-tête `x-test-permissions` ; sans en-tête, pas de session. */
function resolveContext(req: unknown): RequestContext {
  const headers = (req as { headers: Record<string, string | undefined> }).headers;
  const perms = headers['x-test-permissions'];
  if (perms === undefined) throw new BiovigilError('FORBIDDEN', 'errors.auth.session_required');
  return userContext(perms ? perms.split(',') : []);
}

describe.skipIf(!hasDatabase)('FilesModule — POST /files et GET /files/{id}/download-url', () => {
  let db: ScratchDb;
  let prisma: PrismaClient;
  let app: INestApplication;
  let root: string;
  let audit: SpyAudit;

  beforeAll(async () => {
    db = await createMigratedDb('nest');
    prisma = new PrismaClient({ datasourceUrl: db.url });
    root = await mkdtemp(path.join(os.tmpdir(), 'biovigil-m018-nest-'));
    audit = new SpyAudit();
    const backend = new LocalFsObjectBackend({
      root,
      bucket: 'biovigil-test',
      signingKey: 'cle-de-test-synthetique-non-secrete-0123456789',
      publicBaseUrl: 'http://localhost/api/v1/m0/files/local',
    });
    const store = new PrismaObjectStore({ prisma, backend, audit });
    const moduleRef = await Test.createTestingModule({
      imports: [FilesModule.forRoot({ store, resolveContext })],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1/m0');
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await db?.drop();
    await rm(root, { recursive: true, force: true });
  });

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];

  it('REQ-M0-040 : téléverse un fichier (201, {fileId, sha256}), puis le télécharge par URL signée auditée', async () => {
    const content = Buffer.from('contenu synthétique téléversé');
    const up = await request(server())
      .post('/api/v1/m0/files')
      .set('x-test-permissions', '')
      .attach('file', content, { filename: 'synthetique.txt', contentType: 'text/plain' });
    expect(up.status).toBe(201);
    expect(up.body).toEqual({ fileId: expect.any(String), sha256: sha256Hex(content) });

    const denied = await request(server())
      .get(`/api/v1/m0/files/${up.body.fileId}/download-url`)
      .set('x-test-permissions', '');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');

    const ok = await request(server())
      .get(`/api/v1/m0/files/${up.body.fileId}/download-url`)
      .set('x-test-permissions', 'core.document.read');
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ url: expect.any(String), expiresAt: expect.any(String) });
    expect(audit.records.some((r) => r.input.action === 'export')).toBe(true);

    const url = new URL(ok.body.url as string);
    const dl = await request(server())
      .get(`${url.pathname}${url.search}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(dl.status).toBe(200);
    expect(dl.headers['x-content-sha256']).toBe(sha256Hex(content));
    expect(Buffer.compare(dl.body as Buffer, content)).toBe(0);

    const forged = await request(server()).get(
      `${url.pathname}${url.search.replace(/sig=[0-9a-f]+/, `sig=${'0'.repeat(64)}`)}`,
    );
    expect(forged.status).toBe(403);
  });

  it('refuse sans session, sans fichier, ou avec un identifiant invalide', async () => {
    const noSession = await request(server())
      .post('/api/v1/m0/files')
      .attach('file', Buffer.from('x'), 'x.txt');
    expect(noSession.status).toBe(403);
    const noFile = await request(server()).post('/api/v1/m0/files').set('x-test-permissions', '');
    expect(noFile.status).toBe(400);
    const badId = await request(server())
      .get('/api/v1/m0/files/pas-un-uuid/download-url')
      .set('x-test-permissions', 'core.document.read');
    expect(badId.status).toBe(400);
    const unknown = await request(server())
      .get('/api/v1/m0/files/0190b000-0000-7000-8000-00000000dead/download-url')
      .set('x-test-permissions', 'core.document.read');
    expect(unknown.status).toBe(404);
  });
});

/**
 * Intercepteur de téléversement (chemin Fastify) et filtre d'erreurs du module des fichiers :
 * fichier reçu, taille dépassée (413), erreurs inattendues sans message (aucune PII).
 */
import { HttpException, PayloadTooLargeException, type ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { BiovigilError } from '@biovigil/contracts';
import { BiovigilErrorFilter } from '../nest/error.filter.js';
import { MultipartFileInterceptor, uploadedFileOf } from '../nest/multipart.js';

function contextOf(req: unknown): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

function fastifyRequest(part: (() => Promise<unknown>) | undefined, multipart = true) {
  return {
    isMultipart: () => multipart,
    file: async () => (part ? part() : undefined),
  };
}

describe('MultipartFileInterceptor (Fastify)', () => {
  const next = { handle: () => of('suite') };

  it('fichier reçu : tampon, type, nom et taille exposés à `uploadedFileOf`', async () => {
    const req = fastifyRequest(async () => ({
      mimetype: 'text/plain',
      filename: 'fictif.txt',
      file: { truncated: false },
      toBuffer: async () => Buffer.from('contenu synthétique'),
    }));
    const out = await new MultipartFileInterceptor().intercept(contextOf(req), next);
    expect(await new Promise((r) => out.subscribe(r))).toBe('suite');
    expect(uploadedFileOf(req)).toMatchObject({
      mimetype: 'text/plain',
      originalname: 'fictif.txt',
      size: Buffer.byteLength('contenu synthétique'),
    });
  });

  it('fichier tronqué ou limite Fastify dépassée : 413 ; autre erreur propagée telle quelle', async () => {
    const interceptor = new MultipartFileInterceptor();
    const truncated = fastifyRequest(async () => ({
      mimetype: 'text/plain',
      filename: 'gros.txt',
      file: { truncated: true },
      toBuffer: async () => Buffer.alloc(1),
    }));
    await expect(interceptor.intercept(contextOf(truncated), next)).rejects.toBeInstanceOf(
      PayloadTooLargeException,
    );
    for (const code of ['FST_REQ_FILE_TOO_LARGE', 'FST_FILES_LIMIT']) {
      const req = fastifyRequest(async () => {
        throw Object.assign(new Error('limite'), { code });
      });
      await expect(interceptor.intercept(contextOf(req), next)).rejects.toBeInstanceOf(
        PayloadTooLargeException,
      );
    }
    const broken = fastifyRequest(async () => {
      throw new Error('flux interrompu');
    });
    await expect(interceptor.intercept(contextOf(broken), next)).rejects.toThrow('flux interrompu');
  });

  it('requête non multipart ou sans partie : aucun fichier, la requête continue', async () => {
    for (const req of [fastifyRequest(undefined, false), fastifyRequest(undefined, true)]) {
      await new MultipartFileInterceptor().intercept(contextOf(req), next);
      expect(uploadedFileOf(req)).toBeUndefined();
    }
  });

  it('uploadedFileOf : fichier Multer, objets sans fichier', () => {
    const multer = { buffer: Buffer.from('x'), mimetype: 'a/b', originalname: 'x', size: 1 };
    expect(uploadedFileOf({ file: multer })).toBe(multer);
    expect(uploadedFileOf({ file: 'texte' })).toBeUndefined();
    expect(uploadedFileOf(null)).toBeUndefined();
    expect(uploadedFileOf('requête')).toBeUndefined();
  });
});

describe('BiovigilErrorFilter', () => {
  function host(headers: Record<string, string | string[]>, kind: 'express' | 'fastify') {
    const sent: { status?: number; body?: unknown } = {};
    const res = {
      status(code: number) {
        sent.status = code;
        const send = (body: unknown) => {
          sent.body = body;
        };
        return kind === 'express' ? { json: send, send } : { send };
      },
    };
    return {
      sent,
      host: {
        switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ headers }) }),
      } as never,
    };
  }

  it('BiovigilError : statut du code et corps normalisé avec l’identifiant de corrélation', () => {
    const { sent, host: h } = host({ 'x-correlation-id': ['corr-1', 'corr-2'] }, 'express');
    new BiovigilErrorFilter().catch(new BiovigilError('NOT_FOUND', 'errors.storage.not_found'), h);
    expect(sent.status).toBe(404);
    expect(sent.body).toMatchObject({ error: { code: 'NOT_FOUND', correlationId: 'corr-1' } });
  });

  it('HttpException : 413 → VALIDATION, autre → HTTP (réponse Fastify `send`)', () => {
    const big = host({}, 'fastify');
    new BiovigilErrorFilter().catch(new PayloadTooLargeException(), big.host);
    expect(big.sent).toEqual({
      status: 413,
      body: { error: { code: 'VALIDATION', correlationId: 'unknown' } },
    });
    const other = host({ 'x-correlation-id': 'c' }, 'fastify');
    new BiovigilErrorFilter().catch(new HttpException('refus', 405), other.host);
    expect(other.sent).toEqual({
      status: 405,
      body: { error: { code: 'HTTP', correlationId: 'c' } },
    });
  });

  it('erreur inattendue : 500 sans son message', () => {
    const { sent, host: h } = host({}, 'express');
    new BiovigilErrorFilter().catch(new Error('Détail synthétique sensible'), h);
    expect(sent).toEqual({
      status: 500,
      body: { error: { code: 'INTERNAL', correlationId: 'unknown' } },
    });
    expect(JSON.stringify(sent.body)).not.toContain('sensible');
  });
});

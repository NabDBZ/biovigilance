import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { entityRefSchema, jsonValueSchema, type ApiRouteDef } from '../src/index.js';
import { generateOpenApiDocument } from '../src/openapi.js';

describe('openapi', () => {
  it('génère un document avec la route, l’accès et la réponse d’erreur par défaut', () => {
    const route: ApiRouteDef = {
      module: 'm0',
      method: 'post',
      path: '/api/v1/m0/things/{id}',
      operationId: 'createThing',
      summary: 'Créer une chose',
      access: 'core.document.create',
      request: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ entity: entityRefSchema, data: jsonValueSchema }),
      },
      responses: [{ status: 201, description: 'Créée', schema: z.object({ ok: z.boolean() }) }],
      events: ['core.document.created'],
    };
    const doc = generateOpenApiDocument([route], { title: 'Test', version: '0.0.0' });
    const op = doc.paths['/api/v1/m0/things/{id}']?.post as Record<string, unknown> | undefined;
    expect(op).toBeDefined();
    expect(op?.['x-biovigil-access']).toBe('core.document.create');
    expect(op?.['x-biovigil-events']).toEqual(['core.document.created']);
    expect(Object.keys((op?.responses as object) ?? {})).toEqual(['201', 'default']);
  });
});

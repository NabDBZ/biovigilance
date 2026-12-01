import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkVersionBump,
  diffOpenApi,
  diffSurface,
  parseContractRequest,
  planContractRequestSync,
  releasedPayload,
  type OpenApiLike,
} from '../src/contract-diff.js';

const doc = (over: Partial<OpenApiLike> = {}): OpenApiLike => ({
  info: { version: '0.3.0' },
  paths: {
    '/items': {
      get: {
        parameters: [{ name: 'q', in: 'query' }],
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id', 'status'],
                  properties: {
                    id: { type: 'string' },
                    status: { type: 'string', enum: ['a', 'b'] },
                  },
                },
              },
            },
          },
        },
      },
      post: {
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: { name: { type: 'string' } },
              },
            },
          },
        },
        responses: { '201': {} },
      },
    },
  },
  ...over,
});

describe('M0-51 — différence de contrats', () => {
  it('@REQ-M0-002 un changement incompatible simulé fait échouer la barrière sans version majeure', () => {
    const head = doc();
    delete head.paths!['/items']!.get; // route retirée
    const changes = diffOpenApi(doc(), head);
    expect(changes).toContainEqual(
      expect.objectContaining({ breaking: true, message: 'route retirée' }),
    );
    expect(checkVersionBump('1.2.0', '1.3.0', changes).ok).toBe(false);
    expect(checkVersionBump('1.2.0', '2.0.0', changes).ok).toBe(true);
    // Avant 1.0.0 : la mineure tient lieu de majeure.
    expect(checkVersionBump('0.3.0', '0.3.1', changes).ok).toBe(false);
    expect(checkVersionBump('0.3.0', '0.4.0', changes).ok).toBe(true);
  });

  it('classe les changements de schéma selon la direction (requête / réponse)', () => {
    const head = doc();
    const get = head.paths!['/items']!.get!;
    const resp = get.responses!['200']!.content!['application/json']!.schema!;
    resp.properties!.status!.enum = ['a', 'b', 'c']; // enum élargi en réponse : incompatible
    delete resp.properties!.id; // propriété retirée en réponse
    const post = head.paths!['/items']!.post!.requestBody!.content!['application/json']!.schema!;
    post.required = ['name', 'extra'];
    post.properties!.extra = { type: 'string' }; // requis ajouté en requête
    get.parameters!.push({ name: 'page', in: 'query' }); // facultatif : compatible
    const changes = diffOpenApi(doc(), head);
    const breaking = changes.filter((c) => c.breaking).map((c) => c.message);
    expect(breaking).toEqual(
      expect.arrayContaining([
        "valeurs d'enum ajoutées : c",
        'propriété retirée',
        'propriété requise ajoutée',
      ]),
    );
    expect(changes.some((c) => !c.breaking && c.message.includes('paramètre ajouté'))).toBe(true);
  });

  it('un ajout compatible exige une mineure ; aucun changement : aucune exigence', () => {
    const head = doc();
    head.paths!['/new'] = { get: { responses: { '200': {} } } };
    const changes = diffOpenApi(doc(), head);
    expect(changes.every((c) => !c.breaking)).toBe(true);
    expect(checkVersionBump('0.3.0', '0.3.1', changes)).toMatchObject({
      ok: false,
      required: 'minor',
    });
    expect(checkVersionBump('0.3.0', '0.4.0', changes).ok).toBe(true);
    expect(checkVersionBump('0.3.0', '0.3.0', diffOpenApi(doc(), doc()))).toMatchObject({
      ok: true,
      required: 'none',
    });
  });

  it('surface publique TS : un export retiré est incompatible ; charge utile de `core.contracts.released`', () => {
    const changes = diffSurface({ a: 'function', b: 'const' }, { a: 'function', c: 'const' });
    expect(changes.filter((c) => c.breaking)).toHaveLength(1);
    expect(releasedPayload('0.4.0', 'CHANGELOG.md', changes)).toEqual({
      version: '0.4.0',
      changelogUrl: 'CHANGELOG.md',
      breaking: true,
    });
  });

  it('synchronise les demandes de contrat avec la table ContractRequest', () => {
    const dir = path.resolve(__dirname, '../../../docs/contract-requests');
    const files = readdirSync(dir)
      .filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f))
      .map((f) =>
        parseContractRequest(
          `docs/contract-requests/${f}`,
          readFileSync(path.join(dir, f), 'utf8'),
        ),
      );
    expect(files.length).toBeGreaterThan(10);
    expect(files.every((f) => f.date !== null)).toBe(true);
    const first = files[0]!;
    const plan = planContractRequestSync(files, [
      { slug: first.slug, status: 'proposed', decision: null },
    ]);
    expect(plan.create).toHaveLength(files.length - 1);
    const decided = parseContractRequest(
      'docs/contract-requests/2026-01-01-m1-x.md',
      '- **Demandeur** : M1\n- **Décision** : AM\n',
    );
    expect(decided).toMatchObject({ requestingModule: 'm1', decision: 'AM' });
    expect(
      planContractRequestSync(
        [decided],
        [{ slug: decided.slug, status: 'proposed', decision: null }],
      ).decide,
    ).toHaveLength(1);
  });
});

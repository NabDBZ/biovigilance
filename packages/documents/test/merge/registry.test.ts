import {
  isBiovigilError,
  type EntityRef,
  type MergeFieldProvider,
  type RequestContext,
  type UUID,
} from '@biovigil/contracts';
import { hasMessage } from '@biovigil/i18n';
import { describe, expect, it } from 'vitest';
import {
  collectMergeFieldKeys,
  createM0MergeFieldProviders,
  formatInstantDate,
  formatIsoDate,
  isMergeFieldKey,
  MergeFieldRegistry,
  namespaceOfKey,
} from '../../src/merge/index.js';
import { renderDocx } from '../../src/render/docx/index.js';
import { openDocx } from '../render/docx/helpers.js';
import { IDS, syntheticSources } from './synthetic-sources.js';

const ctx: RequestContext = {
  actor: {
    kind: 'user',
    id: IDS.user,
    roles: ['regulatory_affairs'],
    permissions: new Set(['core.document.edit']),
  },
  locale: 'fr',
  correlationId: 'test-merge',
};

const ref = (type: string, id: UUID): EntityRef => ({ module: 'm0', type, id });

const ENTITIES = {
  org: ref('organization', IDS.org),
  product: ref('product', IDS.product),
  presentation: ref('product_presentation', IDS.presentation),
  authorization: ref('authorization', IDS.authorization),
  person: ref('organization', IDS.org),
  doc: ref('document_version', IDS.version),
  sys: ref('user', IDS.user),
};

function registry(sources = syntheticSources()) {
  const r = new MergeFieldRegistry();
  for (const p of createM0MergeFieldProviders(sources)) r.register(p);
  return r;
}

async function caught(promise: Promise<unknown>) {
  return promise.then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe('Registre des champs fusionnés (M0-30)', () => {
  it('les 7 espaces de noms de M0 (§10.2) sont déclarés, avec libellés FR et EN', () => {
    const r = registry();
    const namespaces = [...new Set(r.list().map((f) => f.namespace))].sort();
    expect(namespaces).toEqual([
      'authorization',
      'doc',
      'org',
      'person',
      'presentation',
      'product',
      'sys',
    ]);
    expect(r.list().map((f) => f.key)).toEqual(
      expect.arrayContaining([
        'org.legal_name',
        'org.name_on_rsd_licence',
        'org.neq',
        'org.del_number',
        'org.address.full',
        'product.brand_name',
        'product.substances',
        'product.rsd_schedule_label',
        'product.rsd_symbol',
        'presentation.din',
        'presentation.din_status_label',
        'presentation.market_date',
        'authorization.type_label',
        'authorization.expires_at',
        'person.rp.full_name',
        'person.qp.title',
        'person.pv_head.full_name',
        'person.privacy_officer.full_name',
        'doc.number',
        'doc.effective_at',
        'sys.today',
        'sys.user.display_name',
      ]),
    );
    for (const field of r.list()) {
      for (const locale of ['fr', 'en'] as const) {
        expect(hasMessage(locale, field.labelKey), `${locale}:${field.labelKey}`).toBe(true);
      }
    }
  });

  it('refuse un espace de noms en double, une clé hors espace ou mal formée', () => {
    const r = registry();
    const base: MergeFieldProvider = {
      namespace: 'product',
      fields: [],
      resolve: async () => ({}),
    };
    expect(() => r.register(base)).toThrow(/déjà déclaré/);
    expect(() =>
      new MergeFieldRegistry().register({
        ...base,
        namespace: 'icsr',
        fields: [{ key: 'product.x', labelKey: 'm1.x', type: 'text', pii: false }],
      }),
    ).toThrow(/hors de l'espace/);
    expect(() =>
      new MergeFieldRegistry().register({
        ...base,
        namespace: 'icsr',
        fields: [
          { key: 'icsr.a', labelKey: 'm1.a', type: 'text', pii: false },
          { key: 'icsr.a', labelKey: 'm1.a', type: 'text', pii: false },
        ],
      }),
    ).toThrow(/déjà déclarée/);
    expect(() => new MergeFieldRegistry().register({ ...base, namespace: 'Bad-NS' })).toThrow(
      /invalide/,
    );
    expect(isMergeFieldKey('product.brand_name')).toBe(true);
    expect(isMergeFieldKey('product')).toBe(false);
    expect(namespaceOfKey('person.rp.full_name')).toBe('person');
  });

  it('résout les clés en instantané {value, sourceRef, resolvedAt} dans la langue du document', async () => {
    const r = registry();
    const keys = r.list().map((f) => f.key);
    const { snapshot, unresolved } = await r.resolve(ctx, {
      keys,
      entities: ENTITIES,
      locale: 'fr',
      confidentiality: 'internal',
    });
    expect(snapshot['product.brand_name']).toEqual({
      value: 'SYNTHÉTAMINE (synthétique)',
      sourceRef: ENTITIES.product,
      resolvedAt: '2026-11-28T15:30:00.000Z',
    });
    expect(snapshot['product.substances']?.value).toBe('synthétamine, fictimorphone');
    expect(snapshot['product.rsd_schedule_label']?.value).toBe('Annexe 1 — stupéfiant');
    expect(snapshot['product.rsd_symbol']?.value).toBe('N');
    expect(snapshot['product.sterile']?.value).toBe('Non');
    expect(snapshot['presentation.din']?.value).toBe('99000001');
    expect(snapshot['presentation.din_status_label']?.value).toBe('Commercialisé');
    expect(snapshot['presentation.market_date']?.value).toBe('1 mars 2026');
    expect(snapshot['authorization.type_label']?.value).toBe(
      'Identification numérique de drogue (DIN)',
    );
    expect(snapshot['org.name_on_rsd_licence']?.value).toBe('Biomed (synthétique)');
    expect(snapshot['org.address.full']?.value).toBe('1 rue Synthétique, Québec QC, G1A 0A0, CA');
    expect(snapshot['person.pv_head.full_name']?.value).toBe('Personne Synthétique');
    expect(snapshot['doc.effective_at']?.value).toBe('1 décembre 2026');
    expect(snapshot['sys.today']?.value).toBe('28 novembre 2026');
    expect(snapshot['sys.user.display_name']?.value).toBe('Utilisateur synthétique');
    // Non résolus : valeurs absentes des référentiels synthétiques (bloquent la soumission).
    expect(unresolved).toEqual([
      'authorization.expires_at',
      'org.del_number',
      'person.privacy_officer.full_name',
      'person.privacy_officer.title',
      'person.qp.full_name',
      'person.qp.title',
      'person.rp.full_name',
      'person.rp.title',
      'product.storage_condition',
    ]);

    const en = await r.resolve(ctx, {
      keys: ['product.substances', 'product.sterile', 'presentation.market_date', 'sys.today'],
      entities: ENTITIES,
      locale: 'en',
      confidentiality: 'internal',
    });
    expect(en.snapshot['product.sterile']?.value).toBe('No');
    expect(en.snapshot['presentation.market_date']?.value).toBe('March 1, 2026');
    expect(en.snapshot['sys.today']?.value).toBe('November 28, 2026');
  });

  it('sans entité de contexte, les champs de l’espace restent non résolus', async () => {
    const { snapshot, unresolved } = await registry().resolve(ctx, {
      keys: ['product.brand_name'],
      entities: {},
      locale: 'fr',
      confidentiality: 'internal',
    });
    expect(snapshot).toEqual({});
    expect(unresolved).toEqual(['product.brand_name']);
  });

  it('une clé inconnue est refusée (VALIDATION)', async () => {
    const error = await caught(
      registry().resolve(ctx, {
        keys: ['product.inexistant'],
        entities: ENTITIES,
        locale: 'fr',
        confidentiality: 'internal',
      }),
    );
    expect(isBiovigilError(error)).toBe(true);
    expect(error).toMatchObject({
      code: 'VALIDATION',
      i18nKey: 'core.documents.errors.unknownMergeField',
    });
  });

  it('@REQ-M0-060 un champ PII n’est permis que dans un document restricted_pii', async () => {
    const r = new MergeFieldRegistry().register({
      namespace: 'icsr',
      fields: [{ key: 'icsr.patient_initials', labelKey: 'm1.x', type: 'text', pii: true }],
      resolve: async (_c, entity) => ({
        'icsr.patient_initials': { value: 'X.Y.', sourceRef: entity, asOf: '2026-11-28T00:00:00Z' },
      }),
    });
    expect(r.list({ confidentiality: 'internal' })).toEqual([]);
    expect(r.list({ confidentiality: 'restricted_pii' })).toHaveLength(1);
    const entities = { icsr: ref('icsr_case', IDS.version) };
    const error = await caught(
      r.resolve(ctx, {
        keys: ['icsr.patient_initials'],
        entities,
        locale: 'fr',
        confidentiality: 'confidential',
      }),
    );
    expect(error).toMatchObject({
      code: 'FORBIDDEN',
      i18nKey: 'core.documents.errors.piiMergeField',
    });
    const ok = await r.resolve(ctx, {
      keys: ['icsr.patient_initials'],
      entities,
      locale: 'fr',
      confidentiality: 'restricted_pii',
    });
    expect(ok.unresolved).toEqual([]);
  });

  it('@REQ-M0-034 @REQ-M0-037 les champs figés à la soumission ne suivent pas le référentiel', async () => {
    const sources = syntheticSources();
    const r = registry(sources);
    const content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'DIN : ' },
            { type: 'mergeField', attrs: { key: 'presentation.din' } },
          ],
        },
      ],
    };
    const keys = collectMergeFieldKeys(content);
    expect(keys).toEqual(['presentation.din']);
    const frozen = await r.resolve(ctx, {
      keys,
      entities: ENTITIES,
      locale: 'fr',
      confidentiality: 'internal',
    });
    // Le DIN change dans le référentiel après la soumission en revue.
    sources.presentation = { ...sources.presentation, din: '99000009' };
    const live = await r.resolve(ctx, {
      keys,
      entities: ENTITIES,
      locale: 'fr',
      confidentiality: 'internal',
    });
    expect(live.snapshot['presentation.din']?.value).toBe('99000009');

    const docx = await renderDocx({
      content,
      meta: {
        number: 'BIO-SOP-PV-001',
        version: '1.0',
        status: 'in_review',
        title: 'Procédure synthétique',
        language: 'fr',
      },
      mergeSnapshot: frozen.snapshot,
    });
    const opened = await openDocx(docx.bytes);
    expect(opened.html).toBe('<p>DIN : 99000001</p>');
    expect(frozen.snapshot['presentation.din']).toMatchObject({
      value: '99000001',
      sourceRef: ENTITIES.presentation,
      resolvedAt: '2026-11-28T15:30:00.000Z',
    });
  });

  it('mise en forme des dates : civile (UTC) et instant (heure de l’Est)', () => {
    expect(formatIsoDate(undefined, 'fr')).toBeNull();
    expect(formatIsoDate('2026-02-28', 'fr')).toBe('28 février 2026');
    // 03:00 UTC le 1er décembre = 30 novembre en heure de l'Est.
    expect(formatInstantDate('2026-12-01T03:00:00Z', 'fr')).toBe('30 novembre 2026');
    expect(formatInstantDate(undefined, 'en')).toBeNull();
  });
});

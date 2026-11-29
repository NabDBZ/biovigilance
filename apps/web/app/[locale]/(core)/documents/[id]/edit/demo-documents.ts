/**
 * Documents **synthétiques** de démonstration de l'éditeur (lot M0-30), en attendant le dépôt
 * documentaire (M0-23) et l'intégration complète de l'écran E7 (M0-35, propriétaire de
 * `documents/**`) : aucune donnée réelle (produits fictifs, DIN `99xxxxxx`).
 *
 * Les valeurs des champs viennent du vrai registre `MergeFieldRegistry` et des fournisseurs M0,
 * branchés sur des sources synthétiques ; la version signée lit son instantané figé.
 */
import type {
  DocumentVersionStatus,
  EntityRef,
  Locale,
  RequestContext,
  UUID,
} from '@biovigil/contracts';
import {
  createM0MergeFieldProviders,
  MergeFieldRegistry,
  type M0MergeSources,
  type MergeSnapshot,
} from '@biovigil/documents/merge';
import type { EditorContentJson as JSONContent } from '@biovigil/documents/editor';

const id = (n: number) => `0190a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;

const IDS = {
  org: id(0xb001),
  product: id(0x7001),
  substance: id(0x5001),
  presentation: id(0x7101),
  version: id(0xd001),
  user: id(0xe001),
};

/** Horloge figée de la démonstration (rendu reproductible). */
const DEMO_NOW = new Date('2026-11-28T15:00:00Z');

const sources: M0MergeSources = {
  getOrganization: async () => ({
    id: IDS.org,
    legalName: 'Biomed (synthétique)',
    address: { line1: '1 rue Synthétique', city: 'Québec', province: 'QC', country: 'CA' },
    countryCode: 'CA',
    provinceCode: 'QC',
    roles: ['biomed'],
  }),
  getProduct: async () => ({
    id: IDS.product,
    brandName: 'SYNTHÉTAMINE (synthétique)',
    dosageForm: 'comprimé',
    route: 'orale',
    sterile: false,
    status: 'marketed',
    substanceIds: [IDS.substance],
    presentations: [],
  }),
  getSubstance: async () => ({
    id: IDS.substance,
    innFr: 'synthétamine',
    innEn: 'synthetamine',
    rsdSchedule: 'none',
    symbol: 'none',
  }),
  getPresentation: async () => ({
    id: IDS.presentation,
    productId: IDS.product,
    strength: '10 mg',
    din: '99000001',
    dinStatus: 'marketed',
  }),
  getAuthorization: async () => {
    throw new Error('aucune autorisation dans la démonstration');
  },
  listPersonsByRole: async () => [],
  getDocumentVersion: async () => ({
    number: 'BIO-SOP-DEMO-001',
    version: '0.1',
    title: 'Procédure synthétique de démonstration',
  }),
  getUserDisplayName: async () => 'Utilisateur de démonstration',
  now: () => DEMO_NOW,
};

const registry = new MergeFieldRegistry();
for (const provider of createM0MergeFieldProviders(sources)) registry.register(provider);

const ref = (type: string, entityId: UUID): EntityRef => ({ module: 'm0', type, id: entityId });
const ENTITIES = {
  org: ref('organization', IDS.org),
  person: ref('organization', IDS.org),
  product: ref('product', IDS.product),
  presentation: ref('product_presentation', IDS.presentation),
  doc: ref('document_version', IDS.version),
  sys: ref('user', IDS.user),
};

const t = (text: string, marks?: string[]): JSONContent => ({
  type: 'text',
  text,
  ...(marks ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });
const h = (level: number, text: string): JSONContent => ({
  type: 'heading',
  attrs: { level },
  content: [t(text)],
});
const field = (key: string, locked = false): JSONContent => ({
  type: 'mergeField',
  attrs: { key, fallback: null, locked },
});
const cell = (text: string, header = false): JSONContent => ({
  type: header ? 'tableHeader' : 'tableCell',
  content: [p(t(text))],
});

function sopContent(): JSONContent {
  return {
    type: 'doc',
    content: [
      h(1, 'Procédure synthétique de démonstration'),
      p(t('Numéro : '), field('doc.number', true), t(' — titulaire : '), field('org.legal_name')),
      h(2, '1. Objet'),
      p(
        t('Décrire le traitement des cas '),
        t('synthétiques', ['italic']),
        t(' du produit '),
        field('product.brand_name'),
        t(' (DIN '),
        field('presentation.din'),
        t(').'),
      ),
      h(2, '2. Responsabilités'),
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [p(t('Responsable de la pharmacovigilance'))] },
          { type: 'listItem', content: [p(t('Assurance qualité'))] },
        ],
      },
      h(2, '3. Historique des révisions'),
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [cell('Version', true), cell('Motif', true)] },
          { type: 'tableRow', content: [cell('0.1'), cell('Création (démonstration)')] },
        ],
      },
    ],
  };
}

/** Instantané figé de la version signée (valeurs gelées à la soumission en revue). */
const SIGNED_SNAPSHOT: MergeSnapshot = {
  'doc.number': { value: 'BIO-SOP-DEMO-002', resolvedAt: '2026-11-20T14:00:00.000Z' },
  'org.legal_name': { value: 'Biomed (synthétique)', resolvedAt: '2026-11-20T14:00:00.000Z' },
  'product.brand_name': {
    value: 'SYNTHÉTAMINE (synthétique)',
    resolvedAt: '2026-11-20T14:00:00.000Z',
  },
  'presentation.din': { value: '99000001', resolvedAt: '2026-11-20T14:00:00.000Z' },
};

/** Document de démonstration chargé par la route. */
export interface DemoDocument {
  number: string;
  version: string;
  title: string;
  status: DocumentVersionStatus;
  content: JSONContent;
  /** Valeurs d'aperçu par clé. */
  values: Record<string, string | null>;
}

const DEMO_IDS = ['demo-draft', 'demo-signed'] as const;

/** Identifiants des documents de démonstration. */
export function demoDocumentIds(): readonly string[] {
  return DEMO_IDS;
}

/** Champs offerts à l'insertion (sans PII : document `internal`). */
export function demoMergeFields() {
  return registry.list({ confidentiality: 'internal' });
}

function demoContext(locale: Locale): RequestContext {
  return {
    actor: { kind: 'user', id: IDS.user, roles: ['pv_head'], permissions: new Set() },
    locale,
    correlationId: 'demo-editor',
  };
}

/** Charge un document de démonstration, ou `undefined`. */
export async function loadDemoDocument(
  demoId: string,
  locale: Locale,
): Promise<DemoDocument | undefined> {
  if (demoId === 'demo-draft') {
    // Brouillon : aperçu résolu en direct pour tous les champs offerts.
    const keys = demoMergeFields().map((f) => f.key);
    const { snapshot } = await registry.resolve(demoContext(locale), {
      keys,
      entities: ENTITIES,
      locale,
      confidentiality: 'internal',
    });
    return {
      number: 'BIO-SOP-DEMO-001',
      version: '0.1',
      title: 'Procédure synthétique de démonstration',
      status: 'draft',
      content: sopContent(),
      values: Object.fromEntries(keys.map((k) => [k, snapshot[k]?.value ?? null])),
    };
  }
  if (demoId === 'demo-signed') {
    return {
      number: 'BIO-SOP-DEMO-002',
      version: '1.0',
      title: 'Procédure synthétique signée',
      status: 'signed',
      content: sopContent(),
      values: Object.fromEntries(
        Object.entries(SIGNED_SNAPSHOT).map(([k, entry]) => [k, entry.value]),
      ),
    };
  }
  return undefined;
}

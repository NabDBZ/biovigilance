/**
 * Catalogue REST de M6 (`M6_soumissions.md` §7) et OpenAPI ; parse valide et invalide des
 * principaux DTO. Données synthétiques seulement.
 */
import { describe, expect, it } from 'vitest';
import {
  M6_ROUTES,
  m6AssemblePackageBodySchema,
  m6CreateContactBodySchema,
  m6CreateDossierBodySchema,
  m6ListTransmissionsQuerySchema,
  m6ManualRecordBodySchema,
  m6RegisterCertificateBodySchema,
  m6SignPackageBodySchema,
  m6UpdateContactBodySchema,
  m6UpdateEnrollmentBodySchema,
  m6ValidationFindingViewSchema,
} from '../../src/m6/index.js';
import { generateM6OpenApiDocument } from '../../src/m6/openapi.js';

const ID = (n: number) => `01890a5d-ac96-774b-bcce-b3020990${String(n).padStart(4, '0')}`;
const NOW = '2027-03-01T15:00:00.000Z';
const HASH = 'ab'.repeat(32);

describe('catalogue des routes M6', () => {
  it('identifiants d’opération et couples méthode/chemin uniques, tous sous /api/v1/m6', () => {
    const ops = M6_ROUTES.map((r) => r.operationId);
    expect(new Set(ops).size).toBe(ops.length);
    const keys = M6_ROUTES.map((r) => `${r.method} ${r.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of M6_ROUTES) {
      expect(r.module).toBe('m6');
      expect(r.path.startsWith('/api/v1/m6/')).toBe(true);
    }
    expect(M6_ROUTES).toHaveLength(44);
  });

  it('les paramètres de chemin sont déclarés', () => {
    for (const r of M6_ROUTES) {
      const names = [...r.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      const declared = Object.keys(r.request?.params?.shape ?? {});
      expect(declared.sort(), r.operationId).toEqual(names.sort());
    }
  });

  it('un statut par réponse ; chaque écriture documente ses erreurs typées', () => {
    for (const r of M6_ROUTES) {
      const statuses = r.responses.map((x) => x.status);
      expect(new Set(statuses).size, r.operationId).toBe(statuses.length);
      if (r.method !== 'get') {
        expect(
          statuses.some((s) => s >= 400),
          r.operationId,
        ).toBe(true);
      }
    }
  });

  it('M6 ne publie que des événements submission.*', () => {
    for (const r of M6_ROUTES)
      for (const e of r.events ?? []) expect(e.startsWith('submission.')).toBe(true);
  });

  it('génère le document OpenAPI complet', () => {
    const doc = generateM6OpenApiDocument('0.2.0');
    expect(doc.openapi).toBe('3.0.3');
    const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
    expect(count).toBe(M6_ROUTES.length);
    const create = doc.paths['/api/v1/m6/submissions']?.post as
      | { responses: Record<string, unknown> }
      | undefined;
    expect(Object.keys(create?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '201', '409', 'default']),
    );
  });
});

describe('DTO de M6', () => {
  it('dossier : numéro de dossier au format de Santé Canada', () => {
    const ok = {
      dossierCode: 'p123456',
      format: 'non_ectd',
      kind: 'human_drug',
      reason: 'Nouveau',
    };
    expect(m6CreateDossierBodySchema.safeParse(ok).success).toBe(true);
    expect(m6CreateDossierBodySchema.safeParse({ ...ok, dossierCode: 'f1234567' }).success).toBe(
      true,
    );
    expect(m6CreateDossierBodySchema.safeParse({ ...ok, dossierCode: 'x123456' }).success).toBe(
      false,
    );
    expect(m6CreateDossierBodySchema.safeParse({ ...ok, reason: '' }).success).toBe(false);
  });

  it('assemblage : pas de séquence en non-eCTD', () => {
    expect(
      m6AssemblePackageBodySchema.safeParse({ format: 'ectd', sequence: '0003' }).success,
    ).toBe(true);
    expect(
      m6AssemblePackageBodySchema.safeParse({ format: 'non_ectd', sequence: '0003' }).success,
    ).toBe(false);
    expect(m6AssemblePackageBodySchema.safeParse({ format: 'ectd', sequence: '3' }).success).toBe(
      false,
    );
  });

  it('signature : EsignProof exigé, aucun mot de passe', () => {
    expect(
      m6SignPackageBodySchema.safeParse({
        esign: { challengeId: ID(1), idToken: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln' },
      }).success,
    ).toBe(true);
    expect(m6SignPackageBodySchema.safeParse({ password: 'x' }).success).toBe(false);
  });

  it('envoi manuel : au moins une preuve, fichiers référencés par SHA-256', () => {
    const ok = {
      sentAt: NOW,
      proofs: [{ kind: 'portal_confirmation_pdf', file: { fileId: ID(2), sha256: HASH } }],
    };
    expect(m6ManualRecordBodySchema.parse(ok).ackFiles).toEqual([]);
    expect(m6ManualRecordBodySchema.safeParse({ ...ok, proofs: [] }).success).toBe(false);
    expect(
      m6ManualRecordBodySchema.safeParse({
        ...ok,
        proofs: [{ kind: 'eml', file: { fileId: ID(2), sha256: 'abc' } }],
      }).success,
    ).toBe(false);
  });

  it('contacts : création complète, modification partielle non vide', () => {
    const contact = {
      role: 'regulatory_primary',
      fullName: 'Contact Synthétique',
      email: 'ra@example.test',
      validFrom: NOW,
      reason: 'Nouveau contact',
    };
    expect(m6CreateContactBodySchema.safeParse(contact).success).toBe(true);
    expect(
      m6CreateContactBodySchema.safeParse({ ...contact, email: 'pas-un-courriel' }).success,
    ).toBe(false);
    expect(
      m6UpdateContactBodySchema.safeParse({ phone: '555-0100', reason: 'Mise à jour' }).success,
    ).toBe(true);
    expect(m6UpdateContactBodySchema.safeParse({ reason: 'Rien' }).success).toBe(false);
  });

  it('démarches : preuve exigée pour test_passed et production', () => {
    const base = { environment: 'production', reason: 'Compte activé' };
    expect(m6UpdateEnrollmentBodySchema.safeParse({ ...base, status: 'production' }).success).toBe(
      false,
    );
    expect(
      m6UpdateEnrollmentBodySchema.safeParse({
        ...base,
        status: 'production',
        evidenceDocumentIds: [ID(3)],
      }).success,
    ).toBe(true);
    expect(m6UpdateEnrollmentBodySchema.safeParse({ ...base, status: 'in_progress' }).success).toBe(
      true,
    );
  });

  it('certificat : PEM public seulement', () => {
    const pem = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n';
    const ok = { purpose: 'as2_own', environment: 'test', pem, reason: 'Nouveau certificat' };
    expect(m6RegisterCertificateBodySchema.safeParse(ok).success).toBe(true);
    expect(
      m6RegisterCertificateBodySchema.safeParse({
        ...ok,
        pem: '-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----',
      }).success,
    ).toBe(false);
  });

  it('journal : filtres en liste séparée par des virgules', () => {
    const q = m6ListTransmissionsQuerySchema.parse({
      status: 'queued,manual_pending',
      authority: 'HC_PDD',
      limit: '50',
    });
    expect(q.status).toEqual(['queued', 'manual_pending']);
    expect(q.limit).toBe(50);
    expect(m6ListTransmissionsQuerySchema.safeParse({ status: 'lost' }).success).toBe(false);
  });

  it('constat de validation : code de règle référencé', () => {
    const f = {
      id: ID(4),
      runId: ID(5),
      ruleCode: 'NONECTD-A03b',
      severity: 'warning',
      messageKey: 'm6.validation.pdf_size',
      messageParams: { sizeMb: 180 },
    };
    expect(m6ValidationFindingViewSchema.safeParse(f).success).toBe(true);
    expect(m6ValidationFindingViewSchema.safeParse({ ...f, ruleCode: 'a03' }).success).toBe(false);
  });
});

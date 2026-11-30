// Tests d'acceptation M0 (spec §13) — import de la documentation antérieure (M0-36 à M0-39).
// Titres identiques à `import.feature`. Données 100 % synthétiques.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { m0Api } from '@biovigil/contracts';
import { type RequestContext, type UUID } from '@biovigil/contracts';
import { FixedOcrEngine, sha256Hex } from '@biovigil/documents/import';
import { M0_MANIFEST } from '../../../src/m0-core/platform/index.js';
import { NODE_CODE, seedDocumentFixtures } from '../../../test/support/documents.js';
import { hasDatabase } from '../../../test/support/scratch-db.js';
import { createPlatformTestEnv, type PlatformTestEnv } from '../../../test/support/platform.js';

const enc = (s: string) => new TextEncoder().encode(s);
const pdf = (text: string) => enc(`%PDF-1.4\nBT (${text}) Tj ET\n%%EOF`);
const SCAN = enc('%PDF-scan synthétique sans couche texte');

function eml(): Uint8Array {
  return enc(
    [
      'From: "Expéditeur fictif" <expediteur@exemple.test>',
      'Subject: Rapport synthétique',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="B1"',
      '',
      '--B1',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Voici les annexes du rapport de pharmacovigilance.',
      '--B1',
      'Content-Type: application/pdf; name="annexe-1.pdf"',
      'Content-Disposition: attachment; filename="annexe-1.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from('%PDF-1.4\nBT (Annexe 1 synthétique) Tj ET\n%%EOF').toString('base64'),
      '--B1',
      'Content-Type: text/plain; name="annexe-2.txt"',
      'Content-Disposition: attachment; filename="annexe-2.txt"',
      '',
      'Annexe 2 synthétique.',
      '--B1--',
      '',
    ].join('\r\n'),
  );
}

describe.skipIf(!hasDatabase)('Fonctionnalité: Import de la documentation antérieure', () => {
  let env: PlatformTestEnv;
  const ids: Record<string, UUID> = {};
  const server = () => env.app.getHttpServer() as Parameters<typeof request>[0];
  const as = () => env.as(ids.ar!, ['regulatory_affairs']);
  const ctx = (): RequestContext => ({
    actor: { kind: 'user', id: ids.ar!, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: 'seed-import',
  });
  const upload = async (name: string, bytes: Uint8Array, mime: string) => {
    const f = await env.platform.store.put(ctx(), { bytes, mime, filename: name });
    return { id: f.fileId, name, sha: f.sha256 };
  };
  const batch = async (files: { id: string; name: string }[]) => {
    const b = await request(server())
      .post('/api/v1/m0/imports')
      .set(as())
      .send({ sourceDescription: 'Lecteur réseau synthétique' });
    expect(b.status).toBe(201);
    const added = await request(server())
      .post(`/api/v1/m0/imports/${b.body.batchId as string}/files`)
      .set(as())
      .send({
        fileIds: files.map((f) => f.id),
        filenames: Object.fromEntries(files.map((f) => [f.id, f.name])),
      });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    const view = await request(server())
      .get(`/api/v1/m0/imports/${b.body.batchId as string}`)
      .set(as());
    return view.body as { id: UUID; items: ReturnType<typeof m0Api.importItemViewSchema.parse>[] };
  };

  beforeAll(async () => {
    env = await createPlatformTestEnv('m036', {
      app: {
        modules: [{ manifest: M0_MANIFEST }],
        importAdapters: {
          ocr: new FixedOcrEngine({
            '%PDF-scan': { text: 'Procédure de rappel des lots pour le produit', confidence: 0.88 },
          }),
        },
      },
    });
    await seedDocumentFixtures(env.db.prisma);
    ids.ar = await env.user('regulatory_affairs', 'Alex AR (synthétique)');
  }, 240_000);

  afterAll(async () => {
    await env?.close();
  });

  it("@REQ-M0-038 @REQ-M0-039 @REQ-M0-050 Scénario: Import d'un lot avec procès-verbal de transfert", async () => {
    const files = [
      await upload(
        'rapport-2017.pdf',
        pdf('Rapport annuel de pharmacovigilance DIN 99000001'),
        'application/pdf',
      ),
      await upload('procedure.pdf', pdf('Procedure de gestion des signaux'), 'application/pdf'),
      await upload('lettre.pdf', pdf('Lettre a Sante Canada'), 'application/pdf'),
      await upload(
        'formulaire.docx',
        enc('PK docx synthétique'),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
      await upload('courriel.eml', eml(), 'message/rfc822'),
    ];
    const b = await batch(files);
    // 5 items déposés + 2 pièces jointes enfants du courriel.
    expect(b.items).toHaveLength(7);
    const mail = b.items.find((i) => i.originalFilename === 'courriel.eml')!;
    expect(
      b.items
        .filter((i) => i.parentItemId === mail.id)
        .map((i) => i.originalFilename)
        .sort(),
    ).toEqual(['annexe-1.pdf', 'annexe-2.txt']);
    // Chaque original est conservé intact avec son SHA-256.
    for (const f of files) {
      const item = b.items.find((i) => i.fileId === f.id)!;
      expect(item.sha256).toBe(f.sha);
    }
    const rapport = b.items.find((i) => i.originalFilename === 'rapport-2017.pdf')!;
    expect(rapport.suggestions?.[0]).toMatchObject({ kind: 'din', value: '99000001' });
    expect(rapport.detectedLanguage).toBeDefined();
    // Confirmation de deux items, exclusion motivée des autres.
    for (const item of b.items.slice(0, 2)) {
      const r = await request(server())
        .post(`/api/v1/m0/import-items/${item.id}/confirm`)
        .set(as())
        .send({
          type: 'report',
          title: `Import ${item.originalFilename}`,
          language: 'fr',
          classificationCode: NODE_CODE,
          links: [],
          originalStatus: 'signed',
          confidentiality: 'confidential',
        });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const doc = await env.db.prisma.document.findUniqueOrThrow({
        where: { id: r.body.documentId },
      });
      expect(doc.origin).toBe('imported');
    }
    const early = await request(server()).post(`/api/v1/m0/imports/${b.id}/close`).set(as());
    expect(early.status).toBe(400);
    for (const item of b.items.slice(2)) {
      const r = await request(server())
        .post(`/api/v1/m0/import-items/${item.id}/exclude`)
        .set(as())
        .send({ reason: 'Hors périmètre (synthétique)' });
      expect(r.status).toBe(204);
    }
    const closed = await request(server()).post(`/api/v1/m0/imports/${b.id}/close`).set(as());
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    const record = await env.db.prisma.document.findUniqueOrThrow({
      where: { id: closed.body.transferRecordDocumentId },
    });
    const version = await env.db.prisma.documentVersion.findUniqueOrThrow({
      where: { id: record.currentVersionId! },
    });
    const json = JSON.stringify(version.contentRef);
    for (const f of files) expect(json).toContain(f.sha);
    expect(json).toContain('confirmed 2');
    const steps = await env.db.prisma.signatureStep.findMany({
      where: { documentVersionId: version.id },
    });
    expect(steps.map((s) => s.assigneeRole)).toContain('qa');
  });

  it("@REQ-M0-036 Scénario: Doublon détecté à l'import", async () => {
    const bytes = pdf('Fichier unique synthétique 42');
    const first = await batch([await upload('original.pdf', bytes, 'application/pdf')]);
    const second = await batch([await upload('copie.pdf', bytes, 'application/pdf')]);
    expect(second.items[0]).toMatchObject({
      status: 'duplicate',
      duplicateOfItemId: first.items[0]!.id,
    });
    expect(second.items[0]!.sha256).toBe(sha256Hex(bytes));
  });

  it('@REQ-M0-060 Scénario: PII suspectées dans un document antérieur', async () => {
    const b = await batch([
      await upload(
        'dossier.pdf',
        pdf('Patient synthetique ne le 1980-01-01, rapport zygomatique'),
        'application/pdf',
      ),
    ]);
    const item = b.items[0]!;
    expect(item.piiSuspected).toBe(true);
    const refused = await request(server())
      .post(`/api/v1/m0/import-items/${item.id}/confirm`)
      .set(as())
      .send({
        type: 'report',
        title: 'Dossier',
        language: 'fr',
        classificationCode: NODE_CODE,
        links: [],
        originalStatus: 'signed',
        confidentiality: 'confidential',
      });
    expect(refused.body.error?.i18nKey).toBe('errors.import.pii_requires_restricted');
    // Le texte n'est pas indexé (ni avant, ni après confirmation en restricted_pii).
    const hits = await env.db.prisma.searchEntry.count({
      where: { body: { contains: 'zygomatique' } },
    });
    expect(hits).toBe(0);
  });

  it('@REQ-M0-038 Scénario: PDF numérisé rendu consultable par OCR', async () => {
    const f = await upload('numerise.pdf', SCAN, 'application/pdf');
    const b = await batch([f]);
    const item = b.items[0]!;
    expect(item.ocrApplied).toBe(true);
    expect(item.ocrConfidence).toBeCloseTo(0.88);
    expect(item.sha256).toBe(sha256Hex(SCAN));
    const row = await env.db.prisma.importItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(row.textFileId).not.toBeNull();
    expect(row.fileId).toBe(f.id);
  });
});

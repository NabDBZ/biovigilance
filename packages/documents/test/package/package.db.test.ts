/**
 * Paquets ZIP et garde de transfert (M0-28 ; REQ-M0-058, Loi 25 art. 17) : chemins sûrs,
 * `SHA256SUMS`, date HE ; garde de transfert sur la base (Québec, hors Québec avec ou sans
 * autorisation en vigueur) ; construction d'un paquet (PDF/A WORM, DOCX rendu, original déposé),
 * manifeste, chiffrement si PII, audit et événement. Données synthétiques seulement.
 */
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UUID } from '@biovigil/contracts';
import {
  PackageBuilder,
  PrismaTransferGuard,
  isInQuebec,
  safeZipPath,
  sha256Sums,
  torontoDate,
} from '../../src/package/index.js';
import {
  NODE_CODE,
  createDocEnv,
  ctxOf,
  errorCodeOf,
  hasDatabase,
  sopContent,
  type DocEnv,
} from '../support/db-env.js';

describe('outils du paquet', () => {
  it('chemins sûrs : séparateurs, remontées et caractères neutralisés ; chemin vide refusé', () => {
    expect(safeZipPath('dossier\\sous/../fichier:1.pdf')).toBe('dossier/sous/fichier_1.pdf');
    expect(safeZipPath('/abs/./é là.docx')).toBe('abs/é là.docx');
    expect(() => safeZipPath('../..')).toThrow(expect.objectContaining({ code: 'VALIDATION' }));
    expect(safeZipPath('a'.repeat(600))).toHaveLength(500);
  });

  it('SHA256SUMS au format sha256sum ; date civile HE ; Québec', () => {
    expect(
      sha256Sums([
        { path: 'a.pdf', sha256: 'ab' },
        { path: 'b/c.docx', sha256: 'cd' },
      ]),
    ).toBe('ab  a.pdf\ncd  b/c.docx\n');
    // 2026-12-05 03:00 UTC = 2026-12-04 22:00 HE.
    expect(torontoDate(new Date('2026-12-05T03:00:00Z'))).toBe('2026-12-04');
    expect(isInQuebec({ countryCode: 'ca', provinceCode: 'qc' })).toBe(true);
    expect(isInQuebec({ countryCode: 'CA', provinceCode: 'ON' })).toBe(false);
    expect(isInQuebec({ countryCode: 'CA', provinceCode: null })).toBe(false);
    expect(isInQuebec({ countryCode: 'US', provinceCode: 'QC' })).toBe(false);
  });
});

describe.skipIf(!hasDatabase)('REQ-M0-058 : garde de transfert et paquets ZIP (PostgreSQL)', () => {
  let env: DocEnv;
  let guard: PrismaTransferGuard;
  let builder: PackageBuilder;
  const ids: Record<string, UUID> = {};
  const orgs: Record<string, UUID> = {};
  const fixedNow = new Date('2026-12-04T15:00:00Z');

  beforeAll(async () => {
    env = await createDocEnv('pkg');
    guard = new PrismaTransferGuard({ db: env.prisma, now: () => fixedNow });
    builder = new PackageBuilder({
      repository: env.repository,
      store: env.store,
      transferGuard: guard,
      now: () => fixedNow,
      newId: () => '0190b000-0000-7000-8000-0000000000bb' as UUID,
    });
    ids.writer = await env.user('regulatory_affairs');
    const org = async (key: string, countryCode: string, provinceCode: string | null) => {
      const o = await env.prisma.organization.create({
        data: { legalName: `Organisation fictive ${key}`, address: {}, countryCode, provinceCode },
      });
      orgs[key] = o.id as UUID;
    };
    await org('qc', 'CA', 'QC');
    await org('on', 'CA', 'ON');
    await org('in', 'IN', null);
    await org('expired', 'US', null);
    const auth = (organizationId: string, validFrom: string, validTo: string | null) =>
      env.prisma.dataTransferAuthorization.create({
        data: {
          organizationId,
          destinationCountry: 'IN',
          purpose: 'Sous-traitance PV fictive',
          efvpDocumentId: '0190b000-0000-7000-8000-0000000000e1',
          agreementDocumentId: '0190b000-0000-7000-8000-0000000000e2',
          validFrom: new Date(validFrom),
          validTo: validTo ? new Date(validTo) : null,
          approvedBy: ids.writer!,
        },
      });
    ids.auth = (await auth(orgs.in!, '2026-01-01', null)).id as UUID;
    await auth(orgs.expired!, '2025-01-01', '2026-06-30');
  });

  afterAll(async () => {
    await env?.close();
  });

  it('Loi 25 art. 17 : PII hors Québec sans autorisation en vigueur refusées ; Québec ou sans PII permis', async () => {
    const ctx = ctxOf(ids.writer!);
    const ask = (organizationId: UUID, containsPii: boolean) =>
      guard.assertAllowed(ctx, { organizationId, containsPii, purpose: 'Envoi fictif' });
    expect(await ask(orgs.qc!, true)).toEqual({});
    expect(await ask(orgs.on!, false)).toEqual({});
    expect(await errorCodeOf(ask(orgs.on!, true))).toBe('TRANSFER_NOT_AUTHORIZED');
    expect(await errorCodeOf(ask(orgs.expired!, true))).toBe('TRANSFER_NOT_AUTHORIZED');
    expect(await ask(orgs.in!, true)).toEqual({ authorizationId: ids.auth });
    expect(await errorCodeOf(ask('0190b000-0000-7000-8000-00000000dead' as UUID, false))).toBe(
      'NOT_FOUND',
    );
    await env.prisma.organization.update({
      where: { id: orgs.on! },
      data: { deletedAt: new Date(), deleteReason: 'Fermeture fictive' },
    });
    expect(await errorCodeOf(ask(orgs.on!, false))).toBe('NOT_FOUND');
  });

  async function draftDoc(title: string, extra: Record<string, unknown> = {}) {
    return env.repository.create(ctxOf(ids.writer!), {
      type: 'report',
      title,
      module: 'm0',
      language: 'fr',
      classificationCode: NODE_CODE,
      source: { kind: 'generated', tiptapJson: sopContent(`Contenu fictif ${title}.`) },
      ...extra,
    } as never);
  }

  it('paquet : DOCX rendu + PDF/A existant, manifeste et SHA256SUMS concordants, audit et événement', async () => {
    const ctx = ctxOf(ids.writer!);
    const a = await draftDoc('Rapport A');
    const b = await draftDoc('Rapport B');
    // Rendition PDF/A déjà écrite (rendu final M0-27).
    const pdfBytes = new TextEncoder().encode('%PDF-1.7 PDF/A fictif');
    const pdf = await env.store.put(ctx, {
      bytes: pdfBytes,
      mime: 'application/pdf',
      filename: 'b.pdf',
    });
    await env.prisma.documentRendition.create({
      data: {
        documentVersionId: b.currentVersion.id,
        format: 'pdfa',
        language: 'fr',
        fileId: pdf.fileId,
        conformance: 'PDF/A-2b',
        generatorVersion: 'test',
      },
    });
    const out = await builder.buildPackage(ctx, {
      name: 'Paquet fictif',
      items: [
        { versionId: a.currentVersion.id, format: 'docx' },
        { versionId: b.currentVersion.id, format: 'pdfa', pathInZip: 'annexes/B.pdf' },
      ],
    });
    expect(out.manifest).toMatchObject({
      packageId: '0190b000-0000-7000-8000-0000000000bb',
      createdAt: fixedNow.toISOString(),
      createdBy: ids.writer,
    });
    expect(out.manifest.items.map((i) => [i.path, i.documentNumber, i.status])).toEqual([
      [`${a.number}_v1.0.docx`, a.number, 'draft'],
      ['annexes/B.pdf', b.number, 'draft'],
    ]);
    const stored = await env.store.get(ctx, out.fileId);
    const chunks: Uint8Array[] = [];
    const reader = stored.stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as Uint8Array);
    }
    const zip = await JSZip.loadAsync(Buffer.concat(chunks));
    expect(Object.keys(zip.files).sort()).toEqual(
      ['SHA256SUMS', 'annexes/', 'annexes/B.pdf', 'manifest.json', `${a.number}_v1.0.docx`].sort(),
    );
    const inZip = await zip.file('annexes/B.pdf')!.async('uint8array');
    expect(createHash('sha256').update(inZip).digest('hex')).toBe(pdf.sha256);
    const sums = await zip.file('SHA256SUMS')!.async('string');
    expect(sums).toContain(`${pdf.sha256}  annexes/B.pdf`);
    expect(JSON.parse(await zip.file('manifest.json')!.async('string'))).toEqual(out.manifest);
    expect(env.audit.records.at(-1)!.input).toMatchObject({
      action: 'export',
      entity: { type: 'package' },
      metadata: { containsPii: false },
    });
    expect(env.events.published.at(-1)).toMatchObject({
      name: 'core.export.generated',
      payload: { kind: 'zip', fileSha256: out.sha256 },
    });
    const row = await env.prisma.fileObject.findUniqueOrThrow({ where: { id: out.fileId } });
    expect(row.encryptionKeyId).toBeNull();
  });

  it('PII vers une organisation hors Québec : autorisation exigée ; avec elle, paquet chiffré et autorisation tracée', async () => {
    const ctx = ctxOf(ids.writer!);
    const pii = await draftDoc('Dossier restreint', { confidentiality: 'restricted_pii' });
    const items = [{ versionId: pii.currentVersion.id, format: 'docx' as const }];
    expect(
      await errorCodeOf(
        builder.buildPackage(ctx, {
          name: 'Envoi fictif',
          items,
          destination: { organizationId: orgs.expired! },
        }),
      ),
    ).toBe('TRANSFER_NOT_AUTHORIZED');
    const out = await builder.buildPackage(ctx, {
      name: 'Envoi/fictif',
      items,
      destination: { organizationId: orgs.in! },
    });
    const row = await env.prisma.fileObject.findUniqueOrThrow({ where: { id: out.fileId } });
    expect(row.encryptionKeyId).not.toBeNull();
    expect(env.audit.records.at(-1)!.input.metadata).toEqual({
      containsPii: true,
      destinationOrganizationId: orgs.in,
      transferAuthorizationId: ids.auth,
    });
    expect(env.events.published.at(-1)!.payload).toMatchObject({
      destinationOrganizationId: orgs.in,
    });
  });

  it('refus : original d’un contenu TipTap, PDF/A absent, chemin réservé ou en double, format, permission', async () => {
    const ctx = ctxOf(ids.writer!);
    const doc = await draftDoc('Refus');
    const v = doc.currentVersion.id;
    const one = (format: 'pdfa' | 'docx' | 'original' | 'xml', pathInZip?: string) => ({
      versionId: v,
      format,
      ...(pathInZip ? { pathInZip } : {}),
    });
    expect(await errorCodeOf(builder.buildPackage(ctx, { name: 'p', items: [one('pdfa')] }))).toBe(
      'INVALID_STATE',
    );
    await expect(
      builder.buildPackage(ctx, { name: 'p', items: [one('original')] }),
    ).rejects.toMatchObject({ code: 'VALIDATION', i18nKey: 'errors.package.no_original' });
    await expect(
      builder.buildPackage(ctx, { name: 'p', items: [one('xml')] }),
    ).rejects.toMatchObject({ i18nKey: 'errors.package.format_unsupported' });
    await expect(
      builder.buildPackage(ctx, { name: 'p', items: [one('docx', 'manifest.json')] }),
    ).rejects.toMatchObject({ i18nKey: 'errors.package.duplicate_path' });
    await expect(
      builder.buildPackage(ctx, {
        name: 'p',
        items: [one('docx', 'x.docx'), one('docx', 'x.docx')],
      }),
    ).rejects.toMatchObject({ i18nKey: 'errors.package.duplicate_path' });
    env.authz.deny('core.document.export', ids.writer!);
    expect(await errorCodeOf(builder.buildPackage(ctx, { name: 'p', items: [one('docx')] }))).toBe(
      'FORBIDDEN',
    );
    env.authz.reset();
  });

  it('original d’un document réellement téléversé (sourceFileId) : octets et empreinte du dépôt ; DOCX refusé', async () => {
    const ctx = ctxOf(ids.writer!);
    const xml = new TextEncoder().encode('<ichicsr>message fictif</ichicsr>');
    const file = await env.store.put(ctx, {
      bytes: xml,
      mime: 'application/xml',
      filename: 'message.xml',
    });
    const bin = await env.repository.create(ctx, {
      type: 'report',
      title: 'Message téléversé',
      module: 'm0',
      language: 'fr',
      classificationCode: NODE_CODE,
      source: { kind: 'upload', fileId: file.fileId },
    });
    const bv = bin.currentVersion.id;
    const row = await env.prisma.documentVersion.findUniqueOrThrow({ where: { id: bv } });
    expect(row).toMatchObject({
      contentFormat: 'binary',
      sourceFileId: file.fileId,
      contentRef: null,
    });
    expect(
      await errorCodeOf(
        builder.buildPackage(ctx, { name: 'p', items: [{ versionId: bv, format: 'docx' }] }),
      ),
    ).toBe('VALIDATION');
    const out = await builder.buildPackage(ctx, {
      name: 'Original',
      items: [{ versionId: bv, format: 'original' }],
    });
    // Extension déduite du type MIME (le stockage ne conserve aucun nom de fichier).
    expect(out.manifest.items).toEqual([
      expect.objectContaining({ path: `${bin.number}_v1.0.xml`, sha256: file.sha256 }),
    ]);
    const stored = await env.store.get(ctx, out.fileId);
    const chunks: Uint8Array[] = [];
    const reader = stored.stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as Uint8Array);
    }
    const zip = await JSZip.loadAsync(Buffer.concat(chunks));
    const inZip = await zip.file(`${bin.number}_v1.0.xml`)!.async('uint8array');
    expect(Buffer.from(inZip).equals(Buffer.from(xml))).toBe(true);
  });

  it('original dont le fichier n’existe plus (purgé) : refus NOT_FOUND explicite, aucun paquet', async () => {
    const ctx = ctxOf(ids.writer!);
    const file = await env.store.put(ctx, {
      bytes: new TextEncoder().encode('%PDF-1.7 fictif'),
      mime: 'application/pdf',
      filename: 'f.pdf',
    });
    const bin = await env.repository.create(ctx, {
      type: 'report',
      title: 'Fichier purgé',
      module: 'm0',
      language: 'fr',
      classificationCode: NODE_CODE,
      source: { kind: 'upload', fileId: file.fileId },
    });
    await env.prisma.$transaction((tx) =>
      env.store.purge({ ...ctx, tx: tx as never }, file.fileId, 'Destruction fictive'),
    );
    const before = await env.prisma.fileObject.count();
    await expect(
      builder.buildPackage(ctx, {
        name: 'p',
        items: [{ versionId: bin.currentVersion.id, format: 'original' }],
      }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      i18nKey: 'errors.package.original_missing',
      details: { versionId: bin.currentVersion.id },
    });
    expect(await env.prisma.fileObject.count()).toBe(before);
  });
});

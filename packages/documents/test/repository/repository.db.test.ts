/**
 * Dépôt documentaire (M0-23) sur une base PostgreSQL jetable : création (vide, générée, fichier
 * déposé, gabarit), numérotation, classement, confidentialité, conservation, liste et ACL,
 * contenu du brouillon (révision optimiste, verrou), nouvelle version, rattachements, index de
 * recherche ; invalidation des signatures en table. Données synthétiques seulement.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TxClient, UUID } from '@biovigil/contracts';
import { coreTemplateCatalogue, seedCoreTemplates } from '../../src/templates/index.js';
import {
  PERPETUAL_SEQUENCE_YEAR,
  UPLOAD_RENDITION_GENERATOR,
  renditionFormatOfMime,
} from '../../src/repository/repository.js';
import {
  NODE_CODE,
  RESTRICTED_NODE_CODE,
  createDocEnv,
  ctxOf,
  errorCodeOf,
  hasDatabase,
  signVersion,
  sopContent,
  type DocEnv,
} from '../support/db-env.js';

describe('renditionFormatOfMime (rendition « original » d’un téléversement)', () => {
  it('XML (y compris +xml et paramètres), PDF, DOCX, ZIP ; rien pour les autres types', () => {
    expect(renditionFormatOfMime('application/xml')).toBe('xml');
    expect(renditionFormatOfMime('Text/XML; charset=utf-8')).toBe('xml');
    expect(renditionFormatOfMime('application/hl7-v3+xml')).toBe('xml');
    expect(renditionFormatOfMime('application/pdf')).toBe('pdf');
    expect(
      renditionFormatOfMime(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).toBe('docx');
    expect(renditionFormatOfMime('application/zip')).toBe('zip');
    expect(renditionFormatOfMime('image/png')).toBeUndefined();
    expect(renditionFormatOfMime('')).toBeUndefined();
  });
});

describe.skipIf(!hasDatabase)(
  'REQ-M0-033 REQ-M0-041 REQ-M0-042 : dépôt documentaire (PostgreSQL)',
  () => {
    let env: DocEnv;
    const ids: Record<string, UUID> = {};

    beforeAll(async () => {
      env = await createDocEnv('repo');
      ids.writer = await env.user('pv_specialist');
      ids.qa = await env.user('qa');
      ids.head = await env.user('pv_head');
      ids.reader = await env.user('regulatory_affairs');
    });

    afterAll(async () => {
      await env?.close();
    });

    const createSop = (title: string, extra: Record<string, unknown> = {}) =>
      env.repository.create(ctxOf(ids.writer!), {
        type: 'sop',
        title,
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent(`Procédure fictive ${title}.`) },
        ...extra,
      } as never);

    /** Version signée de bout en bout (sans rendu PDF) : revue, signatures, verrou. */
    async function signedSop(title: string) {
      const doc = await createSop(title);
      const v = doc.currentVersion.id;
      await env.lifecycle.submitForReview(ctxOf(ids.writer!), v);
      await signVersion(env, { signerId: ids.qa!, versionId: v, meaning: 'reviewed' });
      await signVersion(env, { signerId: ids.head!, versionId: v, meaning: 'approved' });
      await env.prisma.$transaction((tx) =>
        env.lifecycle.completeSigning({ ...ctxOf(ids.head!), tx: tx as unknown as TxClient }, v),
      );
      return doc;
    }

    it('création générée : numéro de la politique, conservation 25 ans, plan, liens, audit, événements, index', async () => {
      const doc = await createSop('Gestion des cas', {
        links: [
          { entity: { module: 'm0', type: 'product', id: env.fx.productId } },
          {
            entity: { module: 'm0', type: 'presentation', id: env.fx.presentationId },
            role: 'reference',
          },
        ],
      });
      ids.sop = doc.id;
      expect(doc).toMatchObject({
        number: 'BIO-SOP-PV-001',
        confidentiality: 'internal',
        retentionClass: 'PV_RECORDS_25Y',
        legalHold: false,
        currentVersion: { version: '1.0', status: 'draft' },
      });
      expect(doc.currentVersion.steps.map((s) => [s.order, s.meaning, s.assignee])).toEqual([
        [1, 'reviewed', 'qa'],
        [2, 'approved', 'pv_head'],
      ]);
      expect(new Date(doc.retentionUntil!).getUTCFullYear() - new Date().getUTCFullYear()).toBe(25);
      expect(doc.links).toHaveLength(2);
      expect(env.events.names()).toEqual([
        'core.document.created',
        'core.document_version.created',
      ]);
      expect(env.audit.records.map((r) => [r.input.action, r.input.entity.type])).toEqual([
        ['create', 'document'],
        ['create', 'document_version'],
      ]);
      const entry = await env.prisma.searchEntry.findFirstOrThrow({ where: { sourceId: doc.id } });
      expect(entry).toMatchObject({
        docType: 'sop',
        status: 'draft',
        dins: ['99000001'],
        productIds: [env.fx.productId],
        title: 'BIO-SOP-PV-001 Gestion des cas',
      });
      expect(entry.body).toContain('Procédure fictive');
      expect((await createSop('Deuxième')).number).toBe('BIO-SOP-PV-002');
    });

    it('création vide sans politique : motif par défaut BIO-DOC-{year}-{seq:6} ; plan imposé', async () => {
      const doc = await env.repository.create(ctxOf(ids.writer!), {
        type: 'report',
        title: 'Rapport fictif',
        module: 'm0',
        language: 'en',
        classificationCode: NODE_CODE,
        source: { kind: 'blank' },
        signaturePlanOverride: [{ order: 1, meaning: 'approved', assigneeRole: 'pv_head' }],
      });
      expect(doc.number).toMatch(/^BIO-DOC-\d{4}-000001$/);
      expect(doc.currentVersion.steps).toHaveLength(1);
      const content = await env.repository.getContent(ctxOf(ids.writer!), doc.currentVersion.id);
      expect(content).toEqual({
        tiptapJson: expect.objectContaining({ type: 'doc' }),
        revision: 0,
      });
    });

    it('refus à la création : nœud inconnu, confidentialité sous le nœud, permission, gabarit non signé', async () => {
      const ctx = ctxOf(ids.writer!);
      const base = {
        type: 'sop',
        title: 'X',
        module: 'm0',
        language: 'fr',
        source: { kind: 'blank' },
      } as const;
      expect(
        await errorCodeOf(
          env.repository.create(ctx, { ...base, classificationCode: 'ZZ-INCONNU' }),
        ),
      ).toBe('VALIDATION');
      expect(
        await errorCodeOf(
          env.repository.create(ctx, {
            ...base,
            classificationCode: RESTRICTED_NODE_CODE,
            confidentiality: 'internal',
          }),
        ),
      ).toBe('VALIDATION');
      env.authz.deny('core.template.manage', ids.writer!);
      expect(
        await errorCodeOf(
          env.repository.create(ctx, { ...base, type: 'template', classificationCode: NODE_CODE }),
        ),
      ).toBe('FORBIDDEN');
      env.authz.reset();
      expect(
        await errorCodeOf(
          env.repository.create(ctx, {
            ...base,
            classificationCode: NODE_CODE,
            source: { kind: 'template', templateDocumentId: ids.sop! },
          }),
        ),
      ).toBe('INVALID_STATE');
      expect(
        await errorCodeOf(
          env.repository.create(ctx, {
            ...base,
            classificationCode: NODE_CODE,
            source: { kind: 'upload', fileId: '0190b000-0000-7000-8000-00000000dead' as UUID },
          }),
        ),
      ).toBe('NOT_FOUND');
      // Entrée invalide (schéma Zod des contrats) : rejet avant toute écriture.
      await expect(
        env.repository.create(ctx, {
          ...base,
          classificationCode: NODE_CODE,
          links: [{ entity: { module: 'm0', type: 'product', id: 'pas-un-uuid' as UUID } }],
        }),
      ).rejects.toThrow();
      // Plan de signatures : une signification hors plan est refusée.
      expect(
        await errorCodeOf(
          env.repository.create(ctx, {
            ...base,
            classificationCode: NODE_CODE,
            signaturePlanOverride: [{ order: 1, meaning: 'submitted', assigneeRole: 'qa' }],
          }),
        ),
      ).toBe('VALIDATION');
    });

    it('fichier déposé : version binaire, rendition « original » au format du fichier, aucun texte indexé', async () => {
      const ctx = ctxOf(ids.writer!);
      const file = await env.store.put(ctx, {
        bytes: new TextEncoder().encode('<ichicsr>synthétique</ichicsr>'),
        mime: 'application/xml',
        filename: 'message-fictif.xml',
      });
      const doc = await env.repository.create(ctx, {
        type: 'report',
        title: 'Message XML fictif',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'upload', fileId: file.fileId },
      });
      expect(doc.currentVersion.renditions).toEqual([
        expect.objectContaining({ format: 'xml', fileId: file.fileId, sha256: file.sha256 }),
      ]);
      const rendition = await env.prisma.documentRendition.findFirstOrThrow({
        where: { fileId: file.fileId },
      });
      expect(rendition.generatorVersion).toBe(UPLOAD_RENDITION_GENERATOR);
      const entry = await env.prisma.searchEntry.findFirstOrThrow({ where: { sourceId: doc.id } });
      expect(entry.body).toBe('');
      // Contenu binaire : ni lecture TipTap ni brouillon.
      expect(await errorCodeOf(env.repository.getContent(ctx, doc.currentVersion.id))).toBe(
        'VALIDATION',
      );
      expect(
        await errorCodeOf(
          env.repository.updateContent(ctx, doc.currentVersion.id, {
            tiptapJson: sopContent('x'),
            revision: 0,
          }),
        ),
      ).toBe('VALIDATION');
      // Un PNG déposé n'a pas de rendition « original ».
      const png = await env.store.put(ctx, {
        bytes: new Uint8Array([1, 2, 3]),
        mime: 'image/png',
        filename: 'image-fictive.png',
      });
      const img = await env.repository.create(ctx, {
        type: 'report',
        title: 'Image fictive',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'upload', fileId: png.fileId },
      });
      expect(img.currentVersion.renditions).toEqual([]);
    });

    it('restricted_pii : contenu exclu de l’index de recherche', async () => {
      const doc = await env.repository.create(ctxOf(ids.writer!), {
        type: 'report',
        title: 'Dossier restreint fictif',
        module: 'm0',
        language: 'fr',
        confidentiality: 'restricted_pii',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent('Texte confidentiel synthétique.') },
      });
      const entry = await env.prisma.searchEntry.findFirstOrThrow({ where: { sourceId: doc.id } });
      expect(entry).toMatchObject({ body: '', confidentiality: 'restricted_pii' });
    });

    it('lecture : get, getVersion, NOT_FOUND (identifiant invalide ou inconnu), refus de lecture', async () => {
      const ctx = ctxOf(ids.reader!);
      const doc = await env.repository.get(ctx, ids.sop!);
      expect(doc.number).toBe('BIO-SOP-PV-001');
      const version = await env.repository.getVersion(ctx, doc.currentVersion.id);
      expect(version.status).toBe('draft');
      expect(await errorCodeOf(env.repository.get(ctx, 'pas-un-uuid' as UUID))).toBe('NOT_FOUND');
      expect(
        await errorCodeOf(env.repository.get(ctx, '0190b000-0000-7000-8000-00000000dead' as UUID)),
      ).toBe('NOT_FOUND');
      expect(await errorCodeOf(env.repository.getVersion(ctx, 'x' as UUID))).toBe('NOT_FOUND');
      env.authz.deny('core.document.read', ids.reader!);
      expect(await errorCodeOf(env.repository.get(ctx, ids.sop!))).toBe('FORBIDDEN');
      env.authz.reset();
    });

    it('liste : filtres (type, langue, texte, entité, statut), pagination par curseur, ACL, curseur invalide', async () => {
      const ctx = ctxOf(ids.reader!);
      const sops = await env.repository.list(ctx, { types: ['sop'] });
      expect(sops.items.map((d) => d.number)).toEqual(['BIO-SOP-PV-002', 'BIO-SOP-PV-001']);
      const page1 = await env.repository.list(ctx, { limit: 1 });
      expect(page1.items).toHaveLength(1);
      expect(page1.nextCursor).toBeDefined();
      const page2 = await env.repository.list(ctx, { limit: 1, cursor: page1.nextCursor! });
      expect(page2.items[0]?.id).not.toBe(page1.items[0]?.id);
      expect((await env.repository.list(ctx, { language: 'en' })).items.map((d) => d.type)).toEqual(
        ['report'],
      );
      expect((await env.repository.list(ctx, { q: 'gestion DES' })).items).toHaveLength(1);
      expect((await env.repository.list(ctx, { status: ['signed'] })).items).toEqual([]);
      const product = { module: 'm0' as const, type: 'product', id: env.fx.productId as UUID };
      expect(
        (await env.repository.listForEntity(ctx, product, { types: ['sop'] })).map((d) => d.id),
      ).toEqual([ids.sop]);
      env.authz.deny('core.document.read', ids.reader!);
      expect((await env.repository.list(ctx, {})).items).toEqual([]);
      env.authz.reset();
      expect(await errorCodeOf(env.repository.list(ctx, { cursor: 'invalide' }))).toBe(
        'VALIDATION',
      );
    });

    it('brouillon : révision optimiste (CONFLICT), audit sans contenu, refus d’écriture', async () => {
      const doc = await env.repository.get(ctxOf(ids.writer!), ids.sop!);
      const v = doc.currentVersion.id;
      const ctx = ctxOf(ids.writer!);
      const r = await env.repository.updateContent(ctx, v, {
        tiptapJson: sopContent('Nouveau texte fictif.'),
        revision: 0,
      });
      expect(r).toEqual({ revision: 1 });
      const last = env.audit.records.at(-1)!.input;
      expect(last).toMatchObject({ action: 'update', reason: 'draft_checkpoint' });
      expect(JSON.stringify(last)).not.toContain('Nouveau texte');
      expect(
        await errorCodeOf(
          env.repository.updateContent(ctx, v, { tiptapJson: sopContent('x'), revision: 0 }),
        ),
      ).toBe('CONFLICT');
      expect((await env.repository.getContent(ctx, v)).revision).toBe(1);
      env.authz.deny('core.document.edit', ids.writer!);
      expect(
        await errorCodeOf(
          env.repository.updateContent(ctx, v, { tiptapJson: sopContent('x'), revision: 1 }),
        ),
      ).toBe('FORBIDDEN');
      env.authz.reset();
    });

    it('version figée : brouillon LOCKED, contenu figé et instantané lus ; nouvelle version refusée tant que la version est en cours', async () => {
      const doc = await createSop('Figée');
      const v = doc.currentVersion.id;
      const ctx = ctxOf(ids.writer!);
      await env.lifecycle.submitForReview(ctx, v);
      expect(
        await errorCodeOf(
          env.repository.updateContent(ctx, v, { tiptapJson: sopContent('x'), revision: 0 }),
        ),
      ).toBe('LOCKED');
      const content = await env.repository.getContent(ctx, v);
      expect(content.mergeSnapshot).toBeUndefined();
      expect(JSON.stringify(content.tiptapJson)).toContain('Procédure fictive Figée');
      expect(
        await errorCodeOf(
          env.repository.newVersion(ctx, doc.id, { kind: 'minor', changeReason: 'Révision' }),
        ),
      ).toBe('INVALID_STATE');
      expect(
        await errorCodeOf(
          env.repository.newVersion(ctx, doc.id, { kind: 'minor', changeReason: ' ' }),
        ),
      ).toBe('REASON_REQUIRED');
    });

    it('REQ-M0-027 : version signée immuable en base (déclencheur), nouvelle version mineure puis majeure depuis la version en vigueur', async () => {
      const doc = await signedSop('Signée');
      const signedId = doc.currentVersion.id;
      await expect(
        env.prisma.documentVersion.update({ where: { id: signedId }, data: { changeReason: 'x' } }),
      ).rejects.toThrow(/BIOVIGIL_IMMUTABLE/);
      const ctx = ctxOf(ids.writer!);
      const minor = await env.repository.newVersion(ctx, doc.id, {
        kind: 'minor',
        changeReason: 'Correction mineure fictive',
      });
      expect(minor).toMatchObject({ version: '1.1', status: 'draft' });
      expect(minor.steps.map((s) => s.assignee)).toEqual(['qa', 'pv_head']);
      const view = await env.repository.get(ctx, doc.id);
      expect(view.effectiveVersion?.id).toBe(signedId);
      expect(view.currentVersion.id).toBe(minor.id);
      const content = await env.repository.getContent(ctx, minor.id);
      expect(JSON.stringify(content.tiptapJson)).toContain('Procédure fictive Signée');
      expect(env.audit.records.at(-1)!.input).toMatchObject({
        action: 'create',
        reason: 'Correction mineure fictive',
        metadata: { sourceVersionId: signedId, kind: 'minor' },
      });
      // Une nouvelle version tant que la 1.1 est en brouillon : refusée.
      expect(
        await errorCodeOf(
          env.repository.newVersion(ctx, doc.id, { kind: 'major', changeReason: 'Refonte' }),
        ),
      ).toBe('INVALID_STATE');
    });

    it('REQ-M0-033 : gabarits de M0 créés en brouillon (FR et EN, plan du catalogue) ; un gabarit signé sert de source', async () => {
      const ctx = ctxOf(ids.writer!);
      const seeded = await seedCoreTemplates(env.repository, ctx, NODE_CODE);
      expect(seeded).toHaveLength(coreTemplateCatalogue().length * 2);
      const sop = seeded.find((t) => t.code === 'TPL-CORE-SOP' && t.language === 'en')!;
      const view = await env.repository.get(ctx, sop.documentId);
      expect(view).toMatchObject({ type: 'template', language: 'en' });
      expect(view.title).toMatch(/^TPL-CORE-SOP — /);
      expect(view.currentVersion.steps.map((s) => [s.meaning, s.assignee ?? null])).toEqual([
        ['authored', null],
        ['reviewed', 'qa'],
        ['approved', null],
      ]);

      // Gabarit signé : un document créé depuis lui reprend son contenu figé et son contexte.
      const tpl = await env.repository.create(ctx, {
        type: 'template',
        title: 'Gabarit fictif',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: { kind: 'generated', tiptapJson: sopContent('Modèle fictif de lettre.') },
        signaturePlanOverride: [{ order: 1, meaning: 'approved', assigneeRole: 'pv_head' }],
      });
      const tv = tpl.currentVersion.id;
      await env.lifecycle.submitForReview(ctx, tv);
      await signVersion(env, { signerId: ids.head!, versionId: tv, meaning: 'approved' });
      await env.prisma.$transaction((tx) =>
        env.lifecycle.completeSigning({ ...ctxOf(ids.head!), tx: tx as unknown as TxClient }, tv),
      );
      const fromTpl = await env.repository.create(ctx, {
        type: 'correspondence',
        title: 'Lettre fictive',
        module: 'm0',
        language: 'fr',
        classificationCode: NODE_CODE,
        source: {
          kind: 'template',
          templateDocumentId: tpl.id,
          mergeContext: [{ module: 'm0', type: 'product', id: env.fx.productId as UUID }],
        },
      });
      expect(fromTpl.links).toEqual([
        { entity: { module: 'm0', type: 'product', id: env.fx.productId }, role: 'reference' },
      ]);
      const content = await env.repository.getContent(ctx, fromTpl.currentVersion.id);
      expect(JSON.stringify(content.tiptapJson)).toContain('Modèle fictif de lettre.');
      const row = await env.prisma.document.findUniqueOrThrow({ where: { id: fromTpl.id } });
      expect(row.templateDocumentId).toBe(tpl.id);
    });

    it('rattachements : idempotents, retrait motivé (suppression logique), réactivation, erreurs', async () => {
      const ctx = ctxOf(ids.writer!);
      const entity = { module: 'm0' as const, type: 'product', id: env.fx.productId as UUID };
      const before = env.audit.records.length;
      await env.repository.link(ctx, ids.sop!, entity, 'evidence');
      await env.repository.link(ctx, ids.sop!, entity, 'evidence');
      expect(env.audit.records.length - before).toBe(1);
      expect(env.events.published.at(-1)).toMatchObject({
        name: 'core.document.linked',
        payload: { role: 'evidence' },
      });
      expect(await errorCodeOf(env.repository.link(ctx, ids.sop!, entity, 'owner'))).toBe(
        'VALIDATION',
      );
      expect(await errorCodeOf(env.repository.unlink(ctx, ids.sop!, entity, ''))).toBe(
        'REASON_REQUIRED',
      );
      await env.repository.unlink(ctx, ids.sop!, entity, 'Rattachement erroné fictif');
      const rows = await env.prisma.documentLink.findMany({
        where: { documentId: ids.sop!, entityType: 'product' },
      });
      expect(rows.map((r) => [r.linkRole, r.deleteReason])).toEqual(
        expect.arrayContaining([
          ['subject', 'Rattachement erroné fictif'],
          ['evidence', 'Rattachement erroné fictif'],
        ]),
      );
      expect(rows.every((r) => r.deletedAt !== null)).toBe(true);
      expect((await env.repository.get(ctx, ids.sop!)).links.map((l) => l.entity.type)).toEqual([
        'presentation',
      ]);
      expect(
        await errorCodeOf(env.repository.link(ctx, ids.sop!, { ...entity, id: 'x' as UUID })),
      ).toBe('VALIDATION');
      expect(await errorCodeOf(env.repository.unlink(ctx, ids.sop!, entity, 'Déjà retiré'))).toBe(
        'NOT_FOUND',
      );
      await env.repository.link(ctx, ids.sop!, entity);
      // Réactivation des liens retirés (même clé) : de nouveau visibles.
      await env.repository.link(ctx, ids.sop!, entity, 'evidence');
      const links = (await env.repository.get(ctx, ids.sop!)).links.filter(
        (l) => l.entity.type === 'product',
      );
      expect(links.map((l) => l.role).sort()).toEqual(['evidence', 'subject']);
      const entry = await env.prisma.searchEntry.findFirstOrThrow({
        where: { sourceId: ids.sop! },
      });
      expect(entry.productIds).toEqual([env.fx.productId]);
    });

    it('recherche plein texte : FR et EN, requête vide, ACL', async () => {
      const ctx = ctxOf(ids.reader!);
      expect(await env.repository.search(ctx, { q: '   ' })).toEqual([]);
      const hits = await env.repository.search(ctx, { q: 'procédure fictive' });
      expect(hits.map((h) => h.number)).toContain('BIO-SOP-PV-002');
      expect(hits.every((h) => h.rank > 0)).toBe(true);
      expect(await env.repository.search(ctx, { q: 'report', language: 'en', limit: 1 })).toEqual(
        expect.any(Array),
      );
      env.authz.deny('core.document.read', ids.reader!);
      expect(await env.repository.search(ctx, { q: 'procédure fictive' })).toEqual([]);
      env.authz.reset();
    });

    it('numérotation : motif sans séquence refusé ; motif sans année : compteur perpétuel', async () => {
      await expect(
        env.prisma.$transaction((tx) =>
          env.repository.nextNumber(tx, 'BIO-X-{year}', { year: 2026, area: 'PV', type: 'SOP' }),
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION' });
      const n = await env.prisma.$transaction((tx) =>
        env.repository.nextNumber(tx, 'BIO-{type}-{seq}', { year: 2026, area: 'PV', type: 'Q' }),
      );
      expect(n).toBe('BIO-Q-000001');
      const seq = await env.prisma.numberSequence.findFirstOrThrow({ where: { prefix: 'QX' } });
      expect(seq.year).toBe(PERPETUAL_SEQUENCE_YEAR);
    });

    it('signatures en table : invalidation auditée, événement, motif tronqué ; liste vide sans cible', async () => {
      const doc = await createSop('Invalidation');
      const v = doc.currentVersion.id;
      await env.lifecycle.submitForReview(ctxOf(ids.writer!), v);
      await signVersion(env, { signerId: ids.qa!, versionId: v, meaning: 'reviewed' });
      expect(await env.signatures.listForTarget({})).toEqual([]);
      const listed = await env.signatures.listForTarget({ documentVersionId: v });
      expect(listed).toEqual([
        expect.objectContaining({ meaning: 'reviewed', signerPrintedName: 'Signataire fictif' }),
      ]);
      const reason = 'R'.repeat(250);
      const n = await env.prisma.$transaction((tx) =>
        env.signatures.invalidateForVersion(
          { ...ctxOf(ids.qa!), tx: tx as unknown as TxClient },
          v,
          reason,
        ),
      );
      expect(n).toBe(1);
      expect(env.events.published.at(-1)).toMatchObject({
        name: 'core.signature.invalidated',
        payload: { documentVersionId: v, count: 1, reason: `${'R'.repeat(197)}...` },
      });
      expect(
        (await env.signatures.listForTarget({ documentVersionId: v }))[0]?.invalidatedAt,
      ).toEqual(expect.any(String));
      const again = await env.prisma.$transaction((tx) =>
        env.signatures.invalidateForVersion(
          { ...ctxOf(ids.qa!), tx: tx as unknown as TxClient },
          v,
          'Encore',
        ),
      );
      expect(again).toBe(0);
    });
  },
);

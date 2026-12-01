/**
 * Tests propres aux simulacres métier (hors suite de contrat) : adossement au cœur M0-07
 * (transactions, audit, événements, paramètres), outils de test et cas limites.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  isBiovigilError,
  type DeadlineRuleDef,
  type RequestContext,
  type SignatureChallenge,
  type TxClient,
  type UUID,
} from '@biovigil/contracts';
import { compute } from '@biovigil/deadlines';
import { createInMemoryCore, type InMemoryCore } from './core/create-core.js';
import {
  BUSINESS_ENTITY_TYPES,
  LATE_JUSTIFICATION_TASK_TYPE,
  SECOND_PERSON_CHECK_TASK_TYPE,
  createInMemoryBusiness,
  decodeFakeIdToken,
  idTokenForChallenge,
  m0Ref,
  nonceFromReauthUrl,
  paginate,
  parseWebsearch,
  type InMemoryBusiness,
} from './business.js';

const AUTHOR = '0190a000-0000-7000-8000-00000000c001' as UUID;
const REVIEWER = '0190a000-0000-7000-8000-00000000c002' as UUID;
const APPROVER = '0190a000-0000-7000-8000-00000000c003' as UUID;
const ADMIN = '0190a000-0000-7000-8000-00000000c004' as UUID;
const EXTERNAL_TX = Object.freeze({ externalTransaction: true }) as unknown as TxClient;

const RULE_BD: DeadlineRuleDef = {
  code: 'M2_MOCK_TEST_10BD',
  version: 1,
  module: 'm2',
  titleKey: 'testing.deadline.10bd',
  legalBasis: 'test',
  day0DefinitionKey: 'testing.deadline.day0',
  computation: { kind: 'business_days', days: 10 },
  holidayPolicy: 'none',
  evidenceKinds: ['entity_state'],
  taskType: 'm2.signal.assess',
};

const RULE_BEFORE: DeadlineRuleDef = {
  code: 'M4_MOCK_TEST_30D_BEFORE',
  version: 1,
  module: 'm4',
  titleKey: 'testing.deadline.before',
  legalBasis: 'test',
  day0DefinitionKey: 'testing.deadline.day0',
  computation: { kind: 'offset_before', amount: 30, unit: 'calendar_days' },
  holidayPolicy: 'none',
  evidenceKinds: ['submission_ack'],
};

async function expectCode(p: Promise<unknown>, code: string): Promise<void> {
  const e: unknown = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(isBiovigilError(e) ? e.code : e).toBe(code);
}

let core: InMemoryCore;
let biz: InMemoryBusiness;
let author: RequestContext;
let reviewer: RequestContext;
let approver: RequestContext;

beforeEach(() => {
  core = createInMemoryCore();
  biz = createInMemoryBusiness({ core, rules: [RULE_BD, RULE_BEFORE] });
  author = core.context({ actor: { id: AUTHOR, roles: ['regulatory_affairs'] } });
  reviewer = core.context({ actor: { id: REVIEWER, roles: ['pv_head'] } });
  approver = core.context({ actor: { id: APPROVER, roles: ['qa'] } });
});

function token(ctx: RequestContext, c: SignatureChallenge, extra: Record<string, unknown> = {}) {
  return idTokenForChallenge(biz.oidc, c.reauthUrl, { sub: ctx.actor.id, ...extra });
}

async function sign(ctx: RequestContext, versionId: UUID, meaning: 'reviewed' | 'approved') {
  const c = await biz.esign.createChallenge(ctx, {
    target: { kind: 'document_version', documentVersionId: versionId },
    meaning,
  });
  return biz.esign.sign(ctx, { challengeId: c.challengeId, idToken: token(ctx, c) });
}

async function signedDoc(title = 'PNF synthétique') {
  const d = await biz.documents.create(author, {
    type: 'validation_record',
    title,
    module: 'm0',
    language: 'fr',
    classificationCode: 'TEST',
    source: { kind: 'blank' },
  });
  await biz.documents.submitForReview(author, d.currentVersion.id);
  await sign(reviewer, d.currentVersion.id, 'reviewed');
  await sign(approver, d.currentVersion.id, 'approved');
  return d;
}

describe('adossement au cœur M0-07', () => {
  it('types d’entités métier enregistrés ; audit chaîné et événements publiés', async () => {
    for (const t of BUSINESS_ENTITY_TYPES) expect(core.entityTypes.get('m0', t.type)).toBe(t);
    const d = await signedDoc();
    const actions = core.audit.all().map((e) => `${e.entityType}:${e.action}`);
    expect(actions).toEqual(
      expect.arrayContaining([
        'document:create',
        'document_version:status_change',
        'signature:sign',
      ]),
    );
    expect((await core.audit.verifyChain()).ok).toBe(true);
    expect(core.events.published('core.signature.applied')).toHaveLength(2);
    const status = core.events
      .published('core.document_version.status_changed')
      .map((e) => (e.payload as { to: string }).to);
    expect(status).toEqual(['in_review', 'approved', 'signed']);
    const view = biz.documents.peek(d.id);
    const rendition = view.currentVersion.renditions[0];
    expect(core.storage.head(rendition?.fileId as UUID)?.retainUntil).toBeDefined();
  });

  it('annulation de la transaction : état, audit et événements retirés', async () => {
    const before = core.audit.all().length;
    let id: UUID | undefined;
    await expect(
      core.transaction(author, async (tctx) => {
        const d = await biz.documents.create(tctx, {
          type: 'sop',
          title: 'Annulé',
          module: 'm0',
          language: 'fr',
          classificationCode: 'TEST',
          source: { kind: 'blank' },
        });
        id = d.id;
        await biz.documents.updateContent(tctx, d.currentVersion.id, {
          tiptapJson: { type: 'doc', content: [] },
          revision: 0,
        });
        throw new Error('échec simulé');
      }),
    ).rejects.toThrow('échec simulé');
    expect(id).toBeDefined();
    await expectCode(biz.documents.get(author, id as UUID), 'NOT_FOUND');
    expect(core.audit.all()).toHaveLength(before);
    expect(core.events.published('core.document.created')).toEqual([]);
  });

  it('un enregistrement mis en scène retrouve son état à l’annulation', async () => {
    const d = await biz.documents.create(author, {
      type: 'sop',
      title: 'Lien',
      module: 'm0',
      language: 'fr',
      classificationCode: 'TEST',
      source: { kind: 'blank' },
    });
    await expect(
      core.transaction(author, async (tctx) => {
        await biz.documents.link(tctx, d.id, m0Ref('task', AUTHOR), 'evidence');
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(biz.documents.peek(d.id).links).toEqual([]);
  });
});

describe('esign (simulacre)', () => {
  const target = { kind: 'entity_snapshot' as const, entity: m0Ref('task', AUTHOR), snapshot: 1 };

  it('jeton : émetteur, expiration et `oid` contrôlés', async () => {
    const c = await biz.esign.createChallenge(reviewer, { target, meaning: 'approved' });
    expect(decodeFakeIdToken(token(reviewer, c))?.oid).toBe(REVIEWER);
    expect(decodeFakeIdToken('pas.un-jeton')).toBeUndefined();
    await expectCode(
      biz.esign.sign(reviewer, {
        challengeId: c.challengeId,
        idToken: token(reviewer, c, { iss: 'https://autre.example.test' }),
      }),
      'REAUTH_FAILED',
    );
    const stale = token(reviewer, c);
    core.clock.advance({ seconds: 301 });
    await expectCode(
      biz.esign.sign(reviewer, { challengeId: c.challengeId, idToken: stale }),
      'REAUTH_REQUIRED',
    );
    expect(biz.esign.nonceOf(c.challengeId)).toBe(nonceFromReauthUrl(c.reauthUrl));
  });

  it('paramètre `esign.max_auth_age_seconds` du cœur respecté', async () => {
    core.settings.setSettingForTest('esign.max_auth_age_seconds', 60);
    const c = await biz.esign.createChallenge(reviewer, { target, meaning: 'approved' });
    await expectCode(
      biz.esign.sign(reviewer, {
        challengeId: c.challengeId,
        idToken: token(reviewer, c, { authAgeSeconds: 61 }),
      }),
      'REAUTH_FAILED',
    );
  });

  it('administrateur (flag `sod.admin_cannot_sign`) et action « pour le compte de » refusés', async () => {
    const admin = core.context({ actor: { id: ADMIN, roles: ['admin_system'] } });
    await expectCode(
      biz.esign.createChallenge(admin, { target, meaning: 'approved' }),
      'FORBIDDEN',
    );
    const delegated = core.context({ actor: { id: ADMIN, roles: ['qa'], onBehalfOf: REVIEWER } });
    await expectCode(
      biz.esign.createChallenge(delegated, { target, meaning: 'approved' }),
      'FORBIDDEN',
    );
  });

  it('séparation des tâches désactivée par flag : l’auteur peut réviser', async () => {
    core.settings.setFlagForTest('sod.author_cannot_review', false);
    const self = core.context({ actor: { id: AUTHOR, roles: ['pv_head'] } });
    const d = await biz.documents.create(self, {
      type: 'sop',
      title: 'SoD',
      module: 'm0',
      language: 'fr',
      classificationCode: 'TEST',
      source: { kind: 'blank' },
    });
    await biz.documents.submitForReview(self, d.currentVersion.id);
    expect((await sign(self, d.currentVersion.id, 'reviewed')).meaning).toBe('reviewed');
  });
});

describe('documents, export et import (simulacres)', () => {
  it('gabarit : utilisable seulement une fois signé ; plan assigné à un rôle', async () => {
    const qa = core.context({ actor: { id: APPROVER, roles: ['qa'] } });
    const tpl = await biz.documents.create(qa, {
      type: 'template',
      title: 'Gabarit',
      module: 'm0',
      language: 'fr',
      classificationCode: 'TPL',
      source: { kind: 'generated', tiptapJson: { type: 'doc', content: [{ type: 'p' }] } },
      signaturePlanOverride: [{ order: 1, meaning: 'approved', assigneeRole: 'pv_head' }],
    });
    const fromTpl = {
      type: 'sop' as const,
      title: 'Depuis gabarit',
      module: 'm0' as const,
      language: 'fr' as const,
      classificationCode: 'TEST',
      source: { kind: 'template' as const, templateDocumentId: tpl.id },
    };
    await expectCode(biz.documents.create(author, fromTpl), 'INVALID_STATE');
    await biz.documents.submitForReview(qa, tpl.currentVersion.id);
    await expectCode(sign(approver, tpl.currentVersion.id, 'approved'), 'FORBIDDEN');
    await sign(reviewer, tpl.currentVersion.id, 'approved');
    const d = await biz.documents.create(author, fromTpl);
    expect(biz.documents.versionContent(d.currentVersion.id)).toEqual({
      type: 'doc',
      content: [{ type: 'p' }],
    });
  });

  it('export : signatures dans le PDF factice ; chemins de paquet sûrs et uniques', async () => {
    const d = await signedDoc();
    const pdf = await biz.exports.renderPdfA(author, d.currentVersion.id, {
      includeAuditSummary: true,
    });
    const file = biz.exports.getFile(pdf.fileId);
    expect(file?.text).toContain('% signature approved');
    expect(file?.text).toContain('audit');
    expect(core.events.published('core.export.generated')).toHaveLength(1);
    const item = { versionId: d.currentVersion.id, format: 'pdfa' as const };
    await expectCode(
      biz.exports.buildPackage(author, {
        name: 'p',
        items: [{ ...item, pathInZip: '../evasion.pdf' }],
      }),
      'VALIDATION',
    );
    await expectCode(
      biz.exports.buildPackage(author, {
        name: 'p',
        items: [
          { ...item, pathInZip: 'a.pdf' },
          { ...item, pathInZip: 'a.pdf' },
        ],
      }),
      'VALIDATION',
    );
    const pkg = await biz.exports.buildPackage(author, {
      name: 'p',
      items: [item, { versionId: d.currentVersion.id, format: 'xml' }],
    });
    expect(biz.exports.getFile(pkg.fileId)?.text).toContain('SHA256SUMS');
  });

  it('import : doublon détecté ; lot terminé seulement après signature du procès-verbal', async () => {
    const put = (t: string) =>
      core.storage.put(author, {
        bytes: new TextEncoder().encode(t),
        mime: 'application/pdf',
        filename: `${t}.pdf`,
      });
    const a = await put('a');
    const b = await put('a');
    const { batchId } = await biz.imports.createBatch(author, { sourceDescription: 'Archives' });
    const { itemIds } = await biz.imports.addFiles(author, batchId, [a.fileId, b.fileId]);
    expect(biz.imports.getItem(author, itemIds[1] as UUID).status).toBe('duplicate');
    await biz.imports.excludeItem(author, itemIds[0] as UUID, 'Hors périmètre');
    await expectCode(biz.imports.completeBatch(author, batchId), 'INVALID_STATE');
    const { transferRecordDocumentId: pv } = await biz.imports.closeBatch(author, batchId);
    await expectCode(biz.imports.addFiles(author, batchId, [a.fileId]), 'INVALID_STATE');
    await expectCode(biz.imports.completeBatch(author, batchId), 'INVALID_STATE');
    const pvVersion = biz.documents.peek(pv).currentVersion.id;
    await biz.documents.submitForReview(author, pvVersion);
    await sign(reviewer, pvVersion, 'reviewed');
    await sign(approver, pvVersion, 'approved');
    expect((await biz.imports.completeBatch(author, batchId)).status).toBe('completed');
    const evt = core.events.published('core.import.batch_completed')[0];
    expect((evt?.payload as { counts: Record<string, number> }).counts).toMatchObject({
      excluded: 1,
      duplicate: 1,
    });
  });
});

describe('échéances (simulacre)', () => {
  const entity = { module: 'm2' as const, type: 'signal', id: AUTHOR };
  const ctx = () => ({
    ...core.context({ actor: { kind: 'service', id: ADMIN, roles: [] } }),
    tx: EXTERNAL_TX,
  });

  it('jours ouvrables comptés en jours civils sans flag ; avec flag approuvé, calcul ouvrable', async () => {
    const m2 = biz.deadlines.forModule('m2');
    const civil = await m2.schedule(ctx(), { rule: RULE_BD.code, entity, day0: '2027-06-04' });
    expect(civil.dueAt).toBe(compute(RULE_BD, { day0: '2027-06-04' }).dueAt);
    core.settings.setFlagForTest(`deadlines.business_days.${RULE_BD.code}`, true);
    const other = { ...entity, id: REVIEWER };
    const bd = await m2.schedule(ctx(), { rule: RULE_BD.code, entity: other, day0: '2027-06-04' });
    expect(Date.parse(bd.dueAt)).toBeGreaterThan(Date.parse(civil.dueAt));
    expect(biz.deadlines.detailOf(bd.id).countedAs).toBe('business_days');
  });

  it('`offset_before` déjà passée : échéance maintenant + escalade immédiate', async () => {
    core.clock.set('2027-06-09T14:00:00.000Z');
    const v = await biz.deadlines.forModule('m4').schedule(ctx(), {
      rule: RULE_BEFORE.code,
      entity: { module: 'm4', type: 'shortage', id: AUTHOR },
      day0: '2027-06-20',
    });
    expect(Date.parse(v.dueAt)).toBe(Date.parse('2027-06-09T14:00:00Z'));
    expect(core.events.published('core.deadline.escalated').length).toBeGreaterThan(0);
  });

  it('`offset_before` déjà passée dans une transaction ouverte : escalade sans blocage', async () => {
    core.clock.set('2027-06-09T14:00:00.000Z');
    const author = core.context({ actor: { kind: 'service', id: ADMIN, roles: [] } });
    const v = await core.transaction(author, (tctx) =>
      biz.deadlines.forModule('m4').schedule(tctx, {
        rule: RULE_BEFORE.code,
        entity: { module: 'm4', type: 'shortage', id: REVIEWER },
        day0: '2027-06-20',
      }),
    );
    expect(Date.parse(v.dueAt)).toBe(Date.parse('2027-06-09T14:00:00Z'));
    expect(core.events.published('core.deadline.escalated').length).toBeGreaterThan(0);
  });

  it('travailleur : missed, tâche de justification de retard, rappels publiés une fois', async () => {
    const m2 = biz.deadlines.forModule('m2');
    const v = await m2.schedule(ctx(), {
      rule: RULE_BD.code,
      entity,
      day0: '2027-06-04',
      owner: { role: 'pv_head' },
    });
    core.clock.set(new Date(Date.parse(v.dueAt) + 60_000));
    await biz.deadlines.tick();
    await biz.deadlines.tick();
    expect((await m2.listForEntity(entity))[0]?.status).toBe('missed');
    const queue = await biz.tasks.myQueue(core.context({ actor: { roles: ['pv_head'] } }));
    expect(queue.items.map((t) => t.type)).toEqual(
      expect.arrayContaining([LATE_JUSTIFICATION_TASK_TYPE, RULE_BD.taskType]),
    );
    const labels = core.events
      .published('core.deadline.reminder_sent')
      .map((e) => (e.payload as { offsetLabel: string }).offsetLabel);
    expect(new Set(labels).size).toBe(labels.length);
    expect(core.events.published('core.deadline.missed')).toHaveLength(1);
    expect(biz.deadlines.deliveries(v.id).length).toBeGreaterThan(0);
  });

  it('règles : schéma validé, version décroissante refusée, aperçu', async () => {
    expect(() => biz.deadlines.registerRule({ ...RULE_BD, code: 'BAD' })).toThrow();
    expect(() => biz.deadlines.registerRule({ ...RULE_BD, version: 0 })).toThrow();
    biz.deadlines.registerRule({ ...RULE_BD, version: 2 });
    expect(() => biz.deadlines.registerRule(RULE_BD)).toThrow();
    expect(biz.deadlines.listRules().find((r) => r.code === RULE_BD.code)?.version).toBe(2);
    expect((await biz.deadlines.preview(RULE_BD.code, { day0: '2027-06-04' })).dueAt).toBe(
      compute(RULE_BD, { day0: '2027-06-04' }).dueAt,
    );
  });
});

describe('tâches, recherche, notifications (simulacres)', () => {
  it('double vérification : audit `verify_second_person` à la clôture', async () => {
    const alice = core.context({ actor: { id: AUTHOR, roles: ['pv_specialist'] } });
    const bob = core.context({ actor: { id: REVIEWER, roles: ['pv_specialist'] } });
    const t = await biz.tasks.requestSecondPersonCheck(alice, {
      entity: m0Ref('document', AUTHOR),
      fieldPath: 'dose.value',
      valueHash: 'b'.repeat(64),
    });
    expect(t.type).toBe(SECOND_PERSON_CHECK_TASK_TYPE);
    await expectCode(biz.tasks.complete(alice, t.id, 'ok'), 'FORBIDDEN');
    await biz.tasks.claim(bob, t.id);
    await expectCode(biz.tasks.complete(bob, t.id), 'VALIDATION');
    await biz.tasks.complete(bob, t.id, 'conforme');
    expect(core.audit.all().some((e) => e.action === 'verify_second_person')).toBe(true);
    expect(biz.tasks.peek(t.id).outcome).toBe('conforme');
    await expectCode(
      biz.tasks.requestSecondPersonCheck(alice, {
        entity: m0Ref('document', AUTHOR),
        fieldPath: 'x',
        valueHash: 'pas-un-hachage',
      }),
      'VALIDATION',
    );
  });

  it('types de tâches : type `core.*` inconnu refusé ; mode strict', async () => {
    const strict = createInMemoryBusiness({
      core,
      taskTypes: [{ code: 'm1.case.triage', module: 'm1', titleKey: 'k', requiresOutcome: false }],
    });
    const e = m0Ref('task', AUTHOR);
    await expectCode(strict.tasks.create(author, { type: 'm1.other', entity: e }), 'VALIDATION');
    await expectCode(biz.tasks.create(author, { type: 'core.nope', entity: e }), 'VALIDATION');
    expect((await strict.tasks.create(author, { type: 'm1.case.triage', entity: e })).title).toBe(
      'k',
    );
  });

  it('recherche : analyse `websearch` (OR, guillemets, exclusion)', () => {
    expect(parseWebsearch('a OR b "c d" -e')).toEqual({
      groups: [['a', 'b'], ['c d']],
      excluded: ['e'],
    });
    expect(paginate([1, 2, 3], { limit: 2 })).toEqual({ items: [1, 2], nextCursor: '2', total: 3 });
    expect(paginate([1, 2, 3], { cursor: '2' }).items).toEqual([3]);
  });

  it('notifications : courriel désactivé par défaut ; rôles résolus par l’annuaire du cœur', async () => {
    const n = createInMemoryBusiness({
      core,
      notificationTemplates: [
        {
          code: 'core.test',
          module: 'm0',
          channels: ['in_app', 'email'],
          params: { ref: 'ref' },
          subjectKey: 'subject',
          bodyKey: 'body',
        },
      ],
    }).notifications;
    const params = { ref: { kind: 'ref' as const, value: 'BIO-DOC-2027-000001' } };
    const defaultUser = core.ctx.actor.id;
    const r = await n.notify(core.ctx, {
      template: 'core.test',
      to: [{ role: 'pv_head' }],
      params,
    });
    expect(r.notificationIds).toHaveLength(1);
    expect((await n.inbox(core.ctx, {})).items[0]?.rendered).toContain('BIO-DOC-2027-000001');
    expect(n.sentEmails()).toEqual([]);
    core.settings.setFlagForTest('notifications.email_enabled', true);
    await n.notify(core.ctx, { template: 'core.test', to: [{ userId: defaultUser }], params });
    const [mail] = n.sentEmails();
    expect(mail?.toUserId).toBe(defaultUser);
    expect(mail?.body).toContain('BIO-DOC-2027-000001');
    await expectCode(
      n.notify(core.ctx, {
        template: 'core.test',
        to: [],
        params,
      }),
      'VALIDATION',
    );
    expect(() =>
      n.registerTemplate({
        code: 'Mauvais',
        module: 'm0',
        channels: ['in_app'],
        params: {},
        subjectKey: 's',
        bodyKey: 'b',
      }),
    ).toThrow();
    const free = { ref: { kind: 'ref', value: 'Prénom Nom' } } as unknown as typeof params;
    await expectCode(
      n.notify(core.ctx, { template: 'core.test', to: [{ userId: defaultUser }], params: free }),
      'VALIDATION',
    );
  });
});

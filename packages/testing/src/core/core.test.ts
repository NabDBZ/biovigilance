import { describe, expect, it } from 'vitest';
import {
  AUDIT_GENESIS_HASH,
  BiovigilError,
  coreConfigChanged,
  coreReferentialUpdated,
  m1,
  type UUID,
} from '@biovigil/contracts';
import { computeAuditHash } from '../audit/in-memory-audit.js';
import { canonicalize, sha256Hex } from './jcs.js';
import { FakeClock } from './clock.js';
import { uuidv7 } from './ids.js';
import { changedPaths, isUnderAny, mapAtPatterns } from './json-paths.js';
import { createInMemoryCore } from './create-core.js';
import { InMemoryTransactions } from './transactions.js';

const entityId = '0190b000-0000-7000-8000-000000000e01' as UUID;
const entity = { module: 'm0' as const, type: 'setting', id: entityId };

describe('outils', () => {
  it('JCS : clés triées, sans espace, nombres ECMAScript', () => {
    expect(canonicalize({ b: 1, a: [true, null, 'é'], c: { z: 1e21, y: 0.1 } })).toBe(
      '{"a":[true,null,"é"],"b":1,"c":{"y":0.1,"z":1e+21}}',
    );
    expect(() => canonicalize(Number.NaN)).toThrow();
  });

  it('UUID v7 : version et variante', () => {
    expect(uuidv7(new Date('2026-11-28T00:00:00Z'))).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('horloge : avance seulement, date HE', () => {
    const c = new FakeClock('2026-11-29T04:30:00.000Z');
    expect(c.today()).toBe('2026-11-28');
    expect(() => c.advance(-1)).toThrow();
    c.advance({ hours: 1 });
    expect(c.today()).toBe('2026-11-29');
  });

  it('chemins JSON : diff des feuilles, motifs, remplacement', async () => {
    expect(changedPaths({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 }, d: [] })).toEqual(['b.c', 'd']);
    expect(isUnderAny('patients[2].initials', ['$.patients[*].initials'])).toBe(true);
    expect(isUnderAny('patients[2].age', ['patients[*].initials'])).toBe(false);
    const out = await mapAtPatterns({ p: [{ i: 'x' }, { i: 'y' }] }, ['p[*].i'], async () => 'Z');
    expect(out).toEqual({ p: [{ i: 'Z' }, { i: 'Z' }] });
  });
});

describe('transactions et chaîne d’audit', () => {
  it('sérialise deux transactions concurrentes (verrou de chaîne) et garde la chaîne valide', async () => {
    const core = createInMemoryCore();
    const ctx = core.context();
    let releaseFirst!: () => void;
    const gate = new Promise<void>((r) => (releaseFirst = r));
    const first = core.transaction(ctx, async (t) => {
      await core.audit.record(t, { action: 'create', entity, after: { v: 1 } });
      await gate;
      await core.audit.record(t, { action: 'status_change', entity, after: { v: 2 } });
    });
    const second = core.transaction(ctx, (t) =>
      core.audit.record(t, { action: 'status_change', entity, after: { v: 3 } }),
    );
    await Promise.resolve();
    releaseFirst();
    await Promise.all([first, second]);
    const seqs = core.audit.all().map((e) => [e.seq, (e.after as { v: number }).v]);
    expect(seqs).toEqual([
      [1n, 1],
      [2n, 2],
      [3n, 3],
    ]);
    expect((await core.audit.verifyChain()).ok).toBe(true);
    expect(core.audit.all()[0]!.prevHash).toBe(AUDIT_GENESIS_HASH);
  });

  it('le hachage suit la formule du contrat', async () => {
    const core = createInMemoryCore();
    await core.transaction(core.ctx, (t) =>
      core.audit.record(t, { action: 'create', entity, after: { v: 1 } }),
    );
    const e = core.audit.all()[0]!;
    // Forme 2 (contrats 0.3.0) : `schemaVersion` et `metadata` sont couverts par le hachage.
    expect(e.schemaVersion).toBe(2);
    const material = canonicalize({
      schemaVersion: 2,
      metadata: null,
      seq: '1',
      at: e.at,
      actorType: 'user',
      actorId: e.actorId,
      onBehalfOfId: null,
      action: 'create',
      module: 'm0',
      entityType: 'setting',
      entityId,
      before: null,
      after: { v: 1 },
      changedPaths: ['v'],
      reason: null,
      approvedBy: null,
      correlationId: e.correlationId,
    });
    expect(e.hash).toBe(sha256Hex(AUDIT_GENESIS_HASH + material));
    expect(computeAuditHash(e)).toBe(e.hash);
  });

  it('refuse un type d’entité inconnu en mode strict, l’accepte en mode souple', async () => {
    const strict = createInMemoryCore();
    const unknown = { module: 'm2' as const, type: 'unknown_thing', id: entityId };
    await expect(
      strict.transaction(strict.ctx, (t) =>
        strict.audit.record(t, { action: 'create', entity: unknown }),
      ),
    ).rejects.toThrow(BiovigilError);
    const loose = createInMemoryCore({ strictEntityTypes: false });
    await expect(
      loose.transaction(loose.ctx, (t) =>
        loose.audit.record(t, { action: 'update', entity: unknown, reason: 'motif' }),
      ),
    ).resolves.toBeDefined();
  });

  it('accepte un TxClient externe (écriture immédiate)', async () => {
    const core = createInMemoryCore();
    const tx = new InMemoryTransactions().begin();
    await core.audit.record({ ...core.ctx, tx }, { action: 'create', entity });
    expect(core.audit.all()).toHaveLength(1);
  });

  it("export d'inspection : contenu CSV sans PII", async () => {
    const core = createInMemoryCore({ actor: { roles: ['qa'] } });
    await core.referentials.upsert(core.ctx, 'person', {
      organizationId: '0190a000-0000-7000-8000-00000000b001',
      fullName: 'ZZ-NOM-CANARI',
    });
    const { exportId } = await core.audit.exportForInspection(core.ctx, {}, 'csv');
    const exp = core.audit.getExport(exportId)!;
    expect(exp.content.split('\n')[0]).toContain('seq,at');
    expect(
      JSON.stringify(core.audit.all(), (_k, v: unknown) =>
        typeof v === 'bigint' ? v.toString() : v,
      ),
    ).not.toContain('ZZ-NOM-CANARI');
    const jsonl = core.audit.getExport(
      (await core.audit.exportForInspection(core.ctx, {}, 'jsonl')).exportId,
    )!;
    expect(jsonl.content).not.toContain('ZZ-NOM-CANARI');
  });
});

describe('bus d’événements', () => {
  const payload = () => ({ kind: 'product' as const, id: entityId, changedPaths: ['x'] });

  it('bus limité à un module : refuse un événement d’un autre émetteur', async () => {
    const core = createInMemoryCore();
    const m1Bus = core.events.forModule('m1');
    await expect(
      core.transaction(core.ctx, (t) => m1Bus.publish(t, coreReferentialUpdated, payload())),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(() => m1Bus.subscribe('m4.x', coreReferentialUpdated, async () => {})).toThrow();
    expect(() => m1Bus.subscribe('m1.sync', coreReferentialUpdated, async () => {})).not.toThrow();
  });

  it('reprises puis lettre morte ; redélivrance idempotente', async () => {
    const core = createInMemoryCore();
    let calls = 0;
    core.events.subscribe(
      'm7.config_projection',
      coreConfigChanged,
      async () => {
        calls++;
        throw new Error('panne synthétique');
      },
      { retries: 2 },
    );
    let ok = 0;
    core.events.subscribe('m1.referential_sync', coreReferentialUpdated, async () => {
      ok++;
    });
    const { eventId } = await core.transaction(core.ctx, (t) =>
      core.events.publish(t, coreReferentialUpdated, payload()),
    );
    await core.transaction(core.ctx, (t) =>
      core.events.publish(t, coreConfigChanged, {
        changeRequestId: entityId,
        targetKind: 'flag',
        targetKey: 'sod.x',
      }),
    );
    await core.flush();
    expect(calls).toBe(3);
    expect(core.events.deadLetters()).toHaveLength(1);
    expect(core.events.deadLetters()[0]!.errorCode).toBe('Error');
    expect((await core.events.redeliver(eventId)).skippedAlreadyProcessed).toBe(1);
    expect(ok).toBe(1);
    expect(core.events.isProcessed('m1.referential_sync', eventId)).toBe(true);
  });

  it('livraison automatique après validation', async () => {
    const core = createInMemoryCore({ eventDelivery: 'auto' });
    const got: string[] = [];
    core.events.subscribe('m1.referential_sync', coreReferentialUpdated, async (e) => {
      got.push(e.id);
    });
    const { eventId } = await core.transaction(core.ctx, (t) =>
      core.events.publish(t, coreReferentialUpdated, payload()),
    );
    await core.flush();
    expect(got).toEqual([eventId]);
  });

  it('abonnement en double refusé ; mode souple accepte un consommateur non déclaré', () => {
    const strict = createInMemoryCore();
    strict.events.subscribe('m1.a', coreReferentialUpdated, async () => {});
    expect(() => strict.events.subscribe('m1.a', coreReferentialUpdated, async () => {})).toThrow();
    const loose = createInMemoryCore({ strictSubscriptions: false });
    expect(() =>
      loose.events.subscribe('m6.a', coreReferentialUpdated, async () => {}),
    ).not.toThrow();
  });
});

describe('paramètres, stockage, référentiels, autorisation', () => {
  it('REQ-M0-005 : changement à deux personnes, audité et publié', async () => {
    const core = createInMemoryCore();
    const admin = core.context({ actor: { roles: ['admin_system'] } });
    const { changeRequestId } = await core.settings.proposeChange(
      admin,
      { kind: 'flag', key: 'notifications.email_enabled' },
      true,
      'Résidence confirmée (synthétique)',
    );
    await expect(core.settings.approveChange(admin, changeRequestId)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const qa = core.context({
      actor: { roles: ['qa'], id: '0190b000-0000-7000-8000-0000000000a2' as UUID },
    });
    const applied = await core.settings.approveChange(qa, changeRequestId);
    expect(applied.status).toBe('applied');
    expect(await core.settings.flag('notifications.email_enabled')).toBe(true);
    expect(core.events.published('core.config.changed')).toHaveLength(1);
    const audit = core.audit.all().find((e) => e.action === 'config_change')!;
    expect(audit.approvedBy).toBe(qa.actor.id);
    await expect(core.settings.approveChange(qa, changeRequestId)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    await expect(
      core.settings.proposeChange(
        admin,
        { kind: 'flag', key: 'sod.author_cannot_review' },
        'oui',
        'motif',
      ),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('INT-15 : flag() renvoie la valeur prudente du manifeste tant qu’aucune valeur n’est approuvée', async () => {
    const core = createInMemoryCore({ manifests: [m1.M1_MANIFEST] });
    // Valeur prudente `true` déclarée par M1 (QO-16), et non le `false` générique.
    expect(await core.settings.flag('m1.partner_awareness_starts_clock')).toBe(true);
    expect(await core.settings.flag('m1.licensor_foreign_product_is_biomed')).toBe(true);
    expect(await core.settings.flag('m1.cv_db_cases_auto_submit')).toBe(false);
    // Flag non booléen : lu par `flagValue`.
    expect(await core.settings.flagValue('m1.hc_cv_format')).toBe('R2');
    await expect(core.settings.flag('m1.hc_cv_format')).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    // Clé inconnue : valeurs prudentes de M0.
    expect(await core.settings.flag('m9.inconnu')).toBe(false);
    expect(await core.settings.flag('sod.nouveau')).toBe(true);
    // Une valeur approuvée remplace la valeur prudente ; même nature exigée.
    const admin = core.context({ actor: { roles: ['admin_system'] } });
    await expect(
      core.settings.proposeChange(
        admin,
        { kind: 'flag', key: 'm1.hc_cv_format' },
        true,
        'Nature incorrecte (synthétique)',
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    const { changeRequestId } = await core.settings.proposeChange(
      admin,
      { kind: 'flag', key: 'm1.partner_awareness_starts_clock' },
      false,
      'Réponse à QO-16 (synthétique)',
    );
    const qa = core.context({
      actor: { roles: ['qa'], id: '0190b000-0000-7000-8000-0000000000a2' as UUID },
    });
    await core.settings.approveChange(qa, changeRequestId);
    expect(await core.settings.flag('m1.partner_awareness_starts_clock')).toBe(false);
    expect(core.settings.declaredFlags().map((f) => f.key)).toContain(
      'm1.partner_awareness_starts_clock',
    );
  });

  it('URL signée : vérifiée, puis expirée ; objet corrompu détecté', async () => {
    const core = createInMemoryCore();
    const { fileId } = await core.storage.put(core.ctx, {
      bytes: new Uint8Array([1, 2]),
      mime: 'application/octet-stream',
      filename: 'a.bin',
    });
    const url = await core.storage.signedDownloadUrl(core.ctx, fileId, 60);
    expect(core.storage.resolveSignedUrl(url).bytes).toEqual(new Uint8Array([1, 2]));
    expect(() =>
      core.storage.resolveSignedUrl(
        url.replace(/sig=(.)/, (_m, c: string) => `sig=${c === '0' ? '1' : '0'}`),
      ),
    ).toThrow();
    core.clock.advance({ seconds: 61 });
    expect(() => core.storage.resolveSignedUrl(url)).toThrow();
    core.storage.corruptForTest(fileId);
    await expect(core.storage.get(core.ctx, fileId)).rejects.toMatchObject({
      code: 'HASH_MISMATCH',
    });
  });

  it('effacement cryptographique : objets de la portée illisibles', async () => {
    const core = createInMemoryCore({ actor: { roles: ['qa'] } });
    const scope = { module: 'm0' as const, type: 'person', id: entityId };
    const { fileId } = await core.storage.put(core.ctx, {
      bytes: new Uint8Array([1]),
      mime: 'x/y',
      filename: 'f',
      encryptionScope: scope,
    });
    await core.pii.shred(core.ctx, scope, entityId);
    await expect(core.storage.get(core.ctx, fileId)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('DIN : changement de statut publié ; personnes par désignation à une date', async () => {
    const core = createInMemoryCore({ actor: { roles: ['qa'] } });
    const p = (await core.referentials.findPresentationByDin('99000002'))!;
    await core.referentials.upsert(
      core.ctx,
      'presentation',
      { ...p, dinStatus: 'marketed' },
      'Commercialisation (synthétique)',
    );
    expect(core.events.published('core.presentation.din_status_changed')[0]!.payload).toMatchObject(
      { from: 'assigned', to: 'marketed' },
    );
    expect(await core.referentials.listPersonsByRole('qhp', '2026-03-01')).toHaveLength(1);
    expect(await core.referentials.listPersonsByRole('qhp')).toHaveLength(0);
    expect(
      (await core.referentials.listProducts({ rsdSchedule: ['annex1_narcotic'] })).map(
        (x) => x.brandName,
      ),
    ).toEqual(['FICTIMORPHONE (synthétique)']);
  });

  it('politique ABAC : restreint seulement ; liste des utilisateurs autorisés', async () => {
    const core = createInMemoryCore();
    core.authz.registerPolicy({
      permission: 'core.audit.read',
      evaluate: ({ entity }) => entity?.type !== 'person',
      descriptionKey: 'policies.synthetic',
    });
    expect(await core.authz.can(core.ctx, 'core.audit.read', { entity })).toBe(true);
    expect(
      await core.authz.can(core.ctx, 'core.audit.read', { entity: { ...entity, type: 'person' } }),
    ).toBe(false);
    const rows = await core.authz.listAuthorizedUsers();
    expect(rows.map((r) => r.roles[0]!.code)).toEqual(['pv_head']);
    expect(await core.authz.listAuthorizedUsers('2025-01-01T00:00:00.000Z')).toEqual([]);
  });
});

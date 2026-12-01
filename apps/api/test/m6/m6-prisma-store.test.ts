// Dépôt PostgreSQL de M6 (`PrismaM6Store`) sur une base jetable migrée (M6-01) : projection des
// canaux, idempotence (INT-02), paquet signé immuable (REQ-M6-037), une transmission en vol par
// dossier (REQ-M6-010), accusé rapproché une seule fois. Données 100 % synthétiques.
import { randomUUID } from 'node:crypto';
import type { RequestContext, TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PackageRow, TransmissionRow } from '../../src/m6-submissions/store/model.js';
import { PrismaM6Store } from '../../src/m6-submissions/store/prisma-store.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../support/scratch-db.js';

const id = () => randomUUID() as UUID;

describe.skipIf(!hasDatabase)('M6 — PrismaM6Store (PostgreSQL)', () => {
  let db: ScratchDb;
  let store: PrismaM6Store;
  const userId = id();
  const ctx = {
    actor: { kind: 'system', id: userId, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: 'c',
  } as unknown as RequestContext;

  async function tx<T>(fn: (tctx: TxRequestContext) => Promise<T>): Promise<T> {
    return db.prisma.$transaction((t) => fn({ ...ctx, tx: t as unknown as TxClient }));
  }
  async function reason(p: Promise<unknown>): Promise<string> {
    try {
      await p;
    } catch (e) {
      return String(
        (e as { details?: { reason?: string } }).details?.reason ?? (e as Error).message,
      );
    }
    throw new Error('rejet attendu');
  }

  beforeAll(async () => {
    db = await createScratchDb('m6_store');
    store = new PrismaM6Store(db.prisma);
    await db.prisma.user.create({
      data: {
        id: userId,
        oidcIssuer: 'https://login.example.test',
        oidcSubject: 'synth-m6',
        email: 'synth-m6@exemple.test',
        displayName: 'SYNTH M6',
      },
    });
  }, 180_000);
  afterAll(async () => {
    await db?.drop();
  });

  it('soumission, demande idempotente, dossier, paquet, fichiers, transmission, accusé', async () => {
    const now = new Date('2026-12-04T15:00:00Z');
    const submissionId = id();
    await tx(async (t) => {
      await store.insertSubmission(t, {
        id: submissionId,
        authority: 'HC_MHPD',
        channel: 'CESG_AS2',
        payloadDocumentVersionIds: [],
        status: 'draft',
        sourceModule: 'm2',
        sourceRef: 'asr:SYNTH-1',
        createdAt: now,
      });
      await store.insertRequest(t, {
        id: id(),
        submissionId,
        sourceModule: 'm2',
        sourceRef: 'asr:SYNTH-1',
        requestSha256: 'a'.repeat(64),
        deliveryMode: 'package',
        requestedById: userId,
        createdAt: now,
      });
    });
    expect((await store.getSubmission(submissionId))?.sourceRef).toBe('asr:SYNTH-1');
    expect((await store.findRequest('m2', 'asr:SYNTH-1'))?.submissionId).toBe(submissionId);
    const other = id();
    expect(
      await reason(
        tx(async (t) => {
          await store.insertSubmission(t, {
            ...(await store.getSubmission(submissionId))!,
            id: other,
          });
          await store.insertRequest(t, {
            id: id(),
            submissionId: other,
            sourceModule: 'm2',
            sourceRef: 'asr:SYNTH-1',
            requestSha256: 'b'.repeat(64),
            deliveryMode: 'package',
            requestedById: userId,
            createdAt: now,
          });
        }),
      ),
    ).toBe('IDEMPOTENCY_CONFLICT');

    const dossierId = id();
    await tx((t) =>
      store.insertDossier(t, {
        id: dossierId,
        dossierCode: 'p123456',
        format: 'non_ectd',
        kind: 'human_drug',
        status: 'active',
        createdAt: now,
      }),
    );
    expect(
      await reason(
        tx((t) =>
          store.insertDossier(t, {
            id: id(),
            dossierCode: 'p123456',
            format: 'non_ectd',
            kind: 'other',
            status: 'active',
            createdAt: now,
          }),
        ),
      ),
    ).toBe('DOSSIER_CODE_TAKEN');

    const pkg: PackageRow = {
      id: id(),
      submissionId,
      packageVersion: 1,
      dossierId,
      format: 'non_ectd',
      topLevelFolder: 'p123456',
      totalBytes: 10,
      fileCount: 1,
      status: 'draft',
      createdById: userId,
      createdAt: now,
    };
    await tx(async (t) => {
      await store.insertPackage(t, pkg);
      await store.insertPackageFiles(t, [
        {
          id: id(),
          packageId: pkg.id,
          relativePath: 'p123456/a.pdf',
          fileName: 'a.pdf',
          bytes: 10,
          sha256: 'c'.repeat(64),
          md5: 'd'.repeat(32),
          mime: 'application/pdf',
        },
      ]);
      await store.updatePackage(t, {
        ...pkg,
        status: 'signed',
        lockedAt: now,
        manifestSha256: 'e'.repeat(64),
        archiveSha256: 'f'.repeat(64),
      });
    });
    expect((await store.listPackageFiles(pkg.id)).map((f) => f.relativePath)).toEqual([
      'p123456/a.pdf',
    ]);
    const signed = (await store.getPackage(pkg.id))!;
    expect(signed).toMatchObject({ status: 'signed', totalBytes: 10 });
    expect(await reason(tx((t) => store.updatePackage(t, { ...signed, fileCount: 2 })))).toBe(
      'PACKAGE_LOCKED',
    );

    const t1: TransmissionRow = {
      id: id(),
      submissionId,
      packageId: pkg.id,
      dossierId,
      channel: 'CESG_AS2',
      environment: 'test',
      mode: 'direct',
      attempt: 1,
      idempotencyKey: `${submissionId}:1:CESG_AS2`,
      status: 'mdn_received',
      queuedAt: now,
      messageId: '<m1@synth>',
      initiatedById: userId,
    };
    await tx((t) => store.insertTransmission(t, t1));
    expect((await store.findTransmissionByMessageId('<m1@synth>'))?.channel).toBe('CESG_AS2');
    const t2: TransmissionRow = {
      ...t1,
      id: id(),
      idempotencyKey: `${submissionId}:1:CESG_USP`,
      channel: 'CESG_USP',
      status: 'queued',
      messageId: undefined as never,
    };
    delete (t2 as Partial<TransmissionRow>).messageId;
    await tx((t) => store.insertTransmission(t, t2));
    expect(await reason(tx((t) => store.updateTransmission(t, { ...t2, status: 'sending' })))).toBe(
      'DOSSIER_TRANSMISSION_IN_FLIGHT',
    );
    await tx((t) =>
      store.updateTransmission(t, {
        ...t1,
        status: 'accepted',
        hcOfficialReceiptAt: now,
        deemedReceiptDate: '2026-12-04',
      }),
    );
    expect((await store.getTransmission(t1.id))?.deemedReceiptDate).toBe('2026-12-04');
    expect(
      (await store.listTransmissions({ dossierId, status: ['queued'] })).map((x) => x.id),
    ).toEqual([t2.id]);

    const ackId = id();
    await tx((t) =>
      store.insertAcknowledgement(t, {
        id: ackId,
        type: 'as2_mdn',
        receivedAt: now,
        rawRef: 'file:synth',
        rawSha256: 'a'.repeat(64),
        parsed: { processed: true },
        messageId: '<m1@synth>',
      }),
    );
    await tx((t) =>
      store.matchAcknowledgement(t, ackId, { transmissionId: t1.id, matchMethod: 'message_id' }),
    );
    expect(
      await reason(
        tx((t) =>
          store.matchAcknowledgement(t, ackId, { transmissionId: t1.id, matchMethod: 'manual' }),
        ),
      ),
    ).toBe('ACKNOWLEDGEMENT_ALREADY_MATCHED');
    expect((await store.listAcknowledgements(t1.id)).map((a) => a.matchMethod)).toEqual([
      'message_id',
    ]);
  });

  it('démarches, canaux (projection M6Channel), certificats', async () => {
    const enr = {
      id: id(),
      kind: 'tpmo_e2b_prod' as const,
      status: 'in_progress' as const,
      evidenceDocumentIds: [],
    };
    await tx((t) => store.saveEnrollment(t, enr));
    await tx((t) => store.saveEnrollment(t, { ...enr, status: 'test_passed' }));
    expect((await store.getEnrollment('tpmo_e2b_prod', undefined))?.status).toBe('test_passed');
    const ch = {
      id: id(),
      channel: 'CVP_AS2' as const,
      authority: 'HC_CV' as const,
      environment: 'production' as const,
      mode: 'package' as const,
      enabled: false,
      healthStatus: 'unknown',
    };
    await tx((t) => store.saveChannel(t, ch));
    expect((await store.findChannel('CVP_AS2', 'HC_CV', 'production'))?.id).toBe(ch.id);
    const raw = await db.prisma.m6ChannelConfig.findUnique({ where: { id: ch.id } });
    expect(raw?.channel).toBe('cvp_as2');
    const cert = {
      id: id(),
      purpose: 'as2_own',
      environment: 'test' as const,
      subjectDn: 'CN=S',
      issuerDn: 'CN=S',
      serialNumber: '01',
      fingerprintSha256: '9'.repeat(64),
      notBefore: new Date('2026-01-01T00:00:00Z'),
      notAfter: new Date('2027-01-01T00:00:00Z'),
      publicCertRef: 'file:pem',
      status: 'active',
    };
    await tx((t) => store.insertCertificate(t, cert));
    expect(await reason(tx((t) => store.insertCertificate(t, { ...cert, id: id() })))).toBe(
      'CERTIFICATE_DUPLICATE',
    );
  });
  it('M6-27 versions REP en ajout seulement ; M6-21 signature de la revue conservée', async () => {
    const rep = {
      id: id(),
      template: 'rt' as const,
      version: '2.1',
      observedAt: new Date('2026-12-07T15:00:00Z'),
      source: 'watch' as const,
      sourceSha256: 'd'.repeat(64),
      changed: false,
    };
    await tx((t) => store.insertRepVersion(t, rep));
    await tx((t) => store.insertRepVersion(t, { ...rep, id: id(), version: '2.2', changed: true }));
    expect((await store.listRepVersions()).map((r) => [r.template, r.version, r.changed])).toEqual([
      ['rt', '2.1', false],
      ['rt', '2.2', true],
    ]);
    await expect(
      db.prisma.m6RepVersionObservation.update({ where: { id: rep.id }, data: { version: '9' } }),
    ).rejects.toThrow();
    await expect(
      db.prisma.m6RepVersionObservation.delete({ where: { id: rep.id } }),
    ).rejects.toThrow();
    const sig = id();
    const rec = {
      id: id(),
      runAt: new Date('2026-12-07T11:00:00Z'),
      periodFrom: new Date('2026-12-06T05:00:00Z'),
      periodTo: new Date('2026-12-07T05:00:00Z'),
      checkedCount: 1,
      anomalies: [],
    };
    await tx((t) => store.saveReconciliation(t, rec));
    await tx((t) =>
      store.saveReconciliation(t, {
        ...rec,
        reviewedById: userId,
        reviewedAt: new Date('2026-12-07T12:00:00Z'),
        reviewSignatureId: sig,
      }),
    );
    expect((await store.getReconciliation(rec.id))?.reviewSignatureId).toBe(sig);
  });
});

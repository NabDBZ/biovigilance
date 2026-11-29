// Dépôt PostgreSQL de M6 — tables de la suite (lots M6-03 à M6-21) : profil, contacts (suppression
// logique), dossiers, demandes de numéro, validations, pannes, rapprochements. Base jetable
// migrée ; données 100 % synthétiques.
import { randomUUID } from 'node:crypto';
import type { RequestContext, TxClient, TxRequestContext, UUID } from '@biovigil/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaM6Store } from '../../src/m6-submissions/store/prisma-store.js';
import { createScratchDb, hasDatabase, type ScratchDb } from '../support/scratch-db.js';

const id = () => randomUUID() as UUID;

describe.skipIf(!hasDatabase)('M6 suite — PrismaM6Store (PostgreSQL)', () => {
  let db: ScratchDb;
  let store: PrismaM6Store;
  const userId = id();
  const orgId = id();
  const ctx = {
    actor: { kind: 'system', id: userId, roles: [], permissions: new Set() },
    locale: 'fr',
    correlationId: 'c',
  } as unknown as RequestContext;
  const tx = <T>(fn: (tctx: TxRequestContext) => Promise<T>) =>
    db.prisma.$transaction((t) => fn({ ...ctx, tx: t as unknown as TxClient }));
  const now = new Date('2026-12-04T15:00:00Z');

  beforeAll(async () => {
    db = await createScratchDb('m6_suite_store');
    store = new PrismaM6Store(db.prisma);
    await db.prisma.user.create({
      data: {
        id: userId,
        oidcIssuer: 'https://login.example.test',
        oidcSubject: 'synth-m6-suite',
        email: 'synth-m6-suite@exemple.test',
        displayName: 'SYNTH M6',
      },
    });
    await db.prisma.organization.create({
      data: { id: orgId, legalName: 'Biomed SYNTH', address: {}, countryCode: 'CA' },
    });
  }, 180_000);
  afterAll(async () => {
    await db?.drop();
  });

  it('@REQ-M6-015 profil et contacts (suppression logique)', async () => {
    const profileId = id();
    await tx((t) =>
      store.saveCompanyProfile(t, {
        id: profileId,
        organizationId: orgId,
        hcCompanyId: '123456',
        createdAt: now,
        updatedAt: now,
      }),
    );
    const contactId = id();
    const contact = {
      id: contactId,
      companyProfileId: profileId,
      role: 'regulatory_primary' as const,
      authority: 'HC_MHPD' as const,
      fullName: 'Contact SYNTH',
      email: 'c@exemple.test',
      validFrom: now,
    };
    await tx((t) => store.saveContact(t, contact));
    expect((await store.getCompanyProfile())?.hcCompanyId).toBe('123456');
    expect(await store.listContacts(profileId)).toHaveLength(1);
    await tx((t) => store.saveContact(t, { ...contact, deletedAt: now, deletedReason: 'départ' }));
    expect(await store.listContacts(profileId)).toHaveLength(0);
    expect(await store.listContacts(profileId, true)).toHaveLength(1);
  });

  it('@REQ-M6-016 dossiers et demandes de numéro', async () => {
    const dossierId = id();
    await tx((t) =>
      store.insertDossier(t, {
        id: dossierId,
        dossierCode: 'p111111',
        format: 'non_ectd',
        kind: 'human_drug',
        status: 'active',
        createdAt: now,
      }),
    );
    await tx(async (t) =>
      store.updateDossier(t, {
        ...(await store.getDossier(dossierId))!,
        nextSequence: 1,
      }),
    );
    expect((await store.findDossierByCode('p111111'))?.nextSequence).toBe(1);
    expect((await store.listDossiers()).map((d) => d.dossierCode)).toContain('p111111');
    const reqId = id();
    await tx((t) =>
      store.saveDossierIdRequest(t, {
        id: reqId,
        plannedFilingDate: '2027-01-20',
        status: 'draft',
        createdAt: now,
      }),
    );
    await tx(async (t) =>
      store.saveDossierIdRequest(t, {
        ...(await store.getDossierIdRequest(reqId))!,
        status: 'assigned',
        assignedDossierId: dossierId,
      }),
    );
    expect(await store.getDossierIdRequest(reqId)).toMatchObject({
      plannedFilingDate: '2027-01-20',
      status: 'assigned',
      assignedDossierId: dossierId,
    });
    expect(await store.listDossierIdRequests()).toHaveLength(1);
  });

  it('@REQ-M6-028 canal : destinataires et portail ; transmission : pièce générée (M6-17)', async () => {
    const chId = id();
    await tx((t) =>
      store.saveChannel(t, {
        id: chId,
        channel: 'email',
        authority: 'HC_OCS',
        environment: 'production',
        mode: 'package',
        enabled: false,
        recipients: { emails: ['a@exemple.test'] },
        portalUrl: 'https://portail.exemple.test',
        healthStatus: 'unknown',
      }),
    );
    expect(await store.getChannel(chId)).toMatchObject({
      recipients: { emails: ['a@exemple.test'] },
      portalUrl: 'https://portail.exemple.test',
    });
    const submissionId = id();
    const tId = id();
    await tx(async (t) => {
      await store.insertSubmission(t, {
        id: submissionId,
        authority: 'HC_OCS',
        channel: 'email',
        payloadDocumentVersionIds: [],
        status: 'queued',
        sourceModule: 'm4',
        sourceRef: 'synth:artifact',
        createdAt: now,
      });
      await store.insertTransmission(t, {
        id: tId,
        submissionId,
        channel: 'email',
        environment: 'production',
        mode: 'package',
        attempt: 1,
        idempotencyKey: `${submissionId}:1:email`,
        status: 'manual_pending',
        queuedAt: now,
        initiatedById: userId,
        artifactRef: id(),
        artifactSha256: 'c'.repeat(64),
      });
    });
    expect((await store.getTransmission(tId))?.artifactSha256).toBe('c'.repeat(64));
  });
});

// M5-05 : autorisations, machine à états et contrôles bloquants (REQ-M5-001, -004, -005, -009,
// -013, -028). Données synthétiques.
import { SEED_IDS } from '@biovigil/testing';
import { describe, expect, it } from 'vitest';
import { authorizationAt, dealAt, smeStatus } from '../test-support/authorizations.js';
import { torontoDay } from '../common/dates.js';
import { createM5TestBed } from '../test-support/setup.js';

describe('M5-05 Autorisations', () => {
  it('REQ-M5-001 : dépôt refusé sans LoA (M5_LOA_REQUIRED) et refus audité', async () => {
    const t = createM5TestBed('2027-03-01T15:00:00Z');
    await t.seedReference();
    const { productId, presentationIds } = await t.product({
      name: 'Méthylphénidate ER',
      strengths: ['36 mg'],
    });
    await dealAt(t, productId, 'negotiation');
    const a = await authorizationAt(t, {
      subtype: 'admin_submission_loa',
      presentationIds,
      events: [{ event: 'start' }],
    });
    await expect(
      t.authorizations.transition(t.as('regulatory_affairs'), a.id, { event: 'submit' }),
    ).rejects.toMatchObject({ details: { reason: 'M5_LOA_REQUIRED' } });
    const events = t.core.audit.all().filter((e) => e.entityId === a.id);
    expect(events.some((e) => e.metadata?.outcome === 'transition_denied')).toBe(true);
    // Avec la LoA reçue, le dépôt passe.
    await dealAt(t, productId, 'loa_received');
    const ok = await t.authorizations.transition(t.as('regulatory_affairs'), a.id, {
      event: 'submit',
    });
    expect(ok.status).toBe('submitted');
  });

  it('REQ-M5-004/005 : frais PME + crédit de 25 % = 393,38 $ et alerte standard_exceeded', async () => {
    const t = createM5TestBed('2027-05-01T15:00:00Z');
    await t.seedReference();
    await smeStatus(t, '2027-01-10', '2028-01-10');
    const { productId, presentationIds } = await t.product({
      name: 'Lisdexamfétamine',
      strengths: ['30 mg'],
    });
    await dealAt(t, productId, 'loa_received');
    const a = await authorizationAt(t, {
      subtype: 'admin_submission_loa',
      presentationIds,
      plannedSubmissionAt: '2027-05-03T14:00:00Z',
      events: [
        { event: 'start' },
        { event: 'submit', at: '2027-05-03T14:00:00Z' },
        { event: 'acknowledge', at: '2027-05-05T14:00:00Z' },
      ],
    });
    expect(a.feeSmeApplied).toBe(true);
    expect(a.feeExpectedCad).toBe('524.50');
    t.clock.set(new Date('2027-06-20T15:00:00Z'));
    const res = await t.authorizations.evaluateClocks(t.as('regulatory_affairs'));
    expect(res.exceeded).toEqual([a.id]);
    const after = await t.authorizations.get(t.as('regulatory_affairs'), a.id);
    expect(after.feeExpectedCad).toBe('393.38');
    const alerts = await t.store.alerts.list({ type: 'standard_exceeded' });
    expect(alerts).toHaveLength(1);
    // Idempotent
    expect((await t.authorizations.evaluateClocks(t.as('regulatory_affairs'))).exceeded).toEqual(
      [],
    );
  });

  it('REQ-M5-005 : statut PME expiré la veille du dépôt : dépôt refusé', async () => {
    const t = createM5TestBed('2027-05-01T15:00:00Z');
    await t.seedReference();
    await smeStatus(t, '2026-05-03', '2027-05-03');
    const { productId, presentationIds } = await t.product({
      name: 'Amphétamine XR',
      strengths: ['10 mg'],
    });
    await dealAt(t, productId, 'loa_received');
    const a = await authorizationAt(t, {
      subtype: 'admin_submission_loa',
      presentationIds,
      plannedSubmissionAt: '2027-05-02T14:00:00Z',
      events: [{ event: 'start' }],
    });
    expect(a.feeSmeApplied).toBe(true);
    await expect(
      t.authorizations.transition(t.as('regulatory_affairs'), a.id, {
        event: 'submit',
        at: '2027-05-04T14:00:00Z',
      }),
    ).rejects.toMatchObject({ details: { reason: 'M5_SME_STATUS_INVALID' } });
  });

  it('REQ-M5-013 : licence RSD délivrée le 2028-03-31 → renouvellement le 2030-12-01', async () => {
    const t = createM5TestBed('2027-01-01T15:00:00Z');
    await t.seedReference();
    const a = await authorizationAt(t, {
      subtype: 'rsd_dealer_licence',
      substanceIds: [SEED_IDS.substanceNarcotic],
      events: [
        { event: 'start' },
        { event: 'submit', at: '2027-04-01T14:00:00Z' },
        { event: 'acknowledge', at: '2027-04-02T14:00:00Z' },
        { event: 'accept', at: '2027-04-05T14:00:00Z' },
        { event: 'issue', at: '2028-03-31T14:00:00Z', number: 'SYNTH-RSD-1' },
        { event: 'activate', at: '2028-03-31T15:00:00Z' },
      ],
    });
    expect(a.status).toBe('active');
    expect(torontoDay(a.expiresAt ?? '')).toBe('2031-03-31');
    const dls = await t.platform.deadlines.listForEntity({
      module: 'm5',
      type: 'authorization',
      id: a.id as never,
    });
    const dl = dls.find((d) => d.rule === 'M5_RSD_RENEWAL_PREP');
    expect(torontoDay(dl?.dueAt ?? '')).toBe('2030-12-01');
  });

  it('REQ-M5-028 : numéro délivré saisi deux fois ; lettre jointe obligatoire', async () => {
    const t = createM5TestBed();
    const a = await authorizationAt(t, {
      subtype: 'pcpa_tpf',
      events: [
        { event: 'start' },
        { event: 'submit' },
        { event: 'acknowledge' },
        { event: 'accept' },
      ],
    });
    await expect(
      t.authorizations.transition(t.as('regulatory_affairs'), a.id, {
        event: 'issue',
        number: 'A1',
        numberConfirmation: 'A2',
        documentId: '019acb00-0000-7000-9000-0000005d0c01',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('REQ-M5-009 : licence RSD sans toutes les substances : avertissement contournable', async () => {
    const t = createM5TestBed();
    await t.seedReference();
    const a = await authorizationAt(t, {
      subtype: 'rsd_dealer_licence',
      events: [{ event: 'start' }],
    });
    await expect(
      t.authorizations.transition(t.as('regulatory_affairs'), a.id, { event: 'submit' }),
    ).rejects.toMatchObject({ details: { reason: 'M5_RSD_SUBSTANCES_MISSING' } });
    const ok = await t.authorizations.transition(t.as('regulatory_affairs'), a.id, {
      event: 'submit',
      overrideWarning: true,
      reason: 'Substances ajoutées par modification (motif SYNTH)',
    });
    expect(ok.status).toBe('submitted');
  });

  it('gabarit du scénario D et RBAC (executive_reader en lecture seule, qp_rsd permis seulement)', async () => {
    const t = createM5TestBed();
    await t.seedReference();
    const { productId } = await t.product({
      name: 'Méthadone',
      strengths: ['1 mg', '5 mg', '10 mg'],
    });
    const created = await t.authorizations.fromTemplate(t.as('regulatory_affairs'), {
      productId,
      scenario: 'D',
    });
    const count = (s: string) => created.filter((c) => c.subtype === s).length;
    expect(count('admin_submission_loa')).toBe(3);
    expect(count('ramq_listing')).toBe(2);
    expect(count('del_amendment')).toBe(1);
    expect(count('rsd_dealer_licence')).toBe(1);
    expect(created.find((c) => c.subtype === 'admin_submission_loa')?.feeCode).toBe(
      'HC_FEE_ADMIN_SUB',
    );
    const exec = t.as('executive_reader');
    expect((await t.authorizations.list(exec, { productId })).length).toBeGreaterThan(0);
    await expect(
      t.authorizations.create(exec, { subtype: 'pcpa_tpf', scenario: 'D', authority: 'pCPA' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      t.authorizations.create(t.as('qp_rsd'), {
        subtype: 'pcpa_tpf',
        scenario: 'D',
        authority: 'pCPA',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const permit = await t.authorizations.create(t.as('qp_rsd'), {
      subtype: 'import_permit',
      scenario: 'D',
      authority: 'HC_OCS',
    });
    expect(permit.serviceStandardCode).toBe('OCS_PERMIT_45');
  });
});

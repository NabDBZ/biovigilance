// M1-15 : réception par formulaire interne (tout employé), téléphone et courriel ; PII chiffrées ;
// `icsr.intake.received` ; relève de la boîte PV idempotente ; alerte après 30 min d'échec.
// REQ-M1-034, REQ-M1-005, REQ-M1-032. Données synthétiques (canaris « SYNTHCANARY »).
import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { PII_CANARY, containsCanary } from '../test-support/canary.js';
import { createM1TestBed, type M1TestBed } from '../test-support/setup.js';
import {
  InMemoryIntakeAttachmentStore,
  InMemoryIntakeIngestLedger,
  InMemoryMailbox,
  MAILBOX_FAILURE_TASK_TYPE,
  MailboxIngestService,
  messageFingerprint,
} from './mailbox.js';
import { IntakeReceptionService } from './reception.service.js';
import { composeSummary, criteriaHints } from './forms.js';

const C = PII_CANARY;

function bed(now = '2027-03-04T15:00:00Z') {
  const t = createM1TestBed(now);
  const reception = new IntakeReceptionService(t.platform, t.intakes);
  const mailbox = new InMemoryMailbox();
  const attachments = new InMemoryIntakeAttachmentStore(t.platform);
  const ledger = new InMemoryIntakeIngestLedger((tx, fn) => t.core.transactions.onRollback(tx, fn));
  const ingest = new MailboxIngestService(t.platform, reception, mailbox, attachments, ledger);
  return { ...t, reception, mailbox, attachments, ledger, ingest };
}

export const SYNTH_FORM = {
  awareAt: '2027-03-04T13:30:00Z',
  reporter: {
    isSelf: false,
    name: `${C} Déclarant`,
    contact: `${C} 555-0101`,
    qualification: 'consumer',
  },
  patient: { initials: `${C}-AB`, age: '54 ans', sex: 'female' },
  products: [{ name: 'SYNTH Bio-Oxycodone', lot: 'SYNTH-LOT-01' }],
  event: { description: `${C} somnolence après la prise` },
};

async function decryptSummary(t: M1TestBed, id: UUID) {
  const rec = await t.repo.getIntake(id);
  return t.codec.decrypt(
    t.as('pv_specialist'),
    { module: 'm1', type: 'icsr_intake', id },
    rec?.summaryFree,
    'e2b_generation',
  );
}

function noCanaryOutsideCiphertext(t: M1TestBed) {
  expect(containsCanary(t.core.audit.all())).toBe(false);
  expect(containsCanary(t.core.events.published())).toBe(false);
}

describe('M1-15 formulaire interne (tout employé)', () => {
  it('un employé déclare un EI : accusé avec numéro, intake web_form, PII chiffrées, événement sans PII', async () => {
    const t = bed();
    const employee = t.as('employee');
    const ack = await t.reception.submitInternalForm(employee, SYNTH_FORM);
    expect(ack).toEqual({ id: expect.any(String), intakeNumber: 'BIO-INT-2027-000001' });
    expect(Object.keys(ack).sort()).toEqual(['id', 'intakeNumber']);
    const rec = await t.repo.getIntake(ack.id);
    expect(rec).toMatchObject({
      channel: 'web_form',
      status: 'received',
      receivedAt: '2027-03-04T13:30:00Z',
      receivedByUserId: employee.actor.id,
    });
    // Texte libre chiffré au repos ; rien en clair dans l'audit ni dans les événements.
    expect(Buffer.from(rec?.summaryFree ?? []).toString('utf8')).not.toContain(C);
    noCanaryOutsideCiphertext(t);
    const text = await decryptSummary(t, ack.id);
    expect(text).toContain(`${C} somnolence après la prise`);
    expect(text).toContain('SYNTH Bio-Oxycodone');
    const [ev] = t.core.events.published().filter((e) => e.name === 'icsr.intake.received');
    expect(ev?.payload).toEqual({
      intakeId: ack.id,
      channel: 'web_form',
      receivedAt: '2027-03-04T13:30:00Z',
      awarenessPartyOrgId: rec?.awarenessPartyOrgId,
    });
    const imp = t.core.audit.all().find((e) => e.action === 'import' && e.entityId === ack.id);
    expect(imp?.metadata).toMatchObject({
      channel: 'web_form',
      form: 'internal_ae_form',
      criteriaHints: {
        reporterKnown: true,
        patientKnown: true,
        suspectProductKnown: true,
        eventKnown: true,
      },
    });
  });

  it('l’employé ne voit ni la boîte de réception ni le cas ensuite', async () => {
    const t = bed();
    const employee = t.as('employee');
    await t.reception.submitInternalForm(employee, SYNTH_FORM);
    for (const perm of [
      'm1.intake.read',
      'm1.case.read',
      'm1.intake.validate',
      'm1.intake.import',
    ]) {
      expect(await t.core.authz.can(employee, perm), perm).toBe(false);
    }
    expect(await t.core.authz.can(t.as('pv_specialist'), 'm1.intake.read')).toBe(true);
  });

  it('refuse une date de connaissance future, un formulaire sans produit et un champ inconnu (sans écho de la valeur)', async () => {
    const t = bed();
    const e = t.as('employee');
    await expect(
      t.reception.submitInternalForm(e, { ...SYNTH_FORM, awareAt: '2027-03-05T00:00:00Z' }),
    ).rejects.toMatchObject({ i18nKey: 'm1.errors.received_at_in_future' });
    const err = await t.reception
      .submitInternalForm(e, { ...SYNTH_FORM, products: [], extra: `${C} x` })
      .catch((x: unknown) => x);
    expect(err).toMatchObject({ code: 'VALIDATION' });
    expect(containsCanary(err)).toBe(false);
  });

  it('POST /intakes : un employé ne déclare que par le formulaire web ; le spécialiste PV peut choisir le canal', async () => {
    const t = bed();
    const dto = { channel: 'phone', receivedAt: '2027-03-04T14:00:00Z', summaryFree: `${C} appel` };
    await expect(t.reception.submitDto(t.as('employee'), dto)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      t.reception.submitDto(t.as('employee'), { ...dto, channel: 'web_form', externalRef: 'X-1' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const a = await t.reception.submitDto(t.as('employee'), { ...dto, channel: 'web_form' });
    const b = await t.reception.submitDto(t.as('pv_specialist'), dto);
    expect((await t.repo.getIntake(a.id))?.channel).toBe('web_form');
    expect((await t.repo.getIntake(b.id))?.channel).toBe('phone');
    await expect(t.reception.submitDto(t.as('read_only_auditor'), dto)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('indices des critères et composition du texte libre', () => {
    expect(
      criteriaHints({
        reporter: { isSelf: true },
        patient: {},
        products: [],
        event: { description: 'x' },
      }),
    ).toEqual({
      reporterKnown: true,
      patientKnown: false,
      suspectProductKnown: false,
      eventKnown: true,
    });
    const s = composeSummary('h', {
      reporter: { isSelf: false },
      patient: { sex: 'male' },
      products: [{ name: 'P', din: '00000001' }],
      event: { description: 'E' },
      extra: [{ label: 'notes', text: 'N' }, { label: 'vide' }],
    });
    expect(s).toBe(
      [
        '[h]',
        '# reporter',
        '# patient',
        'sex: male',
        '# suspect_products',
        '- 1: P',
        '  din: 00000001',
        '# event',
        'E',
        '# notes',
        'N',
      ].join('\n'),
    );
  });
});

describe('M1-15 téléphone et courriel saisis', () => {
  it('appel saisi a posteriori depuis le formulaire papier : date réelle conservée, saisie tardive auditée', async () => {
    const t = bed('2027-03-07T15:00:00Z');
    const ack = await t.reception.recordPhoneCall(t.as('pv_specialist'), {
      callReceivedAt: '2027-03-04T14:05:00Z',
      caller: { name: `${C} Appelant`, contact: `${C} 555-0102`, qualification: 'pharmacist' },
      patient: { age: '70 ans' },
      products: [{ name: 'SYNTH Bio-Méthadone' }],
      event: { description: `${C} surdose accidentelle sans effet` },
      fromPaperForm: true,
      recordingAttachmentId: '019acb00-0000-7000-9000-0000000a0001',
    });
    const rec = await t.repo.getIntake(ack.id);
    expect(rec).toMatchObject({
      channel: 'phone',
      receivedAt: '2027-03-04T14:05:00Z',
      rawAttachmentId: '019acb00-0000-7000-9000-0000000a0001',
    });
    const imp = t.core.audit.all().find((e) => e.action === 'import' && e.entityId === ack.id);
    expect(imp?.metadata).toMatchObject({ fromPaperForm: true, lateEntry: true, recording: true });
    noCanaryOutsideCiphertext(t);
    await expect(
      t.reception.recordPhoneCall(t.as('employee'), {
        callReceivedAt: '2027-03-04T14:05:00Z',
        caller: {},
        event: { description: 'SYNTH' },
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('courriel reçu hors de la boîte PV saisi par le spécialiste', async () => {
    const t = bed();
    const ack = await t.reception.recordEmail(t.as('pv_specialist'), {
      emailReceivedAt: '2027-03-04T09:00:00Z',
      from: `${C.toLowerCase()}@exemple.test`,
      subject: `${C} effet`,
      body: `${C} corps du courriel`,
    });
    expect((await t.repo.getIntake(ack.id))?.channel).toBe('email');
    expect(await decryptSummary(t, ack.id)).toContain(`${C} corps du courriel`);
    noCanaryOutsideCiphertext(t);
  });
});

describe('M1-15 relève de la boîte courriel PV', () => {
  const msg = (n: number, receivedAt = '2027-03-04T12:00:00Z') => ({
    providerId: `graph-${n}`,
    internetMessageId: `<synth-${n}@exemple.test>`,
    receivedAt,
    from: `${C.toLowerCase()}${n}@exemple.test`,
    subject: `${C} sujet ${n}`,
    bodyText: `${C} corps ${n}`,
    raw: new TextEncoder().encode(`${C} MIME ${n}`),
    attachments: [{ name: 'photo.png', contentType: 'image/png', bytes: new Uint8Array([1, 2]) }],
  });

  it('chaque message devient un intake email (date du courriel, MIME et pièces jointes conservés) ; relève idempotente', async () => {
    const t = bed();
    const svc = t.as('pv_specialist');
    t.mailbox.messages.push(msg(1), msg(2, '2027-03-04T12:30:00Z'));
    const r1 = await t.ingest.poll(svc);
    expect(r1).toMatchObject({ alreadyIngested: 0, failed: 0, readError: false });
    expect(r1.created).toHaveLength(2);
    const rec = await t.repo.getIntake(r1.created[1]!.id);
    expect(rec).toMatchObject({ channel: 'email', receivedAt: '2027-03-04T12:30:00.000Z' });
    expect(t.attachments.files.size).toBe(4);
    expect(t.attachments.files.get(rec!.rawAttachmentId!)?.contentType).toBe('message/rfc822');
    expect([...t.mailbox.processed.values()]).toEqual(r1.created.map((c) => c.intakeNumber));
    const imp = t.core.audit.all().find((e) => e.action === 'import' && e.entityId === rec?.id);
    expect(imp?.metadata).toMatchObject({
      form: 'pv_mailbox',
      messageFingerprint: messageFingerprint(msg(2)),
    });
    noCanaryOutsideCiphertext(t);
    // Relève suivante : rien de nouveau.
    expect((await t.ingest.poll(svc)).created).toEqual([]);
    // Boîte non mise à jour (échec après validation) : le registre évite le doublon.
    t.mailbox.processed.delete('graph-1');
    const r3 = await t.ingest.poll(svc);
    expect(r3).toMatchObject({ created: [], alreadyIngested: 1 });
  });

  it('un message invalide reste non traité ; les autres sont reçus', async () => {
    const t = bed();
    t.mailbox.messages.push(msg(1, '2027-03-05T12:00:00Z'), msg(2));
    const r = await t.ingest.poll(t.as('pv_specialist'));
    expect(r.failed).toBe(1);
    expect(r.created).toHaveLength(1);
    expect(t.mailbox.processed.has('graph-1')).toBe(false);
    expect(await t.ledger.find(messageFingerprint(msg(1)))).toBeUndefined();
  });

  it('lecture en échec depuis plus de 30 minutes : une seule tâche critique pour pv_head', async () => {
    const t = bed();
    const svc = t.as('pv_specialist');
    t.mailbox.messages.push(msg(1));
    await t.ingest.poll(svc);
    t.mailbox.failing = true;
    t.clock.set(new Date('2027-03-04T15:20:00Z'));
    const r0 = await t.ingest.poll(svc);
    expect(r0.readError).toBe(true);
    expect(r0.alertTaskId).toBeUndefined();
    t.clock.set(new Date('2027-03-04T15:40:00Z'));
    const r = await t.ingest.poll(svc);
    expect(r.alertTaskId).toBeDefined();
    expect(t.biz.tasks.peek(r.alertTaskId as UUID)).toMatchObject({
      type: MAILBOX_FAILURE_TASK_TYPE,
      priority: 'critical',
      assigneeRole: 'pv_head',
    });
    t.clock.set(new Date('2027-03-04T15:45:00Z'));
    expect((await t.ingest.poll(svc)).alertTaskId).toBeUndefined();
    await expect(t.ingest.poll(t.as('employee'))).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

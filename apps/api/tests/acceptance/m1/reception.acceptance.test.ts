// Tests d'acceptation M1 — réception des signalements (lot M1-15).
// Titres identiques à `reception.feature`. Données 100 % synthétiques (canaris « SYNTHCANARY »).
import { describe, expect, it } from 'vitest';
import {
  InMemoryIntakeAttachmentStore,
  InMemoryIntakeIngestLedger,
  InMemoryMailbox,
  MailboxIngestService,
} from '../../../src/m1-icsr/intake/mailbox.js';
import { IntakeReceptionService } from '../../../src/m1-icsr/intake/reception.service.js';
import { PII_CANARY, containsCanary } from '../../../src/m1-icsr/test-support/canary.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';

const C = PII_CANARY;

function bed(now = '2027-03-04T15:00:00Z') {
  const t = createM1TestBed(now);
  const reception = new IntakeReceptionService(t.platform, t.intakes);
  const mailbox = new InMemoryMailbox();
  const ingest = new MailboxIngestService(
    t.platform,
    reception,
    mailbox,
    new InMemoryIntakeAttachmentStore(t.platform),
    new InMemoryIntakeIngestLedger(),
  );
  return { ...t, reception, mailbox, ingest };
}

const form = {
  awareAt: '2027-03-04T13:30:00Z',
  reporter: { isSelf: false, name: `${C} Déclarant`, qualification: 'consumer' },
  patient: { initials: `${C}-AB`, sex: 'female' },
  products: [{ name: 'SYNTH Bio-Oxycodone' }],
  event: { description: `${C} somnolence` },
};

describe('Fonctionnalité: Réception des signalements', () => {
  it('@REQ-M1-034 Scénario: Un employé déclare un effet indésirable par le formulaire interne', async () => {
    const t = bed();
    // Étant donné un employé de Biomed sans rôle de pharmacovigilance
    const employee = t.as('employee');
    // Quand il remplit le formulaire interne avec la date et l'heure de connaissance
    const ack = await t.reception.submitInternalForm(employee, form);
    // Alors il reçoit un accusé avec le numéro d'intake
    expect(ack).toEqual({ id: expect.any(String), intakeNumber: 'BIO-INT-2027-000001' });
    // Et l'intake est transmis à la boîte de réception PV avec l'événement "icsr.intake.received"
    expect(await t.core.authz.can(t.as('pv_specialist'), 'm1.intake.read')).toBe(true);
    expect((await t.repo.getIntake(ack.id))?.status).toBe('received');
    expect(t.core.events.published().map((e) => e.name)).toContain('icsr.intake.received');
    // Et l'employé ne peut consulter ni l'intake ni le cas ensuite
    expect(await t.core.authz.can(employee, 'm1.intake.read')).toBe(false);
    expect(await t.core.authz.can(employee, 'm1.case.read')).toBe(false);
  });

  it('@REQ-M1-005 @REQ-M1-032 Scénario: Les trois canaux créent un intake audité, avec la date de réception du canal', async () => {
    const t = bed('2027-03-06T15:00:00Z');
    // Étant donné un formulaire interne, un courriel de la boîte PV et un appel saisi a posteriori
    t.mailbox.messages.push({
      providerId: 'graph-1',
      internetMessageId: '<synth-1@exemple.test>',
      receivedAt: '2027-03-05T08:15:00Z',
      from: `${C.toLowerCase()}@exemple.test`,
      subject: `${C} EI`,
      bodyText: `${C} céphalée`,
      attachments: [],
    });
    // Quand les trois signalements sont reçus
    const a = await t.reception.submitInternalForm(t.as('employee'), form);
    const b = (await t.ingest.poll(t.as('pv_specialist'))).created[0];
    const c = await t.reception.recordPhoneCall(t.as('pv_specialist'), {
      callReceivedAt: '2027-03-04T16:45:00Z',
      caller: { name: `${C} Appelant` },
      event: { description: `${C} vertiges` },
      fromPaperForm: true,
    });
    // Alors trois intakes sont créés avec les canaux "web_form", "email" et "phone"
    const recs = await Promise.all(
      [a.id, b?.id ?? '', c.id].map((id) => t.repo.getIntake(id as never)),
    );
    expect(recs.map((r) => r?.channel)).toEqual(['web_form', 'email', 'phone']);
    // Et la date de réception est celle de la connaissance, du courriel et de l'appel
    expect(recs.map((r) => new Date(r?.receivedAt ?? 0).toISOString())).toEqual([
      '2027-03-04T13:30:00.000Z',
      '2027-03-05T08:15:00.000Z',
      '2027-03-04T16:45:00.000Z',
    ]);
    // Et chaque création est auditée sans aucune donnée personnelle en clair
    for (const r of recs) {
      const events = t.core.audit.all().filter((e) => e.entityId === r?.id);
      expect(events.map((e) => e.action).sort()).toEqual(['create', 'import']);
    }
    expect(containsCanary(t.core.audit.all())).toBe(false);
    expect(containsCanary(t.core.events.published())).toBe(false);
  });
});

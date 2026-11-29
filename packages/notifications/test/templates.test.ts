/** Gabarits, paramètres sûrs et rendu FR/EN (sans base). REQ-M0-060, REQ-M0-063. */
import { describe, expect, it } from 'vitest';
import type { NotificationTemplateDef } from '@biovigil/contracts';
import {
  CORE_DEADLINE_ESCALATED,
  CORE_DEADLINE_REMINDER,
  CORE_NOTIFICATION_TEMPLATES,
  DisabledEmailTransport,
  InMemoryEmailTransport,
  NotificationTemplateRegistry,
  formatDate,
  interpolate,
  message,
  renderTemplate,
  ruleTitleKey,
  validateParams,
} from '../src/index.js';
import { PII_CANARY, rejection } from './helpers.js';

const base: NotificationTemplateDef = {
  code: 'm1.case_due',
  module: 'm1',
  channels: ['in_app'],
  params: { dueAt: 'date' },
  subjectKey: 'core.notifications.templates.deadline_reminder.subject',
  bodyKey: 'core.notifications.templates.deadline_reminder.body',
};

describe('registre des gabarits', () => {
  it('enregistre les gabarits de M0 et ceux des manifestes', () => {
    const reg = new NotificationTemplateRegistry([
      { module: 'm1', notificationTemplates: [base] },
      { module: 'm0', notificationTemplates: [...CORE_NOTIFICATION_TEMPLATES] },
    ]);
    expect(reg.list().map((t) => t.code)).toEqual([
      'core.daily_digest',
      'core.deadline_escalated',
      'core.deadline_reminder',
      'm1.case_due',
    ]);
    expect(reg.has('m1.case_due')).toBe(true);
    expect(() => reg.get('m1.nope')).toThrow();
  });

  it.each([
    ['code invalide', { ...base, code: 'M1.Case' }],
    ['préfixe d’un autre module', { ...base, code: 'm4.case_due' }],
    ['module incohérent', { ...base, module: 'm4' as const }],
    ['canal inconnu', { ...base, channels: ['sms' as never] }],
    ['aucun canal', { ...base, channels: [] }],
    ['type de paramètre inconnu', { ...base, params: { x: 'text' as never } }],
    ['clé i18n absente', { ...base, bodyKey: 'core.notifications.absent' }],
  ])('refuse un gabarit : %s', (_label, t) => {
    expect(
      () => new NotificationTemplateRegistry([{ module: 'm1', notificationTemplates: [t] }]),
    ).toThrow();
  });

  it('refuse un doublon', () => {
    expect(
      () =>
        new NotificationTemplateRegistry([
          { module: 'm1', notificationTemplates: [base, { ...base }] },
        ]),
    ).toThrow();
  });
});

describe('REQ-M0-063 REQ-M0-060 : paramètres sûrs seulement', () => {
  const good = {
    rule: { kind: 'enum', value: 'core.notifications.rule_untitled' },
    dueAt: { kind: 'date', value: '2027-06-25T03:59:59Z' },
  };

  it('accepte des paramètres conformes au gabarit', () => {
    expect(validateParams(CORE_DEADLINE_REMINDER, good)).toEqual(good);
  });

  it.each([
    ['texte libre déguisé en clé', { ...good, rule: { kind: 'enum', value: PII_CANARY } }],
    ['texte libre en référence', { ...good, rule: { kind: 'ref', value: PII_CANARY } }],
    ['chaîne brute', { ...good, rule: PII_CANARY }],
    ['clé i18n inexistante', { ...good, rule: { kind: 'enum', value: 'core.nope.missing' } }],
    ['type différent du gabarit', { ...good, dueAt: { kind: 'count', value: 3 } }],
    ['champ en trop dans la valeur', { ...good, dueAt: { ...good.dueAt, note: PII_CANARY } }],
    [
      'paramètre en trop',
      { ...good, patientName: { kind: 'enum', value: 'core.notifications.rule_untitled' } },
    ],
    ['paramètre manquant', { rule: good.rule }],
  ])('refuse : %s, sans citer la valeur', async (_label, params) => {
    const r = await rejection(() => validateParams(CORE_DEADLINE_REMINDER, params));
    expect(r.code).toBe('VALIDATION');
    expect(r.text).not.toContain(PII_CANARY);
  });

  it('refuse des paramètres qui ne sont pas un objet', async () => {
    expect((await rejection(() => validateParams(CORE_DEADLINE_REMINDER, null))).code).toBe(
      'VALIDATION',
    );
    expect((await rejection(() => validateParams(CORE_DEADLINE_REMINDER, []))).code).toBe(
      'VALIDATION',
    );
  });
});

describe('rendu FR/EN', () => {
  it('rend les dates en heure de l’Est et traduit les clés', () => {
    const params = validateParams(CORE_DEADLINE_ESCALATED, {
      rule: { kind: 'enum', value: 'core.notifications.rule_untitled' },
      dueAt: { kind: 'date', value: '2027-06-25T03:59:59Z' },
      level: { kind: 'count', value: 2 },
    });
    const fr = renderTemplate(CORE_DEADLINE_ESCALATED, params, 'fr');
    const en = renderTemplate(CORE_DEADLINE_ESCALATED, params, 'en');
    expect(fr.subject).toBe('Escalade de niveau 2 : Échéance réglementaire');
    expect(fr.body).toContain('24 juin 2027');
    expect(en.subject).toBe('Level 2 escalation: Regulatory deadline');
    expect(en.body).toContain('June 24, 2027');
    expect(formatDate('2027-01-15T17:00:00Z', 'fr')).toContain('12 h 00');
    expect(
      interpolate('{ref} {x}', { ref: { kind: 'ref', value: 'BIO-ICSR-2027-000123' } }, 'fr'),
    ).toBe('BIO-ICSR-2027-000123 {x}');
    expect(() => message('fr', 'core.notifications.absent')).toThrow();
  });

  it('clé de titre de règle : la clé si elle existe, sinon le repli', () => {
    expect(ruleTitleKey('core.deadlines.rules.import_review.title')).toBe(
      'core.deadlines.rules.import_review.title',
    );
    expect(ruleTitleKey('m1.deadlines.absent.title')).toBe('core.notifications.rule_untitled');
    expect(ruleTitleKey('Texte libre')).toBe('core.notifications.rule_untitled');
  });
});

describe('adaptateurs courriel', () => {
  it('l’adaptateur désactivé refuse ; la doublure garde ou échoue', async () => {
    expect((await rejection(new DisabledEmailTransport().send())).code).toBe('INVALID_STATE');
    const mem = new InMemoryEmailTransport();
    await mem.send({ to: 'a@exemple.test', subject: 's', text: 't' });
    mem.failFor.add('b@exemple.test');
    await expect(mem.send({ to: 'b@exemple.test', subject: 's', text: 't' })).rejects.toThrow();
    expect(mem.sent).toHaveLength(1);
  });
});

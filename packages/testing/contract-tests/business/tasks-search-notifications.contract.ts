/**
 * Suites de contrat de `TaskService`, `SearchService` et `NotificationService`.
 *
 * @packageDocumentation
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  NotificationService,
  RequestContext,
  SearchService,
  TaskService,
  UUID,
} from '@biovigil/contracts';
import { expectBiovigilError, syntheticEntity, type Setup } from './support.js';

/** Configuration de la suite de tâches. */
export interface TaskSetup {
  tasks: TaskService;
  /** Gestionnaire (`core.task.assign`). */
  manager: RequestContext;
  /** Deux employés distincts du rôle `pv_specialist`, sans `core.task.assign`. */
  alice: RequestContext;
  bob: RequestContext;
  /** Avance l'horloge de l'implémentation. */
  advanceClock(ms: number): void;
  /** Instant courant de l'implémentation. */
  now(): Date;
}

/** Suite de contrat de `TaskService`. */
export function taskServiceContract(name: string, setup: Setup<TaskSetup>): void {
  describe(`${name} — contrat TaskService (M0 §3.3)`, () => {
    let s: TaskSetup;
    beforeEach(async () => {
      s = await setup();
    });

    it('@REQ-M0-017 file du rôle → claim → block (motif) → complete', async () => {
      const t = await s.tasks.create(s.manager, {
        type: 'm1.case.triage',
        entity: syntheticEntity(),
        assigneeRole: 'pv_specialist',
        titleParams: { ref: 'BIO-ICSR-2027-000001' },
      });
      expect(t.status).toBe('open');
      expect(t.number).toMatch(/^BIO-/);
      const queue = await s.tasks.myQueue(s.alice, { includeRoleQueues: true });
      expect(queue.items.map((x) => x.id)).toContain(t.id);
      const claimed = await s.tasks.claim(s.alice, t.id);
      expect(claimed.status).toBe('in_progress');
      expect(claimed.assigneeUserId).toBe(s.alice.actor.id);
      await expectBiovigilError(s.tasks.claim(s.bob, t.id), 'FORBIDDEN');
      await expectBiovigilError(s.tasks.block(s.alice, t.id, ''), 'REASON_REQUIRED');
      expect((await s.tasks.block(s.alice, t.id, 'En attente de suivi')).status).toBe('blocked');
      expect((await s.tasks.complete(s.alice, t.id, 'triaged')).status).toBe('done');
      await expectBiovigilError(s.tasks.cancel(s.manager, t.id, 'Trop tard'), 'INVALID_STATE');
    });

    it('assign exige core.task.assign ; cancel motivé', async () => {
      const t = await s.tasks.create(s.manager, {
        type: 'm1.case.triage',
        entity: syntheticEntity(),
        assigneeRole: 'pv_specialist',
      });
      await expectBiovigilError(
        s.tasks.assign(s.alice, t.id, { userId: s.bob.actor.id }),
        'FORBIDDEN',
      );
      const a = await s.tasks.assign(s.manager, t.id, { userId: s.bob.actor.id }, 'Répartition');
      expect(a.assigneeUserId).toBe(s.bob.actor.id);
      await expectBiovigilError(s.tasks.cancel(s.manager, t.id, ''), 'REASON_REQUIRED');
      expect((await s.tasks.cancel(s.manager, t.id, 'Doublon')).status).toBe('cancelled');
    });

    it('tâche liée à une échéance : résultat obligatoire ; en retard après dueAt', async () => {
      const dueAt = new Date(s.now().getTime() + 3_600_000).toISOString();
      const t = await s.tasks.create(s.manager, {
        type: 'm1.case.submit',
        entity: syntheticEntity(),
        assigneeUserId: s.alice.actor.id,
        dueAt,
        deadlineId: '0190a000-0000-7000-8000-0000000000dd' as UUID,
      });
      expect((await s.tasks.overdue(s.manager)).map((x) => x.id)).not.toContain(t.id);
      s.advanceClock(2 * 3_600_000);
      expect((await s.tasks.overdue(s.manager)).map((x) => x.id)).toContain(t.id);
      await expectBiovigilError(s.tasks.complete(s.alice, t.id), 'VALIDATION');
      expect((await s.tasks.complete(s.alice, t.id, 'submitted')).status).toBe('done');
    });

    it('@REQ-M0-035 double vérification : le demandeur ne peut pas vérifier', async () => {
      const t = await s.tasks.requestSecondPersonCheck(s.alice, {
        entity: syntheticEntity(),
        fieldPath: 'dose.value',
        valueHash: 'a'.repeat(64),
      });
      await expectBiovigilError(s.tasks.claim(s.alice, t.id), 'FORBIDDEN');
      expect((await s.tasks.claim(s.bob, t.id)).assigneeUserId).toBe(s.bob.actor.id);
    });
  });
}

/** Configuration de la suite de recherche. */
export interface SearchSetup {
  search: SearchService;
  /** Lecteur ayant `core.search.use` et `core.document.read`. */
  reader: RequestContext;
  /** Lecteur ayant `core.search.use` seulement. */
  restricted: RequestContext;
}

/** Suite de contrat de `SearchService`. */
export function searchServiceContract(name: string, setup: Setup<SearchSetup>): void {
  describe(`${name} — contrat SearchService`, () => {
    let s: SearchSetup;
    const a = syntheticEntity('m0', 'document');
    const b = syntheticEntity('m4', 'recall');
    beforeEach(async () => {
      s = await setup();
      await s.search.index(s.reader, {
        source: a,
        title: 'PNF pharmacovigilance',
        body: 'Procédure de pharmacovigilance pour le méthylphénidate (synthétique).',
        language: 'fr',
        dins: ['99000001'],
        docType: 'sop',
        status: 'signed',
        confidentiality: 'internal',
        requiredPermission: 'core.document.read',
        occurredAt: '2027-01-10T12:00:00Z',
        urlPath: '/documents/a',
      });
      await s.search.index(s.reader, {
        source: b,
        title: 'Rappel de lot',
        body: 'Rappel volontaire, classe II, produit synthétique.',
        language: 'fr',
        dins: ['99000002'],
        docType: 'recall',
        status: 'open',
        confidentiality: 'confidential',
        requiredPermission: 'm4.recall.read',
        occurredAt: '2027-02-10T12:00:00Z',
        urlPath: '/m4/recalls/b',
      });
    });

    it('plein texte insensible aux accents, filtre DIN, extrait surligné', async () => {
      const r = await s.search.search(s.reader, { q: 'methylphenidate', dins: ['99000001'] }, {});
      expect(r.items.map((h) => h.source.id)).toEqual([a.id]);
      expect(r.items[0]?.snippet.toLowerCase()).toContain('méthylphénidate');
    });

    it('ACL : un résultat sans permission n’apparaît pas', async () => {
      const r = await s.search.search(s.restricted, { q: 'pharmacovigilance' }, {});
      expect(r.items).toEqual([]);
      const r2 = await s.search.search(s.reader, { q: 'rappel' }, {});
      expect(r2.items).toEqual([]);
    });

    it('exclusion, expression, upsert idempotent et retrait', async () => {
      expect(
        (await s.search.search(s.reader, { q: 'pharmacovigilance -methylphenidate' }, {})).items,
      ).toEqual([]);
      expect(
        (await s.search.search(s.reader, { q: '"procédure de pharmacovigilance"' }, {})).items,
      ).toHaveLength(1);
      await s.search.index(s.reader, {
        source: a,
        title: 'PNF pharmacovigilance v2',
        body: 'Texte révisé.',
        language: 'fr',
        confidentiality: 'internal',
        requiredPermission: 'core.document.read',
        urlPath: '/documents/a',
      });
      const r = await s.search.search(s.reader, { q: 'pharmacovigilance' }, {});
      expect(r.items).toHaveLength(1);
      expect(r.items[0]?.title).toBe('PNF pharmacovigilance v2');
      await s.search.remove(s.reader, a);
      expect((await s.search.search(s.reader, { q: 'pharmacovigilance' }, {})).items).toEqual([]);
    });

    it('@REQ-M0-060 confidentialité : une entrée `restricted_pii` exige le démasquage', async () => {
      const c = syntheticEntity('m1', 'icsr_case');
      await s.search.index(s.reader, {
        source: c,
        title: 'Cas synthétique',
        body: 'Narratif synthétique sans PII.',
        language: 'fr',
        confidentiality: 'restricted_pii',
        requiredPermission: 'core.search.use',
        urlPath: '/m1/cases/c',
      });
      expect((await s.search.search(s.restricted, { q: 'narratif' }, {})).items).toEqual([]);
    });

    it('facettes et tri par date', async () => {
      await s.search.index(s.reader, {
        source: syntheticEntity('m0', 'document'),
        title: 'PNF pharmacovigilance annexe',
        body: 'Annexe de pharmacovigilance.',
        language: 'fr',
        docType: 'sop',
        confidentiality: 'internal',
        requiredPermission: 'core.document.read',
        occurredAt: '2027-03-10T12:00:00Z',
        urlPath: '/documents/c',
      });
      const r = await s.search.search(s.reader, { q: 'pharmacovigilance', sort: 'date_desc' }, {});
      expect(r.items.map((h) => h.occurredAt)).toEqual([
        '2027-03-10T12:00:00Z',
        '2027-01-10T12:00:00Z',
      ]);
      expect(r.facets.docType?.find((f) => f.value === 'sop')?.count).toBe(2);
    });

    it('recherches sauvegardées', async () => {
      const { id } = await s.search.saveSearch(s.reader, 'Mes PNF', { q: 'pnf', types: ['sop'] });
      expect((await s.search.listSavedSearches(s.reader)).map((x) => x.id)).toContain(id);
    });
  });
}

/** Configuration de la suite de notifications. */
export interface NotificationSetup {
  notifications: NotificationService;
  /** Gabarit déclaré avec les paramètres `{ ref: 'ref', dueAt: 'date' }` et le canal `in_app`. */
  templateCode: string;
  sender: RequestContext;
  /** Destinataire (son contexte et sa référence). */
  recipient: RequestContext;
}

/** Suite de contrat de `NotificationService` (REQ-M0-060, REQ-M0-063). */
export function notificationServiceContract(name: string, setup: Setup<NotificationSetup>): void {
  describe(`${name} — contrat NotificationService (Loi 25)`, () => {
    let s: NotificationSetup;
    beforeEach(async () => {
      s = await setup();
    });

    const valid = () => ({
      template: s.templateCode,
      to: [{ userId: s.recipient.actor.id }],
      params: {
        ref: { kind: 'ref' as const, value: 'BIO-ICSR-2027-000123' },
        dueAt: { kind: 'date' as const, value: '2027-06-25T03:59:59Z' },
      },
    });

    it('@REQ-M0-063 paramètre de texte libre refusé', async () => {
      const input = valid();
      await expectBiovigilError(
        s.notifications.notify(s.sender, {
          ...input,
          params: { ...input.params, ref: { kind: 'text', value: 'Nom Patient' } as never },
        }),
        'VALIDATION',
      );
    });

    it('@REQ-M0-060 paramètre d’un autre type que celui du gabarit, ou non déclaré, refusé', async () => {
      const input = valid();
      await expectBiovigilError(
        s.notifications.notify(s.sender, {
          ...input,
          params: { ...input.params, ref: { kind: 'count', value: 3 } },
        }),
        'VALIDATION',
      );
      await expectBiovigilError(
        s.notifications.notify(s.sender, {
          ...input,
          params: { ...input.params, extra: { kind: 'enum', value: 'x' } },
        }),
        'VALIDATION',
      );
      await expectBiovigilError(
        s.notifications.notify(s.sender, {
          ...input,
          params: { ...input.params, ref: { kind: 'ref', value: 'Jean Tremblay' } },
        }),
        'VALIDATION',
      );
    });

    it('@REQ-M0-063 notification valide : boîte de réception du destinataire, lecture', async () => {
      const { notificationIds } = await s.notifications.notify(s.sender, valid());
      expect(notificationIds).toHaveLength(1);
      const inbox = await s.notifications.inbox(s.recipient, {});
      expect(inbox.items).toHaveLength(1);
      expect(inbox.items[0]?.rendered).toContain('BIO-ICSR-2027-000123');
      expect((await s.notifications.inbox(s.sender, {})).items).toEqual([]);
      await s.notifications.markRead(s.recipient, [inbox.items[0]?.id as UUID]);
      expect((await s.notifications.inbox(s.recipient, {})).items[0]?.readAt).toBeDefined();
    });

    it('gabarit inconnu refusé', async () => {
      await expectBiovigilError(
        s.notifications.notify(s.sender, { ...valid(), template: 'core.unknown' }),
        'VALIDATION',
      );
    });
  });
}

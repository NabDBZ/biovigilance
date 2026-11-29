import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import type {
  DeadlineView,
  DocumentView,
  MeView,
  VersionView,
} from '../../app/[locale]/(core)/documents/_lib/api-client';
import {
  canSignStep,
  deadlineForVersion,
  EMPTY_FILTERS,
  filterDocuments,
  isEditable,
  isLocked,
  nextPendingStep,
  progressOf,
  shortHash,
} from '../../app/[locale]/(core)/documents/_lib/progress';

// Logique de suivi de la progression des écrans documentaires (lot M0-35), données synthétiques.
const id = (n: number) => `0190a000-0000-7000-8000-${n.toString(16).padStart(12, '0')}` as UUID;
const HASH = 'a'.repeat(64);

function version(over: Partial<VersionView> = {}): VersionView {
  return {
    id: id(1),
    version: '1.0',
    status: 'in_review',
    hashSha256: HASH,
    renditions: [],
    signatures: [],
    steps: [
      { order: 2, meaning: 'approved', assignee: 'pv_head', status: 'pending' },
      { order: 1, meaning: 'reviewed', assignee: 'qa', status: 'pending' },
    ],
    ...over,
  } as VersionView;
}

function deadline(over: Partial<DeadlineView> = {}): DeadlineView {
  return {
    id: id(9),
    rule: 'CORE_SIGNATURE_STEP',
    ruleVersion: 1,
    entity: { module: 'm0', type: 'document_version', id: id(1) },
    day0: '2026-11-28',
    dueAt: '2026-12-02T04:59:59Z',
    status: 'open',
    escalationLevel: 0,
    ...over,
  } as DeadlineView;
}

const me = (roles: string[], permissions: string[]): MeView =>
  ({
    id: id(100),
    email: 'x@exemple.test',
    displayName: 'Synthétique',
    locale: 'fr',
    status: 'active',
    isServiceAccount: false,
    roles,
    permissions,
    flags: {},
  }) as MeView;

describe('progression d’une version', () => {
  it('@REQ-M0-027 une version signée, soumise ou remplacée est verrouillée', () => {
    expect(isLocked(version({ status: 'signed' }))).toBe(true);
    expect(isLocked(version({ status: 'submitted' }))).toBe(true);
    expect(isLocked(version({ status: 'superseded' }))).toBe(true);
    expect(isLocked(version({ status: 'in_review' }))).toBe(false);
    expect(isLocked(version({ status: 'approved', lockedAt: '2026-11-28T15:00:00Z' }))).toBe(true);
    expect(isEditable(version({ status: 'draft' }))).toBe(true);
    expect(isEditable(version({ status: 'in_review' }))).toBe(false);
  });

  it('prochaine étape par ordre, responsable et action', () => {
    expect(nextPendingStep(version())?.meaning).toBe('reviewed');
    const p = progressOf(version(), [deadline()]);
    expect(p.next).toEqual({ kind: 'sign', meaning: 'reviewed' });
    expect(p.responsible).toEqual({ kind: 'role', role: 'qa' });
    expect(p.deadline?.id).toBe(id(9));

    const draft = progressOf(version({ status: 'draft' }), [deadline()]);
    expect(draft.next).toEqual({ kind: 'edit' });
    expect(draft.deadline).toBeUndefined();
    expect(progressOf(version({ status: 'approved' }), []).next).toEqual({ kind: 'render' });
    expect(progressOf(version({ status: 'signed' }), []).next).toEqual({ kind: 'none' });
    const userStep = version({
      steps: [{ order: 1, meaning: 'reviewed', assignee: id(100), status: 'pending' }],
    });
    expect(progressOf(userStep, []).responsible).toEqual({ kind: 'user', userId: id(100) });
  });

  it('échéance : ouverte ou manquée, non respectée, de la version ; la plus proche', () => {
    const v = version();
    expect(
      deadlineForVersion([deadline({ status: 'met', metAt: '2026-11-29T00:00:00Z' })], v),
    ).toBe(undefined);
    expect(deadlineForVersion([deadline({ rule: 'CORE_IMPORT_REVIEW' })], v)).toBeUndefined();
    expect(
      deadlineForVersion(
        [deadline({ entity: { module: 'm0', type: 'document_version', id: id(2) } as never })],
        v,
      ),
    ).toBeUndefined();
    const late = deadline({ id: id(10), dueAt: '2026-12-05T04:59:59Z' });
    expect(deadlineForVersion([late, deadline()], v)?.id).toBe(id(9));
    // Étape identifiée (vue future des étapes) : échéance rattachée à `signature_step`.
    const withStepId = version({
      steps: [{ order: 1, meaning: 'reviewed', status: 'pending', id: id(50) } as never],
    });
    expect(
      deadlineForVersion(
        [deadline({ entity: { module: 'm0', type: 'signature_step', id: id(50) } as never })],
        withStepId,
      )?.id,
    ).toBe(id(9));
  });

  it('@REQ-M0-032 droit de signer : permission de la signification et rôle assigné', () => {
    const step = nextPendingStep(version());
    expect(canSignStep(me(['qa'], ['core.document.review']), step)).toBe(true);
    expect(canSignStep(me(['pv_specialist'], ['core.document.review']), step)).toBe(false);
    expect(canSignStep(me(['qa'], []), step)).toBe(false);
    expect(canSignStep(undefined, step)).toBe(false);
    expect(canSignStep(me(['qa'], ['core.document.review']), undefined)).toBe(false);
    const svc = { ...me(['qa'], ['core.document.review']), isServiceAccount: true } as MeView;
    expect(canSignStep(svc, step)).toBe(false);
    const byUser = { order: 1, meaning: 'approved' as const, assignee: id(100), status: 'pending' };
    expect(canSignStep(me([], ['core.document.approve']), byUser)).toBe(true);
    expect(canSignStep(me([], ['core.document.approve']), { ...byUser, assignee: id(101) })).toBe(
      false,
    );
  });

  it('hachage abrégé', () => {
    expect(shortHash(HASH)).toBe('aaaaaaaaaaaa');
    expect(shortHash(undefined)).toBe('');
  });
});

describe('filtres de la bibliothèque', () => {
  const doc = (n: number, over: Partial<DocumentView>): DocumentView =>
    ({
      id: id(n),
      number: `BIO-DOC-2026-00000${n}`,
      type: 'sop',
      title: `Document ${n}`,
      module: 'm0',
      language: 'fr',
      confidentiality: 'internal',
      classificationCode: 'CORE-SOP',
      retentionClass: 'X',
      legalHold: false,
      lifecycle: 'active',
      currentVersion: version({ status: 'draft' }),
      links: [],
      ...over,
    }) as DocumentView;
  const docs = [
    doc(1, {
      title: 'Procédure élevée',
      links: [{ entity: { module: 'm0', type: 'product', id: id(70) }, role: 'subject' }] as never,
    }),
    doc(2, {
      language: 'en',
      type: 'policy',
      links: [
        { entity: { module: 'm0', type: 'presentation', id: id(71) }, role: 'reference' },
      ] as never,
    }),
    doc(3, { currentVersion: version({ status: 'signed' }) }),
  ];
  const ids = (f: Partial<typeof EMPTY_FILTERS>) =>
    filterDocuments(docs, { ...EMPTY_FILTERS, ...f }).map((d) => d.id);

  it('type, statut, langue, produit, DIN et recherche (sans accents)', () => {
    expect(ids({})).toHaveLength(3);
    expect(ids({ type: 'policy' })).toEqual([id(2)]);
    expect(ids({ status: 'signed' })).toEqual([id(3)]);
    expect(ids({ language: 'en' })).toEqual([id(2)]);
    expect(ids({ productId: id(70) })).toEqual([id(1)]);
    expect(ids({ presentationId: id(71) })).toEqual([id(2)]);
    expect(ids({ q: 'ELEVEE' })).toEqual([id(1)]);
    expect(ids({ q: '000003' })).toEqual([id(3)]);
    expect(ids({ q: 'introuvable' })).toEqual([]);
  });
});

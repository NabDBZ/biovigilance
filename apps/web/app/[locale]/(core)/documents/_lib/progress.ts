/**
 * Logique pure de l'interface documentaire (sans React) : suivi de la progression d'une version
 * (état, échéance, responsable, prochaine action ; PROMPT_demarrage §2), verrouillage, filtres de
 * la bibliothèque. Testée par `tests/unit/documents-progress.test.ts`.
 */
import type { DocumentType, DocumentVersionStatus, SignatureMeaning } from '@biovigil/contracts';
import type { DeadlineView, DocumentView, MeView, VersionView } from './api-client';

/** États d'une version verrouillée (immuable ; REQ-M0-027, M0 §3.2). */
export const LOCKED_STATUSES: readonly DocumentVersionStatus[] = [
  'signed',
  'submitted',
  'superseded',
  'obsolete',
];

/** Vrai si la version est verrouillée (signée, soumise, remplacée, obsolète). */
export function isLocked(version: Pick<VersionView, 'status' | 'lockedAt'>): boolean {
  return LOCKED_STATUSES.includes(version.status) || version.lockedAt !== undefined;
}

/** Vrai si le contenu de la version est modifiable (brouillon seulement). */
export function isEditable(version: Pick<VersionView, 'status'>): boolean {
  return version.status === 'draft';
}

/** Étape d'un plan de signature. */
export type PlanStep = VersionView['steps'][number];

/** Prochaine étape en attente (ordre croissant), ou `undefined`. */
export function nextPendingStep(version: VersionView): PlanStep | undefined {
  return [...version.steps].sort((a, b) => a.order - b.order).find((s) => s.status !== 'signed');
}

/** Code de rôle (`qa`, `pv_head`) ; sinon l'assignation désigne un utilisateur. */
const ROLE_CODE = /^[a-z][a-z_]*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Permission requise pour signer une signification (M0 §4.2). */
export function permissionForMeaning(meaning: SignatureMeaning): string | undefined {
  if (meaning === 'reviewed') return 'core.document.review';
  if (meaning === 'approved') return 'core.document.approve';
  return undefined;
}

/**
 * Vrai si l'utilisateur peut signer l'étape : permission de la signification et, si l'étape est
 * assignée à un rôle, ce rôle. Confort d'affichage seulement : l'API contrôle (séparation des
 * tâches, assignation, hachage).
 */
export function canSignStep(me: MeView | undefined, step: PlanStep | undefined): boolean {
  if (!me || !step || me.isServiceAccount) return false;
  const permission = permissionForMeaning(step.meaning);
  if (permission && !me.permissions.includes(permission)) return false;
  if (step.assignee) {
    if (ROLE_CODE.test(step.assignee))
      return (me.roles as readonly string[]).includes(step.assignee);
    if (UUID_PATTERN.test(step.assignee)) return step.assignee === me.id;
  }
  return true;
}

/** Responsable de la prochaine action. */
export type Responsible =
  | { kind: 'role'; role: string }
  | { kind: 'user'; userId: string }
  | { kind: 'authors' }
  | { kind: 'system' }
  | { kind: 'none' };

/** Prochaine action attendue sur la version. */
export type NextAction =
  | { kind: 'edit' }
  | { kind: 'sign'; meaning: SignatureMeaning }
  | { kind: 'render' }
  | { kind: 'none' };

/** Suivi de la progression d'une version. */
export interface Progress {
  status: DocumentVersionStatus;
  locked: boolean;
  /** Échéance `CORE_SIGNATURE_STEP` ouverte de la version, s'il y en a une. */
  deadline?: DeadlineView;
  responsible: Responsible;
  next: NextAction;
  step?: PlanStep;
}

/** Règle d'échéance d'une étape de signature (registre 04 §2). */
export const SIGNATURE_STEP_RULE = 'CORE_SIGNATURE_STEP';

/**
 * Échéance ouverte d'une version : rattachée à la version (`document_version`) ou à l'une de ses
 * étapes (`signature_step`, quand la vue des étapes portera leur identifiant). La plus proche.
 */
export function deadlineForVersion(
  deadlines: readonly DeadlineView[],
  version: VersionView,
): DeadlineView | undefined {
  const stepIds = new Set(
    version.steps
      .map((s) => (s as PlanStep & { id?: string }).id)
      .filter((id): id is string => id !== undefined),
  );
  return deadlines
    .filter((d) => d.rule === SIGNATURE_STEP_RULE && !d.metAt)
    .filter((d) => d.status === 'open' || d.status === 'missed')
    .filter(
      (d) =>
        (d.entity.type === 'document_version' && d.entity.id === version.id) ||
        (d.entity.type === 'signature_step' && stepIds.has(d.entity.id)),
    )
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
}

function responsibleFor(step: PlanStep): Responsible {
  if (!step.assignee) return { kind: 'none' };
  return ROLE_CODE.test(step.assignee)
    ? { kind: 'role', role: step.assignee }
    : { kind: 'user', userId: step.assignee };
}

/** Calcule le suivi de la progression d'une version. */
export function progressOf(version: VersionView, deadlines: readonly DeadlineView[]): Progress {
  const locked = isLocked(version);
  const deadline =
    version.status === 'in_review' ? deadlineForVersion(deadlines, version) : undefined;
  const base = { status: version.status, locked, ...(deadline ? { deadline } : {}) };
  switch (version.status) {
    case 'draft':
      return { ...base, responsible: { kind: 'authors' }, next: { kind: 'edit' } };
    case 'in_review': {
      const step = nextPendingStep(version);
      if (!step) return { ...base, responsible: { kind: 'system' }, next: { kind: 'render' } };
      return {
        ...base,
        step,
        responsible: responsibleFor(step),
        next: { kind: 'sign', meaning: step.meaning },
      };
    }
    case 'approved':
      return { ...base, responsible: { kind: 'system' }, next: { kind: 'render' } };
    default:
      return { ...base, responsible: { kind: 'none' }, next: { kind: 'none' } };
  }
}

/** Filtres de la bibliothèque (E5). */
export interface LibraryFilters {
  q: string;
  type: DocumentType | '';
  status: DocumentVersionStatus | '';
  productId: string;
  presentationId: string;
  language: string;
}

export const EMPTY_FILTERS: LibraryFilters = {
  q: '',
  type: '',
  status: '',
  productId: '',
  presentationId: '',
  language: '',
};

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/**
 * Filtres appliqués côté client, en complément des filtres serveur (`type`, `status`, entité) :
 * langue, deuxième rattachement (produit + DIN) et recherche plein texte sur le numéro et le titre
 * (la recherche dans le contenu relève de `/search`, M0-41).
 */
export function filterDocuments(
  docs: readonly DocumentView[],
  filters: LibraryFilters,
): DocumentView[] {
  const q = normalize(filters.q.trim());
  const linked = (doc: DocumentView, type: string, id: string) =>
    doc.links.some((l) => l.entity.module === 'm0' && l.entity.type === type && l.entity.id === id);
  return docs.filter(
    (doc) =>
      (!filters.type || doc.type === filters.type) &&
      (!filters.status || doc.currentVersion.status === filters.status) &&
      (!filters.language || doc.language === filters.language) &&
      (!filters.productId || linked(doc, 'product', filters.productId)) &&
      (!filters.presentationId || linked(doc, 'presentation', filters.presentationId)) &&
      (!q || normalize(`${doc.number} ${doc.title}`).includes(q)),
  );
}

/** Hachage abrégé affiché (les 12 premiers caractères ; le hachage complet reste disponible). */
export function shortHash(hash: string | undefined): string {
  return hash ? hash.slice(0, 12) : '';
}

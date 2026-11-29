/**
 * Machine à états d'une version de document (M0 §3.2). Fonction pure : la table des transitions
 * permises fait foi pour le service et pour les tests (y compris les transitions interdites).
 *
 * ```
 * draft ──submitForReview──▶ in_review ──dernière signature « approved »──▶ approved
 *   ▲                          │                                              │
 *   └──── reject / retrait ────┘          ◀── échec de rendu non récupérable ──┤
 *                                                                              ▼
 *                     superseded ◀── supersede ── signed ── markSubmitted ──▶ submitted
 *                                                   │                          │
 *                                                   └──── retire ─▶ obsolete ◀─┘
 * ```
 *
 * @packageDocumentation
 */
import { BiovigilError, type DocumentVersionStatus } from '@biovigil/contracts';

/** Événements du cycle de vie. */
export const VERSION_EVENTS = [
  'submitForReview',
  'reject',
  'signReviewed',
  'signApproved',
  'renderCompleted',
  'renderFailed',
  'markSubmitted',
  'supersede',
  'retire',
] as const;
/** Événement du cycle de vie. */
export type VersionEvent = (typeof VERSION_EVENTS)[number];

/** Transitions permises : `(état, événement) → état suivant`. */
export const VERSION_TRANSITIONS: Readonly<
  Record<DocumentVersionStatus, Partial<Record<VersionEvent, DocumentVersionStatus>>>
> = {
  draft: { submitForReview: 'in_review' },
  in_review: {
    reject: 'draft',
    signReviewed: 'in_review',
    signApproved: 'approved',
  },
  approved: { renderCompleted: 'signed', renderFailed: 'draft' },
  signed: { markSubmitted: 'submitted', supersede: 'superseded', retire: 'obsolete' },
  submitted: { supersede: 'superseded', retire: 'obsolete' },
  superseded: {},
  obsolete: {},
};

/** États dont le contenu, l'instantané des champs et le hachage sont figés. */
export const FROZEN_VERSION_STATUSES: readonly DocumentVersionStatus[] = [
  'in_review',
  'approved',
  'signed',
  'submitted',
  'superseded',
  'obsolete',
];

/** États immuables (version signée et suites ; déclencheur SQL de M0-24). */
export const IMMUTABLE_VERSION_STATUSES: readonly DocumentVersionStatus[] = [
  'signed',
  'submitted',
  'superseded',
  'obsolete',
];

/** État suivant, ou `undefined` si la transition est interdite. */
export function nextStatus(
  from: DocumentVersionStatus,
  event: VersionEvent,
): DocumentVersionStatus | undefined {
  return VERSION_TRANSITIONS[from][event];
}

/** État suivant ; lève `INVALID_STATE` si la transition est interdite. */
export function assertTransition(
  from: DocumentVersionStatus,
  event: VersionEvent,
): DocumentVersionStatus {
  const to = nextStatus(from, event);
  if (!to) {
    throw new BiovigilError('INVALID_STATE', 'core.documents.errors.transition', {
      from,
      event,
    });
  }
  return to;
}

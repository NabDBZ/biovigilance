/**
 * Règles d'échéance **techniques** de M6 (`M6_soumissions.md` §6 ; registre
 * `04_registres_transverses.md` §2, lignes 133 à 143). Les échéances réglementaires (15 jours
 * ICSR, 24 h rappel…) appartiennent aux modules amont ; ces règles internes les protègent.
 *
 * Chaque règle est construite à partir de son entrée du registre généré
 * (`RULE_CODE_REGISTRY`) : le code, le module, la forme de calcul et la base légale en
 * proviennent, et la déclaration échoue au chargement si la forme diverge. Les valeurs « param. »
 * du registre sont les valeurs par défaut (prudentes) ; leur réglage passe par les paramètres de
 * M0. Jours ouvrables : comptés en jours civils tant que le flag
 * `deadlines.business_days.<RULE_CODE>` n'est pas approuvé ; aucun report de jour férié
 * (`holidayPolicy: 'none'`).
 *
 * @packageDocumentation
 */
import {
  defineDeadlineRule,
  type DeadlineComputation,
  type DeadlineRuleDef,
} from '../deadlines.js';
import { findRegisteredRule } from '../registry/index.js';

type M6RuleSpec = Omit<
  DeadlineRuleDef,
  'code' | 'version' | 'module' | 'legalBasis' | 'titleKey' | 'day0DefinitionKey' | 'holidayPolicy'
> & {
  computation: DeadlineComputation;
};

/** Construit une règle M6 à partir du registre (code, module, forme, base légale). */
function m6Rule(code: string, spec: M6RuleSpec): DeadlineRuleDef {
  const reg = findRegisteredRule(code);
  if (!reg || reg.code !== code || reg.module !== 'm6' || reg.status !== 'active') {
    throw new Error(`${code} : règle M6 active absente du registre 04 §2`);
  }
  if (reg.shape !== spec.computation.kind) {
    throw new Error(`${code} : forme « ${spec.computation.kind} », registre « ${reg.shape} »`);
  }
  const key = code.toLowerCase();
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm6',
    titleKey: `m6.deadlines.${key}.title`,
    legalBasis: reg.legalBasis,
    day0DefinitionKey: `m6.deadlines.${key}.day0`,
    holidayPolicy: 'none',
    ...spec,
  });
}

/**
 * *ACK Receipt* de Santé Canada en retard. Jour 0 : réception du MDN. « 4 h ouvrables » : 4 h
 * d'horloge (prudent) ; rappel à +2 h ; escalade `regulatory_affairs` puis `pv_head` à +24 h et
 * tâche « écrire à hc.cesg-pcde.sc@canada.ca » (pas de renvoi, REQ-M6-011).
 */
export const M6_CESG_HC_ACK_OVERDUE = m6Rule('M6_CESG_HC_ACK_OVERDUE', {
  computation: { kind: 'hours', hours: 4 },
  holidayCalendars: ['CA_FED', 'ON'],
  reminders: [{ offset: 'PT-2H', to: [{ role: 'regulatory_affairs' }] }],
  escalation: [
    { at: 'P0D', to: [{ role: 'regulatory_affairs' }] },
    { at: 'PT20H', to: [{ role: 'pv_head' }] },
  ],
  evidenceKinds: ['submission_ack'],
  taskType: 'm6.cesg.contact_hc',
});

/** MDN en retard. Jour 0 : `sentAt`. 1 h (plusieurs heures si > 1 Go) ; tâche « ESGHelpDesk ». */
export const M6_MDN_OVERDUE = m6Rule('M6_MDN_OVERDUE', {
  computation: { kind: 'hours', hours: 1 },
  escalation: [{ at: 'P0D', to: [{ role: 'regulatory_affairs' }] }],
  evidenceKinds: ['submission_ack'],
  taskType: 'm6.fda.contact_esg_helpdesk',
});

/** ACK E2B en retard. Jour 0 : MDN de CVP. 24 h (à confirmer, TPMO) ; rappel à +12 h. */
export const M6_E2B_ACK_OVERDUE = m6Rule('M6_E2B_ACK_OVERDUE', {
  computation: { kind: 'hours', hours: 24 },
  reminders: [{ offset: 'PT-12H', to: [{ role: 'pv_head' }] }],
  escalation: [{ at: 'P0D', to: [{ role: 'pv_head' }] }],
  evidenceKinds: ['submission_ack'],
});

/**
 * Risque d'heure limite. Forme `offset_before` (registre 04 §2, INT-FINAL) : jour 0 = date (HE) de
 * `Deadline.dueAt` amont ; échéance = 23:59:59 HE de la veille (« en file au moins 1 jour civil
 * avant », valeur prudente, plus stricte que l'ancien 16 h HE / 16 h 30 pour plus de 5 Go).
 * Rappels : 24 h puis 4 h avant l'échéance.
 */
export const M6_CUTOFF_RISK = m6Rule('M6_CUTOFF_RISK', {
  computation: { kind: 'offset_before', amount: 1, unit: 'calendar_days' },
  reminders: [
    { offset: 'P-1D', to: [{ role: 'pv_head' }, { role: 'qp_rsd' }] },
    { offset: 'PT-4H', to: [{ role: 'pv_head' }, { role: 'qp_rsd' }] },
  ],
  escalation: [{ at: 'P0D', to: [{ role: 'pv_head' }, { role: 'qp_rsd' }] }],
  evidenceKinds: ['entity_state'],
});

/**
 * Fenêtre de demande du numéro de dossier (REQ-M6-016). Forme `offset_before` (registre 04 §2,
 * M0-59b) : jour 0 = `plannedFilingDate` (date cible), échéance à J-10 ; rappels J-56, J-21 et
 * J-10 (décalages relatifs à l'échéance : −46 j, −11 j, 0).
 */
export const M6_DOSSIER_ID_WINDOW = m6Rule('M6_DOSSIER_ID_WINDOW', {
  computation: { kind: 'offset_before', amount: 10, unit: 'calendar_days' },
  reminders: [
    { offset: 'P-46D', to: [{ role: 'regulatory_affairs' }] },
    { offset: 'P-11D', to: [{ role: 'regulatory_affairs' }] },
    { offset: 'P0D', to: [{ role: 'regulatory_affairs' }] },
  ],
  escalation: [{ at: 'P0D', to: [{ role: 'regulatory_affairs' }] }],
  evidenceKinds: ['entity_state'],
  taskType: 'm6.dossier_id.request',
});

/**
 * Expiration d'un certificat AS2 (REQ-M6-005). Forme `offset_before` : jour 0 = `notAfter` (date
 * cible), échéance à J-7 (blocage du mode direct, §11.1 b) ; rappels J-90, J-60, J-30 et J-7
 * (décalages relatifs à l'échéance : −83 j, −53 j, −23 j, 0).
 */
export const M6_CERT_EXPIRY = m6Rule('M6_CERT_EXPIRY', {
  computation: { kind: 'offset_before', amount: 7, unit: 'calendar_days' },
  reminders: [
    { offset: 'P-83D', to: [{ role: 'admin_system' }, { role: 'regulatory_affairs' }] },
    { offset: 'P-53D', to: [{ role: 'admin_system' }, { role: 'regulatory_affairs' }] },
    { offset: 'P-23D', to: [{ role: 'admin_system' }, { role: 'regulatory_affairs' }] },
    { offset: 'P0D', to: [{ role: 'admin_system' }, { role: 'regulatory_affairs' }] },
  ],
  escalation: [{ at: 'P0D', to: [{ role: 'admin_system' }, { role: 'regulatory_affairs' }] }],
  evidenceKinds: ['entity_state'],
  taskType: 'm6.certificate.renew',
});

/** Mot de passe du site des pénuries : réinitialisation tous les 90 jours (REQ-M6-032). */
export const M6_SHORTAGES_PASSWORD = m6Rule('M6_SHORTAGES_PASSWORD', {
  computation: { kind: 'calendar_days', days: 90 },
  reminders: [
    { offset: 'P-10D', to: [{ role: 'regulatory_affairs' }] },
    { offset: 'P-2D', to: [{ role: 'regulatory_affairs' }] },
  ],
  evidenceKinds: ['manual_with_document'],
  taskType: 'm6.shortages.reset_password',
});

/**
 * Preuve d'un envoi manuel (portail, USP) : 1 jour ouvrable (compté en jour civil sans flag
 * approuvé) ; rappel au responsable du module amont (`owner`).
 */
export const M6_PORTAL_PROOF = m6Rule('M6_PORTAL_PROOF', {
  computation: { kind: 'business_days', days: 1 },
  reminders: [{ atFraction: 0.5, to: [{ owner: true }] }],
  escalation: [{ at: 'P0D', to: [{ owner: true }, { role: 'regulatory_affairs' }] }],
  evidenceKinds: ['manual_with_document', 'entity_state'],
  taskType: 'm6.portal.record_proof',
});

/**
 * Bascule de repli. Jour 0 : déclaration de panne ; horizon de 24 h : toute échéance amont qui
 * tombe dans cet horizon déclenche immédiatement la tâche de repli.
 */
export const M6_FALLBACK_SWITCH = m6Rule('M6_FALLBACK_SWITCH', {
  computation: { kind: 'hours', hours: 24 },
  escalation: [{ at: 'P0D', to: [{ role: 'pv_head' }, { role: 'qp_rsd' }] }],
  evidenceKinds: ['entity_state'],
  taskType: 'm6.fallback.switch',
});

/** Veille hebdomadaire des versions des modèles REP (chaque lundi). */
export const M6_REP_VERSION_WATCH = m6Rule('M6_REP_VERSION_WATCH', {
  computation: { kind: 'calendar_days', days: 7 },
  escalation: [{ at: 'P0D', to: [{ role: 'regulatory_affairs' }] }],
  evidenceKinds: ['entity_state'],
  taskType: 'm6.rep.review_versions',
});

/** Rapprochement quotidien (06 h HE, J-1) ; escalade `qa` si anomalie de plus d'un jour. */
export const M6_RECONCILIATION_DAILY = m6Rule('M6_RECONCILIATION_DAILY', {
  computation: { kind: 'calendar_days', days: 1 },
  escalation: [{ at: 'P1D', to: [{ role: 'qa' }] }],
  evidenceKinds: ['entity_state'],
  taskType: 'm6.reconciliation.review',
});

/** Les 11 règles de M6 (registre 04 §2, lignes 133 à 143). */
export const M6_DEADLINE_RULES: readonly DeadlineRuleDef[] = [
  M6_CESG_HC_ACK_OVERDUE,
  M6_MDN_OVERDUE,
  M6_E2B_ACK_OVERDUE,
  M6_CUTOFF_RISK,
  M6_DOSSIER_ID_WINDOW,
  M6_CERT_EXPIRY,
  M6_SHORTAGES_PASSWORD,
  M6_PORTAL_PROOF,
  M6_FALLBACK_SWITCH,
  M6_REP_VERSION_WATCH,
  M6_RECONCILIATION_DAILY,
];

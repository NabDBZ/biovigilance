/**
 * Règle d'échéance de M8 (`M8_statistiques.md` §6 ; registre 04 §2, ligne 168).
 *
 * `M8_EXEC_MONTHLY_REPORT` : jour 0 = 1er du mois (rapport du mois précédent) ; 7 jours civils
 * (paramètre interne, aligné sur `M5_MONTHLY_REPORT`) ; rappels J-2 et J0 ; escalade `qa` à
 * J+1 ; preuve : rapport signé (`m8_exec_report.status = signed`, M8 appelle `markMet`).
 * Construite à partir du registre généré (code, module, forme, base légale).
 *
 * @packageDocumentation
 */
import { defineDeadlineRule, type DeadlineRuleDef } from '../deadlines.js';
import { findRegisteredRule } from '../registry/index.js';

/** Délai du rapport mensuel (jours civils, paramètre interne). */
export const M8_EXEC_MONTHLY_REPORT_DAYS = 7;

function m8ExecMonthlyRule(): DeadlineRuleDef {
  const code = 'M8_EXEC_MONTHLY_REPORT';
  const reg = findRegisteredRule(code);
  if (!reg || reg.module !== 'm8' || reg.status !== 'active' || reg.shape !== 'calendar_days') {
    throw new Error(`règle ${code} : absente ou non conforme au registre 04 §2`);
  }
  return defineDeadlineRule({
    code,
    version: 1,
    module: 'm8',
    titleKey: 'm8.deadlines.exec_monthly_report.title',
    legalBasis: reg.legalBasis,
    day0DefinitionKey: 'm8.deadlines.exec_monthly_report.day0',
    computation: { kind: 'calendar_days', days: M8_EXEC_MONTHLY_REPORT_DAYS },
    holidayPolicy: 'none',
    reminders: [
      { offset: 'P-2D', to: [{ owner: true }] },
      { offset: 'P0D', to: [{ owner: true }] },
    ],
    escalation: [{ at: 'P1D', to: [{ role: 'qa' }] }],
    evidenceKinds: ['document_signed'],
  });
}

/** Règles d'échéance de M8. */
export const M8_DEADLINE_RULES: readonly DeadlineRuleDef[] = [m8ExecMonthlyRule()];

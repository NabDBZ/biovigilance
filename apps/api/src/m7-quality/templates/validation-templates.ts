/**
 * Gabarits de M7 (M7-08, spec §10.1) déposés dans M0 `documents` (FR et EN) : plan de
 * validation, évaluation des risques, URS, protocoles IQ/OQ/PQ, rapport IQ, matrice, VSR,
 * changement, déviation, CAPA, revue périodique, attestation de formation, dossier et réponse
 * d'inspection, EFVP, registre des incidents, trousse de continuité, rapport de rapprochement.
 * Les avis Loi 25 (CAI, personnes) sont dans `privacy-notices.ts`.
 *
 * Chaque gabarit déclare ses sections, ses champs fusionnés (`m7.<…>`, résolus par M7 au gel de
 * la version) et son plan de signature ; {@link toTiptap} produit le contenu TipTap (même forme
 * que les gabarits de `packages/documents/templates`). Les fichiers JSON de
 * `docs/validation/templates` sont générés depuis ce module (`writeTemplateFiles`).
 *
 * @packageDocumentation
 */
import type { SignatureMeaning } from '@biovigil/contracts';

/** Langue d'un gabarit. */
export type TemplateLang = 'fr' | 'en';

/** Gabarit M7. */
export interface M7TemplateDef {
  code: string;
  title: Record<TemplateLang, string>;
  output: 'docx_pdfa' | 'pdfa' | 'pdfa_csv_json' | 'pdfa_csv' | 'pdfa_encrypted';
  sections: { key: string; title: Record<TemplateLang, string>; fields: string[] }[];
  signatures: SignatureMeaning[];
  /** Mention de la copie conforme pour l'inspecteur (REQ-M7-023). */
  inspectionWatermark?: boolean;
}

const s = (key: string, fr: string, en: string, fields: string[]) => ({
  key,
  title: { fr, en },
  fields,
});

/** Gabarits du §10.1. */
export const M7_TEMPLATES: readonly M7TemplateDef[] = [
  {
    code: 'TPL-M7-VP',
    title: { fr: 'Plan de validation (PV-BIOVIGIL)', en: 'Validation plan (PV-BIOVIGIL)' },
    output: 'docx_pdfa',
    signatures: ['authored', 'reviewed', 'approved'],
    sections: [
      s('scope', 'Version et périmètre', 'Version and scope', [
        'm7.release.version',
        'm7.plan.scope',
      ]),
      s('systems', 'Systèmes', 'Systems', ['m7.systems.list']),
      s('envs', 'Environnements', 'Environments', ['m7.plan.environments']),
      s('roles', 'Rôles et responsabilités', 'Roles and responsibilities', ['m7.plan.roles']),
      s(
        'strategy',
        'Stratégie de test et critères d’acceptation',
        'Test strategy and acceptance criteria',
        ['m7.plan.strategy'],
      ),
    ],
  },
  {
    code: 'TPL-M7-RISK',
    title: { fr: 'Évaluation des risques', en: 'Risk assessment' },
    output: 'docx_pdfa',
    signatures: ['authored', 'approved'],
    sections: [
      s('functions', 'Fonctions et cotes', 'Functions and ratings', ['m7.risks.table']),
      s('controls', 'Contrôles', 'Controls', ['m7.risks.controls']),
    ],
  },
  {
    code: 'TPL-M7-URS',
    title: { fr: 'Exigences utilisateur consolidées', en: 'Consolidated user requirements' },
    output: 'docx_pdfa',
    signatures: ['approved'],
    sections: [s('reqs', 'REQ et URS', 'REQ and URS', ['m7.requirements.table'])],
  },
  {
    code: 'TPL-M7-PROTO',
    title: {
      fr: 'Protocoles IQ/OQ/PQ et scripts manuels',
      en: 'IQ/OQ/PQ protocols and manual scripts',
    },
    output: 'docx_pdfa',
    signatures: ['authored', 'reviewed', 'approved'],
    sections: [
      s('cases', 'Cas, pas et résultats attendus', 'Cases, steps and expected results', [
        'm7.protocol.cases',
      ]),
    ],
  },
  {
    code: 'TPL-M7-IQ',
    title: { fr: 'Rapport IQ automatisé', en: 'Automated IQ report' },
    output: 'pdfa',
    signatures: ['reviewed'],
    sections: [
      s('versions', 'Versions et empreintes', 'Versions and digests', [
        'm7.iq.version',
        'm7.iq.sha256',
      ]),
      s('checks', 'Contrôles', 'Checks', ['m7.iq.checks']),
    ],
  },
  {
    code: 'TPL-M7-MATRIX',
    title: { fr: 'Matrice de traçabilité', en: 'Traceability matrix' },
    output: 'pdfa_csv_json',
    signatures: ['reviewed', 'approved'],
    sections: [
      s('stats', 'Statistiques', 'Statistics', ['m7.matrix.stats', 'm7.matrix.sha256']),
      s(
        'rows',
        'REQ ↔ URS ↔ spec ↔ tests ↔ résultats',
        'REQ ↔ URS ↔ spec ↔ tests ↔ results',
        ['m7.matrix.rows'],
      ),
    ],
  },
  {
    code: 'TPL-M7-VSR',
    title: { fr: 'Rapport de validation (VSR)', en: 'Validation summary report (VSR)' },
    output: 'docx_pdfa',
    signatures: ['reviewed', 'approved'],
    sections: [
      s('results', 'Résultats', 'Results', ['m7.vsr.results']),
      s('gaps', 'Écarts et déviations de validation', 'Gaps and validation deviations', [
        'm7.vsr.deviations',
      ]),
      s('risks', 'Risques résiduels', 'Residual risks', ['m7.vsr.residualRisks']),
      s('atr', 'Fréquence de revue de la piste d’audit', 'Audit trail review frequency', [
        'm7.vsr.auditTrailReviewFrequency',
      ]),
      s('decision', 'Décision de mise en production', 'Release decision', ['m7.vsr.decision']),
    ],
  },
  {
    code: 'TPL-M7-CR',
    title: { fr: 'Demande de changement', en: 'Change request' },
    output: 'pdfa',
    signatures: ['approved'],
    sections: [
      s('cr', 'Demande', 'Request', ['m7.change.number', 'm7.change.title', 'm7.change.reason']),
      s('impact', 'Analyse d’impact', 'Impact assessment', [
        'm7.change.impactedReqCodes',
        'm7.change.revalidationScope',
      ]),
    ],
  },
  {
    code: 'TPL-M7-DEV',
    title: { fr: 'Fiche de déviation', en: 'Deviation record' },
    output: 'pdfa',
    signatures: ['approved'],
    sections: [
      s('dev', 'Déviation', 'Deviation', ['m7.deviation.number', 'm7.deviation.description']),
      s('rca', 'Cause fondamentale', 'Root cause', [
        'm7.deviation.rootCause',
        'm7.deviation.systemic',
      ]),
    ],
  },
  {
    code: 'TPL-M7-CAPA',
    title: { fr: 'Fiche CAPA', en: 'CAPA record' },
    output: 'pdfa',
    signatures: ['approved'],
    sections: [
      s('capa', 'Action', 'Action', ['m7.capa.number', 'm7.capa.description', 'm7.capa.dueAt']),
      s('eff', 'Vérification de l’efficacité', 'Effectiveness check', [
        'm7.capa.effectivenessCriteria',
        'm7.capa.effective',
      ]),
    ],
  },
  {
    code: 'TPL-M7-PR',
    title: { fr: 'Rapport de revue périodique', en: 'Periodic review report' },
    output: 'pdfa',
    signatures: ['reviewed', 'approved'],
    sections: [
      s('inputs', 'Intrants agrégés', 'Aggregated inputs', ['m7.periodicReview.inputs']),
      s('conclusion', 'Conclusion', 'Conclusion', ['m7.periodicReview.conclusion']),
    ],
  },
  {
    code: 'TPL-M7-TRAIN',
    title: { fr: 'Attestation et relevé de formation', en: 'Training attestation and record' },
    output: 'pdfa',
    signatures: ['acknowledged'],
    sections: [s('assignments', 'Attributions', 'Assignments', ['m7.training.assignments'])],
  },
  {
    code: 'TPL-M7-INSP-IDX',
    title: {
      fr: 'Dossier d’inspection (index de la salle documentaire)',
      en: 'Inspection file (document room index)',
    },
    output: 'pdfa',
    signatures: [],
    inspectionWatermark: true,
    sections: [s('docs', 'Documents remis', 'Documents provided', ['m7.inspection.documents'])],
  },
  {
    code: 'TPL-M7-INSP-RESP',
    title: { fr: 'Réponse aux observations', en: 'Response to observations' },
    output: 'docx_pdfa',
    signatures: ['approved'],
    sections: [
      s('obs', 'Observations et CAPA', 'Observations and CAPA', ['m7.inspection.observations']),
    ],
  },
  {
    code: 'TPL-M7-EFVP',
    title: {
      fr: 'Évaluation des facteurs relatifs à la vie privée (EFVP)',
      en: 'Privacy impact assessment (PIA)',
    },
    output: 'docx_pdfa',
    signatures: ['approved'],
    sections: [
      s('subject', 'Projet et renseignements', 'Project and information', [
        'm7.efvp.subjectRef',
        'm7.efvp.dataCategories',
      ]),
      s('dest', 'Destinations et régime juridique', 'Destinations and legal regime', [
        'm7.efvp.destinations',
        'm7.efvp.legalRegimeAssessment',
      ]),
      s(
        'concl',
        'Conclusion et avis du responsable',
        'Conclusion and opinion of the person in charge',
        ['m7.efvp.conclusion'],
      ),
    ],
  },
  {
    code: 'TPL-M7-INC-REG',
    title: {
      fr: 'Registre des incidents de confidentialité',
      en: 'Confidentiality incident register',
    },
    output: 'pdfa_csv',
    signatures: [],
    sections: [
      s('reg', 'Registre (8 éléments, art. 7)', 'Register (8 elements, s. 7)', [
        'm7.incidents.register',
      ]),
    ],
  },
  {
    code: 'TPL-M7-KIT',
    title: { fr: 'Trousse de continuité', en: 'Business continuity kit' },
    output: 'pdfa_encrypted',
    signatures: ['approved'],
    sections: [
      s('forms', 'Formulaires', 'Forms', ['m7.kit.forms']),
      s('channels', 'Contacts et canaux de repli', 'Contacts and fallback channels', [
        'm7.kit.channels',
      ]),
      s('worklist', 'Liste de travail', 'Worklist', ['m7.kit.worklist']),
    ],
  },
  {
    code: 'TPL-M7-RECON',
    title: { fr: 'Rapport de rapprochement après panne', en: 'Post-outage reconciliation report' },
    output: 'pdfa',
    signatures: ['reviewed', 'approved'],
    sections: [
      s('retro', 'Saisies rétrospectives', 'Retrospective entries', ['m7.continuity.retroEntries']),
      s('gaps', 'Écarts', 'Discrepancies', ['m7.continuity.discrepancies']),
    ],
  },
];

const text = (t: string, marks?: { type: string }[]) => ({
  type: 'text',
  text: t,
  ...(marks ? { marks } : {}),
});

/** Contenu TipTap d'un gabarit dans une langue (mêmes nœuds que les gabarits de M0). */
export function toTiptap(t: M7TemplateDef, lang: TemplateLang) {
  const content: unknown[] = [
    { type: 'heading', attrs: { level: 1 }, content: [text(t.title[lang])] },
  ];
  if (t.inspectionWatermark) {
    content.push({
      type: 'paragraph',
      content: [
        text(lang === 'fr' ? 'Copie pour inspection — ' : 'Copy for inspection — ', [
          { type: 'italic' },
        ]),
        { type: 'mergeField', attrs: { key: 'm7.inspection.watermark' } },
      ],
    });
  }
  for (const sec of t.sections) {
    content.push({ type: 'heading', attrs: { level: 2 }, content: [text(sec.title[lang])] });
    for (const f of sec.fields)
      content.push({ type: 'paragraph', content: [{ type: 'mergeField', attrs: { key: f } }] });
  }
  return {
    code: t.code,
    version: '1.0',
    language: lang,
    signatures: [...t.signatures],
    output: t.output,
    content: { type: 'doc', content },
  };
}

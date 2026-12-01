/**
 * Profil régional Santé Canada : minimisation (Loi 25), règles propres à Biomed/HC et
 * génération du message dans le format configuré (`hc-cv-r2` ou `hc-cv-r3`).
 * Aucune spécification régionale canadienne n'est connue (§10.1 : « à confirmer auprès du
 * BGRPC ») : le profil n'ajoute aucun élément régional.
 */
import {
  BatchSchema,
  IcsrSchema,
  type BatchInput,
  type Icsr,
  type IcsrInput,
  type NullFlavored,
} from '../../model/index.js';
import { serializeR2 } from '../../r2/serializer/index.js';
import { serializeR3 } from '../../r3/serializer/index.js';
import { checkBatch, zodIssues, type RuleOptions } from '../../validation/ich-rules/rules.js';
import {
  report,
  mergeReports,
  type ValidationIssue,
  type ValidationReport,
} from '../../validation/report.js';
import type { XsdProvider } from '../../validation/xsd/provider.js';
import { validateXsd } from '../../validation/xsd/validate.js';
import { DEFAULT_HC_PROFILE, type HcProfileConfig } from './config.js';

const MSK: NullFlavored = { nullFlavor: 'MSK' };

/** C.1.1 de Biomed : `<pays>-BIOMED-AAAANNNNNN` (§10.1). */
export const BIOMED_SAFETY_REPORT_ID = /^[A-Z]{2}-BIOMED-[0-9]{10}$/;

export const HC_RULES = [
  {
    id: 'HC-001',
    element: 'C.1.1',
    basis: '§10.1',
    description: 'format CA-BIOMED-AAAANNNNNN (pays de la source primaire)',
  },
  {
    id: 'HC-002',
    element: 'N.1.3/N.1.4',
    basis: 'QO-01',
    description: 'identifiants BGRPC configurés',
  },
  {
    id: 'HC-003',
    element: '*',
    basis: 'QO-01 / REQ-M1-019',
    description: 'profil régional provisoire',
  },
  { id: 'HC-004', element: 'H.5.r', basis: 'QO-08', description: 'résumé en français attendu' },
  {
    id: 'HC-005',
    element: 'G.k.4.r.9/10',
    basis: 'QO-10 / Q-12',
    description: 'termes EDQM retirés (texte libre)',
  },
] as const;

/**
 * Minimisation avant transmission à Santé Canada (Loi 25, QO-07) :
 * - identité et coordonnées du déclarant (C.2.r.1.x, C.2.r.2.x) → MSK, sauf indicateur ;
 * - date de naissance du patient et du parent → MSK (l'âge reste transmis), sauf indicateur ;
 * - D.1 absent → MSK (§10.1) ;
 * - pièces jointes et articles retirés sauf indicateurs (QO-02) ;
 * - termes EDQM retirés sauf indicateur (QO-10).
 */
export function applyHcProfile(input: IcsrInput | Icsr, cfg: HcProfileConfig = DEFAULT_HC_PROFILE) {
  const icsr = structuredClone(IcsrSchema.parse(input));
  const issues: ValidationIssue[] = [];
  if (!cfg.TRANSMIT_REPORTER_IDENTITY_TO_HC) {
    icsr.c.primarySources = icsr.c.primarySources.map((p) => {
      const masked = { ...p };
      for (const k of [
        'title',
        'givenName',
        'middleName',
        'familyName',
        'organisation',
        'department',
        'street',
        'city',
        'state',
        'postcode',
        'telephone',
      ] as const) {
        if (masked[k] !== undefined) masked[k] = MSK;
      }
      return masked;
    });
  }
  if (!cfg.TRANSMIT_PATIENT_DOB_TO_HC) {
    if (icsr.d.birthDate !== undefined) icsr.d.birthDate = MSK;
    if (icsr.d.parent?.birthDate !== undefined) icsr.d.parent.birthDate = MSK;
  }
  if (icsr.d.name === undefined) icsr.d.name = MSK;
  if (!cfg.HC_CV_ATTACHMENTS_ALLOWED) {
    icsr.c.documents = icsr.c.documents.map((d) => ({ description: d.description }));
  }
  if (!cfg.FLAG_LIT_ATTACH)
    icsr.c.literature = icsr.c.literature.map((l) => ({ reference: l.reference }));
  if (!cfg.HC_EDQM_TERMS_ENABLED) {
    icsr.g.forEach((g, k) =>
      g.dosages.forEach((d, r) => {
        if (d.doseFormTermId !== undefined || d.routeTermId !== undefined) {
          issues.push({
            ruleId: 'HC-005',
            path: `G.k[${k}].4.r[${r}]`,
            severity: 'info',
            message: 'termes EDQM retirés (texte libre)',
          });
          delete d.doseFormTermId;
          delete d.routeTermId;
        }
      }),
    );
  }
  return { icsr, issues };
}

export function checkHcRules(icsr: Icsr, cfg: HcProfileConfig): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  if (!BIOMED_SAFETY_REPORT_ID.test(icsr.c.safetyReportId)) {
    out.push({
      ruleId: 'HC-001',
      path: 'C.1.1',
      severity: 'error',
      message: 'C.1.1 ne suit pas le format CA-BIOMED-AAAANNNNNN',
    });
  }
  if (!cfg.HC_CV_SENDER_ID || !cfg.HC_CV_RECEIVER_ID) {
    out.push({
      ruleId: 'HC-002',
      path: 'N.1.3/N.1.4',
      severity: 'error',
      message: 'identifiants BGRPC non configurés (QO-01)',
    });
  }
  if (cfg.HC_REGIONAL_PROFILE.endsWith('@draft')) {
    out.push({
      ruleId: 'HC-003',
      path: '*',
      severity: 'warning',
      message: 'profil régional provisoire : spécifications du BGRPC à obtenir',
    });
  }
  if (cfg.HC_REQUIRE_FR_SUMMARY && !icsr.h.summaries.some((s) => s.language === 'fre')) {
    out.push({
      ruleId: 'HC-004',
      path: 'H.5.r',
      severity: 'warning',
      message: 'résumé en français (H.5.r) absent',
    });
  }
  return out;
}

export interface HcMessageRequest {
  icsr: IcsrInput;
  batchNumber: string;
  messageNumber: string;
  /** Horodatage HL7 TS de génération (N.1.5, N.2.r.4, C.1.2). */
  generatedAt: string;
}

export interface HcMessageResult {
  format: 'R2' | 'R3';
  profile: string;
  /** Absent si une erreur bloque la génération (statut `validation_failed`). */
  xml?: string;
  report: ValidationReport;
}

/**
 * Génère le message destiné à `HC_CV` dans le format `HC_CV_FORMAT` (R2 par défaut).
 * R3 : validé par la XSD fournie ; R2 : la validation DTD 2.1 reste à brancher (DTD non
 * disponible), un avertissement `R2-DTD-NOT-VALIDATED` est alors ajouté.
 */
export async function buildHcMessage(
  req: HcMessageRequest,
  cfg: HcProfileConfig = DEFAULT_HC_PROFILE,
  opts: RuleOptions & {
    xsd?: XsdProvider;
    r2Validator?: (xml: string) => Promise<ValidationReport>;
  } = {},
): Promise<HcMessageResult> {
  const profile = cfg.HC_REGIONAL_PROFILE;
  const parsed = IcsrSchema.safeParse(req.icsr);
  if (!parsed.success)
    return { format: cfg.HC_CV_FORMAT, profile, report: report(zodIssues(parsed.error)) };
  const { icsr, issues: profileIssues } = applyHcProfile(
    { ...parsed.data, c: { ...parsed.data.c, transmissionDate: req.generatedAt } },
    cfg,
  );
  const batch: BatchInput = {
    batchNumber: req.batchNumber,
    senderId: cfg.HC_CV_SENDER_ID ?? 'UNCONFIGURED',
    receiverId: cfg.HC_CV_RECEIVER_ID ?? 'UNCONFIGURED',
    transmissionTime: req.generatedAt,
    messages: [
      {
        messageNumber: req.messageNumber,
        senderId: cfg.HC_CV_SENDER_ID ?? 'UNCONFIGURED',
        receiverId: cfg.HC_CV_RECEIVER_ID ?? 'UNCONFIGURED',
        creationTime: req.generatedAt,
        icsr,
      },
    ],
  };
  const parsedBatch = BatchSchema.safeParse(batch);
  if (!parsedBatch.success)
    return { format: cfg.HC_CV_FORMAT, profile, report: report(zodIssues(parsedBatch.error)) };
  const rules = report([
    ...profileIssues,
    ...checkHcRules(icsr, cfg),
    ...checkBatch(parsedBatch.data, opts),
  ]);
  if (!rules.valid) return { format: cfg.HC_CV_FORMAT, profile, report: rules };

  if (cfg.HC_CV_FORMAT === 'R3') {
    const xml = serializeR3(batch);
    const xsdReport = opts.xsd
      ? await validateXsd(xml, opts.xsd)
      : report([
          {
            ruleId: 'XSD-MISSING',
            path: '/',
            severity: 'error',
            message: 'aucun schéma XSD fourni',
          },
        ]);
    const r = mergeReports(rules, xsdReport);
    return { format: 'R3', profile, xml: r.valid ? xml : undefined, report: r };
  }
  const { xml, warnings } = serializeR2(batch);
  const dtd = opts.r2Validator
    ? await opts.r2Validator(xml)
    : report([
        {
          ruleId: 'R2-DTD-NOT-VALIDATED',
          path: '/',
          severity: 'warning',
          message: 'DTD ICH ICSR 2.1 non disponible : validation DTD non effectuée',
        },
      ]);
  const r = mergeReports(rules, report(warnings), dtd);
  return { format: 'R2', profile, xml: r.valid ? xml : undefined, report: r };
}

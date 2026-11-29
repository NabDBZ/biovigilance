/**
 * Récit du cas (lot M1-24 ; section H, QO-08) :
 * - **brouillon** généré depuis les champs structurés d'une version, H.1 en anglais et H.5.r en
 *   français, selon le gabarit versionné {@link NARRATIVE_TEMPLATE_VERSION} (assistance à relire) ;
 * - **enregistrement** dans la version brouillon (copie à l'écriture du service des cas : audit
 *   `update` et `icsr.case.updated`), après le **détecteur de PII** : H.1 et H.5.r ne contiennent
 *   ni nom ni coordonnées (motifs génériques et valeurs PII connues du cas, déchiffrées pour la
 *   seule comparaison) ; un récit avec PII est refusé sans écho de la valeur ;
 * - **historique** par version (empreintes SHA-256 des textes ; les versions verrouillées sont
 *   immuables).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { meddraCodedTermSchema } from '@biovigil/contracts/m1';
import { z } from 'zod';
import type { CaseService, CaseVersionState } from '../cases/case.service.js';
import { SERIOUSNESS_FIELDS } from '../cases/sections.js';
import { fail, parseInput, type M1Platform } from '../common/platform.js';
import { torontoIsoDate } from '../common/time.js';
import { caseScope } from '../crypto/pii-fields.js';
import type { IcsrPiiCodec } from '../crypto/pii-codec.js';
import type { CodedTerm, VersionSections } from '../store/model.js';
import { BRAND_UNIDENTIFIED_NOTE } from '../triage/triage.service.js';
import { detectNarrativePii, findingRef } from './pii-detector.js';
import {
  NARRATIVE_TEMPLATE_VERSION,
  fill,
  narrativeTemplate,
  type NarrativeLanguage,
} from './template.js';

/** Libellé d'un terme MedDRA codé dans une langue (MedDRA de M1 ; repli : code du LLT). */
export interface MeddraTermNamer {
  lltName(term: CodedTerm, lang: NarrativeLanguage): Promise<string | undefined>;
}

/** Brouillon de récit. */
export interface NarrativeDraft {
  narrativeEn: string;
  narrativeFr: string;
  templateVersion: string;
  /** Constats du détecteur (sans valeurs) : le brouillon est à corriger s'il n'est pas vide. */
  piiFindings: { en: string[]; fr: string[] };
}

/** Corps d'enregistrement du récit (section H). */
export const narrativeSaveSchema = z
  .object({
    narrativeEn: z.string().trim().min(1).max(100000),
    narrativeFr: z.string().trim().min(1).max(100000).optional(),
    reporterComments: z.string().max(20000).optional(),
    senderComments: z.string().max(20000).optional(),
    senderDiagnosis: z.array(meddraCodedTermSchema).max(50).optional(),
    /** Version de document TipTap (M0 documents) qui porte la mise en forme. */
    documentVersionId: z.string().uuid().optional(),
    /** Origine : brouillon du gabarit relu ou saisie libre. */
    source: z.enum(['template_draft', 'manual']).default('manual'),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();
/** Entrée d'enregistrement du récit. */
export type NarrativeSaveInput = z.input<typeof narrativeSaveSchema>;

/** Historique du récit d'un cas (sans texte : empreintes). */
export interface NarrativeHistoryEntry {
  versionNo: number;
  kind: string;
  locked: boolean;
  narrativeEnSha256?: string;
  narrativeFrSha256?: string;
}

const sha = (s: string | undefined) =>
  s === undefined ? undefined : createHash('sha256').update(s, 'utf8').digest('hex');

/** Service du récit. */
export class NarrativeService {
  constructor(
    private readonly p: M1Platform,
    private readonly cases: CaseService,
    private readonly codec: IcsrPiiCodec,
    private readonly namer?: MeddraTermNamer,
  ) {}

  /** `POST /cases/{id}/versions/{v}/narrative/draft` : brouillon EN/FR (rien n'est écrit). */
  async draft(ctx: RequestContext, caseId: UUID, versionNo: number): Promise<NarrativeDraft> {
    await this.p.authz.assert(ctx, 'm1.case.edit', { entity: caseScope(caseId) });
    const st = await this.cases.state(caseId, versionNo);
    const narrativeEn = await this.render(st, 'en');
    const narrativeFr = await this.render(st, 'fr');
    const known = await this.knownIdentifiers(ctx, caseId, st.sections);
    return {
      narrativeEn,
      narrativeFr,
      templateVersion: NARRATIVE_TEMPLATE_VERSION,
      piiFindings: {
        en: detectNarrativePii(narrativeEn, known).map(findingRef),
        fr: detectNarrativePii(narrativeFr, known).map(findingRef),
      },
    };
  }

  /** Enregistre H.1 / H.5.r (et H.2, H.3.r, H.4) dans la version brouillon, après contrôle PII. */
  async save(
    ctx: RequestContext,
    caseId: UUID,
    versionNo: number,
    raw: NarrativeSaveInput,
  ): Promise<{ caseId: UUID; versionNo: number; narrativeEnSha256: string }> {
    await this.p.authz.assert(ctx, 'm1.case.edit', { entity: caseScope(caseId) });
    const input = parseInput(narrativeSaveSchema, raw);
    const st = await this.cases.state(caseId, versionNo);
    const known = await this.knownIdentifiers(ctx, caseId, st.sections);
    const findings: string[] = [];
    const check = (field: string, text: string | undefined) => {
      if (text) {
        for (const f of detectNarrativePii(text, known)) findings.push(`${field}:${findingRef(f)}`);
      }
    };
    check('H.1', input.narrativeEn);
    check('H.5.r', input.narrativeFr);
    check('H.2', input.reporterComments);
    check('H.4', input.senderComments);
    if (findings.length) fail('VALIDATION', 'narrative_pii_detected', { findings });
    const prev = st.sections.narrative;
    const narrative = {
      narrativeEn: input.narrativeEn,
      ...(input.narrativeFr !== undefined
        ? { narrativeFr: input.narrativeFr }
        : prev?.narrativeFr
          ? { narrativeFr: prev.narrativeFr }
          : {}),
      ...pick('reporterComments', input.reporterComments ?? prev?.reporterComments),
      ...pick('senderComments', input.senderComments ?? prev?.senderComments),
      ...pick('documentVersionId', input.documentVersionId ?? prev?.documentVersionId),
      senderDiagnosis: input.senderDiagnosis ?? prev?.senderDiagnosis ?? [],
    };
    await this.cases.patchVersion(
      ctx,
      caseId,
      versionNo,
      { narrative },
      input.reason ??
        `narrative:${input.source}${input.source === 'template_draft' ? `:${NARRATIVE_TEMPLATE_VERSION}` : ''}`,
    );
    return { caseId, versionNo, narrativeEnSha256: sha(input.narrativeEn) as string };
  }

  /** Historique du récit par version (empreintes ; lecture `m1.case.read`). */
  async history(ctx: RequestContext, caseId: UUID): Promise<NarrativeHistoryEntry[]> {
    await this.p.authz.assert(ctx, 'm1.case.read', { entity: caseScope(caseId) });
    const c = await this.cases.requireCase(caseId);
    const out: NarrativeHistoryEntry[] = [];
    for (let n = 1; ; n++) {
      const st = await this.cases.state(c.id, n).catch(() => undefined);
      if (!st) break;
      const h = st.sections.narrative;
      out.push({
        versionNo: n,
        kind: st.version.kind,
        locked: Boolean(st.version.lockedAt),
        ...pick('narrativeEnSha256', sha(h?.narrativeEn)),
        ...pick('narrativeFrSha256', sha(h?.narrativeFr)),
      });
    }
    return out;
  }

  /** Valeurs PII connues du cas (déclarants) : comparaison seulement, jamais renvoyées. */
  private async knownIdentifiers(
    ctx: RequestContext,
    caseId: UUID,
    s: VersionSections,
  ): Promise<string[]> {
    const out: string[] = [];
    for (const r of s.reporters) {
      for (const v of [r.givenName, r.familyName, r.email, r.phone, r.street, r.postcode]) {
        const plain = await this.codec.decrypt(ctx, caseScope(caseId), v, 'e2b_generation');
        if (plain) out.push(plain);
      }
    }
    return out;
  }

  /** Rend le gabarit d'une langue depuis une version (aucune PII lue). */
  async render(st: CaseVersionState, lang: NarrativeLanguage): Promise<string> {
    const tpl = narrativeTemplate(lang);
    const L = tpl.labels;
    const s = st.sections;
    const primary = s.reporters.find((r) => r.isPrimaryForRegulatory) ?? s.reporters[0];
    const lines: string[] = [];
    lines.push(
      fill(tpl.intro, {
        source: L.source[st.case.sourceNature],
        qualification: L.qualification[primary?.qualification ?? 'unknown'],
        country: primary?.country ?? st.case.primarySourceCountry ?? L.unknownCountry,
        receiptDate: torontoIsoDate(st.case.initialReceiptAt),
      }),
    );
    const age = s.patient?.ageAtOnset;
    lines.push(
      fill(tpl.patient, {
        sex: L.sex[s.patient?.sex ?? 'unknown'],
        age: age ? `${age.value} ${L.ageUnit[age.unit]}` : L.patientUnknownAge,
      }),
    );
    for (const p of s.products.filter((x) => x.role === 'suspect' || x.role === 'interacting')) {
      const d = p.dosages[0];
      const dose =
        d?.doseValue !== undefined ? `${d.doseValue}${d.doseUnit ? ` ${d.doseUnit}` : ''}` : '';
      const ind = p.indications[0]?.term;
      lines.push(
        fill(tpl.product, {
          seq: p.seq,
          product: p.nameAsReported,
          dose: dose ? fill(L.dose, { dose }) : '',
          route: d?.routeText ? fill(L.route, { route: d.routeText }) : '',
          indication: ind ? fill(L.indication, { indication: await this.termName(ind, lang) }) : '',
        }),
      );
    }
    for (const r of s.reactions) {
      const criteria = SERIOUSNESS_FIELDS.filter((f) => r[f]).map((f) => L.seriousness[f]);
      lines.push(
        fill(tpl.reaction, {
          seq: r.seq,
          term: await this.termName(r, lang),
          version: r.meddraVersion,
          llt: r.lltCode,
          start: r.startDate ?? L.unknown,
          seriousness: criteria.length ? criteria.join(', ') : L.nonSerious,
          outcome: L.outcome[r.outcome],
        }),
      );
    }
    for (const c of s.causalities) {
      lines.push(
        fill(tpl.causality, {
          method: c.method,
          assessor: c.source,
          product: c.productSeq,
          event: c.reactionSeq,
          result: c.result,
        }),
      );
    }
    if (lang === 'en' && s.narrative?.narrativeEn.includes(BRAND_UNIDENTIFIED_NOTE)) {
      lines.push(BRAND_UNIDENTIFIED_NOTE);
    }
    lines.push(fill(tpl.closing, { templateVersion: NARRATIVE_TEMPLATE_VERSION }));
    return lines.join('\n');
  }

  private async termName(t: CodedTerm, lang: NarrativeLanguage): Promise<string> {
    const name = await this.namer?.lltName(t, lang).catch(() => undefined);
    return name ?? `LLT ${t.lltCode}`;
  }
}

function pick<K extends string, V>(k: K, v: V | undefined): Partial<Record<K, V>> {
  return v === undefined ? {} : ({ [k]: v } as Record<K, V>);
}

/** Libellés MedDRA depuis le dépôt MedDRA de M1 (lot M1-13). */
export function meddraNamer(store: {
  getLlts(
    version: string,
    codes: readonly number[],
  ): Promise<{ nameEn: string; nameFr?: string }[]>;
}): MeddraTermNamer {
  return {
    async lltName(term, lang) {
      const [l] = await store.getLlts(term.meddraVersion, [term.lltCode]);
      return l ? (lang === 'fr' ? (l.nameFr ?? l.nameEn) : l.nameEn) : undefined;
    },
  };
}

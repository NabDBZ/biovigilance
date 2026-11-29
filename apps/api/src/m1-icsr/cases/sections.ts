/**
 * Correctif des sections d'une version (lot M1-19) : traduit l'entrée de l'API
 * (`caseVersionSectionsInputSchema`) en enregistrements, chiffre les PII (portée : le cas), calcule
 * les index aveugles, et refuse de déclasser la gravité indiquée par le déclarant (REQ-M1-007).
 * Une section fournie remplace entièrement la section existante (copie à l'écriture : la version
 * précédente reste intacte).
 *
 * @packageDocumentation
 */
import type { UUID } from '@biovigil/contracts';
import { caseVersionSectionsInputSchema, type CaseSection } from '@biovigil/contracts/m1';
import type { z } from 'zod';
import { fail, parseInput } from '../common/platform.js';
import type { IcsrPiiCodec } from '../crypto/pii-codec.js';
import type {
  CaseRecord,
  CodedTerm,
  PatientRecord,
  ProductRecord,
  ReactionRecord,
  ReporterRecord,
  VersionSections,
} from '../store/model.js';

/** Entrée d'un correctif de sections (après validation Zod). */
export type CaseSectionsInput = z.infer<typeof caseVersionSectionsInputSchema>;

/** Critères de gravité E.i.3.2. */
export const SERIOUSNESS_FIELDS = [
  'seriousDeath',
  'seriousLifeThreat',
  'seriousHospital',
  'seriousDisability',
  'seriousCongenital',
  'seriousOtherMedical',
] as const;
/** Critère de gravité. */
export type SeriousnessField = (typeof SERIOUSNESS_FIELDS)[number];

/**
 * REQ-M1-007 : Biomed ne peut pas déclasser la gravité indiquée par le déclarant. Lève
 * `VALIDATION reporter_seriousness_downgrade` (l'opinion de Biomed se documente dans H.4).
 */
export function assertNoReporterDowngrade(
  before: readonly ReactionRecord[],
  after: readonly Pick<ReactionRecord, 'seq' | SeriousnessField | 'seriousnessSource'>[],
): void {
  for (const old of before) {
    if (old.seriousnessSource === 'company') continue;
    const next = after.find((r) => r.seq === old.seq);
    for (const f of SERIOUSNESS_FIELDS) {
      if (old[f] && (!next || !next[f])) {
        fail('VALIDATION', 'reporter_seriousness_downgrade', {
          reactionSeq: old.seq,
          criterion: f,
          hint: 'H.4',
        });
      }
    }
  }
}

const term = (t: {
  meddraVersion: string;
  lltCode: number;
  ptCode?: number;
  primarySocCode?: number;
}): CodedTerm => ({
  meddraVersion: t.meddraVersion,
  lltCode: t.lltCode,
  ...(t.ptCode !== undefined ? { ptCode: t.ptCode } : {}),
  ...(t.primarySocCode !== undefined ? { primarySocCode: t.primarySocCode } : {}),
});

/** Résultat d'un correctif. */
export interface SectionsPatchResult {
  sections: VersionSections;
  changedSections: CaseSection[];
  /** Champs du cas modifiés (C.1.3, nature, pays). */
  caseFields: Partial<
    Pick<CaseRecord, 'reportType' | 'sourceNature' | 'occurrenceCountry' | 'primarySourceCountry'>
  >;
}

/** Applique un correctif aux sections d'une version brouillon. */
export async function applySectionsPatch(
  codec: IcsrPiiCodec,
  caseId: UUID,
  current: VersionSections,
  rawInput: unknown,
  newId: () => UUID,
): Promise<SectionsPatchResult> {
  const input = parseInput<CaseSectionsInput>(caseVersionSectionsInputSchema, rawInput);
  if (input.otherIdentifiers || input.linkedReports) {
    // C.1.9.1.r et C.1.10.r sont portés par le cas : lots M1-18 (doublons) et M1-25 (suivis).
    fail('VALIDATION', 'section_not_available', { section: 'C.1.9/C.1.10' });
  }
  const s: VersionSections = structuredClone(current);
  const changed = new Set<CaseSection>();
  const caseFields: SectionsPatchResult['caseFields'] = {};

  for (const k of [
    'reportType',
    'sourceNature',
    'occurrenceCountry',
    'primarySourceCountry',
  ] as const) {
    if (input[k] !== undefined) {
      (caseFields as Record<string, unknown>)[k] = input[k];
      changed.add('C');
    }
  }

  if (input.reporters) {
    if (input.reporters.filter((r) => r.isPrimaryForRegulatory).length > 1) {
      fail('VALIDATION', 'primary_reporter_unique');
    }
    const out: ReporterRecord[] = [];
    for (const r of input.reporters) {
      const enc = await codec.encryptReporter(caseId, r);
      const prev = current.reporters.find((x) => x.seq === r.seq);
      out.push(
        strip({
          id: prev?.id ?? newId(),
          seq: r.seq,
          title: enc.title ?? undefined,
          givenName: enc.givenName ?? undefined,
          familyName: enc.familyName ?? undefined,
          nameHmac: enc.nameHmac ?? undefined,
          organisation: r.organisation,
          department: r.department,
          street: enc.street ?? undefined,
          city: r.city,
          province: r.province,
          postcode: enc.postcode ?? undefined,
          phone: enc.phone ?? undefined,
          email: enc.email ?? undefined,
          country: r.country,
          qualification: r.qualification,
          isPrimaryForRegulatory: r.isPrimaryForRegulatory,
          consentToContact: r.consentToContact,
          preferredLanguage: r.preferredLanguage,
        }),
      );
    }
    s.reporters = out;
    changed.add('C');
  }

  if (input.patient) {
    const p = input.patient;
    const enc = await codec.encryptPatient(caseId, p);
    const rec: PatientRecord = strip({
      id: current.patient?.id ?? newId(),
      initials: enc.initials ?? undefined,
      initialsHmac: enc.initialsHmac ?? undefined,
      recordNumbers: enc.recordNumbers ?? undefined,
      hasRecordNumber: enc.hasRecordNumber,
      birthDate: enc.birthDate ?? undefined,
      birthDateHmac: enc.birthDateHmac ?? undefined,
      ageAtOnset: p.ageAtOnset,
      gestationAtOnset: p.gestationAtOnset,
      ageGroup: p.ageGroup,
      weightKg: p.weightKg,
      heightCm: p.heightCm,
      sex: p.sex,
      lastMenstrualDate: enc.lastMenstrualDate ?? undefined,
      medicalHistoryText: p.medicalHistoryText,
      concomitantTherapies: p.concomitantTherapies,
      deathDate: enc.deathDate ?? undefined,
      autopsyDone: p.autopsyDone,
      parent: enc.parent ?? undefined,
      medicalHistory: p.medicalHistory.map((m) => strip({ ...m, term: term(m.term) })),
      pastDrugs: p.pastDrugs.map((d) =>
        strip({
          ...d,
          indication: d.indication ? term(d.indication) : undefined,
          reaction: d.reaction ? term(d.reaction) : undefined,
        }),
      ),
      deathCauses: p.deathCauses.map((d) => strip({ ...d, term: term(d.term) })),
    });
    s.patient = rec;
    changed.add('D');
  }

  if (input.products) {
    s.products = input.products.map(
      (p): ProductRecord =>
        strip({
          ...p,
          id: current.products.find((x) => x.seq === p.seq)?.id ?? newId(),
          indications: p.indications.map((i) =>
            strip({ ...i, term: i.term ? term(i.term) : undefined }),
          ),
        }) as ProductRecord,
    );
    changed.add('G');
  }

  if (input.reactions) {
    const next = input.reactions.map((r): ReactionRecord => {
      if (r.term.ptCode === undefined || r.term.primarySocCode === undefined) {
        fail('VALIDATION', 'meddra_pt_required', { reactionSeq: r.seq });
      }
      const { term: t0, ...rest } = r;
      return strip({
        ...rest,
        id: current.reactions.find((x) => x.seq === r.seq)?.id ?? newId(),
        meddraVersion: t0.meddraVersion,
        lltCode: t0.lltCode,
        ptCode: t0.ptCode,
        primarySocCode: t0.primarySocCode,
      }) as ReactionRecord;
    });
    assertNoReporterDowngrade(current.reactions, next);
    s.reactions = next;
    changed.add('E');
  }

  if (input.tests) {
    s.tests = input.tests.map((x) => strip({ ...x }) as Record<string, unknown>);
    changed.add('F');
  }
  if (input.narrative) {
    s.narrative = strip({
      ...input.narrative,
      senderDiagnosis: input.narrative.senderDiagnosis.map(term),
    });
    changed.add('H');
  }
  if (input.literatureRefs) {
    s.literatureRefs = input.literatureRefs.map((x) => strip({ ...x }));
    changed.add('C');
  }
  if (input.study) {
    s.study = strip({ ...input.study });
    changed.add('C');
  }
  if (input.attachments) {
    s.attachments = input.attachments.map((x) => ({ ...x }));
    changed.add('C');
  }

  // Une causalité ou un caractère prévu ne peut viser qu'un couple existant.
  s.causalities = s.causalities.filter((c) => hasPair(s, c.productSeq, c.reactionSeq));
  s.expectedness = s.expectedness.filter((e) => hasPair(s, e.productSeq, e.reactionSeq));
  return { sections: s, changedSections: [...changed].sort(), caseFields };
}

/** Vrai si le produit et la réaction existent dans la version. */
export function hasPair(s: VersionSections, productSeq: number, reactionSeq: number): boolean {
  return (
    s.products.some((p) => p.seq === productSeq) && s.reactions.some((r) => r.seq === reactionSeq)
  );
}

/** Retire les propriétés `undefined` (forme stockée). */
export function strip<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

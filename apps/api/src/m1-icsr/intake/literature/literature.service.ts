/**
 * Création d'un cas depuis la littérature (lot M1-38, DC-M3-01, REQ-M1-010) : `POST
 * /cases/from-literature`, compte de service de M3. Idempotent sur `m3OutcomeId` (référence
 * externe de l'intake). Le jour 0 est imposé par M3 (00:00 HE de `day0`). Sans descripteurs
 * structurés des 4 critères (décision 2026-11-29b « AM »), l'intake reste en revue de validité
 * (`incomplete`, tâche de revue) et le résultat est `validity_pending` : aucune validité n'est
 * présumée. Un candidat doublon suspend la création du cas (`duplicate_review`).
 *
 * @packageDocumentation
 */
import type { RequestContext, TxRequestContext, UUID } from '@biovigil/contracts';
import {
  literatureCaseCreateBodySchema,
  literatureCaseCreateResultSchema,
  type LiteratureCaseCreateBody,
} from '@biovigil/contracts/m1';
import type { z } from 'zod';
import type { CaseService } from '../../cases/case.service.js';
import { audit, fail, m1Ref, parseInput, write, type M1Platform } from '../../common/platform.js';
import { startOfTorontoDate } from '../../common/time.js';
import type { DuplicateScreen } from '../../duplicates/ports.js';
import type { IntakeRecord } from '../../store/model.js';
import type { IcsrRepository } from '../../store/repository.js';
import { BRAND_UNIDENTIFIED_NOTE } from '../../triage/triage.service.js';
import { CRITERIA, hasStructuredDescriptor } from '../../validity/criteria.js';
import type { IntakeService } from '../../validity/intake.service.js';

/** Type de référence externe d'un intake de littérature. */
export const LITERATURE_EXTERNAL_REF_TYPE = 'm3_outcome';
/** Version MedDRA par défaut si l'intégration n'en fournit pas (jeu synthétique). */
const DEFAULT_MEDDRA = '29.1';

/** Résultat de la création. */
export type LiteratureCaseResult = z.infer<typeof literatureCaseCreateResultSchema>;

/** Dépendances facultatives du service. */
export interface LiteratureCaseDeps {
  duplicates?: DuplicateScreen;
  meddraVersion?: () => Promise<string> | string;
}

/** Service de création depuis la littérature. */
export class LiteratureCaseService {
  constructor(
    private readonly p: M1Platform,
    private readonly repo: IcsrRepository,
    private readonly intakes: IntakeService,
    private readonly cases: CaseService,
    private readonly deps: LiteratureCaseDeps = {},
  ) {}

  /** `POST /cases/from-literature`. */
  async create(ctx: RequestContext, input: unknown): Promise<LiteratureCaseResult> {
    const body = parseInput<LiteratureCaseCreateBody>(literatureCaseCreateBodySchema, input);
    return write(this.p, ctx, 'm1.case.create_from_literature', undefined, async (tctx) => {
      const day0At = startOfTorontoDate(body.day0);
      if (Date.parse(day0At) > this.p.clock.now().getTime()) fail('VALIDATION', 'day0_in_future');

      let intake = await this.repo.findIntakeByExternalRef(
        LITERATURE_EXTERNAL_REF_TYPE,
        body.m3OutcomeId,
      );
      if (!intake) {
        const created = await this.intakes.create(tctx, {
          channel: 'literature',
          sourceNature: 'unsolicited',
          receivedAt: day0At,
          summaryFree: composeLiteratureSummary(body),
          externalRef: body.m3OutcomeId,
          externalRefType: LITERATURE_EXTERNAL_REF_TYPE,
          ...(body.articleCopyAttachmentId
            ? { attachmentIds: [body.articleCopyAttachmentId] }
            : {}),
        });
        intake = await this.intakes.require(created.id);
      }
      return this.advance(tctx, body, intake, day0At);
    });
  }

  /** Reprend l'intake là où il en est (rejouer l'appel ne crée jamais de doublon). */
  private async advance(
    tctx: TxRequestContext,
    body: LiteratureCaseCreateBody,
    start: IntakeRecord,
    day0At: string,
  ): Promise<LiteratureCaseResult> {
    let intake = start;
    const done = (status: LiteratureCaseResult['status'], c?: { id: UUID; caseNumber: string }) =>
      literatureCaseCreateResultSchema.parse({
        intakeId: intake.id,
        intakeNumber: intake.intakeNumber,
        status,
        ...(c ? { caseId: c.id, caseNumber: c.caseNumber } : {}),
      });
    if (intake.caseId) {
      return done('created', await this.cases.requireCase(intake.caseId));
    }
    if (intake.status === 'received' || intake.status === 'incomplete') {
      const d = body.descriptors ?? {};
      const metFor = (n: (typeof CRITERIA)[number]) => hasStructuredDescriptor(n, d);
      const missing = CRITERIA.filter((n) => !metFor(n));
      const criteria = Object.fromEntries(
        CRITERIA.map((n) => [
          n,
          metFor(n) ? { met: true, metAt: day0At } : { met: false, note: 'literature_descriptor' },
        ]),
      ) as never;
      if (missing.length > 0) {
        if (intake.status === 'received') {
          await this.intakes.checkValidityTx(tctx, intake.id, {
            criteria,
            descriptors: d,
            reason: `literature_descriptors_missing:${missing.join(',')}`,
          });
        }
        intake = await this.intakes.require(intake.id);
        return done('validity_pending');
      }
      await this.intakes.checkValidityTx(tctx, intake.id, { criteria, descriptors: d });
      intake = await this.intakes.require(intake.id);
    }
    if (intake.status !== 'valid') {
      fail('INVALID_STATE', 'intake_not_valid', { intakeId: intake.id, status: intake.status });
    }
    if (this.deps.duplicates) {
      const screen = await this.deps.duplicates.screenIntake(tctx, intake.id);
      if (screen.candidates > 0) return done('duplicate_review');
    }
    const meddraVersion = await (this.deps.meddraVersion?.() ?? DEFAULT_MEDDRA);
    const st = await this.cases.createFromIntakeTx(tctx, intake.id, { meddraVersion });
    await this.cases.patchVersionTx(
      tctx,
      st.case.id,
      1,
      {
        reporters: [
          {
            seq: 1,
            familyName: body.primarySourceAuthor.lastName,
            ...(body.primarySourceAuthor.firstName
              ? { givenName: body.primarySourceAuthor.firstName }
              : {}),
            qualification: 'unknown',
            isPrimaryForRegulatory: true,
          },
        ],
        literatureRefs: [
          {
            citation: body.literatureReference.citation,
            ...(body.literatureReference.doi ? { doi: body.literatureReference.doi } : {}),
            ...(body.articleCopyAttachmentId ? { attachmentId: body.articleCopyAttachmentId } : {}),
          },
        ],
        ...(body.brandUnidentified
          ? { narrative: { narrativeEn: BRAND_UNIDENTIFIED_NOTE, senderDiagnosis: [] } }
          : {}),
      },
      'literature_creation',
    );
    await audit(this.p, tctx, {
      action: 'create',
      entity: m1Ref('icsr_case', st.case.id),
      metadata: {
        source: 'literature',
        m3OutcomeId: body.m3OutcomeId,
        day0: body.day0,
        day0Basis: body.day0Basis,
        presumedOwnProduct: body.presumedOwnProduct,
        brandUnidentified: body.brandUnidentified ?? false,
      },
    });
    return done('created', st.case);
  }
}

/** Texte libre de l'intake (PII chiffrée) : auteur, patient, réactions, référence. */
function composeLiteratureSummary(b: LiteratureCaseCreateBody): string {
  return [
    '[literature]',
    `citation: ${b.literatureReference.citation}`,
    ...(b.literatureReference.pmid ? [`pmid: ${b.literatureReference.pmid}`] : []),
    ...(b.literatureReference.doi ? [`doi: ${b.literatureReference.doi}`] : []),
    `day0_basis: ${b.day0Basis}`,
    `patient_index: ${b.patientIndex}`,
    `patient: ${String(b.patientDescriptor)}`,
    '# reactions',
    ...b.reactionsVerbatim.map((r) => `- ${r}`),
  ].join('\n');
}

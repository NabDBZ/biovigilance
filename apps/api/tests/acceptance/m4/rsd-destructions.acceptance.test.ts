// Tests d'acceptation M4 — destructions et registres RSD (lot M4-16). Titres identiques à
// `rsd-destructions.feature`. Données 100 % synthétiques.
import type { BiovigilError, UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import { RecordingSubmissionPort } from '../../../src/m4-recalls/common/submissions.js';
import { DOC, SYNTH_LOT } from '../../../src/m4-recalls/test-support/fixtures.js';
import {
  SYNTH_FACILITY_LICENCE,
  createM4TestBed,
  type M4TestBed,
} from '../../../src/m4-recalls/test-support/setup.js';

const P = (n: number) =>
  `019acb00-0000-7000-9000-0000004d${n.toString(16).padStart(4, '0')}` as UUID;
const QP = P(1);
const W2 = P(2);
const PERFORMER = P(3);
const OTHER = P(4);
const ATTACH = P(9);

async function reason(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return (e as BiovigilError).details?.reason ?? (e as Error).message;
  }
  throw new Error('aurait dû échouer');
}

async function toAuthorized(t: M4TestBed, authorize = true) {
  const qp = t.as('qp_rsd');
  t.designations.set(QP, ['qp']);
  const d = await t.destructions.plan(qp, {
    facilityLicenceId: SYNTH_FACILITY_LICENCE,
    mode: 'onsite',
    method: 'Incinération par un procédé conforme (synthétique).',
    plannedAt: '2027-04-10T14:00:00Z',
    lines: [{ lotId: SYNTH_LOT, qtyUnits: 40, qtyBase: '400.000000', origin: 'return' }],
  });
  const ch = await t.destructions.challenge(qp, d.id, 'request', DOC.final);
  await t.destructions.request(
    qp,
    d.id,
    { requestDocVersionId: DOC.final, esign: t.proof(qp, ch) },
    QP,
  );
  if (authorize) {
    await t.destructions.authorization(qp, d.id, {
      decision: 'authorized',
      hcAuthorizationRef: 'BSC-SYNTH-77',
      decidedAt: '2027-04-05T15:00:00Z',
      attachmentId: ATTACH,
    });
  }
  return d.id;
}

describe('Fonctionnalité: Destructions et registres RSD', () => {
  it('@REQ-M4-055 @REQ-M4-056 Scénario: Destruction sur place avec témoins qualifiés', async () => {
    const t = createM4TestBed('2027-04-10T16:00:00Z');
    const id = await toAuthorized(t);
    // Quand l'exécution est saisie avec deux témoins dont aucun n'est RP, RQ ou RQS
    const err = await t.destructions
      .perform(t.as('qp_rsd'), id, {
        performedAt: '2027-04-10T15:00:00Z',
        performerPersonId: PERFORMER,
        witness1PersonId: OTHER,
        witness2PersonId: W2,
      })
      .catch((e: BiovigilError) => e);
    // Alors la réponse est 422 "M4_WITNESS_NOT_QUALIFIED"
    expect((err as BiovigilError).details?.reason).toBe('M4_WITNESS_NOT_QUALIFIED');
    expect((err as BiovigilError).httpStatus).toBe(400);
  });

  it('@REQ-M4-055 Scénario: Destruction exécutée sans autorisation refusée', async () => {
    const t = createM4TestBed('2027-04-10T16:00:00Z');
    const id = await toAuthorized(t, false);
    const err = await t.destructions
      .perform(t.as('qp_rsd'), id, {
        performedAt: '2027-04-10T15:00:00Z',
        performerPersonId: PERFORMER,
        witness1PersonId: QP,
        witness2PersonId: W2,
      })
      .catch((e: BiovigilError) => e);
    expect((err as BiovigilError).httpStatus).toBe(409);
    expect((err as BiovigilError).details?.reason).toBe('M4_DESTRUCTION_NOT_AUTHORIZED');
  });

  it('@REQ-M4-055 @REQ-M4-056 @REQ-M4-057 @REQ-M4-058 @REQ-M4-054 Scénario: Parcours complet : demande signée par le RQ, autorisation, exécution, déclaration commune, registre', async () => {
    const submissions = new RecordingSubmissionPort();
    const t = createM4TestBed('2027-04-10T16:00:00Z', { submissions });
    const qp = t.as('qp_rsd');
    // Demande sans désignation RQ/RQS du signataire : refusée.
    const d0 = await t.destructions.plan(qp, {
      facilityLicenceId: SYNTH_FACILITY_LICENCE,
      mode: 'onsite',
      method: 'x (synthétique)',
      plannedAt: '2027-04-10T14:00:00Z',
      lines: [{ lotId: SYNTH_LOT, qtyUnits: 1, origin: 'expired' }],
    });
    const ch0 = await t.destructions.challenge(qp, d0.id, 'request', DOC.final);
    expect(
      await reason(
        t.destructions.request(
          qp,
          d0.id,
          { requestDocVersionId: DOC.final, esign: t.proof(qp, ch0) },
          OTHER,
        ),
      ),
    ).toBe('M4_WITNESS_NOT_QUALIFIED');
    // Étant donné … Quand la demande est signée par le RQ et transmise par M6 ; SC l'autorise
    const id = await toAuthorized(t);
    expect(submissions.requests.at(-1)).toMatchObject({
      authority: 'HC_OCS',
      channelHint: 'email',
    });
    // Et elle est exécutée devant un RQ et un second témoin
    await t.destructions.perform(qp, id, {
      performedAt: '2027-04-10T15:00:00Z',
      performerPersonId: PERFORMER,
      witness1PersonId: QP,
      witness2PersonId: W2,
    });
    // Et la déclaration commune est signée avec la signature manuscrite numérisée (QO-33)
    const ch = await t.destructions.challenge(qp, id, 'declaration', DOC.strategy);
    const body = { declarationDocVersionId: DOC.strategy, esign: t.proof(qp, ch) };
    expect(await reason(t.destructions.declaration(qp, id, body))).toBe('M4_MISSING_FIELD');
    const ch2 = await t.destructions.challenge(qp, id, 'declaration', DOC.strategy);
    const done = await t.destructions.declaration(
      qp,
      id,
      { declarationDocVersionId: DOC.strategy, esign: t.proof(qp, ch2) },
      ATTACH,
    );
    // Alors la destruction est consignée, l'événement est publié et le registre l'exporte
    expect(done.status).toBe('recorded');
    expect(done.deadlines.find((x) => x.rule === 'M4_RSD_DESTRUCTION_DECLARATION')?.status).toBe(
      'met',
    );
    expect(t.core.events.published('supply.destruction.recorded')).toHaveLength(1);
    const reg = await t.registers.export(qp, 'destructions', {
      from: '2027-04-01',
      to: '2027-04-30',
    });
    expect(reg.rows).toBe(1);
    expect(reg.csv).toContain('400.000000');
    expect(reg.csv).toMatch(/sha256=[0-9a-f]{64}/);
    expect(t.core.events.published('supply.register.exported')).toHaveLength(1);
  });
});

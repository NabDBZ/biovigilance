// Démo D2 (03_plan_agents.md §11) — premier cas grave déclaré en E2B de bout en bout, en bac à
// sable, par l'API HTTP (`/api/v1/m1` et `/api/v1/m6`) : formulaire d'EI → validité et jour 0 →
// cas → codage MedDRA (fichiers fictifs 19999xxx) → triage grave → échéance
// M1_HC_SERIOUS_DOMESTIC_ADR_15D → revue et approbation signées (OIDC frais) → XML E2B valide
// (XSD de test + règles) → POST /api/v1/m6/submissions (compte de service M1) → canal CVP vers le
// simulateur → ACK AA → markMet avec metAt = réception officielle.
// REQ-M1-002, REQ-M1-005, REQ-M1-037, REQ-M1-039, REQ-M6-008, REQ-M6-025.
// Aucune transmission réelle (simulateur sur 127.0.0.1) ; données 100 % synthétiques.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { RequestContext, UUID } from '@biovigil/contracts';
import { NodeDevAs2Transport, generateTestIdentity } from '@biovigil/gateway';
import { startM6Simulator, type M6Simulator } from '@biovigil/m6-simulator';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createMigratedDb,
  dropCoreForeignKeys,
  hasDatabase,
  type ScratchDb,
} from '../../../src/m1-icsr/test-support/scratch-db.js';
import { syntheticMeddraZip } from '../../../src/m1-icsr/meddra/fixtures/synthetic.js';
import { m6HttpClient } from '../../../src/m1-icsr/submission/m6-http-client.js';
import {
  createD2TestBed,
  type D2TestBed,
} from '../../../src/m1-icsr/submission/test-support/bed.js';
import { startD2App, type D2App } from '../../../src/m1-icsr/submission/test-support/http.js';
import {
  FULL_DESCRIPTORS,
  criteriaAt,
  fullSections,
} from '../../../src/m1-icsr/test-support/cases.js';

const biomed = generateTestIdentity('BIOMED-SYNTH');
const simId = generateTestIdentity('BIOVIGIL-M6-SIMULATOR');
const AWARE_AT = '2027-03-04T14:00:00.000Z';
const OFFICIAL = '2027-03-05T14:00:05.000Z';
/** Trace de la démo (sans PII) : `D2_TRACE_DIR=docs/demos/D2 pnpm --filter @biovigil/api test`. */
const TRACE_DIR = process.env.D2_TRACE_DIR;

/** Variantes : dépôts en mémoire ; dépôts PostgreSQL de M1 (base migrée, si disponible). */
const VARIANTS = [
  { label: 'dépôts en mémoire', db: false },
  ...(hasDatabase ? [{ label: 'dépôts PostgreSQL de M1', db: true }] : []),
];

describe.each(VARIANTS)(
  'Démo D2 — cas grave déclaré en E2B de bout en bout (bac à sable, $label)',
  ({ db }) => {
    let sim: M6Simulator;
    let d2: D2App;
    let t: D2TestBed;
    let scratch: ScratchDb | undefined;
    let prisma: PrismaClient | undefined;
    const trace: Record<string, unknown>[] = [];

    beforeAll(async () => {
      if (db) {
        scratch = await createMigratedDb('d2');
        // M0 reste simulé : les clés vers les tables du socle (`*_xfk`) sont retirées de la base
        // jetable ; contraintes et déclencheurs de M1 conservés.
        await dropCoreForeignKeys(scratch.client);
        prisma = new PrismaClient({ datasourceUrl: scratch.url });
      }
      sim = await startM6Simulator({ identity: simId, partnerCertPem: biomed.certPem, delayMs: 1 });
      const transport = new NodeDevAs2Transport({
        as2Id: 'BIOMED-SYNTH',
        identity: biomed,
        partners: { 'HC-CVP-SIM': simId.certPem },
      });
      t = createD2TestBed(AWARE_AT, {
        transport,
        sandboxSend: true,
        ...(prisma ? { prisma } : {}),
        m6Options: {
          sandbox: {
            enabled: true,
            endpoints: {
              CVP_AS2: { url: sim.cvpUrl, as2From: 'BIOMED-SYNTH', as2To: 'HC-CVP-SIM' },
            },
          },
        },
      });
      await t.m6.enrollments.seedDefaults(t.system());
      d2 = await startD2App(t, transport);
      sim.setInboundUrl(`${d2.url}/api/v1/m6/inbound/as2`);
      // INT-02 : M1 appelle M6 par HTTP avec son compte de service.
      t.submissionDeps.m6 = {
        ...m6HttpClient({
          baseUrl: d2.url,
          headers: () => ({ 'x-test-actor': d2.actorHeader(t.m1Service()) }),
        }),
        ...(t.submissionDeps.m6.sendSandbox
          ? { sendSandbox: t.submissionDeps.m6.sendSandbox }
          : {}),
      };
    });
    afterAll(async () => {
      await sim?.close();
      await d2?.close();
      await prisma?.$disconnect();
      await scratch?.close();
      if (TRACE_DIR && !db) {
        mkdirSync(TRACE_DIR, { recursive: true });
        writeFileSync(path.join(TRACE_DIR, 'trace.json'), `${JSON.stringify(trace, null, 2)}\n`);
      }
    });

    async function call<T = Record<string, unknown>>(
      ctx: RequestContext,
      method: string,
      url: string,
      body?: unknown,
    ): Promise<{ status: number; body: T }> {
      const res = await fetch(`${d2.url}${url}`, {
        method: method.toUpperCase(),
        headers: {
          'x-test-actor': d2.actorHeader(ctx),
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const json = (await res.json()) as T;
      trace.push({
        step: `${method.toUpperCase()} ${url.replace(/[0-9a-f-]{36}/g, ':id')}`,
        status: res.status,
      });
      return { status: res.status, body: json };
    }

    /** Défi + jeton OIDC frais (réauthentification avec MFA simulée) → preuve `EsignProof`. */
    function proof(ctx: RequestContext, challengeId: string) {
      return {
        challengeId,
        idToken: t.biz.oidc.issueIdToken({
          sub: ctx.actor.id,
          nonce: t.biz.esign.nonceOf(challengeId as UUID) ?? '',
        }),
      };
    }

    it('@REQ-M1-002 @REQ-M1-005 @REQ-M1-037 @REQ-M1-039 @REQ-M6-008 @REQ-M6-025 Scénario: D2 de bout en bout', async () => {
      const employee = t.as('employee');
      const specialist = t.as('pv_specialist');
      const reviewer = t.as('medical_reviewer');
      const pvHead = t.as('pv_head');
      const admin = t.as('admin_system');

      // 1. Formulaire d'effet indésirable (tout employé, REQ-M1-034).
      const form = await call<{ id: string; intakeNumber: string }>(
        employee,
        'post',
        '/api/v1/m1/intakes/internal-form',
        {
          awareAt: AWARE_AT,
          reporter: { isSelf: false, qualification: 'physician', name: 'SYNTHCANARY Dre' },
          patient: { initials: 'SY', sex: 'female', age: '54 ans' },
          products: [{ name: 'SYNTH Bio-Oxycodone' }],
          event: { description: 'SYNTH somnolence, hospitalisation' },
        },
      );
      expect(form.status).toBe(201);
      expect(form.body.intakeNumber).toMatch(/^BIO-INT-2027-\d{6}$/);

      // 2. Validité et jour 0 (4 critères structurés, REQ-M1-005, REQ-M1-006).
      const validity = await call<{ status: string; day0At: string }>(
        specialist,
        'post',
        `/api/v1/m1/intakes/${form.body.id}/validity`,
        { criteria: criteriaAt(AWARE_AT), descriptors: FULL_DESCRIPTORS },
      );
      expect(validity.status).toBe(200);
      expect(validity.body).toMatchObject({ status: 'valid', day0At: AWARE_AT });

      // 3. Création du cas (C.1.1 et C.1.8.1, REQ-M1-037).
      const created = await call<{ caseId: UUID; caseNumber: string }>(
        specialist,
        'post',
        `/api/v1/m1/intakes/${form.body.id}/link`,
        { mode: 'new_case', meddraVersion: '29.1' },
      );
      expect(created.status).toBe(201);
      expect(created.body.caseNumber).toMatch(/^BIO-ICSR-2027-\d{6}$/);
      const caseId = created.body.caseId;

      // 4. Codage MedDRA sur des fichiers fictifs (codes 19999xxx, « SYNTHETIC — NOT MedDRA »).
      const files = (['en', 'fr'] as const).map((lang, i) => {
        const id = `019acb00-0000-7000-9000-00000000d20${i}` as UUID;
        d2.meddraFiles.put(id, {
          name: `SYNTH_${lang}.zip`,
          bytes: syntheticMeddraZip('29.1', lang),
        });
        return id;
      });
      const loaded = await call(admin, 'post', '/api/v1/m1/meddra/versions', {
        version: '29.1',
        fileIds: files,
        languages: ['en', 'fr'],
        releasedAt: '2026-09-01',
      });
      expect(loaded.status).toBe(201);
      const hits = await call<{ lltCode: number; ptCode: number; primarySocCode: number }[]>(
        specialist,
        'get',
        '/api/v1/m1/meddra/search?q=Drowsiness&version=29.1',
      );
      expect(hits.status).toBe(200);
      const hit = hits.body[0]!;
      expect(hit.lltCode).toBe(19999001);
      const term = {
        meddraVersion: '29.1',
        lltCode: hit.lltCode,
        ptCode: hit.ptCode,
        primarySocCode: hit.primarySocCode,
      };
      const sections = fullSections();
      sections.reactions = [
        {
          seq: 1,
          verbatim: 'SYNTH somnolence importante',
          verbatimLanguage: 'fre',
          term,
          seriousHospital: true,
          seriousnessSource: 'reporter',
          country: 'CA',
        },
      ];
      (sections.products as { indications: unknown[] }[])[0]!.indications = [{ term }];
      sections.narrative = {
        narrativeEn: 'SYNTH narrative: a synthetic adult patient was hospitalised for somnolence.',
        narrativeFr: 'SYNTH récit : une patiente synthétique a été hospitalisée pour somnolence.',
      };
      expect(
        (await call(specialist, 'patch', `/api/v1/m1/cases/${caseId}/versions/1`, { sections }))
          .status,
      ).toBe(200);
      for (const to of ['coding', 'triage'] as const) {
        const r = await call(
          specialist,
          'post',
          `/api/v1/m1/cases/${caseId}/versions/1/transition`,
          {
            to,
          },
        );
        expect(r.status).toBe(200);
      }

      // 5-6. Triage « grave » et échéance M1_HC_SERIOUS_DOMESTIC_ADR_15D (REQ-M1-002).
      const triage = await call(reviewer, 'post', `/api/v1/m1/cases/${caseId}/versions/1/triage`, {
        reactionSeriousness: [
          {
            reactionSeq: 1,
            seriousDeath: false,
            seriousLifeThreat: false,
            seriousHospital: true,
            seriousDisability: false,
            seriousCongenital: false,
            seriousOtherMedical: false,
            seriousnessSource: 'reporter',
          },
        ],
        expectedness: [],
        occurrenceCountry: 'CA',
        isDomestic: true,
        sourceNature: 'unsolicited',
        specialSituations: [],
      });
      expect(triage.status).toBe(200);
      const afterTriage = await call<{ nearestDeadline: { rule: string; dueAt: string } }>(
        reviewer,
        'get',
        `/api/v1/m1/cases/${caseId}`,
      );
      expect(afterTriage.body.nearestDeadline.rule).toBe('M1_HC_SERIOUS_DOMESTIC_ADR_15D');
      // Jour 0 = 2027-03-04 (HE) ; 15 jours civils, fin de journée HE : 2027-03-19 23:59:59 HE.
      expect(afterTriage.body.nearestDeadline.dueAt).toBe('2027-03-20T03:59:59Z');

      // 7. Revue (`reviewed`) et approbation (`approved`) signées, OIDC frais.
      expect(
        (
          await call(reviewer, 'post', `/api/v1/m1/cases/${caseId}/versions/1/transition`, {
            to: 'medical_review',
          })
        ).status,
      ).toBe(200);
      for (const [ctx, meaning] of [
        [reviewer, 'reviewed'],
        [pvHead, 'approved'],
      ] as const) {
        const ch = await call<{ challengeId: string }>(
          ctx,
          'post',
          `/api/v1/m1/cases/${caseId}/versions/1/sign-challenge`,
          { meaning },
        );
        expect(ch.status).toBe(201);
        const signed = await call<{ status: string }>(
          ctx,
          'post',
          `/api/v1/m1/cases/${caseId}/versions/1/sign`,
          {
            meaning,
            esign: proof(ctx, ch.body.challengeId),
          },
        );
        expect(signed.status).toBe(200);
      }
      expect(
        (await call<{ case: { status: string } }>(pvHead, 'get', `/api/v1/m1/cases/${caseId}`)).body
          .case.status,
      ).toBe('submission_pending');

      // 8. XML E2B valide (XSD de test + règles ICH et Santé Canada).
      const msg = await call<{
        id: UUID;
        status: string;
        format: string;
        xsdValid: boolean;
        batchNumber: string;
      }>(specialist, 'post', `/api/v1/m1/cases/${caseId}/versions/1/messages`, {
        destination: 'HC_CV',
      });
      expect(msg.status).toBe(201);
      expect(msg.body).toMatchObject({ status: 'valid', format: 'R3', xsdValid: true });

      // 9-10. Signature `submitted` (pv_head, INT-04) → POST /api/v1/m6/submissions → canal CVP.
      sim.setScenario({ cvp: { ackCode: 'AA' }, e2bAckAt: OFFICIAL });
      t.clock.set('2027-03-05T14:05:00Z');
      const ch = await call<{ challengeId: string }>(
        pvHead,
        'post',
        `/api/v1/m1/messages/${msg.body.id}/sign-challenge`,
      );
      expect(ch.status).toBe(201);
      const submitted = await call<{ submissionId: UUID; deadlineId: UUID }>(
        pvHead,
        'post',
        `/api/v1/m1/messages/${msg.body.id}/submit`,
        { esign: proof(pvHead, ch.body.challengeId) },
      );
      expect(submitted.status).toBe(200);
      // Travailleur : file des transmissions (AS2 signé et chiffré vers le simulateur, MDN).
      for (const c of await t.m6.transmissions.listDispatchable()) {
        expect(await t.m6.transmissions.dispatch(c.transmissionId)).toMatchObject({ kind: 'sent' });
      }
      expect(sim.received.at(-1)!.payload.toString('utf8')).toContain(msg.body.batchNumber);

      // 11. ACK AA du simulateur (Canada Vigilance simulé) → abonnements de M1.
      await sim.idle();
      await t.deliver();
      expect(t.core.events.deadLetters()).toEqual([]);

      // 12. markMet avec metAt = réception officielle (INT-03).
      const finalMsg = await call<{ status: string; acks: { batchCode: string }[] }>(
        pvHead,
        'get',
        `/api/v1/m1/messages/${msg.body.id}`,
      );
      expect(finalMsg.body).toMatchObject({ status: 'ack_accepted', acks: [{ batchCode: 'AA' }] });
      const finalCase = await call<{
        case: { status: string };
        deadlines: { rule: string; status: string; metAt?: string }[];
      }>(pvHead, 'get', `/api/v1/m1/cases/${caseId}`);
      expect(finalCase.body.case.status).toBe('acknowledged');
      const deadline = finalCase.body.deadlines.find(
        (d) => d.rule === 'M1_HC_SERIOUS_DOMESTIC_ADR_15D',
      )!;
      expect(deadline).toMatchObject({ status: 'met', metAt: OFFICIAL });
      const sub = await call<{ status: string; hcOfficialReceiptAt: string; deadlineId: string }>(
        t.m1Service(),
        'get',
        `/api/v1/m6/submissions/${submitted.body.submissionId}`,
      );
      expect(sub.body).toMatchObject({
        status: 'acknowledged',
        hcOfficialReceiptAt: OFFICIAL,
        deadlineId: submitted.body.deadlineId,
      });
      // Aucune PII dans la trace, les réponses de liste ou les événements.
      expect(JSON.stringify(t.core.events.published().map((e) => e.payload))).not.toContain(
        'SYNTHCANARY',
      );
      expect(JSON.stringify(finalCase.body)).not.toContain('SYNTHCANARY');
      if (TRACE_DIR && !db) {
        mkdirSync(TRACE_DIR, { recursive: true });
        writeFileSync(path.join(TRACE_DIR, 'message-e2b-r3.xml'), sim.received.at(-1)!.payload);
      }
      trace.push({
        result: {
          caseNumber: created.body.caseNumber,
          batchNumber: msg.body.batchNumber,
          message: finalMsg.body.status,
          caseStatus: finalCase.body.case.status,
          deadline,
          submission: sub.body.status,
        },
      });
    });
  },
);

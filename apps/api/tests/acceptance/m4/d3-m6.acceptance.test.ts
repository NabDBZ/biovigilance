// Jalon D3 de bout en bout entre modules (en cours de processus) : M4 demande le FRM-0356 initial,
// la stratégie et la copie des communications à M6 par le service de `POST /api/v1/m6/submissions`
// (compte de service `svc_m4`, INT-02) ; M6 assemble le paquet, le fait signer, le met en mode
// paquet ; l'envoi manuel consigné publie `submission.transmission.sent`, que M4 consomme pour
// marquer ses échéances `met` à l'instant prouvé (INT-03) et débloquer le lancement.
// Données synthétiques.
import type { BiovigilError, RequestContext, UUID } from '@biovigil/contracts';
import { M4_DEADLINE_RULES } from '@biovigil/contracts/m4';
import { M6_DEADLINE_RULES, M6_TASK_TYPES } from '@biovigil/contracts/m6';
import { InMemoryHolidayProvider } from '@biovigil/deadlines';
import { FakeClock, createInMemoryCore } from '@biovigil/testing';
import { createInMemoryBusiness } from '@biovigil/testing/business';
import { describe, expect, it } from 'vitest';
import { M4_MANIFEST } from '../../../src/m4-recalls/common/manifest.js';
import { newId } from '../../../src/m4-recalls/common/platform.js';
import { InProcessM6SubmissionPort } from '../../../src/m4-recalls/common/submissions.js';
import {
  freezeConsignees,
  launch,
  letters,
  newRecall,
} from '../../../src/m4-recalls/test-support/fixtures.js';
import { createM4TestBed, type M4TestBed } from '../../../src/m4-recalls/test-support/setup.js';
import { M6_MANIFEST } from '../../../src/m6-submissions/common/manifest.js';
import {
  NO_QUALIFIED_CONNECTORS,
  type M6Platform,
} from '../../../src/m6-submissions/common/platform.js';
import { createM6Services, type M6Services } from '../../../src/m6-submissions/services.js';
import { InMemoryM6Store } from '../../../src/m6-submissions/store/store.js';
import { InMemoryDocumentVersions } from '../../../src/m6-submissions/test-support/setup.js';

interface Cross {
  m4: M4TestBed;
  m6: M6Services;
  store6: InMemoryM6Store;
  docs: InMemoryDocumentVersions;
}

/** M4 et M6 sur un même cœur de plateforme (bus, audit, échéances, signatures). */
function createCross(now: string): Cross {
  const clock = new FakeClock(new Date(now));
  const core = createInMemoryCore({
    clock,
    manifests: [M4_MANIFEST, M6_MANIFEST],
    actor: { roles: ['qa'] },
  });
  const biz = createInMemoryBusiness({
    core,
    rules: [...M4_DEADLINE_RULES, ...M6_DEADLINE_RULES],
    taskTypes: M6_TASK_TYPES,
    holidays: new InMemoryHolidayProvider([]),
  });
  const docs = new InMemoryDocumentVersions(core);
  const platform6: M6Platform = {
    clock,
    transactions: core.transactions,
    audit: core.audit,
    events: core.events.forModule('m6'),
    authz: core.authz,
    esign: biz.esign,
    tasks: biz.tasks,
    storage: core.storage,
    settings: core.settings,
    holidays: new InMemoryHolidayProvider([]),
    documents: docs,
    deadlines: { get: (ctx, id) => biz.deadlines.get(ctx, id).catch(() => undefined) },
    qualifications: NO_QUALIFIED_CONNECTORS,
  };
  const system = () => core.context({ actor: { kind: 'system', roles: [], permissions: [] } });
  const store6 = new InMemoryM6Store((tx, fn) => core.transactions.onRollback(tx, fn));
  const m6 = createM6Services({ platform: platform6, store: store6, systemContext: system });
  // Compte de service de M4 (M0-15). `core.deadline.read` : M6 lit l'échéance amont avec le
  // contexte de l'appelant (contrôle DEADLINE_NOT_OWNED).
  const svcM4 = (): RequestContext =>
    core.context({
      actor: {
        kind: 'service',
        roles: ['svc_m4_synth'],
        permissions: ['m6.submission.request', 'm6.submission.read', 'core.deadline.read'],
      },
    });
  const m4 = createM4TestBed(now, {
    core,
    biz,
    submissions: new InProcessM6SubmissionPort(m6.submissions, svcM4),
  });
  return { m4, m6, store6, docs };
}

/** Version de document figée (PDF synthétique) connue de M6. */
const pdf = (x: Cross, name: string) =>
  x.docs.add({
    bytes: new TextEncoder().encode(`%PDF-1.7 SYNTH ${name}`),
    filename: `${name}.pdf`,
    mime: 'application/pdf',
  });

/**
 * Parcours de M6 en mode paquet : assemblage, signature `submitted` des affaires réglementaires,
 * mise en file (courriel), passage en `manual_pending`, envoi manuel consigné avec preuve.
 */
async function sendInPackageMode(x: Cross, submissionId: UUID, sentAt: string) {
  const t = x.m4;
  const ra = t.as('regulatory_affairs');
  let pkg = (await x.store6.listPackages(submissionId)).at(-1)!;
  // Écart M6 : l'assembleur exige un dossier, même pour un courriel au ROEB. Les affaires
  // réglementaires rattachent ici un dossier synthétique (à lever côté M6, voir le rapport).
  if (!pkg.dossierId) {
    const dossier = {
      id: newId(t.clock),
      dossierCode: `r${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`,
      format: 'non_ectd' as const,
      kind: 'other' as const,
      status: 'active' as const,
      createdAt: t.clock.now(),
    };
    pkg = {
      ...pkg,
      dossierId: dossier.id,
      format: 'non_ectd',
      topLevelFolder: dossier.dossierCode,
    };
    await t.core.transactions.run(t.system(), async (tctx) => {
      await x.store6.insertDossier(tctx, dossier);
      await x.store6.updatePackage(tctx, pkg);
    });
  }
  await x.m6.packages.assemble(ra, pkg.id, { format: 'non_ectd' });
  const challenge = await x.m6.packages.signChallenge(ra, pkg.id);
  await x.m6.packages.sign(ra, pkg.id, { esign: t.proof(ra, challenge) });
  const { transmission } = await x.m6.transmissions.queue(ra, pkg.id, {
    channel: 'email',
    environment: 'production',
  });
  expect(transmission.mode).toBe('package');
  expect(await x.m6.transmissions.dispatch(transmission.id)).toMatchObject({ kind: 'manual' });
  const proof = await t.core.storage.put(t.system(), {
    bytes: new TextEncoder().encode('Courriel envoyé à qoc-coq@hc-sc.gc.ca (synthétique)'),
    mime: 'message/rfc822',
    filename: 'envoi.eml',
  });
  if (t.clock.now().getTime() < Date.parse(sentAt)) {
    t.clock.set(new Date(Date.parse(sentAt) + 60_000));
  }
  await x.m6.manual.record(ra, transmission.id, {
    sentAt,
    proofs: [{ kind: 'eml', file: proof }],
  });
  await t.core.events.drain();
}

describe('Jalon D3 — M4 ↔ M6 en mode paquet (INT-02, INT-03)', () => {
  it('@REQ-M4-001 @REQ-M4-002 @REQ-M4-003 @REQ-M4-006 Scénario: FRM-0356, stratégie et copie des communications soumis à M6 ; lancement débloqué par l’envoi consigné', async () => {
    const x = createCross('2027-03-10T19:05:00Z');
    const t = x.m4;
    await x.m6.enrollments.seedDefaults(t.system());
    const { recallId } = await newRecall(t, 'I');
    const qa = t.as('qa');
    const ref = { module: 'm4' as const, type: 'recall', id: recallId };
    const rule = async (code: string) =>
      (await t.platform.deadlines.listForEntity(ref)).find((d) => d.rule === code);

    // FRM-0356 initial (gabarit Biomed, P-14) → M6 (HC_ROEB, courriel, mode paquet).
    const initial = await t.recalls
      .createHcReport(qa, recallId, { type: 'initial_24h', documentVersionId: await pdf(x, 'frm') })
      .catch((e: BiovigilError) => {
        throw new Error(JSON.stringify(e.details));
      });
    const sub = await x.m6.submissions.get(t.as('regulatory_affairs'), initial.submissionId);
    expect(sub.submission).toMatchObject({ authority: 'HC_ROEB', channel: 'email' });
    expect(sub.request).toMatchObject({ sourceModule: 'm4', deliveryMode: 'package' });
    await sendInPackageMode(x, initial.submissionId, '2027-03-10T23:00:00Z').catch(
      (e: BiovigilError) => {
        throw new Error(`${e.message} ${JSON.stringify(e.details)} ${e.stack}`);
      },
    );
    expect(await rule('M4_RECALL_HC_INITIAL_24H')).toMatchObject({
      status: 'met',
      metAt: '2027-03-10T23:00:00.000Z',
    });
    expect((await t.recalls.get(qa, recallId)).status).toBe('hc_notified');

    // Stratégie (72 h).
    const strategy = await t.recalls.createHcReport(qa, recallId, {
      type: 'strategy_72h',
      documentVersionId: await pdf(x, 'strategie'),
    });
    await sendInPackageMode(x, strategy.submissionId, '2027-03-12T15:00:00Z');
    expect((await rule('M4_RECALL_HC_STRATEGY_72H'))?.status).toBe('met');

    // Lancement bloqué tant que la copie des communications n'est pas envoyée.
    for (const language of ['fr', 'en'] as const) {
      await t.recalls.addCommunication(qa, recallId, {
        audience: 'consignees',
        language,
        documentVersionId: await pdf(x, `lettre-${language}`),
      });
    }
    await freezeConsignees(t, recallId);
    const blocked = await launch(t, recallId).catch((e: BiovigilError) => e);
    expect((blocked as BiovigilError).details?.reason).toBe('M4_LAUNCH_BLOCKED_NO_HC_COMMS_COPY');

    // Copie des communications (paquet : couverture + lettres FR et EN) puis lancement.
    const comms = await t.recalls.createHcReport(qa, recallId, {
      type: 'comms_prelaunch',
      documentVersionId: await pdf(x, 'copie-communications'),
    });
    const commsSub = await x.m6.submissions.get(t.as('regulatory_affairs'), comms.submissionId);
    expect(commsSub.submission.payloadDocumentVersionIds).toHaveLength(3);
    await sendInPackageMode(x, comms.submissionId, '2027-03-12T16:00:00Z');
    expect((await t.recalls.get(qa, recallId)).status).toBe('ready_to_launch');
    const launched = await launch(t, recallId);
    expect(launched.status).toBe('in_progress');
    void letters;
  });
});

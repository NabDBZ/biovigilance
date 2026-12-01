/**
 * Réponses **synthétiques** de l'API de M6 pour le journal, le détail, la file, les pannes et le
 * rapprochement (lot M6-25), validées par les schémas des contrats avant l'envoi.
 */
import {
  m6OutageViewSchema,
  m6ReconciliationViewSchema,
  m6TransmissionAssistanceSchema,
  m6TransmissionDetailSchema,
  m6TransmissionViewSchema,
} from '@biovigil/contracts/m6';
import type { Page, Route } from '@playwright/test';
import { inHours, uuid } from './m6-fixtures';

export const T_CESG = uuid(0x7101);
export const T_MANUAL = uuid(0x7102);
export const T_FAILED = uuid(0x7103);
const SUB = uuid(0x7110);
const OUTAGE = uuid(0x7120);
export const RECON = uuid(0x7130);
const USER = uuid(0x7140);

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const base = {
  submissionId: SUB,
  environment: 'production',
  attempt: 1,
  queuedAt: '2027-02-01T14:00:00.000Z',
  initiatedById: USER,
};

const cesg = {
  ...base,
  id: T_CESG,
  channel: 'CESG_AS2',
  mode: 'direct',
  status: 'gateway_ack',
  sentAt: '2027-02-01T14:01:00.000Z',
  coreId: 'CORE-SYNTH-1',
};
const manual = {
  ...base,
  id: T_MANUAL,
  channel: 'portal',
  mode: 'package',
  status: 'manual_pending',
};
const failed = {
  ...base,
  id: T_FAILED,
  channel: 'email',
  mode: 'direct',
  status: 'failed_transport',
  lastErrorCode: 'ECONNRESET',
};

const views = [cesg, manual, failed].map((t) => m6TransmissionViewSchema.parse(t));

const boardItem = (
  t: (typeof views)[number],
  authority: string,
  action: string,
  owner: string,
) => ({
  kind: 'transmission',
  id: t.id,
  label: `${authority} · ${t.channel} · ${t.id.slice(0, 8)}`,
  status: t.status,
  authority,
  channel: t.channel,
  dueAt: t.id === T_MANUAL ? inHours(20) : null,
  owner: { role: owner },
  nextAction: action,
  href: `/submissions/transmissions/${t.id}`,
});

const [viewCesg, viewManual, viewFailed] = views;
if (!viewCesg || !viewManual || !viewFailed) throw new Error('fixtures');

const board = [
  boardItem(viewCesg, 'HC_MHPD', 'wait_hc_ack', 'regulatory_affairs'),
  boardItem(viewManual, 'HC_OCS', 'record_proof', 'qp_rsd'),
  boardItem(viewFailed, 'HC_ROEB', 'start_fallback', 'regulatory_affairs'),
];

const detailOf = (id: string) => {
  const t = views.find((v) => v.id === id) ?? viewCesg;
  if (id === T_CESG) {
    return m6TransmissionDetailSchema.parse({
      transmission: t,
      acknowledgements: [
        {
          id: uuid(0x7201),
          transmissionId: id,
          type: 'as2_mdn',
          receivedAt: '2027-02-01T14:01:30.000Z',
          rawSha256: 'a'.repeat(64),
          matchMethod: 'message_id',
        },
        {
          id: uuid(0x7202),
          transmissionId: id,
          type: 'fda_ack',
          receivedAt: '2027-02-01T14:03:00.000Z',
          rawSha256: 'b'.repeat(64),
          coreId: 'CORE-SYNTH-1',
          matchMethod: 'core_id',
        },
      ],
      proofs: [],
      upstreamDeadlineId: uuid(0x7301),
    });
  }
  return m6TransmissionDetailSchema.parse({ transmission: t, acknowledgements: [], proofs: [] });
};

const assistance = m6TransmissionAssistanceSchema.parse({
  transmissionId: T_MANUAL,
  channel: 'portal',
  kind: 'portal',
  automated: false,
  recipients: [],
  checklist: [
    { key: 'open_portal', done: false },
    { key: 'login_official_representative', done: false },
    { key: 'copy_data', done: true },
    { key: 'submit_form', done: false },
    { key: 'save_confirmation', done: false },
    { key: 'record_confirmation_number', done: false },
  ],
  proofDueAt: inHours(20),
  acceptedProofKinds: ['portal_confirmation_pdf', 'portal_screenshot', 'auto_reply', 'manual_note'],
});

const outage = (open: boolean) =>
  m6OutageViewSchema.parse({
    id: OUTAGE,
    channel: 'email',
    startedAt: '2027-02-01T12:00:00.000Z',
    ...(open ? {} : { endedAt: '2027-02-01T18:00:00.000Z' }),
    source: 'user',
    declaredById: USER,
    description: 'Boîte partagée indisponible (essai synthétique)',
    threatenedSubmissionIds: open ? [SUB] : [],
  });

const reconciliations = [
  m6ReconciliationViewSchema.parse({
    id: RECON,
    runAt: '2027-02-02T11:00:00.000Z',
    periodFrom: '2027-02-01T05:00:00.000Z',
    periodTo: '2027-02-02T05:00:00.000Z',
    checkedCount: 3,
    anomalies: [
      { transmissionId: T_MANUAL, code: 'missing_delivery_proof' },
      { transmissionId: uuid(0x7401), code: 'unmatched_acknowledgement' },
    ],
  }),
  m6ReconciliationViewSchema.parse({
    id: uuid(0x7131),
    runAt: '2027-02-01T11:00:00.000Z',
    periodFrom: '2027-01-31T05:00:00.000Z',
    periodTo: '2027-02-01T05:00:00.000Z',
    checkedCount: 2,
    anomalies: [],
    reviewedById: USER,
    reviewedAt: '2027-02-01T15:00:00.000Z',
    reviewSignatureId: uuid(0x7141),
  }),
];

/** Appels consignés. */
export interface M6TransmissionCalls {
  list: URLSearchParams[];
  uploads: number;
  manual: unknown[];
  cancel: unknown[];
  fallback: unknown[];
  declare: unknown[];
  close: unknown[];
  reviewChallenge: number;
}

/** Intercepte l'API de M6 (journal, détail, file, pannes, rapprochement). */
export async function mockM6TransmissionApi(page: Page): Promise<M6TransmissionCalls> {
  const calls: M6TransmissionCalls = {
    list: [],
    uploads: 0,
    manual: [],
    cancel: [],
    fallback: [],
    declare: [],
    close: [],
    reviewChallenge: 0,
  };
  let outageOpen = true;
  await page.route('**/api/v1/m0/files', (r) => {
    calls.uploads += 1;
    return json(r, { fileId: uuid(0x7501), sha256: 'c'.repeat(64) }, 201);
  });
  await page.route('**/api/v1/m6/**', async (r) => {
    const req = r.request();
    const method = req.method();
    const url = new URL(req.url());
    const p = url.pathname.replace('/api/v1/m6', '');
    if (p === '/board') {
      const section = url.searchParams.get('section');
      if (section === 'outages') {
        return json(r, {
          items: outageOpen
            ? [
                {
                  kind: 'outage',
                  id: OUTAGE,
                  label: 'email',
                  status: 'open',
                  dueAt: null,
                  owner: { role: 'pv_head' },
                  nextAction: 'start_fallback',
                  href: '/submissions/outages',
                },
              ]
            : [],
        });
      }
      if (section === 'reconciliation') {
        return json(r, {
          items: [
            {
              kind: 'reconciliation',
              id: RECON,
              label: '2027-02-01',
              status: 'anomalies',
              dueAt: inHours(5),
              owner: { role: 'qa' },
              nextAction: 'review_reconciliation',
              href: '/submissions/reconciliation',
            },
          ],
        });
      }
      return json(r, { items: board });
    }
    if (p === '/transmissions') {
      calls.list.push(url.searchParams);
      const status = url.searchParams.get('status');
      const items = status ? views.filter((v) => status.split(',').includes(v.status)) : views;
      return json(r, { items, total: items.length });
    }
    const m = /^\/transmissions\/([^/]+)(\/[a-z-]+)?$/.exec(p);
    if (m) {
      const id = m[1] ?? '';
      const sub = m[2];
      if (!sub) return json(r, detailOf(id));
      if (sub === '/assistance') return json(r, assistance);
      if (sub === '/manual-record') {
        calls.manual.push(req.postDataJSON());
        return json(r, detailOf(id));
      }
      if (sub === '/cancel') {
        calls.cancel.push(req.postDataJSON());
        return json(
          r,
          views.find((v) => v.id === id),
        );
      }
      if (sub === '/fallback') {
        calls.fallback.push(req.postDataJSON());
        return json(r, { ...views[2], id: uuid(0x7104), fallbackOfId: id }, 201);
      }
    }
    if (p === '/outages' && method === 'POST') {
      calls.declare.push(req.postDataJSON());
      return json(r, outage(true), 201);
    }
    if (p === '/outages') return json(r, { items: [outage(outageOpen)], total: 1 });
    if (p === `/outages/${OUTAGE}/close`) {
      calls.close.push(req.postDataJSON());
      outageOpen = false;
      return json(r, outage(false));
    }
    if (p === '/reconciliations') return json(r, { items: reconciliations, total: 2 });
    if (p === `/reconciliations/${RECON}/review-challenge`) {
      calls.reviewChallenge += 1;
      return json(r, {
        challengeId: uuid(0x7601),
        targetHash: 'a'.repeat(64),
        meaning: 'reviewed',
        statement: { fr: 'Je revois.', en: 'I review.' },
        expiresAt: inHours(1),
        reauthUrl: 'http://127.0.0.1:1/idp',
      });
    }
    return json(r, { error: { code: 'NOT_FOUND' } }, 404);
  });
  return calls;
}

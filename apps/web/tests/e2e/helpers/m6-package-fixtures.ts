/**
 * Réponses **synthétiques** de l'API de M6 pour l'écran du paquet (lot M6-24) : assemblage,
 * validation, acceptation d'un avertissement, signature, mise en file. Validées par les contrats.
 */
import {
  m6PackageSummarySchema,
  m6PackageViewSchema,
  m6TransmissionViewSchema,
} from '@biovigil/contracts/m6';
import type { Page, Route } from '@playwright/test';
import { DOSSIER, inHours, uuid } from './m6-fixtures';

export const PACKAGE = uuid(0x6040);
export const SUBMISSION = uuid(0x6031);
export const TRANSMISSION = uuid(0x6030);
const FINDING = uuid(0x6050);
const RUN = uuid(0x6051);

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const packageBase = {
  id: PACKAGE,
  submissionId: SUBMISSION,
  packageVersion: 1,
  dossierId: DOSSIER,
  format: 'non_ectd',
  createdAt: '2027-01-15T15:00:00.000Z',
  topLevelFolder: 'p123456',
  repTemplateVersion: '2.1',
};

const files = [
  {
    id: uuid(0x6060),
    relativePath: 'p123456/m1/lettre.pdf',
    fileName: 'lettre.pdf',
    bytes: 1024,
    sha256: 'b'.repeat(64),
    md5: 'c'.repeat(32),
    mime: 'application/pdf',
    pdfVersion: '1.7',
    pageCount: 3,
    hasBookmarks: true,
    isSearchable: true,
  },
  {
    id: uuid(0x6061),
    relativePath: 'p123456/rt-p123456.xml',
    fileName: 'rt-p123456.xml',
    bytes: 1024,
    sha256: 'd'.repeat(64),
    md5: 'e'.repeat(32),
    mime: 'application/xml',
  },
];

const run = (accepted: boolean) => ({
  id: RUN,
  packageId: PACKAGE,
  rulesetCode: 'PDF',
  rulesetVersion: 'bv-1',
  startedAt: '2027-01-15T15:01:00.000Z',
  finishedAt: '2027-01-15T15:01:02.000Z',
  errorCount: 0,
  warningCount: 1,
  result: 'pass',
  findings: [
    {
      id: FINDING,
      runId: RUN,
      ruleCode: 'PDF-BOOKMARKS',
      severity: 'warning',
      filePath: 'p123456/m1/lettre.pdf',
      messageKey: 'm6.findings.pdf_bookmarks',
      ...(accepted ? { acceptedById: uuid(0x6070), acceptedReason: 'Document court' } : {}),
    },
  ],
});

/** Écritures du parcours du paquet. */
export interface M6PackageCalls {
  assemble: unknown[];
  validate: number;
  accept: unknown[];
  challenge: number;
  sign: unknown[];
  transmit: unknown[];
  reauth: unknown[];
}

/** Intercepte l'API de M6 pour le parcours assemblage, validation, signature et envoi. */
export async function mockM6PackageApi(
  page: Page,
  initial: 'draft' | 'validated' | 'signed' = 'draft',
): Promise<M6PackageCalls> {
  const calls: M6PackageCalls = {
    assemble: [],
    validate: 0,
    accept: [],
    challenge: 0,
    sign: [],
    transmit: [],
    reauth: [],
  };
  const state = { status: initial as string, accepted: false, validated: initial !== 'draft' };
  const view = () =>
    m6PackageViewSchema.parse({
      ...packageBase,
      status: state.status,
      totalBytes: state.status === 'draft' ? 0 : 2048,
      fileCount: state.status === 'draft' ? 0 : 2,
      files: state.status === 'draft' ? [] : files,
      latestValidationRuns: state.validated ? [run(state.accepted)] : [],
      ...(state.status === 'signed'
        ? {
            signatureId: uuid(0x6071),
            lockedAt: '2027-01-15T15:05:00.000Z',
            archiveSha256: 'f'.repeat(64),
          }
        : {}),
    });
  const summary = () => {
    const v = view();
    const {
      files: _f,
      latestValidationRuns: _r,
      topLevelFolder: _t,
      repTemplateVersion: _v,
      ...rest
    } = v;
    return m6PackageSummarySchema.parse(rest);
  };
  await page.route('**/api/v1/m0/esign/reauth/complete', (r) => {
    calls.reauth.push(r.request().postDataJSON());
    return json(r, { challengeId: uuid(0x6080), idToken: 'aaa.bbb.ccc' });
  });
  await page.route('**/api/v1/m6/**', async (r) => {
    const req = r.request();
    const method = req.method();
    const p = new URL(req.url()).pathname.replace('/api/v1/m6', '');
    if (p === '/board') {
      return json(r, {
        items: [
          {
            kind: 'submission',
            id: SUBMISSION,
            label: 'HC_MHPD · M2',
            status: `package_${state.status}`,
            authority: 'HC_MHPD',
            channel: 'CESG_USP',
            dueAt: inHours(6),
            owner: { role: 'regulatory_affairs' },
            nextAction: state.status === 'validated' ? 'sign' : 'assemble',
            href: `/submissions/packages/${PACKAGE}`,
          },
        ],
      });
    }
    if (p === `/packages/${PACKAGE}`) return json(r, view());
    if (p === `/packages/${PACKAGE}/assemble`) {
      calls.assemble.push(req.postDataJSON());
      state.status = 'assembled';
      return json(r, summary());
    }
    if (p === `/packages/${PACKAGE}/validate`) {
      calls.validate += 1;
      state.status = 'validated';
      state.validated = true;
      return json(r, { package: summary(), runs: [run(state.accepted)] });
    }
    if (p === `/packages/${PACKAGE}/findings/${FINDING}/accept`) {
      calls.accept.push(req.postDataJSON());
      state.accepted = true;
      return json(r, { id: FINDING });
    }
    if (p === `/packages/${PACKAGE}/sign-challenge`) {
      calls.challenge += 1;
      return json(r, {
        challengeId: uuid(0x6080),
        targetHash: 'a'.repeat(64),
        meaning: 'submitted',
        statement: { fr: 'Je signe.', en: 'I sign.' },
        expiresAt: inHours(1),
        reauthUrl: 'http://127.0.0.1:1/idp',
      });
    }
    if (p === `/packages/${PACKAGE}/sign` && method === 'POST') {
      calls.sign.push(req.postDataJSON());
      state.status = 'signed';
      return json(r, summary());
    }
    if (p === `/packages/${PACKAGE}/transmit`) {
      calls.transmit.push(req.postDataJSON());
      return json(
        r,
        {
          transmission: m6TransmissionViewSchema.parse({
            id: TRANSMISSION,
            submissionId: SUBMISSION,
            packageId: PACKAGE,
            channel: 'CESG_USP',
            environment: 'production',
            mode: 'package',
            attempt: 1,
            status: 'queued',
            queuedAt: '2027-01-15T15:06:00.000Z',
            initiatedById: uuid(0x6070),
          }),
          directModeGate: { allowed: false, missing: ['enrollment_in_production'] },
        },
        201,
      );
    }
    return json(r, { error: { code: 'NOT_FOUND' } }, 404);
  });
  return calls;
}

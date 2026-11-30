import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

/** Réponses synthétiques de l'API de M8 (générées par les services réels, jeu fixe `fixture-kpi@1`). */
const dir = fileURLToPath(new URL('../../fixtures/m8/', import.meta.url));
export const m8Fixture = <T = unknown>(name: string): T =>
  JSON.parse(readFileSync(`${dir}${name}`, 'utf8')) as T;

interface Summary {
  snapshotId: string;
  pendingId: string;
  reportId: string;
}

export type M8Persona = 'qa' | 'executive';

const QA_PERMISSIONS = [
  'm8.dashboard.read',
  'm8.drilldown.read',
  'm8.export.internal',
  'm8.export.external',
  'm8.definition.read',
  'm8.exec_report.read',
  'm8.snapshot.manage',
];

/** Utilisateur et API de M8 simulés : `qa` (tout) ou `executive` (lecture, petits nombres masqués). */
export async function mockM8Api(page: Page, persona: M8Persona = 'qa') {
  const summary = m8Fixture<Summary>('summary.json');
  const calls: string[] = [];
  await page.route('**/api/v1/m0/me', (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: '019acb00-0000-7000-9000-800000000001',
        email: 'synth-m8@exemple.test',
        displayName: persona === 'qa' ? 'Qualité (synthétique)' : 'Direction (synthétique)',
        locale: 'fr',
        status: 'active',
        isServiceAccount: false,
        roles: [persona === 'qa' ? 'qa' : 'executive_reader'],
        permissions:
          persona === 'qa'
            ? QA_PERMISSIONS
            : ['m8.dashboard.read', 'm8.definition.read', 'm8.exec_report.read'],
        flags: {},
      },
    }),
  );
  await page.route('**/api/v1/m8/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname.replace(/^.*\/api\/v1\/m8/, '');
    calls.push(`${route.request().method()} ${p}${url.search}`);
    const suffix = persona === 'executive' ? '-executive' : '';
    const dash = /^\/dashboards\/(products|protocols|compliance)$/.exec(p);
    if (dash)
      return route.fulfill({ status: 200, json: m8Fixture(`dashboard-${dash[1]}${suffix}.json`) });
    if (p === '/metrics') return route.fulfill({ status: 200, json: m8Fixture('metrics.json') });
    if (p === '/snapshots')
      return route.fulfill({ status: 200, json: m8Fixture('snapshots.json') });
    if (p === '/exec-reports')
      return route.fulfill({ status: 200, json: m8Fixture('exec-reports.json') });
    const snap = /^\/snapshots\/([0-9a-f-]+)$/.exec(p);
    if (snap) return route.fulfill({ status: 200, json: m8Fixture(`snapshot-${snap[1]}.json`) });
    if (p.startsWith('/drilldown/')) {
      return route.fulfill({
        status: 200,
        json: { module: 'm1', href: '/pv/cases?from=2027-01-01&to=2027-02-28' },
      });
    }
    if (p === '/exports' && route.request().method() === 'POST') {
      return route.fulfill({
        status: 201,
        json: {
          exportId: '01900000-0000-7000-8000-000000000e01',
          fileUrl: '/api/v1/m8/exports/01900000-0000-7000-8000-000000000e01/file',
          fileName: 'm8-export-2027-03-01-00000e01.csv',
          sha256: 'a'.repeat(64),
          smallCellApplied: true,
          format: 'csv',
        },
      });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } });
  });
  return { summary, calls };
}

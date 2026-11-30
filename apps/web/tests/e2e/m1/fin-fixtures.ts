// API de M1 simulée pour les écrans du lot « M1 fin 2 » (littérature, doublons, suivis,
// concédants, exports, tableau de bord, mode dégradé…). Réponses JSON synthétiques servies par
// `page.route`, validées côté client par les schémas des contrats. Aucune donnée réelle.
import type { Page, Route } from '@playwright/test';

const id = (n: number) => `019ad700-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
export const FIN_IDS = {
  intake: id(1),
  case: id(2),
  case2: id(3),
  partner: id(4),
  org: id(5),
  duplicate: id(6),
  followUp: id(7),
  exchange: id(8),
  challenge: id(9),
  signature: id(10),
  version: id(11),
};

/** Gestionnaire : `[méthode, fragment d'URL, corps]` ; le premier qui correspond répond. */
export type FinRoute = [method: string, fragment: string, body: unknown, status?: number];

/** Défi de signature dont la réauthentification simulée revient directement sur le callback. */
export function signChallenge(origin: string, locale: string, meaning = 'approved') {
  return {
    challengeId: FIN_IDS.challenge,
    targetHash: 'a'.repeat(64),
    meaning,
    statement: { fr: 'SYNTH énoncé', en: 'SYNTH statement' },
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    reauthUrl: `${origin}/${locale}/pv/sign/callback?state=${FIN_IDS.challenge}&code=SYNTHCODE`,
  };
}

/**
 * Installe des réponses JSON pour `/api/v1/m1/**` (les appels non décrits passent aux autres
 * gestionnaires de la page) et la réauthentification simulée ; renvoie le journal des appels.
 */
export async function mockFin(page: Page, routes: FinRoute[]): Promise<string[]> {
  const calls: string[] = [];
  await page.route('**/api/v1/m0/esign/reauth/complete', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        challengeId: FIN_IDS.challenge,
        idToken: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJTWU5USCJ9.',
      }),
    }),
  );
  await page.route('**/api/v1/m1/**', async (route: Route) => {
    const req = route.request();
    const url = req.url();
    const hit = routes.find(([m, f]) => m === req.method() && url.includes(f));
    if (!hit) return route.fallback();
    calls.push(
      `${req.method()} ${new URL(url).pathname}${new URL(url).search} ${req.postData() ?? ''}`,
    );
    return route.fulfill({
      status: hit[3] ?? 200,
      contentType: 'application/json',
      body: JSON.stringify(hit[2]),
    });
  });
  return calls;
}

/** Réception de littérature : en attente de validité et rattachée à un cas. */
export const LITERATURE_INTAKES = {
  items: [
    {
      id: FIN_IDS.intake,
      intakeNumber: 'BIO-INT-2027-000101',
      channel: 'literature',
      sourceNature: 'unsolicited',
      status: 'incomplete',
      receivedAt: '2027-03-01T05:00:00.000Z',
      awarenessPartyOrgId: FIN_IDS.org,
      summaryFree: { masked: true },
      specialSituations: [],
      createdAt: '2027-03-01T05:00:00.000Z',
    },
    {
      id: id(20),
      intakeNumber: 'BIO-INT-2027-000102',
      channel: 'literature',
      sourceNature: 'unsolicited',
      status: 'linked_new_case',
      receivedAt: '2027-03-02T05:00:00.000Z',
      day0At: '2027-03-02T05:00:00.000Z',
      awarenessPartyOrgId: FIN_IDS.org,
      summaryFree: { masked: true },
      specialSituations: [],
      caseId: FIN_IDS.case,
      createdAt: '2027-03-02T05:00:00.000Z',
    },
  ],
};

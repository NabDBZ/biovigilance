// API de M1 simulée pour Playwright : les requêtes `/api/v1/m1/**` (et la réauthentification de
// M0) interceptées par `page.route` sont servies par les gestionnaires MSW de `tests/m1/handlers`.
import type { Page, Route } from '@playwright/test';
import { getResponse } from 'msw';
import { createM1Handlers, createM1MockState, type M1MockState } from '../../m1/handlers';

/** Installe l'API de M1 simulée sur la page ; renvoie l'état (assertions). */
export async function mockM1Api(page: Page, baseURL: string): Promise<M1MockState> {
  const state = createM1MockState();
  const handlers = createM1Handlers(state, baseURL);
  const serve = async (route: Route) => {
    const req = route.request();
    const body = req.postData();
    const request = new Request(req.url(), {
      method: req.method(),
      headers: req.headers(),
      ...(body !== null && req.method() !== 'GET' ? { body } : {}),
    });
    const res = await getResponse(handlers, request);
    if (!res) return route.fulfill({ status: 404, body: '{}' });
    return route.fulfill({
      status: res.status,
      contentType: 'application/json',
      body: await res.text(),
    });
  };
  await page.route('**/api/v1/m1/**', serve);
  await page.route('**/api/v1/m0/esign/reauth/complete', serve);
  return state;
}

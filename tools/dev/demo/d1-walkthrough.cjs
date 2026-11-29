/* eslint-disable @typescript-eslint/no-require-imports, no-console -- script CLI de démonstration (CommonJS, sortie console voulue) */
// Vérification manuelle de la démo D1 contre la pile `pnpm dev:all` (données synthétiques).
// Parcours : pv_specialist crée et édite une SOP, la soumet ; qa signe « reviewed » ;
// pv_head signe « approved » ; la version devient « signed » avec un PDF/A.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const API = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const OUT = process.env.D1_SHOTS_DIR ?? path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
}

async function login(context, account) {
  const page = await context.newPage();
  await page.goto(`${API}/api/v1/m0/auth/login`);
  await page.locator(`a[href*="login_hint=${account}"]`).click();
  await page.waitForURL(/localhost:3000/, { timeout: 30000 });
  return page;
}

async function signAs(browser, account, docId, meaningLabel) {
  const context = await browser.newContext({ deviceScaleFactor: 1, locale: 'fr-CA' });
  const page = await login(context, account);
  await page.goto(`${WEB}/fr/documents/${docId}`);
  const signLink = page.getByRole('link', { name: new RegExp(`Signer`, 'i') }).first();
  await signLink.waitFor({ timeout: 30000 });
  await signLink.click();
  await page.waitForURL(/\/sign/);
  await page
    .getByRole('button', { name: /Se réauthentifier et signer/ })
    .waitFor({ timeout: 30000 });
  await shot(page, `sign-${account}`);
  await page.getByRole('button', { name: /Se réauthentifier et signer/ }).click();
  // Émetteur OIDC de développement : choisir de nouveau le même compte.
  await page.waitForURL(/127\.0\.0\.1:4100|localhost:4100/, { timeout: 30000 });
  await page.locator(`a[href*="login_hint=${account}"]`).click();
  await page.waitForURL(/sign\/callback|\/documents\//, { timeout: 30000 });
  await page.getByText(/Signé par/).waitFor({ timeout: 30000 });
  await shot(page, `signed-${account}`);
  console.log(`OK signature ${meaningLabel} par ${account}`);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    // 1. Rédaction par pv_specialist.
    const ctxA = await browser.newContext({ deviceScaleFactor: 1, locale: 'fr-CA' });
    const a = await login(ctxA, 'pv_specialist');
    const title = `SOP synthétique D1 ${Date.now()}`;
    const created = await a.request.post(`${API}/api/v1/m0/documents`, {
      data: {
        type: 'sop',
        title,
        module: 'm0',
        language: 'fr',
        classificationCode: 'PV-03-02',
        source: {
          kind: 'generated',
          tiptapJson: {
            type: 'doc',
            content: [
              { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Objet' }] },
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'Procédure fictive de démonstration.' }],
              },
            ],
          },
        },
      },
    });
    if (created.status() !== 201)
      throw new Error(`création ${created.status()} ${await created.text()}`);
    const doc = await created.json();
    console.log('OK création', doc.id);

    await a.goto(`${WEB}/fr/documents`);
    await a.getByText(title).waitFor({ timeout: 30000 });
    await shot(a, 'library');

    await a.goto(`${WEB}/fr/documents/${doc.id}/edit`);
    await a.getByText('Procédure fictive de démonstration.').waitFor({ timeout: 30000 });
    const editor = a.locator('[contenteditable="true"]').first();
    await editor.click();
    await a.keyboard.press('End');
    await a.keyboard.type(' Texte ajouté dans l’éditeur.');
    await a.getByRole('button', { name: 'Enregistrer' }).click();
    await a.getByText(/Enregistré \(révision/).waitFor({ timeout: 30000 });
    console.log('OK enregistrement');
    await shot(a, 'editor');
    await a.getByRole('button', { name: 'Soumettre en revue' }).click();
    await a.getByRole('button', { name: 'Confirmer la soumission' }).click();
    await a.waitForURL(new RegExp(`/documents/${doc.id}$`), { timeout: 30000 }).catch(() => {});
    await a.waitForTimeout(1500);
    await a.goto(`${WEB}/fr/documents/${doc.id}`);
    await shot(a, 'detail-in-review');
    console.log('OK soumission en revue');
    await ctxA.close();

    // 2. Revue par qa, 3. approbation par pv_head.
    await signAs(browser, 'qa', doc.id, 'reviewed');
    await signAs(browser, 'pv_head', doc.id, 'approved');

    // 4. Attendre le rendu PDF/A et l'état « signed ».
    const ctxC = await browser.newContext({ deviceScaleFactor: 1, locale: 'fr-CA' });
    const c = await login(ctxC, 'pv_head');
    let status = '';
    let detail;
    for (let i = 0; i < 60; i++) {
      const r = await c.request.get(`${API}/api/v1/m0/documents/${doc.id}`);
      detail = await r.json();
      status =
        detail?.currentVersion?.status ??
        detail?.versions?.[0]?.status ??
        JSON.stringify(detail).match(/"status":"(\w+)"/)?.[1];
      if (status === 'signed') break;
      await c.waitForTimeout(2000);
    }
    console.log('État final de la version :', status);
    await c.goto(`${WEB}/fr/documents/${doc.id}`);
    await c.waitForTimeout(2000);
    await shot(c, 'detail-signed');
    fs.writeFileSync(path.join(OUT, 'detail.json'), JSON.stringify(detail, null, 2));
    await ctxC.close();
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error('ÉCHEC', e.message);
  process.exit(1);
});

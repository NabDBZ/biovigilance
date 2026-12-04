/* eslint-disable @typescript-eslint/no-require-imports, no-console -- script CLI de documentation (CommonJS, sortie console voulue) */
// Captures d'écran du livret utilisateur (docs/guide/), contre la pile `pnpm dev:all`.
// Données synthétiques seulement. Usage :
//   node tools/dev/demo/guide-captures.cjs            (FR et EN)
//   GUIDE_LOCALES=fr GUIDE_ONLY=08,09 node tools/dev/demo/guide-captures.cjs
//   GUIDE_ONLY=ia node tools/dev/demo/guide-captures.cjs   (chapitre de l'assistant IA seulement,
//     captures 130 à 141 ; active localement le flag de l'assistant avec FakeProvider)
// Sortie : docs/guide/captures/{fr,en}/NN-nom.png (viewport 1440x900, facteur 2, PNG optimisé).
const fs = require('node:fs');
const path = require('node:path');

function load(name, fallbackGlob) {
  try {
    return require(name);
  } catch {
    const root = path.resolve(__dirname, '../../../node_modules/.pnpm');
    const dir = fs.readdirSync(root).find((d) => d.startsWith(fallbackGlob));
    if (!dir) return null;
    return require(path.join(root, dir, 'node_modules', name));
  }
}
const { chromium } = load('playwright', 'playwright@');
const sharp = load('sharp', 'sharp@');

const API = process.env.API_URL ?? 'http://localhost:4000';
const WEB = process.env.WEB_URL ?? 'http://localhost:3000';
const OUT_ROOT = process.env.GUIDE_OUT ?? path.resolve(__dirname, '../../../docs/guide/captures');
const LOCALES = (process.env.GUIDE_LOCALES ?? 'fr,en').split(',');
const ONLY = process.env.GUIDE_ONLY ? process.env.GUIDE_ONLY.split(',') : null;
const SCALE = Number(process.env.GUIDE_SCALE ?? 2);
const MAX_BYTES = 600 * 1024;

function executablePath() {
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
  if (!fs.existsSync(root)) return undefined;
  const dirs = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d));
  for (const d of dirs) {
    const bin = path.join(root, d, 'chrome-linux64', 'chrome');
    if (fs.existsSync(bin)) return bin;
  }
  return undefined;
}

const T = {
  fr: {
    locale: 'fr-CA',
    sign: /Signer\s*:/i,
    reauth: /Se réauthentifier et signer/,
    save: 'Enregistrer',
    saved: /Enregistré \(révision/,
    submit: 'Soumettre en revue',
    confirm: 'Confirmer la soumission',
    signedBy: /Signé par/,
    docTitle: 'SOP synthétique du guide',
    body: 'Procédure fictive de démonstration.',
    added: ' Texte ajouté dans l’éditeur.',
  },
  en: {
    locale: 'en-CA',
    sign: /Sign\s*:/i,
    reauth: /Re-authenticate and sign/,
    save: 'Save',
    saved: /Saved \(revision/,
    submit: 'Submit for review',
    confirm: 'Confirm submission',
    signedBy: /Signed by/,
    docTitle: 'Guide synthetic SOP',
    body: 'Fictitious demonstration procedure.',
    added: ' Text added in the editor.',
  },
};

let browser;
let loc;
let tr;
let outDir;
const report = [];

const wanted = (id) =>
  !ONLY || ONLY.includes(id) || (ONLY.includes('ia') && /^1(3\d|4[01])$/.test(id));

async function settle(page, ms = 1500) {
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

async function go(page, route) {
  // Le serveur de développement Next peut redémarrer sous la charge mémoire : une reprise.
  for (let attempt = 1; ; attempt++) {
    try {
      await page.goto(`${WEB}/${loc}${route}`, { timeout: 90000 });
      break;
    } catch (e) {
      if (attempt >= 3) throw e;
      await page.waitForTimeout(5000);
    }
  }
  await page
    .locator('main')
    .first()
    .waitFor({ timeout: 60000 })
    .catch(() => {});
  await settle(page);
}

async function shot(page, id, name, opts = {}) {
  if (!wanted(id)) return;
  await page.addStyleTag({ content: 'nextjs-portal,[data-nextjs-toast]{display:none!important}' });
  if (!opts.keepScroll) await page.evaluate('window.scrollTo(0, 0)');
  let buf = await page.screenshot(opts.clip ? { clip: opts.clip } : {});
  if (sharp) {
    const small = await sharp(buf).png({ palette: true, quality: 92, effort: 8 }).toBuffer();
    if (small.length < buf.length) buf = small;
  }
  const file = path.join(outDir, `${id}-${name}.png`);
  fs.writeFileSync(file, buf);
  report.push({ file: `${loc}/${id}-${name}.png`, bytes: buf.length });
  console.log(`  ${loc}/${id}-${name}.png ${(buf.length / 1024).toFixed(0)} Ko`);
}

async function login(context, account) {
  const page = await context.newPage();
  await page.goto(`${API}/api/v1/m0/auth/login`);
  await page.locator(`a[href*="login_hint=${account}"]`).click();
  await page.waitForURL(/localhost:3000/, { timeout: 30000 });
  return page;
}

async function as(account, fn) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: SCALE,
    locale: tr.locale,
    timezoneId: 'America/Toronto',
  });
  try {
    const page = await login(context, account);
    await fn(page);
  } finally {
    await context.close();
  }
}

/** Premier lien dont l'adresse correspond à `re`, sur la page `route`. */
async function firstHref(page, route, re) {
  await go(page, route);
  const hrefs = await page.$$eval('main a', (as) => as.map((a) => a.getAttribute('href')));
  const hit = hrefs.find((h) => h && re.test(h));
  return hit ?? null;
}

/** Ouvre le premier élément d'une liste puis capture ; ignore si la liste est vide. */
async function listAndDetail(page, base, re, ids) {
  await go(page, base);
  await shot(page, ids[0], ids[1]);
  const href = await firstHref(page, base, re);
  if (!href) {
    console.log(`  (aucun détail pour ${base})`);
    return;
  }
  await page.goto(`${WEB}${href}`, { timeout: 120000 });
  await settle(page, 2000);
  await shot(page, ids[2], ids[3]);
}

async function signAs(account, docId) {
  await as(account, async (page) => {
    await go(page, `/documents/${docId}`);
    const link = page.getByRole('link', { name: tr.sign }).first();
    await link.waitFor({ timeout: 30000 });
    await link.click();
    await page.waitForURL(/\/sign/);
    await page.getByRole('button', { name: tr.reauth }).waitFor({ timeout: 30000 });
    await settle(page, 800);
    if (account === 'qa') await shot(page, '19', 'signature-reauth');
    await page.getByRole('button', { name: tr.reauth }).click();
    await page.waitForURL(/127\.0\.0\.1:4100|localhost:4100/, { timeout: 30000 });
    if (account === 'qa') await shot(page, '20', 'reauth-fournisseur');
    await page.locator(`a[href*="login_hint=${account}"]`).click();
    await page.waitForURL(/sign\/callback|\/documents\//, { timeout: 30000 });
    await page
      .getByText(/Signé par|Signed by/)
      .first()
      .waitFor({ timeout: 30000 });
    if (!page.url().includes(`/${loc}/`)) {
      // Défaut connu : la page de retour de la signature perd la langue (toujours /fr).
      console.log(`  (retour de signature hors langue : ${page.url().split('?')[0]})`);
      if (account === 'qa') await shot(page, '21b', 'retour-signature-hors-langue');
      await go(page, `/documents/${docId}`);
    }
    await settle(page, 800);
    if (account === 'qa' && loc === 'fr') await shot(page, '21', 'signature-apposee');
  });
}

async function documentsFlow() {
  let docId;
  await as('pv_specialist', async (page) => {
    const title = `${tr.docTitle} ${Date.now()}`;
    const created = await page.request.post(`${API}/api/v1/m0/documents`, {
      data: {
        type: 'sop',
        title,
        module: 'm0',
        language: loc,
        classificationCode: 'PV-03-02',
        source: {
          kind: 'generated',
          tiptapJson: {
            type: 'doc',
            content: [
              { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Objet' }] },
              { type: 'paragraph', content: [{ type: 'text', text: tr.body }] },
            ],
          },
        },
      },
    });
    if (created.status() !== 201) throw new Error(`création ${created.status()}`);
    docId = (await created.json()).id;
    await go(page, '/documents');
    await shot(page, '13', 'documents-liste');
    await go(page, '/documents/new');
    await shot(page, '14', 'document-nouveau');
    await go(page, `/documents/${docId}/edit`);
    await page.getByText(tr.body).waitFor({ timeout: 30000 });
    const editor = page.locator('[contenteditable="true"]').first();
    await editor.click();
    await page.keyboard.press('End');
    await page.keyboard.type(tr.added);
    await page.getByRole('button', { name: tr.save }).click();
    await page.getByText(tr.saved).waitFor({ timeout: 30000 });
    await shot(page, '15', 'editeur');
    await page.getByRole('button', { name: tr.submit }).click();
    await page.getByRole('button', { name: tr.confirm }).waitFor({ timeout: 15000 });
    await shot(page, '16', 'soumettre-en-revue');
    await page.getByRole('button', { name: tr.confirm }).click();
    await page.waitForTimeout(2500);
    await go(page, `/documents/${docId}`);
    await shot(page, '17', 'document-en-revue');
  });
  await as('qa', async (page) => {
    await go(page, '');
    await shot(page, '24', 'accueil-a-signer');
    await go(page, '/tasks');
    await shot(page, '10', 'taches');
    await page
      .getByRole('tab')
      .nth(1)
      .click()
      .catch(() => {});
    await settle(page, 1500);
    await shot(page, '25', 'taches-files-roles');
    await go(page, '/deadlines');
    await shot(page, '11', 'echeances');
  });
  await signAs('qa', docId);
  await signAs('pv_head', docId);
  await as('pv_head', async (page) => {
    for (let i = 0; i < 60; i++) {
      const r = await page.request.get(`${API}/api/v1/m0/documents/${docId}`);
      if (/"status":"signed"/.test(await r.text())) break;
      await page.waitForTimeout(2000);
    }
    await go(page, `/documents/${docId}`);
    await page.waitForTimeout(1500);
    await shot(page, '22', 'document-signe');
  });
}

// ───────────── Chapitre « Assistant de rédaction IA du rapport annuel (RSA) » ─────────────
// Démonstration locale seulement : RSA fictifs `BIO-ASR-2026-9001` (FR) et `-9002` (EN) créés par
// `pnpm dev:all` (étape IA de `tools/dev/src/demo-data.ts`), sources synthétiques, FakeProvider.

const AI_REPORT = { fr: 'BIO-ASR-2026-9001', en: 'BIO-ASR-2026-9002' };
const AI_IDS = /^1(3\d|4[01])$/;
const aiWanted = () => !ONLY || ONLY.includes('ia') || ONLY.some((id) => AI_IDS.test(id));
const i18n = (l, ns) =>
  require(path.resolve(__dirname, `../../../packages/i18n/messages/${l}/${ns}.json`));
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Appel JSON de l'API avec la session du navigateur (cookies) ; erreur si non 2xx. */
async function apiJson(page, method, route, data) {
  const res = await page.request.fetch(`${API}/api/v1${route}`, {
    method,
    ...(data !== undefined ? { data } : {}),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status() >= 300) {
    throw new Error(`${method} ${route} → ${res.status()} ${JSON.stringify(body).slice(0, 300)}`);
  }
  return body;
}

/**
 * Active l'assistant **localement** par le mécanisme prévu : demandes de changement de
 * configuration proposées par admin_system et approuvées par qa (deux personnes). Fournisseur
 * `fake` (FakeProvider) : aucun appel à un modèle. Les valeurs par défaut du dépôt ne changent pas.
 */
async function enableAiLocally() {
  const changes = [
    ['m2.ai.provider', 'fake'],
    ['m2.ai.tokens.max_per_report', 1000000],
    ['m2.ai.tokens.max_per_month', 10000000],
    ['m2.ai.asr_drafting.enabled', true],
  ];
  const ids = [];
  await as('admin_system', async (page) => {
    for (const [key, proposed] of changes) {
      try {
        const c = await apiJson(page, 'POST', '/m0/config-changes', {
          target: { kind: 'flag', key },
          proposed,
          reason: 'Démonstration locale du guide : FakeProvider, données synthétiques',
        });
        ids.push(c.id);
      } catch (e) {
        console.log(`  (changement ${key} non proposé : ${e.message.slice(0, 120)})`);
      }
    }
  });
  await as('qa', async (page) => {
    for (const id of ids) {
      await apiJson(page, 'POST', `/m0/config-changes/${id}/approve`, {
        reason: 'Approbation locale de démonstration (FakeProvider)',
      });
    }
  });
}

async function aiReportId(page) {
  const list = await apiJson(page, 'GET', '/m2/reports');
  const r = (list.items ?? []).find((x) => x.number === AI_REPORT[loc]);
  if (!r) throw new Error(`RSA de démonstration absent : ${AI_REPORT[loc]} (pnpm dev:all)`);
  return r;
}

/**
 * Ce que les personnes font dans l'éditeur pour les sections non capturées : accepter les
 * suggestions de l'assistant, puis compléter les champs sans donnée (nom de la substance au lieu
 * de son identifiant, « à justifier » remplacé par une justification fictive).
 */
function completeDraft(node, substanceId, name, markers, filler) {
  const out = { ...node };
  if (Array.isArray(node.marks)) {
    out.marks = node.marks.filter((m) => m.type !== 'insertion');
    if (out.marks.length === 0) delete out.marks;
  }
  if (typeof node.text === 'string') {
    let t = node.text.split(substanceId).join(name);
    for (const m of markers) t = t.split(m).join(filler);
    out.text = t;
  }
  if (Array.isArray(node.content)) {
    out.content = node.content
      .filter((c) => !(c.marks ?? []).some((m) => m.type === 'deletion'))
      .map((c) => completeDraft(c, substanceId, name, markers, filler));
  }
  return out;
}

function citationsOf(node, acc = []) {
  for (const m of node.marks ?? []) if (m.type === 'citation') acc.push(m.attrs);
  for (const c of node.content ?? []) citationsOf(c, acc);
  return acc;
}

async function aiFlow() {
  const m2 = i18n(loc, 'm2');
  const core = i18n(loc, 'core');
  const ar = m2.ai_review;
  const viewerT = m2.ai_draft.sources.viewer;
  const markers = [i18n('fr', 'm2').ai_draft.to_justify, i18n('en', 'm2').ai_draft.to_justify];
  const filler =
    loc === 'fr'
      ? 'sans objet (démonstration synthétique)'
      : 'not applicable (synthetic demonstration)';
  let report;
  let reviewView;
  await as('pv_specialist', async (page) => {
    report = await aiReportId(page);
    const route = `/m2/reports/${report.id}`;
    await go(page, route);
    const panel = page.getByTestId('ai-review');
    await panel.waitFor({ timeout: 60000 });
    await panel.scrollIntoViewIfNeeded();
    await shot(page, '130', 'ia-assistant', { keepScroll: true });
    // 1. Choisir les sources : l'avis de rappel n'est pas pertinent ici, il est décoché.
    await panel.getByRole('button', { name: ar.prepare }).click();
    const dialog = page.getByRole('dialog', { name: ar.sources.title });
    await dialog.getByRole('checkbox').first().waitFor({ timeout: 30000 });
    await dialog.getByRole('checkbox', { name: /SYN-01/ }).uncheck();
    await settle(page, 500);
    await shot(page, '131', 'ia-choix-sources');
    await dialog.getByRole('button', { name: ar.sources.confirm }).click();
    await page.getByTestId('ai-run-state').waitFor({ timeout: 30000 });
    await settle(page, 300);
    await page.getByTestId('ai-run-state').scrollIntoViewIfNeeded();
    await shot(page, '132', 'ia-progression', { keepScroll: true });
    // 2. Suivre la progression (le travailleur exécute la file toutes les 30 s).
    const done = new RegExp(esc(ar.progress.runStates.completed));
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(5000);
      await page.reload();
      await settle(page, 1000);
      const state = page.getByTestId('ai-run-state');
      if ((await state.count()) && done.test(await state.innerText())) break;
    }
    await shot(page, '133', 'ia-brouillon-pret', { keepScroll: true });
    // 3. Section 6.5 : suggestions, sources citées, liste de contrôle.
    await page.getByRole('button', { name: /6\.5/ }).first().click();
    await settle(page, 1000);
    const section = page.getByTestId('ai-section-review');
    await section.scrollIntoViewIfNeeded();
    await shot(page, '134', 'ia-section', { keepScroll: true });
    // 4. Ouvrir une citation dans la visionneuse (page, fil de section, intégrité).
    const cite = page
      .getByTestId('ai-sources-panel')
      .getByRole('button')
      .filter({ hasText: /§/ })
      .first();
    await cite.click();
    const viewer = page.getByRole('dialog').filter({ has: page.getByTestId('integrity') });
    await viewer.getByTestId('integrity').waitFor({ timeout: 60000 });
    await viewer
      .locator('.textLayer .bv-passage-mark')
      .first()
      .waitFor({ timeout: 60000 })
      .catch(() => {});
    await settle(page, 1500);
    // Haut de la visionneuse : titre, fil de section, page et intégrité, puis la page surlignée.
    await viewer.getByTestId('section-trail').evaluate((el) => {
      for (let n = el.parentElement; n; n = n.parentElement) n.scrollTop = 0;
    });
    await settle(page, 500);
    await shot(page, '135', 'ia-visionneuse', { keepScroll: true });
    await page.keyboard.press('Escape');
    await settle(page, 500);
    // 5. Régénérer une section avec une consigne (formulaire seulement).
    await section.getByRole('button', { name: ar.regenerate.button }).click();
    await section.getByLabel(ar.regenerate.label).fill(loc === 'fr' ? 'Plus court.' : 'Shorter.');
    await settle(page, 500);
    await section.getByLabel(ar.regenerate.label).scrollIntoViewIfNeeded();
    await shot(page, '136', 'ia-regenerer', { keepScroll: true });
    await section.getByRole('button', { name: ar.regenerate.cancel }).click();
    // 6. Éditeur : suggestions de l'assistant à accepter ou refuser.
    await section.getByRole('link', { name: ar.actions.openEditor }).click();
    const suggestions = page.getByTestId('suggestions');
    await suggestions.waitFor({ timeout: 60000 });
    await settle(page, 1500);
    await page.mouse.move(5, 5);
    await suggestions.scrollIntoViewIfNeeded();
    await settle(page, 500);
    await shot(page, '137', 'ia-editeur-suggestions', { keepScroll: true });

    // Le reste du travail de relecture, fait par la même personne, sans capture : accepter les
    // suggestions, compléter les champs, ouvrir chaque citation (comme dans la visionneuse).
    const doc = await apiJson(page, 'GET', `/m0/documents/${report.documentId}`);
    const vid = doc.currentVersion.id;
    const content = await apiJson(page, 'GET', `/m0/document-versions/${vid}/content`);
    const name = loc === 'fr' ? 'velquorastat' : 'velquorastat';
    const tiptapJson = completeDraft(content.tiptapJson, report.substanceId, name, markers, filler);
    await apiJson(page, 'PUT', `/m0/document-versions/${vid}/content`, {
      tiptapJson,
      revision: content.revision,
    });
    for (const c of citationsOf(tiptapJson)) {
      await apiJson(page, 'POST', `/m2/reports/${report.id}/ai-review/citations/opened`, {
        passageId: c.passageId ?? null,
        sourceDocumentId: c.sourceDocumentId ?? null,
        sourceType: c.sourceType,
        sha256: c.sha256,
      });
    }
    reviewView = await apiJson(page, 'GET', `/m2/reports/${report.id}/ai-review`);
    for (const s of reviewView.sections.filter((x) => x.status && x.sectionId !== 'asr.6.5')) {
      for (const status of ['in_review', 'reviewed']) {
        await apiJson(
          page,
          'POST',
          `/m2/reports/${report.id}/ai-review/sections/${s.sectionId}/status`,
          { status },
        ).catch((e) => console.log(`  (${s.sectionId} ${status} : ${e.message.slice(0, 160)})`));
      }
    }
    // 7. Relue (section 6.5, à l'écran).
    await go(page, route);
    await page.getByRole('button', { name: /6\.5/ }).first().click();
    await settle(page, 800);
    const start = section.getByRole('button', { name: ar.actions.startReview });
    if (await start.count()) {
      await start.click();
      await settle(page, 1200);
    }
    await section.getByRole('button', { name: ar.actions.markReviewed }).click();
    await settle(page, 1500);
    await section.scrollIntoViewIfNeeded();
    await shot(page, '138', 'ia-relue', { keepScroll: true });
  });

  await as('qa', async (page) => {
    const route = `/m2/reports/${report.id}`;
    // QA des autres sections (même liste de contrôle, sans capture).
    for (const s of reviewView.sections.filter((x) => x.status && x.sectionId !== 'asr.6.5')) {
      await apiJson(
        page,
        'POST',
        `/m2/reports/${report.id}/ai-review/sections/${s.sectionId}/status`,
        {
          status: 'qa_done',
          confirmedItems: s.checklist.map((c) => c.code),
        },
      ).catch((e) => console.log(`  (${s.sectionId} qa_done : ${e.message.slice(0, 200)})`));
    }
    await go(page, route);
    await page.getByRole('button', { name: /6\.5/ }).first().click();
    await settle(page, 800);
    const section = page.getByTestId('ai-section-review');
    for (const box of await section.getByTestId('ai-qa-checklist').getByRole('checkbox').all()) {
      await box.check();
    }
    await settle(page, 500);
    await section.getByTestId('ai-qa-checklist').scrollIntoViewIfNeeded();
    await shot(page, '139', 'ia-liste-qa', { keepScroll: true });
    await section.getByRole('button', { name: ar.actions.markQa }).click();
    await settle(page, 2000);
    await go(page, route);
    const gate = page.getByTestId('ai-gate');
    await gate.scrollIntoViewIfNeeded();
    await shot(page, '140', 'ia-barriere-levee', { keepScroll: true });
    await page.getByTestId('ai-disclosure').scrollIntoViewIfNeeded();
    const box = await page.getByTestId('ai-disclosure').boundingBox();
    if (box) {
      await shot(page, '141', 'ia-mention-signatures', {
        keepScroll: true,
        clip: {
          x: 0,
          y: Math.max(0, box.y - 120),
          width: 1440,
          height: Math.min(900, box.height + 240),
        },
      });
    }
  });
}

async function run() {
  // Chapitre de l'assistant IA seulement (captures 130 à 141).
  if (ONLY && ONLY.every((id) => id === 'ia' || AI_IDS.test(id))) return aiFlow();
  // Reprise partielle : seulement le parcours documentaire (captures 13 à 22).
  const docsOnly = ONLY && ONLY.every((id) => /^(1[3-9]|2[0-2])b?$/.test(id));
  if (docsOnly) return documentsFlow();
  // 01-02 : avant la connexion.
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: SCALE,
      locale: tr.locale,
    });
    const page = await context.newPage();
    await go(page, '');
    await shot(page, '01', 'accueil-deconnecte', {
      clip: { x: 0, y: 0, width: 1440, height: 330 },
    });
    await page.goto(`${API}/api/v1/m0/auth/login`);
    await page.waitForLoadState('domcontentloaded');
    await shot(page, '02', 'choix-compte');
    await context.close();
  }

  await as('pv_specialist', async (page) => {
    await go(page, '');
    await shot(page, '03', 'accueil');
    await shot(page, '04', 'en-tete', { clip: { x: 0, y: 0, width: 1440, height: 66 } });
    await shot(page, '08', 'barre-laterale', { clip: { x: 0, y: 66, width: 290, height: 834 } });
    await page.keyboard.press('Control+k');
    await page.keyboard.type('SYNTH');
    await page.waitForTimeout(1500);
    await shot(page, '05', 'recherche-globale');
    await page.keyboard.press('Escape');
    await page
      .getByRole('button', { name: /Utilisateur|User menu/ })
      .first()
      .click();
    await page.waitForTimeout(800);
    await shot(page, '06', 'menu-utilisateur');
    await page.keyboard.press('Escape');
    await go(page, '/notifications');
    await shot(page, '12', 'notifications');
  });

  await documentsFlow();

  await as('qa', async (page) => {
    await go(page, '');
    await page.setViewportSize({ width: 1440, height: 1300 });
    await shot(page, '09', 'barre-laterale-qualite', {
      clip: { x: 0, y: 66, width: 290, height: 1234 },
    });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await as('pv_specialist', async (page) => {
    await go(page, '/search?q=SOP');
    await page.locator('main input[type="search"], main input[type="text"]').first().fill('SOP');
    await page.keyboard.press('Enter');
    await settle(page, 2500);
    await shot(page, '23', 'recherche');
    // M1
    await listAndDetail(page, '/pv/cases', /\/pv\/cases\/[0-9a-f-]{36}$/, [
      '30',
      'cas-liste',
      '31',
      'cas-detail',
    ]);
    for (const [n, idx, name] of [
      ['37', 2, 'cas-onglet-triage'],
      ['38', 5, 'cas-onglet-revue'],
      ['39', 6, 'cas-onglet-e2b'],
    ]) {
      const href = await firstHref(page, '/pv/cases', /\/pv\/cases\/[0-9a-f-]{36}$/);
      if (!href) break;
      await page.goto(`${WEB}${href}`, { timeout: 120000 });
      await settle(page, 1500);
      await page
        .getByRole('tab')
        .nth(idx)
        .click()
        .catch(() => {});
      await settle(page, 1200);
      await shot(page, n, name);
    }
    await go(page, '/pv/intake');
    await shot(page, '32', 'reception');
    await go(page, '/pv/dashboard');
    await shot(page, '33', 'cas-tableau-de-bord');
    await go(page, '/pv/exports');
    await shot(page, '34', 'cas-exports');
    await go(page, '/pv/fallback');
    await shot(page, '35', 'cas-mode-degrade');
    await go(page, '/pv/partners');
    await shot(page, '36', 'cas-concedants');
    // M2
    await go(page, '/m2');
    await shot(page, '40', 'm2-tableau-de-bord');
    await go(page, '/m2/foreign-watch');
    await shot(page, '41', 'm2-veille-etrangere');
    // M3
    await go(page, '/m3');
    await shot(page, '50', 'm3-tableau-de-bord');
    await listAndDetail(page, '/m3/strategies', /\/m3\/strategies\/[0-9a-f-]{36}$/, [
      '51',
      'm3-strategies',
      '52',
      'm3-strategie',
    ]);
    await go(page, '/m3/runs');
    await shot(page, '53', 'm3-executions');
    await go(page, '/m3/screening/l1');
    await shot(page, '54', 'm3-tri-niveau-1');
    // M4
  });

  await as('qa', async (page) => {
    await go(page, '/m4');
    await shot(page, '60', 'm4-tableau-de-bord');
    await go(page, '/m4/complaints');
    await shot(page, '61', 'm4-plaintes');
    await go(page, '/m4/shortages');
    await shot(page, '62', 'm4-penuries');
    await go(page, '/m4/rsd');
    await shot(page, '63', 'm4-rsd');
    await go(page, '/quality');
    await shot(page, '90', 'm7-qualite');
    for (const [n, s] of [
      ['91', 'validation'],
      ['92', 'changes'],
      ['93', 'deviations'],
      ['94', 'capa'],
      ['95', 'sops'],
    ]) {
      await go(page, `/quality/${s}`);
      await shot(page, n, `m7-${s}`);
    }
    await go(page, '/stats');
    await shot(page, '100', 'm8-statistiques');
    await go(page, '/stats/compliance');
    await shot(page, '101', 'm8-conformite');
    await go(page, '/stats/definitions');
    await shot(page, '102', 'm8-definitions');
    await go(page, '/privacy');
    await shot(page, '110', 'confidentialite');
    await go(page, '/audit');
    await shot(page, '111', 'piste-audit');
    await go(page, '/inspection');
    await shot(page, '112', 'espace-inspecteur');
    await go(page, '/admin/config');
    await shot(page, '120', 'admin-parametres');
    await go(page, '/admin/system');
    await shot(page, '121', 'admin-systeme');
    await go(page, '/admin/templates');
    await shot(page, '122', 'admin-gabarits');
    await go(page, '/admin/retention');
    await shot(page, '123', 'admin-conservation');
    await go(page, '/imports');
    await shot(page, '124', 'reprise-historique');
  });

  await as('regulatory_affairs', async (page) => {
    await go(page, '/registration');
    await shot(page, '70', 'm5-homologations');
    await go(page, '/timeline');
    await shot(page, '71', 'm5-ligne-du-temps');
    await go(page, '/watch/alerts');
    await shot(page, '72', 'm5-alertes');
    await go(page, '/regulatory');
    await shot(page, '73', 'm5-veille-reglementaire');
    await go(page, '/reporting');
    await shot(page, '74', 'm5-rapport-mensuel');
    await go(page, '/submissions');
    await shot(page, '80', 'm6-suivi');
    await go(page, '/submissions/queue');
    await shot(page, '81', 'm6-file');
    await go(page, '/submissions/dossiers');
    await shot(page, '82', 'm6-dossiers');
    await go(page, '/submissions/transmissions');
    await shot(page, '83', 'm6-transmissions');
    await go(page, '/referentials');
    await shot(page, '125', 'referentiels');
  });

  await as('qa', async (page) => {
    await go(page, '/m4/complaints/new');
    await shot(page, '64', 'm4-nouvelle-plainte');
    await go(page, '/m4/hha/new');
    await shot(page, '65', 'm4-nouvelle-ers');
    await go(page, '/m4/forecast');
    await shot(page, '66', 'm4-prevision');
    await go(page, '/m2/inspection');
    await shot(page, '42', 'm2-paquet-inspection');
    await go(page, '/m3/period-summary');
    await shot(page, '55', 'm3-synthese-periode');
    await go(page, '/stats/products');
    await shot(page, '103', 'm8-produits');
    await go(page, '/stats/snapshots');
    await shot(page, '104', 'm8-instantanes');
  });

  await as('qp_rsd', async (page) => {
    await go(page, '/m4/rsd/new');
    await shot(page, '67', 'm4-nouvel-incident-rsd');
    await go(page, '/m4/rsd/registers');
    await shot(page, '68', 'm4-registres-rsd');
  });

  await as('regulatory_affairs', async (page) => {
    await go(page, '/registration');
    const auth = await firstHref(
      page,
      '/registration',
      /\/registration\/authorizations\/[0-9a-f-]{36}/,
    );
    if (auth) {
      await page.goto(`${WEB}${auth}`, { timeout: 120000 });
      await settle(page, 2000);
      await shot(page, '75', 'm5-autorisation');
    }
    await go(page, '/submissions/enrollments');
    await shot(page, '84', 'm6-demarches-externes');
    await go(page, '/submissions/outages');
    await shot(page, '85', 'm6-pannes');
    await go(page, '/submissions/reconciliation');
    await shot(page, '86', 'm6-rapprochement');
    await go(page, '/submissions/dashboard');
    await shot(page, '87', 'm6-tableau-de-bord');
    const prod = await firstHref(page, '/referentials', /\/referentials\/product\/[0-9a-f-]{36}/);
    if (prod) {
      await page.goto(`${WEB}${prod}`, { timeout: 120000 });
      await settle(page, 2000);
      await shot(page, '127', 'referentiel-fiche');
    }
  });

  await as('read_only_auditor', async (page) => {
    await go(page, '');
    await shot(page, '113', 'accueil-inspecteur');
    await go(page, '/audit');
    await shot(page, '114', 'piste-audit-lecture-seule');
  });

  await as('privacy_officer', async (page) => {
    await go(page, '');
    await shot(page, '115', 'accueil-confidentialite');
    await go(page, '/quality/privacy');
    await shot(page, '116', 'loi-25');
  });

  await as('admin_system', async (page) => {
    await go(page, '/admin/users');
    await shot(page, '126', 'admin-utilisateurs');
  });

  await aiFlow();
}

(async () => {
  browser = await chromium.launch({ executablePath: executablePath() });
  try {
    for (const l of LOCALES) {
      loc = l;
      tr = T[l];
      if (aiWanted() && l === LOCALES[0]) await enableAiLocally();
      outDir = path.join(OUT_ROOT, l);
      fs.mkdirSync(outDir, { recursive: true });
      console.log(`== ${l}`);
      await run();
    }
    const total = report.reduce((s, r) => s + r.bytes, 0);
    const big = report.filter((r) => r.bytes > MAX_BYTES);
    console.log(
      `${report.length} captures, ${(total / 1048576).toFixed(1)} Mo ; > 600 Ko : ${big.length}`,
    );
    for (const b of big) console.log(`  ${b.file} ${(b.bytes / 1024).toFixed(0)} Ko`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error('ÉCHEC', e.message);
  process.exit(1);
});

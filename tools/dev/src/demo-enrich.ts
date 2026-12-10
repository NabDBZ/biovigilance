/**
 * `pnpm demo:enrich` — enrichit la démonstration locale contre une pile `pnpm dev:all` **déjà en
 * marche** (API `API_URL`, défaut `http://localhost:4000`), sans navigateur :
 *
 * 1. active l'assistant de rédaction IA **localement** avec FakeProvider (demandes de changement
 *    de flags proposées par `admin_system`, approuvées par `qa` ; les valeurs par défaut du dépôt
 *    ne changent pas) ;
 * 2. crée des données de démonstration **SYNTHÉTIQUES** (repère `DEMO-ENRICH`) par l'API réelle,
 *    à plusieurs stades, dans M0 à M7 (M6 : soumissions issues des parcours de M1) ;
 * 3. complète le profil de l'entreprise M6 avec un numéro de compagnie REP **fictif**.
 *
 * Connexion par le parcours OIDC de développement (pot à témoins, `http-session.ts`) ; les
 * signatures passent par la réauthentification de l'émetteur de développement (MFA simulée).
 * Idempotent : un second passage ne recrée rien (`demo-enrich-core.ts`). Aucune écriture SQL,
 * aucune donnée réelle, aucune transmission réelle (M6 vers le simulateur local).
 *
 * Variables : `API_URL` (défaut `http://localhost:4000`), `WEB_URL` (origine du web pour la
 * protection CSRF, défaut `http://localhost:3000`), `DEMO_ENRICH_ONLY` (modules séparés par des
 * virgules, ex. `IA,M6`).
 *
 * @packageDocumentation
 */
import {
  EnrichContext,
  listAll,
  runItems,
  summarize,
  type EnrichRefs,
  type ProductRef,
  type SubstanceRef,
} from './demo-enrich-core.js';
import { enrichItems } from './demo-enrich-items.js';
import { SessionPool, type HttpSession } from './http-session.js';

const out = (text: string) => void process.stdout.write(`${text}\n`);

/** Référentiels synthétiques (produits, présentations, substances) lus par l'API. */
export async function loadRefs(session: HttpSession): Promise<EnrichRefs> {
  const products = await listAll<ProductRef>(session, '/m0/referentials/product');
  const substances = await listAll<SubstanceRef>(session, '/m0/referentials/substance');
  return { products, substances };
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('demo:enrich interdit en production');
  const apiUrl = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
  const webOrigin = new URL(process.env.WEB_URL ?? 'http://localhost:3000').origin;
  const health = await fetch(`${apiUrl}/api/v1/health`).catch(() => undefined);
  if (!health || health.status >= 500) {
    throw new Error(`API injoignable sur ${apiUrl} : lancer d'abord « pnpm dev:all »`);
  }
  const pool = new SessionPool({ apiUrl, webOrigin });
  const refs = await loadRefs(await pool.as('regulatory_affairs'));
  const ctx = new EnrichContext(pool, refs);
  const only = (process.env.DEMO_ENRICH_ONLY ?? '')
    .split(',')
    .map((m) => m.trim().toUpperCase())
    .filter(Boolean);
  const items = enrichItems().filter((i) => only.length === 0 || only.includes(i.module));
  out(`[demo:enrich] ${apiUrl} : ${items.length} éléments SYNTHÉTIQUES (repère DEMO-ENRICH)`);
  const outcomes = await runItems(ctx, items, out);
  out('[demo:enrich] résumé :');
  for (const line of summarize(outcomes)) out(`  ${line}`);
  const failed = outcomes.filter((o) => o.outcome === 'failed').length;
  if (failed > 0) {
    out(`[demo:enrich] ${failed} élément(s) en échec : relancer la commande les retente.`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(`[demo:enrich] échec : ${error instanceof Error ? error.message : 'erreur'}`);
  process.exit(1);
});

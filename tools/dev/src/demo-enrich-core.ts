/**
 * Socle de `pnpm demo:enrich` : contexte (sessions par compte, référentiels), repères
 * d'idempotence et exécution des éléments de démonstration.
 *
 * **Idempotence.** Chaque élément a une clé stable (ex. `M2-SIG-03`) :
 *
 * - quand l'entité a un texte visible (titre, notes, description non personnelle), le texte porte
 *   le repère `DEMO-ENRICH <clé>` ({@link enrichLabel}) et l'élément est présent si une liste de
 *   l'API contient ce repère ;
 * - quand le texte est masqué (PII : réceptions M1, plaintes M4), l'horodatage métier que le script
 *   choisit (jour 0, réception) porte une **empreinte** : secondes = 41 et millisecondes = numéro de
 *   l'élément ({@link stampedInstant}, {@link hasStamp}). Le script ne relit aucune PII.
 *
 * Un élément présent n'est jamais recréé ni avancé (pas de reprise partielle) ; un élément en échec
 * n'arrête pas les suivants.
 *
 * @packageDocumentation
 */
import { DEMO_MARK } from './demo-data.js';
import { ApiCallError, type HttpSession, type SessionPool } from './http-session.js';

/** Repère des données créées par `demo:enrich` (en plus de `SYNTHÉTIQUE`). */
export const ENRICH_MARK = 'DEMO-ENRICH';

/** Libellé marqué d'un élément : `SYNTHÉTIQUE — DEMO-ENRICH <clé> — <texte>`. */
export function enrichLabel(key: string, text: string): string {
  return `${DEMO_MARK} — ${ENRICH_MARK} ${key} — ${text}`;
}

/** Repère recherché dans les listes pour une clé (`DEMO-ENRICH <clé> `). */
export function enrichTag(key: string): string {
  return `${ENRICH_MARK} ${key} `;
}

/** Vrai si l'une des valeurs (sérialisées en JSON) porte le repère de la clé. */
export function containsTag(values: readonly unknown[], key: string): boolean {
  const tag = enrichTag(key);
  return values.some((v) => JSON.stringify(v).includes(tag));
}

/** Secondes de l'empreinte d'horodatage. */
export const STAMP_SECONDS = 41;

/**
 * Instant marqué : `now − hoursAgo`, tronqué à la minute, secondes = 41, millisecondes = `index`
 * (1 à 999). Sert de repère quand le texte de l'entité est masqué.
 */
export function stampedInstant(now: Date, hoursAgo: number, index: number): string {
  if (!Number.isInteger(index) || index < 1 || index > 999) {
    throw new RangeError('index d’empreinte entre 1 et 999');
  }
  const t = new Date(now.getTime() - hoursAgo * 3_600_000);
  t.setUTCSeconds(STAMP_SECONDS, index);
  return t.toISOString();
}

/** Vrai si l'instant porte l'empreinte `index`. */
export function hasStamp(iso: unknown, index: number): boolean {
  if (typeof iso !== 'string') return false;
  const t = new Date(iso);
  return (
    !Number.isNaN(t.getTime()) &&
    t.getUTCSeconds() === STAMP_SECONDS &&
    t.getUTCMilliseconds() === index
  );
}

/** Date civile (AAAA-MM-JJ, UTC) décalée de `days` jours. */
export function isoDate(now: Date, days = 0): string {
  return new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Instant décalé de `hours` heures (négatif : passé). */
export function isoIn(now: Date, hours: number): string {
  return new Date(now.getTime() + hours * 3_600_000).toISOString();
}

/** Égalité profonde de valeurs JSON (valeurs de flags). */
export function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Identifiant d'une réponse JSON (erreur explicite s'il manque). */
export function idOf(body: unknown, what = 'réponse'): string {
  const id = (body as { id?: unknown } | null)?.id;
  if (typeof id !== 'string') throw new Error(`${what} sans identifiant`);
  return id;
}

/** Présentation du référentiel. */
export interface PresentationRef {
  id: string;
  productId: string;
  din?: string;
  strength?: string;
}

/** Produit du référentiel. */
export interface ProductRef {
  id: string;
  brandName: string;
  substanceIds: string[];
  licensorPartnerId?: string;
  presentations: PresentationRef[];
}

/** Substance du référentiel. */
export interface SubstanceRef {
  id: string;
  innFr: string;
  innEn?: string;
  rsdSchedule?: string;
}

/** Référentiels synthétiques lus par l'API. */
export interface EnrichRefs {
  products: ProductRef[];
  substances: SubstanceRef[];
}

/** Contexte d'exécution des éléments. */
export class EnrichContext {
  private readonly ids = new Map<string, string>();
  /** Valeurs partagées entre éléments d'un même passage (ex. identifiants de lots). */
  readonly memo = new Map<string, unknown>();

  constructor(
    readonly pool: SessionPool,
    readonly refs: EnrichRefs,
    readonly now: Date = new Date(),
  ) {}

  as(account: string): Promise<HttpSession> {
    return this.pool.as(account);
  }

  /** Identifiant d'utilisateur du compte (`GET /m0/me`). */
  async userId(account: string): Promise<string> {
    let id = this.ids.get(account);
    if (!id) {
      id = idOf(await (await this.as(account)).ok('GET', '/m0/me'), 'GET /m0/me');
      this.ids.set(account, id);
    }
    return id;
  }

  /** Produit du référentiel par nom commercial (préfixe), sinon erreur. */
  product(brandPrefix: string): ProductRef {
    const p = this.refs.products.find((x) => x.brandName.startsWith(brandPrefix));
    if (!p || p.presentations.length === 0) {
      throw new Error(`produit synthétique absent du référentiel : ${brandPrefix}`);
    }
    return p;
  }

  /** Présentation `index` du produit (défaut : la première ; repli sur la première). */
  presentation(brandPrefix: string, index = 0): PresentationRef {
    const list = this.product(brandPrefix).presentations;
    const p = list[index] ?? list[0];
    if (!p) throw new Error(`présentation absente : ${brandPrefix}`);
    return p;
  }

  /** Substance par DCI française, sinon erreur. */
  substance(innFr: string): SubstanceRef {
    const s = this.refs.substances.find((x) => x.innFr === innFr);
    if (!s) throw new Error(`substance synthétique absente du référentiel : ${innFr}`);
    return s;
  }
}

/** Lit toutes les pages d'une liste (`items`, `nextCursor`), ou un tableau brut. */
export async function listAll<T = Record<string, unknown>>(
  session: HttpSession,
  path: string,
  paged = true,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const url = paged
      ? `${path}${sep}limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
      : path;
    const body = await session.ok<unknown>('GET', url);
    if (Array.isArray(body)) return body as T[];
    const b = body as { items?: T[]; nextCursor?: string | null };
    out.push(...(b.items ?? []));
    if (!paged || !b.nextCursor) break;
    cursor = b.nextCursor;
  }
  return out;
}

/**
 * Signature d'une entité de module : défi (`challengePath`, calculé côté serveur) puis appel
 * signé (`path`) avec `{ ...body, esign }`, au nom du même compte (réauthentification de
 * l'émetteur de développement).
 */
export async function signedCall<T = Record<string, unknown>>(
  session: HttpSession,
  challengePath: string,
  challengeBody: unknown,
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  const challenge = await session.ok<{ challengeId: string; reauthUrl: string }>(
    'POST',
    challengePath,
    challengeBody,
  );
  const esign = await session.esignProof(challenge);
  return session.ok<T>('POST', path, { ...body, esign });
}

/** Signe l'étape d'une version de document M0 (`POST /m0/esign/challenges` puis `signatures`). */
export async function signDocumentStep(
  session: HttpSession,
  versionId: string,
  step: { id: string; meaning: string },
): Promise<void> {
  const challenge = await session.ok<{ challengeId: string; reauthUrl: string }>(
    'POST',
    '/m0/esign/challenges',
    {
      target: { kind: 'document_version', documentVersionId: versionId },
      meaning: step.meaning,
      stepId: step.id,
    },
  );
  await session.ok('POST', '/m0/esign/signatures', await session.esignProof(challenge));
}

/** Attente bornée d'une condition (scrutation). */
export async function waitUntil<T>(
  probe: () => Promise<T | undefined>,
  timeoutMs = 30_000,
  everyMs = 1_500,
): Promise<T | undefined> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const v = await probe();
    if (v !== undefined) return v;
    if (Date.now() >= until) return undefined;
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

/** Élément de démonstration. */
export interface EnrichItem {
  /** Clé stable (repère d'idempotence). */
  key: string;
  module: string;
  label: string;
  /** Vrai si l'élément existe déjà (passage précédent). */
  exists(ctx: EnrichContext): Promise<boolean>;
  /** Crée l'élément ; renvoie l'état atteint (texte court). */
  run(ctx: EnrichContext): Promise<string>;
}

/** Résultat d'un élément. */
export interface ItemOutcome {
  key: string;
  module: string;
  label: string;
  outcome: 'created' | 'present' | 'failed';
  detail: string;
}

/** Message d'erreur court, sans corps de réponse (aucune PII). */
export function errorText(error: unknown): string {
  if (error instanceof ApiCallError) return error.message;
  return error instanceof Error ? error.message : 'erreur';
}

/**
 * Exécute les éléments dans l'ordre : saute ceux qui existent, crée les autres ; un échec est
 * consigné et n'arrête pas la suite.
 */
export async function runItems(
  ctx: EnrichContext,
  items: readonly EnrichItem[],
  log: (line: string) => void = () => {},
): Promise<ItemOutcome[]> {
  const out: ItemOutcome[] = [];
  for (const item of items) {
    const base = { key: item.key, module: item.module, label: item.label };
    try {
      if (await item.exists(ctx)) {
        out.push({ ...base, outcome: 'present', detail: 'déjà présent' });
        log(`  = ${item.key} ${item.label} : déjà présent`);
        continue;
      }
      const state = await item.run(ctx);
      out.push({ ...base, outcome: 'created', detail: state });
      log(`  + ${item.key} ${item.label} : ${state}`);
    } catch (error) {
      const detail = errorText(error);
      out.push({ ...base, outcome: 'failed', detail });
      log(`  ! ${item.key} ${item.label} : échec (${detail})`);
    }
  }
  return out;
}

/** Résumé par module : `M1 : 18 créés, 2 déjà présents, 0 échec`. */
export function summarize(outcomes: readonly ItemOutcome[]): string[] {
  const by = new Map<string, { created: number; present: number; failed: number }>();
  for (const o of outcomes) {
    const m = by.get(o.module) ?? { created: 0, present: 0, failed: 0 };
    m[o.outcome] += 1;
    by.set(o.module, m);
  }
  return [...by].map(
    ([module, m]) =>
      `${module} : ${m.created} créé(s), ${m.present} déjà présent(s), ${m.failed} échec(s)`,
  );
}

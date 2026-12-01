/**
 * Différence de contrats (lot M0-51) : compare deux documents OpenAPI (base et tête), classe les
 * changements en compatibles ou incompatibles, exige l'incrément de version correspondant
 * (semver : incompatible = majeure ; ajout = au moins mineure), et synchronise les demandes de
 * contrat (`docs/contract-requests/*.md`) avec la table `ContractRequest`.
 *
 * @packageDocumentation
 */

/** Sous-ensemble d'un document OpenAPI 3 utile à la comparaison. */
export interface OpenApiLike {
  info?: { version?: string };
  paths?: Record<string, Record<string, OperationLike>>;
  components?: { schemas?: Record<string, SchemaLike> };
}

interface OperationLike {
  parameters?: { name: string; in: string; required?: boolean }[];
  requestBody?: { content?: Record<string, { schema?: SchemaLike }> };
  responses?: Record<string, { content?: Record<string, { schema?: SchemaLike }> }>;
}

/** Schéma JSON simplifié. */
export interface SchemaLike {
  $ref?: string;
  type?: string;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, SchemaLike>;
  items?: SchemaLike;
}

/** Un changement détecté. */
export interface ContractChange {
  breaking: boolean;
  where: string;
  message: string;
}

const HTTP = ['get', 'post', 'put', 'patch', 'delete'];

function resolve(doc: OpenApiLike, s?: SchemaLike): SchemaLike | undefined {
  let cur = s;
  for (let i = 0; cur?.$ref && i < 10; i++) {
    cur = doc.components?.schemas?.[cur.$ref.split('/').pop() ?? ''];
  }
  return cur;
}

/**
 * Compare deux schémas. `direction` : `request` (l'appelant écrit : un champ requis ajouté ou un
 * enum réduit est incompatible) ou `response` (l'appelant lit : un champ retiré, un type changé
 * ou un enum élargi est incompatible).
 */
function diffSchema(
  base: OpenApiLike,
  head: OpenApiLike,
  a: SchemaLike | undefined,
  b: SchemaLike | undefined,
  direction: 'request' | 'response',
  where: string,
  out: ContractChange[],
  depth = 0,
): void {
  const sa = resolve(base, a);
  const sb = resolve(head, b);
  if (!sa || !sb || depth > 8) return;
  if (sa.type !== sb.type) {
    out.push({ breaking: true, where, message: `type ${sa.type ?? '?'} → ${sb.type ?? '?'}` });
    return;
  }
  const ea = new Set((sa.enum ?? []).map(String));
  const eb = new Set((sb.enum ?? []).map(String));
  if (ea.size > 0 || eb.size > 0) {
    const removed = [...ea].filter((v) => !eb.has(v));
    const added = [...eb].filter((v) => !ea.has(v));
    if (removed.length > 0) {
      out.push({
        breaking: direction === 'request',
        where,
        message: `valeurs d'enum retirées : ${removed.join(', ')}`,
      });
    }
    if (added.length > 0) {
      out.push({
        breaking: direction === 'response',
        where,
        message: `valeurs d'enum ajoutées : ${added.join(', ')}`,
      });
    }
  }
  if (sa.items && sb.items) {
    diffSchema(base, head, sa.items, sb.items, direction, `${where}[]`, out, depth + 1);
  }
  const pa = sa.properties ?? {};
  const pb = sb.properties ?? {};
  const ra = new Set(sa.required ?? []);
  const rb = new Set(sb.required ?? []);
  for (const key of Object.keys(pa)) {
    if (!(key in pb)) {
      out.push({
        breaking: direction === 'response' || ra.has(key),
        where: `${where}.${key}`,
        message: 'propriété retirée',
      });
      continue;
    }
    diffSchema(base, head, pa[key], pb[key], direction, `${where}.${key}`, out, depth + 1);
    if (!ra.has(key) && rb.has(key) && direction === 'request') {
      out.push({ breaking: true, where: `${where}.${key}`, message: 'devient requise' });
    }
    if (ra.has(key) && !rb.has(key) && direction === 'response') {
      out.push({ breaking: true, where: `${where}.${key}`, message: 'devient facultative' });
    }
  }
  for (const key of Object.keys(pb)) {
    if (key in pa) continue;
    const required = rb.has(key);
    out.push({
      breaking: direction === 'request' && required,
      where: `${where}.${key}`,
      message: required ? 'propriété requise ajoutée' : 'propriété ajoutée',
    });
  }
}

function jsonSchema(c?: Record<string, { schema?: SchemaLike }>): SchemaLike | undefined {
  return c?.['application/json']?.schema ?? Object.values(c ?? {})[0]?.schema;
}

/** Compare deux documents OpenAPI et liste les changements. */
export function diffOpenApi(base: OpenApiLike, head: OpenApiLike): ContractChange[] {
  const out: ContractChange[] = [];
  const pa = base.paths ?? {};
  const pb = head.paths ?? {};
  for (const path of Object.keys(pa)) {
    for (const method of HTTP.filter((m) => pa[path]?.[m])) {
      const where = `${method.toUpperCase()} ${path}`;
      const opA = pa[path]?.[method];
      const opB = pb[path]?.[method];
      if (!opA) continue;
      if (!opB) {
        out.push({ breaking: true, where, message: 'route retirée' });
        continue;
      }
      const before = new Map((opA.parameters ?? []).map((p) => [`${p.in}:${p.name}`, p]));
      for (const p of opB.parameters ?? []) {
        const old = before.get(`${p.in}:${p.name}`);
        if (!old) {
          out.push({
            breaking: p.required === true,
            where,
            message: `paramètre ${p.required ? 'requis ' : ''}ajouté : ${p.name}`,
          });
        } else if (!old.required && p.required) {
          out.push({ breaking: true, where, message: `paramètre devenu requis : ${p.name}` });
        }
      }
      for (const [k, p] of before) {
        if (!(opB.parameters ?? []).some((q) => `${q.in}:${q.name}` === k)) {
          out.push({ breaking: true, where, message: `paramètre retiré : ${p.name}` });
        }
      }
      diffSchema(
        base,
        head,
        jsonSchema(opA.requestBody?.content),
        jsonSchema(opB.requestBody?.content),
        'request',
        `${where} requête`,
        out,
      );
      for (const status of Object.keys(opA.responses ?? {})) {
        const rb = opB.responses?.[status];
        if (!rb) {
          out.push({ breaking: true, where, message: `réponse ${status} retirée` });
          continue;
        }
        diffSchema(
          base,
          head,
          jsonSchema(opA.responses?.[status]?.content),
          jsonSchema(rb.content),
          'response',
          `${where} réponse ${status}`,
          out,
        );
      }
    }
  }
  for (const path of Object.keys(pb)) {
    for (const method of HTTP.filter((m) => pb[path]?.[m])) {
      if (!pa[path]?.[method]) {
        out.push({
          breaking: false,
          where: `${method.toUpperCase()} ${path}`,
          message: 'route ajoutée',
        });
      }
    }
  }
  return out;
}

/** Surface publique TypeScript : exports nommés d'un module (nom → genre). */
export type ApiSurface = Record<string, string>;

/** Compare deux surfaces publiques TS : un export retiré ou de genre changé est incompatible. */
export function diffSurface(base: ApiSurface, head: ApiSurface): ContractChange[] {
  const out: ContractChange[] = [];
  for (const [name, kind] of Object.entries(base)) {
    if (!(name in head)) out.push({ breaking: true, where: name, message: 'export retiré' });
    else if (head[name] !== kind) {
      out.push({ breaking: true, where: name, message: `genre ${kind} → ${head[name]}` });
    }
  }
  for (const name of Object.keys(head)) {
    if (!(name in base)) out.push({ breaking: false, where: name, message: 'export ajouté' });
  }
  return out;
}

/** Incrément semver exigé par les changements. */
export type Bump = 'none' | 'minor' | 'major';

/** Incrément minimal exigé. */
export function requiredBump(changes: readonly ContractChange[]): Bump {
  if (changes.some((c) => c.breaking)) return 'major';
  return changes.length > 0 ? 'minor' : 'none';
}

function parse(v: string): [number, number, number] {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v);
  if (!m) throw new Error(`version semver invalide : ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Verdict de la barrière. Avant 1.0.0, la mineure joue le rôle de la majeure (convention
 * semver 0.y.z) : un changement incompatible exige alors au moins une mineure.
 */
export function checkVersionBump(
  baseVersion: string,
  headVersion: string,
  changes: readonly ContractChange[],
): { ok: boolean; required: Bump; message: string } {
  const required = requiredBump(changes);
  const [a1, a2] = parse(baseVersion);
  const [b1, b2] = parse(headVersion);
  const major = b1 > a1;
  const minor = major || (b1 === a1 && b2 > a2);
  let ok = true;
  if (required === 'major') ok = major || (a1 === 0 && minor);
  else if (required === 'minor') ok = minor;
  return {
    ok,
    required,
    message: ok
      ? `version ${headVersion} suffisante (incrément ${required})`
      : `version ${baseVersion} → ${headVersion} insuffisante : incrément ${required} exigé`,
  };
}

/** Métadonnées d'une demande de contrat lue dans son fichier Markdown. */
export interface ParsedContractRequest {
  slug: string;
  filePath: string;
  date: string | null;
  requestingModule: string | null;
  impactedModules: string[];
  decision: string | null;
}

const MODULE_RE = /\bM[0-8]\b/g;

/** Lit une demande de contrat (nom `AAAA-MM-JJ-<module>-<sujet>.md`). */
export function parseContractRequest(filePath: string, content: string): ParsedContractRequest {
  const slug = (filePath.split('/').pop() ?? filePath).replace(/\.md$/, '');
  const date = /^(\d{4}-\d{2}-\d{2})-/.exec(slug)?.[1] ?? null;
  const line = (label: string): string =>
    new RegExp(`^- \\*{0,2}${label}\\*{0,2}\\s*:\\s*\\*{0,2}(.+)$`, 'mi').exec(content)?.[1] ?? '';
  const requester = line('Demandeur').match(MODULE_RE)?.[0]?.toLowerCase() ?? null;
  const impacted = [
    ...new Set((line('Modules impactés') || line('Modules')).match(MODULE_RE) ?? []),
  ].map((m) => m.toLowerCase());
  const decision =
    /^- \*{0,2}Décision\*{0,2}\s*:\s*\*{0,2}\s*(AM|A|R|D)\b/m.exec(content)?.[1] ?? null;
  return { slug, filePath, date, requestingModule: requester, impactedModules: impacted, decision };
}

/** Ligne de la table `contract_requests` (sous-ensemble). */
export interface ContractRequestRow {
  slug: string;
  status: string;
  decision: string | null;
}

/** Opérations pour synchroniser les fichiers vers la table (créations et décisions). */
export function planContractRequestSync(
  files: readonly ParsedContractRequest[],
  rows: readonly ContractRequestRow[],
): { create: ParsedContractRequest[]; decide: ParsedContractRequest[] } {
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const create: ParsedContractRequest[] = [];
  const decide: ParsedContractRequest[] = [];
  for (const f of files) {
    const row = bySlug.get(f.slug);
    if (!row) create.push(f);
    else if (f.decision && row.decision !== f.decision) decide.push(f);
  }
  return { create, decide };
}

/** Charge utile de `core.contracts.released` (registre 04 §3.3). */
export function releasedPayload(
  version: string,
  changelogUrl: string,
  changes: readonly ContractChange[],
): { version: string; changelogUrl: string; breaking: boolean } {
  return { version, changelogUrl, breaking: changes.some((c) => c.breaking) };
}

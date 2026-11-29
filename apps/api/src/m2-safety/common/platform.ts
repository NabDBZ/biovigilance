/**
 * Services de plateforme dont dépend M2 (interfaces des contrats seulement) et outils communs :
 * identifiants UUID v7, erreurs normalisées (`m2.errors.*`), contexte d'écriture (permission +
 * transaction), audit, publication `safety.*` par l'outbox, JSON canonique et SHA-256.
 *
 * En test : simulacres de `@biovigil/testing`. En production : services de M0 injectés par la
 * coquille (`CORE_SERVICE_TOKENS`, voir `apps/api/src/modules/m2.ts`).
 *
 * @packageDocumentation
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  BiovigilError,
  type AuditRecordInput,
  type AuditService,
  type AuthzResource,
  type AuthzService,
  type BiovigilErrorCode,
  type Clock,
  type DeadlineService,
  type DocumentService,
  type EntityRef,
  type EsignService,
  type EventBus,
  type EventDef,
  type ExportService,
  type JsonValue,
  type ObjectStore,
  type SearchRecordService,
  type RequestContext,
  type SettingsService,
  type TaskService,
  type TxClient,
  type TxRequestContext,
  type UUID,
} from '@biovigil/contracts';

/** Exécution d'une unité de travail transactionnelle (Prisma `$transaction` en production). */
export interface M2TransactionRunner {
  run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T>;
  /** Crochet d'annulation (les dépôts en mémoire s'y restaurent). */
  onRollback?(tx: TxClient, fn: () => void): void;
}

/** Dépendances de plateforme de M2. */
export interface M2Platform {
  clock: Clock;
  transactions: M2TransactionRunner;
  audit: AuditService;
  /** Vue « m2 » du bus (M2 ne publie que sous `safety.*`). */
  events: EventBus;
  authz: AuthzService;
  esign: EsignService;
  /** Vue « m2 » des échéances (M2 ne planifie que ses règles `M2_*`, INT-03). */
  deadlines: DeadlineService;
  tasks: TaskService;
  storage: ObjectStore;
  documents: DocumentService;
  settings: Pick<SettingsService, 'flag'>;
  /** Trace des recherches (`SearchRecord`, DC-M3-03) : veille étrangère (M2-15). */
  searchRecords?: SearchRecordService;
  /** Export DOCX, PDF/A et paquets ZIP (paquet d'inspection, M2-21). */
  exports?: ExportService;
}

/** UUID v7 (horodatage ms + aléa), généré côté application (QO-69). */
export function newId(clock: Clock): UUID {
  const ms = BigInt(clock.now().getTime());
  const b = randomBytes(16);
  for (let i = 0; i < 6; i++) b[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  b.writeUInt8((b.readUInt8(6) & 0x0f) | 0x70, 6);
  b.writeUInt8((b.readUInt8(8) & 0x3f) | 0x80, 8);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` as UUID;
}

/** Instant courant ISO (UTC). */
export function nowIso(clock: Clock): string {
  return clock.now().toISOString();
}

/** Référence d'entité de M2. */
export function m2Ref(type: string, id: string): EntityRef {
  return { module: 'm2', type, id: id as UUID };
}

/** Lève une erreur normalisée de M2 (clé `m2.errors.<key>`, détails sans PII). */
export function fail(
  code: BiovigilErrorCode,
  key: string,
  details?: Record<string, JsonValue>,
): never {
  throw new BiovigilError(code, `m2.errors.${key}`, details);
}

/** Valide une entrée par son schéma Zod ; en cas d'échec, `VALIDATION` avec chemins et codes. */
export function parseInput<T>(
  schema: {
    safeParse(
      v: unknown,
    ):
      | { success: true; data: T }
      | { success: false; error: { issues: { path: (string | number)[]; code: string }[] } };
  },
  value: unknown,
): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  return fail('VALIDATION', 'invalid_input', {
    issues: r.error.issues.map((i) => `${i.path.join('.')}:${i.code}`),
  });
}

/** Contexte d'écriture : vérifie la permission puis exécute dans une transaction. */
export async function write<T>(
  p: M2Platform,
  ctx: RequestContext,
  permission: string | null,
  resource: AuthzResource | undefined,
  fn: (tctx: TxRequestContext) => Promise<T>,
): Promise<T> {
  if (permission) await p.authz.assert(ctx, permission, resource);
  return p.transactions.run(ctx, fn);
}

/** Audit d'une écriture (dans la transaction). */
export function audit(p: M2Platform, tctx: TxRequestContext, input: AuditRecordInput) {
  return p.audit.record(tctx, input);
}

/** Publication d'un événement `safety.*` par l'outbox (dans la transaction). */
export function publish<T>(p: M2Platform, tctx: TxRequestContext, def: EventDef<T>, payload: T) {
  return p.events.publish(tctx, def, payload);
}

/** JSON canonique (clés triées, `undefined` omis) : hachage reproductible des instantanés. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/** SHA-256 hexadécimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Hachage d'une cible « instantané d'entité » tel que le calcule `@biovigil/esign`. */
export function signedTargetHash(entity: EntityRef, snapshot: JsonValue): string {
  return sha256Hex(canonicalJson({ entity: { ...entity }, snapshot }));
}

/** Lit un flux web jusqu'au bout. */
export async function readAll(stream: ReadableStream): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value as Uint8Array);
  }
  return Buffer.concat(chunks);
}

/** Année civile en heure de l'Est (numéros lisibles `BIO-…-AAAA-NNNN`). */
export function easternYear(clock: Clock): number {
  return Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric' }).format(
      clock.now(),
    ),
  );
}

/** Fin de journée (23:59:59) d'une date civile en heure de l'Est, en UTC ISO. */
export function endOfEasternDay(date: string): string {
  // Décalage HE de la date (EDT −4 h ou EST −5 h) : essai de −4 h puis vérification.
  for (const offset of [4, 5]) {
    const t = new Date(`${date}T23:59:59.000Z`);
    t.setUTCHours(t.getUTCHours() + offset);
    const local = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(t);
    if (local.startsWith(date) && local.endsWith('23')) return t.toISOString();
  }
  return new Date(`${date}T23:59:59.000-05:00`).toISOString();
}

/** Date civile (HE) d'un instant UTC. */
export function easternDate(instant: string | Date): string {
  const t = typeof instant === 'string' ? new Date(instant) : instant;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(t);
}

/** Pagination par décalage (curseur = rang du premier élément suivant). */
export function paginate<T>(
  items: readonly T[],
  query: { cursor?: string | undefined; limit?: number | undefined },
): { items: T[]; nextCursor?: string; total: number } {
  const start = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
  const limit = query.limit ?? 50;
  const page = items.slice(start, start + limit);
  const next = start + limit;
  return {
    items: page,
    total: items.length,
    ...(next < items.length ? { nextCursor: String(next) } : {}),
  };
}

/** Valeur présente, sinon erreur interne (remplace l'assertion non nulle). */
export function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) {
    throw new BiovigilError('INVALID_STATE', 'm2.errors.not_found', { what });
  }
  return value;
}

/** Début de journée (00:00:00) d'une date civile en heure de l'Est, en UTC ISO. */
export function startOfEasternDay(date: string): string {
  const prev = new Date(`${date}T12:00:00.000Z`);
  prev.setUTCDate(prev.getUTCDate() - 1);
  const end = Date.parse(endOfEasternDay(prev.toISOString().slice(0, 10)));
  return new Date(end + 1000).toISOString();
}

/**
 * Échéances de M2 avec la preuve du jour 0 exigée par le moteur de M0 : à défaut d'une preuve
 * fournie par l'appelant, la note cite la règle, l'instant du jour 0 et l'enregistrement M2 qui
 * le porte (horodatage serveur de l'enregistrement, audité dans la même transaction).
 */
export function withDay0Evidence(deadlines: DeadlineService): DeadlineService {
  return new Proxy(deadlines, {
    get(target, prop, receiver) {
      if (prop !== 'schedule') return Reflect.get(target, prop, receiver) as unknown;
      const schedule: DeadlineService['schedule'] = (ctx, input) =>
        target.schedule(ctx, {
          ...input,
          day0Evidence: input.day0Evidence ?? {
            note: `${input.rule} : jour 0 = ${input.day0At ?? input.day0} (${input.entity.type} ${input.entity.id})`,
          },
        });
      return schedule;
    },
  });
}

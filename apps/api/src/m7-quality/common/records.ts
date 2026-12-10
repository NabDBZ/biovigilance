/**
 * Outils communs des enregistrements de qualité de M7 : numéros lisibles (`BIO-<X>-AAAA-NNN`),
 * machines à états, échéances (`@biovigil/deadlines` par le port de M0), signatures, rôles et
 * garde contre les PII dans les textes libres.
 *
 * @packageDocumentation
 */
import type {
  DeadlineEvidenceKind,
  DeadlineView,
  EntityRef,
  EsignProof,
  IsoDate,
  IsoInstant,
  JsonValue,
  RequestContext,
  SignatureChallenge,
  SignatureMeaning,
  SignatureView,
  TxRequestContext,
  UUID,
} from '@biovigil/contracts';
import { torontoDateOf } from '@biovigil/deadlines';
import { snapshotHash } from '@biovigil/esign';
import { m7Fail, type M7Platform } from './platform.js';
import type { M7Row, M7Store, M7Table } from '../store/store.js';

/** Date civile (America/Toronto) d'un instant, au format `AAAA-MM-JJ`. */
export function torontoIsoDate(d: Date): IsoDate {
  const c = torontoDateOf(d.getTime());
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(c.year, 4)}-${p(c.month)}-${p(c.day)}` as IsoDate;
}

/** Prochain numéro lisible `BIO-<prefix>-<année>-<NNN>` (séquence par année, America/Toronto). */
export async function nextNumber(
  store: M7Store,
  table: M7Table,
  prefix: string,
  now: Date,
): Promise<string> {
  const year = torontoIsoDate(now).slice(0, 4);
  const head = `BIO-${prefix}-${year}-`;
  const rows = await store.list<M7Row & { number?: string }>(table);
  const max = rows
    .map((r) => (typeof r.number === 'string' && r.number.startsWith(head) ? r.number : ''))
    .filter(Boolean)
    .map((n) => Number(n.slice(head.length)))
    .reduce((a, b) => Math.max(a, b), 0);
  return `${head}${String(max + 1).padStart(3, '0')}`;
}

/** Machine à états : transitions permises depuis chaque état. */
export type StateMachine<S extends string> = Readonly<Record<S, readonly S[]>>;

/** Refuse une transition absente de la machine (`m7.errors.invalid_transition`). */
export function assertTransition<S extends string>(m: StateMachine<S>, from: S, to: S): void {
  if (!(m[from] ?? []).includes(to)) m7Fail('invalid_transition', { from, to });
}

/** Vrai si l'acteur a l'un des rôles. */
export function hasRole(ctx: RequestContext, ...roles: string[]): boolean {
  return ctx.actor.roles.some((r) => roles.includes(r));
}

/** Exige un motif non vide. */
export function requireReason(reason: string | undefined): string {
  const r = reason?.trim();
  if (!r) m7Fail('reason_required');
  return r;
}

/** Instantané signé d'une entité de M7 (calculé côté serveur, jamais fourni par le client). */
export interface M7SignTarget {
  entity: EntityRef;
  snapshot: JsonValue;
}

/**
 * Défi de signature d'un instantané d'entité de M7 (convention DC-M0-ESIGN : `POST
 * …/sign-challenge` du module ; règle déclarée dans `M7_SIGNING_RULES`).
 */
export function signChallengeFor(
  p: M7Platform,
  ctx: RequestContext,
  target: M7SignTarget,
  meaning: SignatureMeaning,
): Promise<SignatureChallenge> {
  return p.esign.createChallenge(ctx, {
    target: { kind: 'entity_snapshot', entity: target.entity, snapshot: target.snapshot },
    meaning,
  });
}

/**
 * Appose une signature (preuve fraîche) et contrôle sa signification. Avec `target`, la signature
 * doit porter sur l'instantané **actuel** recalculé côté serveur (même hachage que
 * `@biovigil/esign`) : un enregistrement modifié depuis le défi, ou un défi d'une autre entité, est
 * refusé (`m7.errors.signature_target_mismatch`, REQ-M7-019).
 */
export async function signWith(
  p: M7Platform,
  tctx: TxRequestContext,
  proof: EsignProof | undefined,
  meaning: SignatureMeaning | readonly SignatureMeaning[],
  target?: M7SignTarget,
): Promise<SignatureView> {
  if (!proof) m7Fail('esign_required');
  const sig = await p.esign.sign(tctx, proof);
  const ok = Array.isArray(meaning) ? meaning : [meaning];
  if (!ok.includes(sig.meaning)) m7Fail('esign_required', { meaning: sig.meaning });
  if (target && sig.signedHash !== snapshotHash(target.entity, target.snapshot)) {
    m7Fail('signature_target_mismatch', { entityType: target.entity.type });
  }
  return sig;
}

/** Planifie une échéance M7 (idempotent sur règle, entité, jour 0). */
export function scheduleRule(
  p: M7Platform,
  tctx: TxRequestContext,
  rule: string,
  entity: EntityRef,
  day0At: Date,
  opts: {
    dueAt?: Date;
    /** Plafond d'une variante du registre (ex. `M7_CAPA_PLAN` risque 1 GVP). */
    notAfter?: Date;
    owner?: { userId?: UUID; role?: string };
    note?: string;
  } = {},
): Promise<DeadlineView> {
  return p.deadlines.schedule(tctx, {
    rule,
    entity,
    day0: torontoIsoDate(day0At),
    day0At: day0At.toISOString() as IsoInstant,
    ...(opts.dueAt ? { dueAt: opts.dueAt.toISOString() as IsoInstant } : {}),
    ...(opts.notAfter ? { notAfter: opts.notAfter.toISOString() as IsoInstant } : {}),
    ...(opts.owner ? { owner: opts.owner } : {}),
    // Preuve du jour 0 exigée par le moteur (`day0_evidence_required`) : note sans PII par défaut
    // (même correctif que M4 sur la pile réelle, INT-FINAL).
    day0Evidence: {
      note: opts.note ?? `jour 0 : ${entity.type} ${entity.id} à ${day0At.toISOString()}`,
    },
  });
}

/** Marque `met` les échéances ouvertes d'une règle sur une entité (le module propriétaire seul). */
export async function meetRule(
  p: M7Platform,
  tctx: TxRequestContext,
  entity: EntityRef,
  rule: string,
  evidence: { kind: DeadlineEvidenceKind; ref: string; metAt?: Date; documentId?: UUID },
): Promise<DeadlineView[]> {
  const open = (await p.deadlines.listForEntity(entity)).filter(
    (d) => d.rule === rule && d.status === 'open',
  );
  const out: DeadlineView[] = [];
  for (const d of open) {
    out.push(
      await p.deadlines.markMet(tctx, d.id, {
        kind: evidence.kind,
        ref: evidence.ref,
        ...(evidence.documentId ? { documentId: evidence.documentId } : {}),
        ...(evidence.metAt ? { metAt: evidence.metAt.toISOString() as IsoInstant } : {}),
      }),
    );
  }
  return out;
}

/**
 * Garde prudente contre les PII de patient dans un texte libre non chiffré (déviations,
 * changements) : courriel, téléphone, date de naissance, NAM (RAMQ) ; refus sans renvoyer la
 * valeur (`m7.errors.pii_in_free_text`).
 */
export function assertNoPii(field: string, value: string | undefined | null): void {
  if (!value) return;
  const patterns = [
    /[\w.+-]+@[\w-]+\.[\w.-]+/,
    /\b\d{3}[ .-]?\d{3}[ .-]?\d{4}\b/,
    /\b[A-Z]{4}\s?\d{4}\s?\d{4}\b/,
    /\b(19|20)\d{2}-\d{2}-\d{2}\b.*\b(né|née|naissance|dob|birth)\b/i,
  ];
  if (patterns.some((re) => re.test(value))) m7Fail('pii_in_free_text', { field });
}

/** Ajoute des jours civils à un instant (calcul d'échéance affichée, sans moteur). */
export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

/** Instant ISO ou `null`. */
export function isoOrNull(d: unknown): string | null {
  return d instanceof Date ? d.toISOString() : typeof d === 'string' ? d : null;
}

/** Date civile ISO (America/Toronto) ou `null`. */
export function dateOrNull(d: unknown): string | null {
  return d instanceof Date ? d.toISOString().slice(0, 10) : typeof d === 'string' ? d : null;
}

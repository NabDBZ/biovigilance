/**
 * Déclaration et validation des événements : `defineEvent`, contrôle « pas de PII » des charges
 * utiles, enveloppe Zod (M0 §7.1.11, lot M0-05). Réexporté par `events/index.ts`.
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { actorKindSchema, isoInstantSchema, uuidSchema, type ModuleCode } from '../common.js';
import { EVENT_NAME_PATTERN, moduleOfEventName } from '../registry/index.js';
import type { EventDef, EventEnvelope } from './index.js';

/**
 * Noms de champs interdits dans une charge utile d'événement (« pas de PII », `CLAUDE.md` §3,
 * 04 §3.2 règle 6). La comparaison ignore la casse, les `_` et les `-` (`date_of_birth` =
 * `dateOfBirth`). Le détail d'une entité se lit par l'API du module, avec ses permissions.
 */
export const FORBIDDEN_EVENT_PAYLOAD_FIELDS = [
  'patient',
  'patient_name',
  'patient_initials',
  'initials',
  'name',
  'full_name',
  'first_name',
  'last_name',
  'given_name',
  'family_name',
  'surname',
  'display_name',
  'printed_name',
  'signer_printed_name',
  'reporter',
  'reporter_name',
  'complainant',
  'complainant_name',
  'date_of_birth',
  'dob',
  'birth_date',
  'birthdate',
  'email',
  'email_address',
  'work_email',
  'phone',
  'phone_number',
  'telephone',
  'mobile',
  'fax',
  'address',
  'street_address',
  'postal_address',
  'postal_code',
  'zip_code',
  'health_card_number',
  'ramq_number',
  'medical_record_number',
  'mrn',
  'sin',
  'nas',
  'ip_address',
] as const;

const normalizeField = (key: string) => key.toLowerCase().replace(/[_-]/g, '');
const FORBIDDEN_NORMALIZED = new Set(FORBIDDEN_EVENT_PAYLOAD_FIELDS.map(normalizeField));

/** Vrai si le nom de champ est interdit dans une charge utile d'événement. */
export function isForbiddenPayloadField(key: string): boolean {
  return FORBIDDEN_NORMALIZED.has(normalizeField(key));
}

/** Problème de schéma de charge utile détecté par {@link inspectEventPayloadSchema}. */
export interface PayloadSchemaIssue {
  path: string;
  problem: 'forbidden_field' | 'non_strict_object' | 'unsupported_type';
}

/** Retire les enveloppes Zod (optionnel, nullable, défaut, effets, marque, lecture seule). */
function unwrap(schema: z.ZodType): z.ZodType {
  let s = schema;
  for (;;) {
    const def = s.def as unknown as {
      type: string;
      innerType?: z.ZodType;
      in?: z.ZodType;
    };
    if (
      (def.type === 'optional' ||
        def.type === 'nullable' ||
        def.type === 'default' ||
        def.type === 'prefault' ||
        def.type === 'nonoptional' ||
        def.type === 'readonly' ||
        def.type === 'catch') &&
      def.innerType
    ) {
      s = def.innerType;
    } else if (def.type === 'pipe' && def.in) s = def.in;
    else return s;
  }
}

/**
 * Parcourt un schéma de charge utile et signale : les champs interdits (PII), les objets non
 * stricts (un champ hors schéma doit être refusé) et les types ouverts (`any`, `unknown`,
 * `record` à clés libres) qui pourraient transporter une PII.
 */
export function inspectEventPayloadSchema(schema: z.ZodType, path = '$'): PayloadSchemaIssue[] {
  const s = unwrap(schema);
  const issues: PayloadSchemaIssue[] = [];
  if (s instanceof z.ZodObject) {
    if ((s.def as unknown as { catchall?: z.ZodType }).catchall?.def.type !== 'never')
      issues.push({ path, problem: 'non_strict_object' });
    for (const [key, value] of Object.entries(s.shape as Record<string, z.ZodType>)) {
      const p = `${path}.${key}`;
      if (isForbiddenPayloadField(key)) issues.push({ path: p, problem: 'forbidden_field' });
      issues.push(...inspectEventPayloadSchema(value, p));
    }
  } else if (s instanceof z.ZodArray) {
    issues.push(...inspectEventPayloadSchema(s.element as z.ZodType, `${path}[]`));
  } else if (s instanceof z.ZodUnion || s instanceof z.ZodDiscriminatedUnion) {
    (s.options as z.ZodType[]).forEach((o, i) =>
      issues.push(...inspectEventPayloadSchema(o, `${path}|${i}`)),
    );
  } else if (s instanceof z.ZodRecord) {
    const keyType = unwrap(s.keyType as z.ZodType);
    if (!(keyType instanceof z.ZodEnum)) issues.push({ path, problem: 'unsupported_type' });
    issues.push(...inspectEventPayloadSchema(s.valueType as z.ZodType, `${path}{}`));
  } else if (s instanceof z.ZodTuple) {
    (s.def as unknown as { items: z.ZodType[] }).items.forEach((o, i) =>
      issues.push(...inspectEventPayloadSchema(o, `${path}[${i}]`)),
    );
  } else if (
    s instanceof z.ZodAny ||
    s instanceof z.ZodUnknown ||
    s instanceof z.ZodLazy ||
    s instanceof z.ZodIntersection
  ) {
    issues.push({ path, problem: 'unsupported_type' });
  }
  return issues;
}

/** Erreur de déclaration d'un événement (nom, préfixe ou schéma non conforme). */
export class EventDefinitionError extends Error {
  constructor(
    public readonly eventName: string,
    public readonly problems: string[],
  ) {
    super(`événement ${eventName} non conforme : ${problems.join(' ; ')}`);
    this.name = 'EventDefinitionError';
  }
}

/**
 * Déclare un événement. Vérifie à la déclaration : nom `préfixe.entité.verbe_passé`, préfixe
 * appartenant au module émetteur (04 §3.1), version entière ≥ 1, charge utile objet strict, sans
 * champ PII ni type ouvert. L'inscription au registre 04 §3.3 est vérifiée par le lint CI.
 */
export function defineEvent<const N extends string, S extends z.ZodObject>(def: {
  name: N;
  schemaVersion: number;
  owner: ModuleCode;
  payload: S;
}): EventDef<z.infer<S>, N> & { payload: S } {
  const problems: string[] = [];
  if (!EVENT_NAME_PATTERN.test(def.name)) problems.push('nom préfixe.entité.verbe_passé attendu');
  const prefixOwner = moduleOfEventName(def.name);
  if (prefixOwner !== def.owner) {
    problems.push(`préfixe de ${prefixOwner ?? 'aucun module'}, émetteur déclaré ${def.owner}`);
  }
  if (!Number.isInteger(def.schemaVersion) || def.schemaVersion < 1) {
    problems.push('schemaVersion entier ≥ 1 attendu');
  }
  for (const issue of inspectEventPayloadSchema(def.payload)) {
    problems.push(`${issue.path} : ${issue.problem}`);
  }
  if (problems.length > 0) throw new EventDefinitionError(def.name, problems);
  return Object.freeze({ ...def }) as unknown as EventDef<z.infer<S>, N> & { payload: S };
}

/** Schéma de l'enveloppe d'un événement, pour un schéma de charge utile donné. */
export function eventEnvelopeSchema<S extends z.ZodType>(payload: S) {
  return z
    .object({
      id: uuidSchema,
      name: z.string().regex(EVENT_NAME_PATTERN),
      schemaVersion: z.number().int().positive(),
      occurredAt: isoInstantSchema,
      actor: z.object({ kind: actorKindSchema, id: uuidSchema }).strict().optional(),
      correlationId: z.string().min(1).max(200),
      payload,
    })
    .strict();
}

/**
 * Valide une enveloppe reçue contre la définition de l'événement (nom, version, charge utile
 * stricte). Lève une erreur Zod si l'enveloppe n'est pas conforme.
 */
export function parseEventEnvelope<T, N extends string>(
  def: EventDef<T, N>,
  raw: unknown,
): EventEnvelope<N, T> {
  const env = eventEnvelopeSchema(def.payload as z.ZodType)
    .refine((e) => e.name === def.name, { message: `nom attendu ${def.name}`, path: ['name'] })
    .refine((e) => e.schemaVersion === def.schemaVersion, {
      message: `schemaVersion attendue ${def.schemaVersion}`,
      path: ['schemaVersion'],
    })
    .parse(raw);
  return env as unknown as EventEnvelope<N, T>;
}

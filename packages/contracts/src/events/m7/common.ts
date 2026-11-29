/**
 * Éléments communs des événements de M7 (`schemaVersion` 1, émetteur `m7`, charge utile minimale
 * des événements « voir l'API du module », 04 §3.2 règle 6).
 *
 * @packageDocumentation
 */
import { isoInstantSchema, uuidSchema } from '../../common.js';

/** En-tête commun : version 1, émetteur M7. */
export const v1 = { schemaVersion: 1, owner: 'm7' } as const;

/** Champs minimaux d'un événement émis par un endpoint. */
export const minimal = { occurredAt: isoInstantSchema, actorId: uuidSchema.optional() };

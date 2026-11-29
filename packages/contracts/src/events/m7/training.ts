/**
 * Événements `training.*` de M7 (matrice et attributions de formation ; registre 04 §3.3).
 * Identifiant de l'utilisateur seulement (aucun nom).
 *
 * @packageDocumentation
 */
import { z } from 'zod';
import { uuidSchema } from '../../common.js';
import { defineEvent } from '../define.js';
import { minimal, v1 } from './common.js';

const assignment = z.object({ userId: uuidSchema, sopVersionId: uuidSchema }).strict();

/** Formation attribuée (version de PNF signée ou nouveau rôle). */
export const trainingAssignmentCreated = defineEvent({
  ...v1,
  name: 'training.assignment.created',
  payload: assignment,
});

/** Formation attestée (signature `acknowledged`, DC-M7-02). */
export const trainingAssignmentCompleted = defineEvent({
  ...v1,
  name: 'training.assignment.completed',
  payload: assignment,
});

/** Formation en retard (date d'effet dépassée). */
export const trainingAssignmentOverdue = defineEvent({
  ...v1,
  name: 'training.assignment.overdue',
  payload: assignment,
});

/** Matrice rôle × PNF mise à jour (événement d'API). */
export const trainingMatrixUpdated = defineEvent({
  ...v1,
  name: 'training.matrix.updated',
  payload: z.object({ sopIds: z.array(uuidSchema), ...minimal }).strict(),
});

/** Événements `training.*` (4). */
export const TRAINING_EVENTS = [
  trainingAssignmentCreated,
  trainingAssignmentCompleted,
  trainingAssignmentOverdue,
  trainingMatrixUpdated,
] as const;

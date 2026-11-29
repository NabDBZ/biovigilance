/**
 * Contrôleurs de M2 montés par {@link M2SafetyModule} (une ligne par lot).
 *
 * @packageDocumentation
 */
import type { Type } from '@nestjs/common';
import { ReferenceController } from './reference/reference.controller.js';

/** Contrôleurs de M2. */
export const M2_CONTROLLERS: readonly Type[] = [ReferenceController];

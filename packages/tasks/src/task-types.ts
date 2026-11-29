/**
 * Types de tâches (`TaskTypeDef`, M0 §7.1.8) : M0 déclare les siens ; chaque module déclare les
 * siens dans son manifeste. Le préfixe du code désigne le module (`core.` = M0, `m1.` … `m7.`).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  taskTypeDefSchema,
  type EntityTypeDef,
  type ModuleCode,
  type TaskTypeDef,
  type UUID,
} from '@biovigil/contracts';

/** Type de la tâche de double vérification (REQ-M0-035). */
export const SECOND_PERSON_CHECK_TASK_TYPE = 'core.second_person_check';

/** Types de tâches propres à M0 (mêmes codes que le simulacre de `@biovigil/testing`). */
export const CORE_TASK_TYPES: readonly TaskTypeDef[] = [
  {
    code: SECOND_PERSON_CHECK_TASK_TYPE,
    module: 'm0',
    titleKey: 'tasks.core.second_person_check',
    requiresOutcome: true,
  },
  {
    code: 'core.deadline.late_justification',
    module: 'm0',
    titleKey: 'tasks.core.deadline_late_justification',
    requiresOutcome: true,
  },
  {
    code: 'core.signature.step',
    module: 'm0',
    titleKey: 'tasks.core.signature_step',
    requiresOutcome: false,
  },
  {
    code: 'core.import.review',
    module: 'm0',
    titleKey: 'tasks.core.import_review',
    requiresOutcome: false,
  },
];

/** Type d'entité d'audit d'une tâche. */
export const TASK_ENTITY_TYPE = 'task';

/**
 * Type d'entité `m0:task`, à déclarer dans le manifeste de M0 (aucune PII : codes, références et
 * identifiants seulement).
 */
export const TASK_ENTITY_TYPES: readonly EntityTypeDef[] = [
  {
    module: 'm0',
    type: TASK_ENTITY_TYPE,
    labelKey: 'entities.m0.task',
    regulated: true,
    piiPaths: [],
    retentionClass: 'CORE_RECORDS',
    urlPath: (id: UUID) => `/tasks/${id}`,
    searchable: false,
  },
];

/** Module désigné par le préfixe d'un code de tâche. */
export function moduleOfTaskType(code: string): ModuleCode {
  const prefix = code.split('.')[0];
  return prefix === 'core' || prefix === undefined ? 'm0' : (prefix as ModuleCode);
}

/** Registre des types de tâches. */
export class TaskTypeRegistry {
  private readonly types = new Map<string, TaskTypeDef>();

  /**
   * @param declared types déclarés par les modules ; si la liste est fournie, un type inconnu est
   * refusé (mode strict). Les types `core.*` inconnus sont toujours refusés.
   */
  constructor(declared?: readonly TaskTypeDef[]) {
    this.strict = declared !== undefined;
    for (const t of [...CORE_TASK_TYPES, ...(declared ?? [])]) this.register(t);
  }

  /** Mode strict (types déclarés seulement). */
  readonly strict: boolean;

  /** Déclare un type (le préfixe du code doit correspondre au module). */
  register(def: TaskTypeDef): void {
    const parsed = taskTypeDefSchema.safeParse(def);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.tasks.type_invalid', { type: def.code });
    }
    if (moduleOfTaskType(parsed.data.code) !== parsed.data.module) {
      throw new BiovigilError('VALIDATION', 'errors.tasks.type_prefix', { type: def.code });
    }
    this.types.set(parsed.data.code, parsed.data);
  }

  /** Définition d'un type, ou `undefined` si le mode souple accepte un type non déclaré. */
  resolve(code: string): TaskTypeDef | undefined {
    const def = this.types.get(code);
    if (!def && (this.strict || code.startsWith('core.'))) {
      throw new BiovigilError('VALIDATION', 'errors.tasks.unknown_type', { type: code });
    }
    return def;
  }

  /** Types connus. */
  list(): TaskTypeDef[] {
    return [...this.types.values()];
  }
}

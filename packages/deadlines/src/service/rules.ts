/**
 * Registre des règles d'échéance chargées au démarrage (M0 §6.1 « Déclaration ») : les règles
 * viennent des **manifestes** des modules. Une règle est refusée si elle est invalide, si son
 * code est absent du registre 04 §2 ou n'y est pas actif, si son module diffère de celui du
 * manifeste ou de celui du registre, ou si elle est déclarée deux fois (règles 1 et 2 du
 * registre). Une règle inconnue est refusée à la planification (`RULE_UNKNOWN`).
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  deadlineRuleDefSchema,
  findRegisteredRule,
  type BiovigilModuleManifest,
  type DeadlineRuleDef,
  type ModuleCode,
} from '@biovigil/contracts';

/** Registre en mémoire des règles déclarées. */
export class DeadlineRuleRegistry {
  private readonly byCode = new Map<string, DeadlineRuleDef>();

  constructor(manifests: readonly Pick<BiovigilModuleManifest, 'module' | 'deadlineRules'>[]) {
    for (const m of manifests) {
      for (const rule of m.deadlineRules) this.register(m.module, rule);
    }
  }

  private register(module: ModuleCode, rule: DeadlineRuleDef): void {
    const parsed = deadlineRuleDefSchema.safeParse(rule);
    if (!parsed.success) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.invalid_rule', {
        rule: String(rule?.code),
        issues: parsed.error.issues.map((i) => i.path.join('.')),
      });
    }
    const reg = findRegisteredRule(rule.code);
    if (!reg || reg.code !== rule.code || reg.status !== 'active') {
      throw new BiovigilError('RULE_UNKNOWN', 'errors.deadlines.rule_not_in_registry', {
        rule: rule.code,
      });
    }
    if (rule.module !== module || reg.module !== module) {
      throw new BiovigilError('VALIDATION', 'errors.deadlines.rule_module_mismatch', {
        rule: rule.code,
        module,
      });
    }
    if (this.byCode.has(rule.code)) {
      throw new BiovigilError('CONFLICT', 'errors.deadlines.duplicate_rule', { rule: rule.code });
    }
    this.byCode.set(rule.code, rule);
  }

  /** Règle déclarée, ou `undefined`. */
  find(code: string): DeadlineRuleDef | undefined {
    return this.byCode.get(code);
  }

  /** Règle déclarée ; lève `RULE_UNKNOWN` sinon. */
  get(code: string): DeadlineRuleDef {
    const rule = this.byCode.get(code);
    if (!rule)
      throw new BiovigilError('RULE_UNKNOWN', 'errors.deadlines.rule_unknown', { rule: code });
    return rule;
  }

  /** Toutes les règles, triées par code. */
  list(): DeadlineRuleDef[] {
    return [...this.byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
  }
}

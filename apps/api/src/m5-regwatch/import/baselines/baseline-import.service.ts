/**
 * Import des plans de référence (lot M5-29a ; §5.4) :
 * - `timeline.json` (scénarios A, B, C ; document antérieur de Biomed **absent du dépôt**,
 *   emplacement prévu `packages/db/seed/m5/legacy/timeline.json`) : lecteur selon le mappage du
 *   §5.4, testé sur un fichier **synthétique** ;
 * - plan D (§5.5, graine {@link SCENARIO_D_BASELINE}).
 *
 * Chaque fichier est haché (SHA-256) et consigné dans `M5LegacyImport` ; un 2e import du même
 * fichier avec la même version de mappage ne crée rien (idempotence, §12-7).
 *
 * Forme attendue de `timeline.json` (hypothèse documentée, à confirmer à la réception du fichier) :
 * `{ "scenarios": { "<A|B|C>": { "paliers": [ { "id", "nom", "phase"?, "debut_mois"?,
 * "fin_mois", "fin_optimiste_mois"?, "fin_pessimiste_mois"?, "depend_de"?: string[],
 * "chemin_critique"?: boolean, "delai_officiel"?, "delai_industrie"?, "en_parallele"? } ] } } }`.
 *
 * @packageDocumentation
 */
import type { RequestContext } from '@biovigil/contracts';
import type { M5Scenario } from '@biovigil/contracts/m5';
import {
  fail,
  m5Ref,
  newId,
  sha256Hex,
  write,
  audit,
  type M5Platform,
} from '../../common/platform.js';
import type { MilestoneService, PlanInput } from '../../milestones/milestone.service.js';
import type { LegacyImportRow, M5Store } from '../../store/store.js';
import { SCENARIO_D_BASELINE } from './scenario-d.js';

/** Version du mappage de `timeline.json`. */
export const TIMELINE_MAPPING_VERSION = 'timeline-v1';

interface TimelineStep {
  id: string;
  nom: string;
  phase?: string;
  debut_mois?: number;
  fin_mois: number;
  fin_optimiste_mois?: number;
  fin_pessimiste_mois?: number;
  depend_de?: string[];
  chemin_critique?: boolean;
  delai_officiel?: string;
  delai_industrie?: string;
}

/** Rapport d'import. */
export interface BaselineImportReport {
  importId: string;
  filePath: string;
  sha256: string;
  created: number;
  skipped: boolean;
  counts: Record<string, number>;
  anomalies: string[];
}

/** Service d'import des plans. */
export class BaselineImportService {
  constructor(
    private readonly p: M5Platform,
    private readonly store: M5Store,
    private readonly milestones: MilestoneService,
  ) {}

  /** Convertit `timeline.json` en plans (un par scénario). */
  static parseTimeline(
    json: string,
    filePath: string,
  ): { plans: PlanInput[]; anomalies: string[] } {
    let data: { scenarios?: Record<string, { paliers?: TimelineStep[] }> };
    try {
      data = JSON.parse(json) as typeof data;
    } catch {
      return fail('VALIDATION', 'timeline_not_json');
    }
    if (!data.scenarios) fail('VALIDATION', 'timeline_without_scenarios');
    const anomalies: string[] = [];
    const plans: PlanInput[] = [];
    for (const [scenario, s] of Object.entries(data.scenarios)) {
      if (!['A', 'B', 'C'].includes(scenario)) {
        anomalies.push(`scénario ignoré : ${scenario}`);
        continue;
      }
      const steps = s.paliers ?? [];
      const ids = new Set(steps.map((x) => x.id));
      plans.push({
        scenario: scenario as M5Scenario,
        name: `${scenario} — timeline.json`,
        day0: '2026-12-01',
        importedFrom: `${filePath}#${scenario}`,
        milestones: steps.map((x) => {
          const deps = (x.depend_de ?? []).filter((d) => {
            if (ids.has(d)) return true;
            anomalies.push(`${x.id} : dépendance inconnue ${d}`);
            return false;
          });
          return {
            planCode: x.id,
            name: x.nom,
            ...(x.phase ? { phase: x.phase } : {}),
            ...(x.debut_mois === undefined ? {} : { startMonth: x.debut_mois }),
            endMonth: x.fin_mois,
            ...(x.fin_optimiste_mois === undefined ? {} : { endOptMonth: x.fin_optimiste_mois }),
            ...(x.fin_pessimiste_mois === undefined ? {} : { endPessMonth: x.fin_pessimiste_mois }),
            critical: Boolean(x.chemin_critique),
            dependsOn: deps.map((d) => ({ planCode: d })),
            sourceRef: `timeline.json#${x.id}`,
          };
        }),
      });
    }
    return { plans, anomalies };
  }

  private async record(
    ctx: RequestContext,
    filePath: string,
    sha256: string,
    mappingVersion: string,
    counts: Record<string, number>,
    anomalies: string[],
  ): Promise<LegacyImportRow> {
    return write(this.p, ctx, 'm5.legacy_import.run', undefined, async (tctx) => {
      const now = this.p.clock.now();
      const row: LegacyImportRow = {
        id: newId(this.p.clock),
        filePath,
        sha256,
        mappingVersion,
        importBatchId: null,
        startedAt: now,
        finishedAt: now,
        counts,
        anomalies,
      };
      await this.store.legacyImports.save(tctx, row);
      await audit(this.p, tctx, {
        action: 'import',
        entity: m5Ref('legacy_import', row.id),
        after: { filePath, sha256, mappingVersion, counts },
      });
      return row;
    });
  }

  private async already(filePath: string, sha256: string, mappingVersion: string) {
    return (await this.store.legacyImports.list({ filePath, sha256, mappingVersion }))[0];
  }

  /** Importe `timeline.json` (contenu fourni par l'appelant ; le fichier n'est jamais modifié). */
  async importTimeline(
    ctx: RequestContext,
    filePath: string,
    content: string,
  ): Promise<BaselineImportReport> {
    await this.p.authz.assert(ctx, 'm5.legacy_import.run');
    const sha = sha256Hex(content);
    const prev = await this.already(filePath, sha, TIMELINE_MAPPING_VERSION);
    if (prev) {
      return {
        importId: prev.id,
        filePath,
        sha256: sha,
        created: 0,
        skipped: true,
        counts: {},
        anomalies: [],
      };
    }
    const { plans, anomalies } = BaselineImportService.parseTimeline(content, filePath);
    let created = 0;
    let milestones = 0;
    for (const plan of plans) {
      const r = await this.milestones.importPlan(ctx, plan);
      if (r.created) {
        created += 1;
        milestones += plan.milestones.length;
      }
    }
    const counts = { baselines: created, milestones };
    const row = await this.record(ctx, filePath, sha, TIMELINE_MAPPING_VERSION, counts, anomalies);
    return {
      importId: row.id,
      filePath,
      sha256: sha,
      created: created + milestones,
      skipped: false,
      counts,
      anomalies,
    };
  }

  /** Charge le plan D (§5.5) ; idempotent. */
  async importScenarioD(ctx: RequestContext): Promise<BaselineImportReport> {
    await this.p.authz.assert(ctx, 'm5.legacy_import.run');
    const content = JSON.stringify(SCENARIO_D_BASELINE);
    const sha = sha256Hex(content);
    const filePath = 'packages/db/seed/m5/baselines/scenario_d_baseline.json';
    const prev = await this.already(filePath, sha, 'scenario-d-v1');
    if (prev)
      return {
        importId: prev.id,
        filePath,
        sha256: sha,
        created: 0,
        skipped: true,
        counts: {},
        anomalies: [],
      };
    const r = await this.milestones.importPlan(ctx, SCENARIO_D_BASELINE);
    const n = r.created ? SCENARIO_D_BASELINE.milestones.length : 0;
    const counts = { baselines: r.created ? 1 : 0, milestones: n };
    const row = await this.record(ctx, filePath, sha, 'scenario-d-v1', counts, []);
    return {
      importId: row.id,
      filePath,
      sha256: sha,
      created: counts.baselines + n,
      skipped: false,
      counts,
      anomalies: [],
    };
  }
}

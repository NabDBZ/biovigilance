/**
 * Vérification d'un déploiement du modèle de langage (`pnpm ai:smoke`, IA-01 ; guide
 * `docs/runbooks/ia-deploiement-modele.md`).
 *
 * Envoie **un paquet fictif** (produit « Velquorastat », données 100 % synthétiques) au fournisseur
 * configuré, puis affiche la sortie, le résultat du vérificateur de citations (le même que le
 * pipeline, `apps/api/src/ai/drafting/verifier`) et les jetons consommés. Le paquet passe d'abord
 * par l'`OutboundGuard` (liste blanche, PII, TransferGuard), exactement comme en production.
 *
 * Configuration lue (jamais saisie ici) :
 * - par défaut, le **registre approuvé** de BioVigil (table `feature_flags`, lecture seule, par
 *   `DATABASE_URL`) ; une clé absente vaut sa valeur prudente ;
 * - ou `--settings <fichier.json>` (clés `m2.ai.*` → valeurs), pour valider un serveur avant la
 *   demande de changement ; le fichier doit lui aussi activer l'indicateur ;
 * - le jeton par `AI_SELF_HOSTED_API_TOKEN` et l'interrupteur `AI_DRAFTING_KILL_SWITCH`.
 *
 * Refuse de tourner (code 2) si l'indicateur `m2.ai.asr_drafting.enabled` est désactivé, si le
 * fournisseur est `disabled` ou s'il manque un élément de configuration. Code 0 : section
 * `generated` sans phrase rejetée ; code 1 : autre résultat ou échec du fournisseur.
 *
 * Options : `--settings <fichier>`, `--lang fr|en` (défaut `fr`), `--json` (sortie JSON).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  aiErrorReason,
  createLlmProvider,
  loadAiEnv,
  loadAiSettings,
  OutboundGuard,
  packageToMessages,
  selfHostedConfigurationGaps,
  type AiSettingsReader,
  type FetchLike,
  type LlmProvider,
} from '@biovigil/ai';
import {
  BiovigilError,
  type JsonValue,
  type RequestContext,
  type TransferGuard,
  type UUID,
} from '@biovigil/contracts';
import {
  aiSectionOutputSchema,
  type AiDraftInputPackage,
  type AiInputItem,
  type AiSectionOutput,
  type AsrHcAiSectionId,
} from '@biovigil/contracts/ai';
import { createStructuredLogger } from '@biovigil/security';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Section rédigée par la vérification (populations particulières). */
export const SMOKE_SECTION: AsrHcAiSectionId = 'asr.6.5';

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const SNAPSHOT_SHA = sha('velquorastat-smoke-snapshot');

const passage = (
  n: number,
  inputType: 'monograph_passage' | 'pubmed_abstract',
  sectionPath: string[],
  text: string,
  page?: number,
): AiInputItem => ({
  label: `P${n}`,
  inputType,
  passageId: `019b0000-0000-7000-8000-00000000a00${n}` as UUID,
  sourceDocumentId: `019b0000-0000-7000-8000-00000000b00${n}` as UUID,
  sectionPath,
  ...(page === undefined ? {} : { pageStart: page, pageEnd: page }),
  text,
  sha256: sha(text),
});

/** Éléments fictifs du paquet (aucune donnée réelle, aucune PII). */
export const SMOKE_ITEMS: readonly AiInputItem[] = [
  passage(
    1,
    'monograph_passage',
    ['PART I', 'WARNINGS AND PRECAUTIONS', 'Special Populations'],
    'Pediatrics: the safety of velquorastat in children has not been established.',
    4,
  ),
  passage(
    2,
    'monograph_passage',
    ['PART I', 'WARNINGS AND PRECAUTIONS', 'Hepatic Impairment'],
    'Velquorastat should be used with caution in patients with hepatic impairment.',
    5,
  ),
  passage(
    3,
    'pubmed_abstract',
    ['Abstract', 'Results'],
    'Among 40 synthetic pediatric subjects treated with velquorastat, 3 developed transient rash.',
  ),
  {
    label: 'P4',
    inputType: 'snapshot_aggregate',
    name: 'interval_case_count',
    value: 7,
    snapshotSha256: SNAPSHOT_SHA,
  },
];

/** Paquet fictif brut (contrôlé ensuite par l'`OutboundGuard`). */
export function smokePackage(language: 'fr' | 'en', instructions: string): AiDraftInputPackage {
  return {
    reportId: '019b0000-0000-7000-8000-0000000000a1' as UUID,
    section: SMOKE_SECTION,
    language,
    promptVersion: 'asr-hc-v1',
    instructions,
    items: [...SMOKE_ITEMS],
  };
}

/** Vérificateur du pipeline (sous-ensemble utilisé). */
export interface SmokeVerifier {
  verifySection(input: {
    section: AsrHcAiSectionId;
    output: AiSectionOutput;
    items: readonly AiInputItem[];
    maxRejectedRatio: number;
  }):
    | {
        state: 'generated' | 'manual_required';
        output: AiSectionOutput;
        rejected: { text: string; reasons: { reason: string; tokens?: string[] }[] }[];
        sentenceCount: number;
        rejectedCount: number;
        manualReason?: string;
      }
    | { state: 'failed'; failureReason: string };
}

/** Consignes versionnées du pipeline (`apps/api/src/ai/drafting/prompts`). */
export interface SmokePrompts {
  resolvePrompts(): {
    version: string;
    instructions(section: AsrHcAiSectionId, language: 'fr' | 'en'): { text: string };
  };
}

/** Charge le vérificateur et les consignes de l'API (exécution par tsx ; aucune dépendance de compilation). */
export async function loadPipelineCode(): Promise<{
  verifier: SmokeVerifier;
  prompts: SmokePrompts;
}> {
  const src = (rel: string) =>
    pathToFileURL(path.join(REPO_ROOT, 'apps/api/src/ai/drafting', rel)).href;
  const verifier = (await import(src('verifier/verifier.ts'))) as SmokeVerifier;
  const prompts = (await import(src('prompts/index.ts'))) as SmokePrompts;
  return { verifier, prompts };
}

/** Lecteur du registre approuvé (`feature_flags`, lecture seule). */
export function rowsReader(rows: ReadonlyMap<string, JsonValue>): AiSettingsReader {
  return {
    flag: (key) => {
      const v = rows.get(key);
      return typeof v === 'boolean'
        ? Promise.resolve(v)
        : Promise.reject(new Error('flag absent ou non booléen'));
    },
    value: (key) =>
      rows.has(key)
        ? Promise.resolve(rows.get(key) as JsonValue)
        : Promise.reject(new Error('absent')),
  };
}

/** Lit les clés `m2.ai.*` approuvées dans la base (valeur, sinon état du flag). */
export async function readRegistry(databaseUrl: string): Promise<Map<string, JsonValue>> {
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const res = await client.query<{ key: string; enabled: boolean; value: JsonValue | null }>(
      "SELECT key, enabled, value FROM feature_flags WHERE key LIKE 'm2.ai.%'",
    );
    return new Map(res.rows.map((r) => [r.key, r.value ?? r.enabled] as const));
  } finally {
    await client.end();
  }
}

/** TransferGuard de la vérification : aucune communication hors Québec n'est autorisée ici. */
const denyingTransferGuard: TransferGuard = {
  assertAllowed: () =>
    Promise.reject(
      new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'errors.transfer.not_authorized', {
        reason: 'ai_smoke',
      }),
    ),
} as unknown as TransferGuard;

/** Entrée de la vérification. */
export interface AiSmokeInput {
  reader: AiSettingsReader;
  env: Record<string, string | undefined>;
  language: 'fr' | 'en';
  /** `fetch` du fournisseur auto-hébergé (tests). */
  fetch?: FetchLike;
  /** Code du pipeline (tests : chargé par {@link loadPipelineCode}). */
  pipeline?: { verifier: SmokeVerifier; prompts: SmokePrompts };
}

/** Résultat de la vérification (sans secret). */
export type AiSmokeResult =
  | { status: 'refused'; reason: string; missing?: string[] }
  | {
      status: 'error';
      provider: string;
      reason: string;
      details: Record<string, unknown>;
    }
  | {
      status: 'done';
      provider: string;
      modelId: string;
      promptVersion: string;
      latencyMs: number;
      usage: { inputTokens: number; outputTokens: number };
      output: AiSectionOutput;
      verification:
        | {
            state: 'generated' | 'manual_required';
            sentenceCount: number;
            rejectedCount: number;
            rejected: { text: string; reasons: string[] }[];
            manualReason?: string;
          }
        | { state: 'failed'; failureReason: string };
      ok: boolean;
    };

const ctx = { correlationId: 'ai-smoke' } as unknown as RequestContext;

/** Exécute la vérification (aucune écriture : ni base, ni audit, ni document). */
export async function runAiSmoke(input: AiSmokeInput): Promise<AiSmokeResult> {
  const env = loadAiEnv(input.env);
  const { settings } = await loadAiSettings(input.reader, env);
  if (env.AI_DRAFTING_KILL_SWITCH) return { status: 'refused', reason: 'kill_switch' };
  if (!settings.enabled) return { status: 'refused', reason: 'flag_disabled' };
  if (settings.provider === 'disabled') return { status: 'refused', reason: 'provider_disabled' };
  if (settings.provider === 'self_hosted') {
    const missing = selfHostedConfigurationGaps(settings, !!env.AI_SELF_HOSTED_API_TOKEN);
    if (missing.length > 0) return { status: 'refused', reason: 'not_configured', missing };
  }
  const pipeline = input.pipeline ?? (await loadPipelineCode());
  const prompts = pipeline.prompts.resolvePrompts();
  const instructions = prompts.instructions(SMOKE_SECTION, input.language).text;
  const provider: LlmProvider = createLlmProvider(settings, {
    ...(env.AI_SELF_HOSTED_API_TOKEN ? { selfHostedToken: env.AI_SELF_HOSTED_API_TOKEN } : {}),
    ...(input.fetch ? { fetch: input.fetch } : {}),
    // Journaux techniques (sans contenu) sur la sortie d'erreur.
    logger: createStructuredLogger({ sink: (l) => process.stderr.write(`${l}\n`) }),
  });
  const guard = new OutboundGuard({
    transferGuard: denyingTransferGuard,
    logger: createStructuredLogger({ sink: (l) => process.stderr.write(`${l}\n`) }),
  });
  try {
    const checked = await guard.check(ctx, smokePackage(input.language, instructions), {
      provider,
      providerOrganizationId: settings.providerOrganizationId,
    });
    const maxOutputTokens = Math.min(
      settings.provider === 'self_hosted' ? settings.selfHostedMaxOutputTokens : 4_000,
      settings.provider === 'fake' ? 4_000 : settings.maxTokensPerReport,
    );
    const result = await provider.generate({
      system: checked.package.instructions,
      messages: packageToMessages(checked.package),
      schema: aiSectionOutputSchema,
      maxOutputTokens,
    });
    const v = pipeline.verifier.verifySection({
      section: SMOKE_SECTION,
      output: result.output,
      items: checked.package.items,
      maxRejectedRatio: settings.maxRejectedSentenceRatio,
    });
    const verification =
      v.state === 'failed'
        ? { state: 'failed' as const, failureReason: v.failureReason }
        : {
            state: v.state,
            sentenceCount: v.sentenceCount,
            rejectedCount: v.rejectedCount,
            rejected: v.rejected.map((r) => ({
              text: r.text,
              reasons: r.reasons.map((x) => x.reason),
            })),
            ...(v.manualReason ? { manualReason: v.manualReason } : {}),
          };
    return {
      status: 'done',
      provider: settings.provider,
      modelId: result.modelId,
      promptVersion: prompts.version,
      latencyMs: result.latencyMs,
      usage: result.usage,
      output: result.output,
      verification,
      ok: verification.state === 'generated' && verification.rejectedCount === 0,
    };
  } catch (error) {
    const reason = aiErrorReason(error);
    if (!reason) throw error;
    return {
      status: 'error',
      provider: settings.provider,
      reason,
      details: { ...((error as BiovigilError).details ?? {}) },
    };
  }
}

/** Rendu lisible du résultat. */
export function formatSmokeResult(r: AiSmokeResult): string {
  const lines: string[] = [];
  if (r.status === 'refused') {
    lines.push(`REFUS : ${r.reason}${r.missing ? ` (manque : ${r.missing.join(', ')})` : ''}`);
    lines.push('Voir docs/runbooks/ia-deploiement-modele.md, section « Configuration ».');
    return lines.join('\n');
  }
  if (r.status === 'error') {
    lines.push(`ÉCHEC du fournisseur ${r.provider} : ${r.reason}`);
    lines.push(`Détails : ${JSON.stringify(r.details)}`);
    lines.push('Voir docs/runbooks/ia-deploiement-modele.md, section « Dépannage ».');
    return lines.join('\n');
  }
  lines.push(
    `Fournisseur : ${r.provider} · modèle : ${r.modelId} · consignes : ${r.promptVersion}`,
  );
  lines.push(
    `Jetons : ${r.usage.inputTokens} en entrée, ${r.usage.outputTokens} en sortie · durée : ${r.latencyMs} ms`,
  );
  lines.push('', `Sortie (section ${r.output.section}) :`);
  if (r.output.nothingToReport) lines.push('  (rien à signaler)');
  r.output.paragraphs.forEach((p, i) => {
    lines.push(`  § ${i + 1}`);
    for (const s of p.sentences) {
      lines.push(`    - ${s.text}`);
      for (const c of s.citations) lines.push(`        [${c.passage}] « ${c.quote} »`);
    }
  });
  if (r.output.gaps.length > 0) lines.push(`  Lacunes : ${r.output.gaps.join(' ; ')}`);
  lines.push('', 'Vérificateur de citations :');
  const v = r.verification;
  if (v.state === 'failed') {
    lines.push(`  ÉCHEC : ${v.failureReason}`);
  } else {
    lines.push(
      `  État : ${v.state}${v.manualReason ? ` (${v.manualReason})` : ''} · phrases : ${v.sentenceCount} · rejetées : ${v.rejectedCount}`,
    );
    for (const x of v.rejected) lines.push(`  ✗ ${x.reasons.join(', ')} : ${x.text}`);
  }
  lines.push(
    '',
    r.ok ? 'RÉSULTAT : OK' : 'RÉSULTAT : À EXAMINER (voir le guide, « Vérification »)',
  );
  return lines.join('\n');
}

function parseArgs(argv: readonly string[]) {
  const out: { settings?: string; lang: 'fr' | 'en'; json: boolean } = { lang: 'fr', json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--settings') out.settings = argv[++i];
    else if (a === '--lang') out.lang = argv[++i] === 'en' ? 'en' : 'fr';
    else if (a === '--json') out.json = true;
  }
  return out;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  let rows: Map<string, JsonValue>;
  if (args.settings) {
    const file = path.resolve(process.env['INIT_CWD'] ?? process.cwd(), args.settings);
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Record<string, JsonValue>;
    rows = new Map(Object.entries(parsed).filter(([k]) => k.startsWith('m2.ai.')));
  } else {
    const url = process.env['DATABASE_URL'];
    if (!url) {
      process.stderr.write(
        'REFUS : DATABASE_URL absent (registre de configuration) ; ou passez --settings <fichier.json>.\n',
      );
      return 2;
    }
    rows = await readRegistry(url);
  }
  const result = await runAiSmoke({
    reader: rowsReader(rows),
    env: process.env,
    language: args.lang,
  });
  process.stdout.write(
    `${args.json ? JSON.stringify(result, null, 2) : formatSmokeResult(result)}\n`,
  );
  if (result.status === 'refused') return 2;
  return result.status === 'done' && result.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => process.exit(code),
    (error: unknown) => {
      // Aucun détail de configuration : nom de l'erreur, et noms des variables pour `ConfigError`.
      const name = error instanceof Error ? error.name : 'inconnu';
      const detail = name === 'ConfigError' ? ` — ${(error as Error).message}` : '';
      process.stderr.write(`ÉCHEC : ${name}${detail}\n`);
      process.exit(1);
    },
  );
}

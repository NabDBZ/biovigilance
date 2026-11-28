/**
 * Analyse des registres transverses (`docs/specs/04_registres_transverses.md`) :
 * §2 (règles d'échéance), §3.1 (préfixes d'événements) et §3.3 (événements).
 *
 * Aucune valeur n'est inventée : chaque champ est recopié du markdown (texte brut) ; seules la
 * forme de calcul, le module et le statut sont normalisés à partir du texte.
 */
import { createHash } from 'node:crypto';
import type {
  EventPrefixEntry,
  EventRegistryEntry,
  RetiredEventEntry,
  RuleRegistryEntry,
  RuleRegistryStatus,
} from '../../../packages/contracts/src/registry/types.js';
import type { ModuleCode } from '../../../packages/contracts/src/common.js';
import type { DeadlineComputationKind } from '../../../packages/contracts/src/deadlines.js';

const KINDS: readonly DeadlineComputationKind[] = [
  'hours',
  'calendar_days',
  'business_days',
  'months',
  'offset_before',
  'anchor',
  'explicit',
];

/** Erreur d'analyse du registre (le message cite la ligne fautive). */
export class RegistryParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistryParseError';
  }
}

/** Extrait une section `## <n>.` jusqu'à la section suivante de même niveau. */
export function extractSection(markdown: string, sectionNumber: string): string {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## ${sectionNumber}. `));
  if (start < 0) throw new RegistryParseError(`section ${sectionNumber} introuvable`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^## \d/.test(lines[i] ?? '')) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** Extrait une sous-section `### <n>` jusqu'au titre suivant de niveau 2 ou 3. */
export function extractSubsection(section: string, subsectionNumber: string): string {
  const lines = section.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`### ${subsectionNumber} `));
  if (start < 0) throw new RegistryParseError(`sous-section ${subsectionNumber} introuvable`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#{2,3} /.test(lines[i] ?? '')) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** Découpe une ligne de tableau markdown en cellules (les `\|` échappés sont conservés). */
export function splitRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return inner.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

/** Lignes de données du premier tableau dont l'en-tête commence par `headerStart`. */
export function tableRows(text: string, headerStart: string): string[][] {
  const lines = text.split('\n');
  const h = lines.findIndex((l) => l.startsWith(headerStart));
  if (h < 0) throw new RegistryParseError(`tableau « ${headerStart} » introuvable`);
  const rows: string[][] = [];
  for (let i = h + 2; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!line.startsWith('|')) break;
    rows.push(splitRow(line));
  }
  return rows;
}

function toModule(cell: string, context: string): ModuleCode {
  const m = /^M([0-7])\b/.exec(cell.trim());
  if (!m) throw new RegistryParseError(`module illisible « ${cell} » (${context})`);
  return `m${m[1]}` as ModuleCode;
}

function moduleList(cell: string, context: string): ModuleCode[] {
  const t = cell.trim();
  if (t === '—' || t === '') return [];
  return t.split(',').map((x) => toModule(x.trim(), context));
}

function stripCode(cell: string): string {
  return cell.replace(/~~/g, '').replace(/`/g, '').trim();
}

/**
 * Développe une cellule de code groupé : `A_T1_5BD / _T2_10BD` → `A_T1_5BD`, `A_T2_10BD`
 * (le suffixe remplace autant de segments finaux du premier code qu'il en contient).
 */
export function expandCodes(cell: string): string[] {
  const parts = stripCode(cell)
    .split(' / ')
    .map((p) => p.trim());
  const first = parts[0] ?? '';
  const out = [first];
  const segs = first.split('_');
  for (const suffix of parts.slice(1)) {
    if (!suffix.startsWith('_')) {
      out.push(suffix);
      continue;
    }
    const sufSegs = suffix.slice(1).split('_');
    out.push([...segs.slice(0, segs.length - sufSegs.length), ...sufSegs].join('_'));
  }
  return out;
}

function statusOf(computation: string, retired: boolean): RuleRegistryStatus {
  if (retired || computation.startsWith('retirée')) return 'retired';
  if (computation.startsWith('classe de conservation')) return 'retention_class';
  if (computation.startsWith('barrière')) return 'barrier';
  if (computation.startsWith('action')) return 'action';
  return 'active';
}

function shapeOf(computation: string): DeadlineComputationKind | null {
  const first = /^([a-z_]+)/.exec(computation)?.[1];
  return KINDS.find((k) => k === first) ?? null;
}

function reqList(cell: string): string[] {
  const t = cell.trim();
  if (t === '—' || t === '') return [];
  return t.split(',').map((r) => {
    const v = r.trim();
    return v.startsWith('REQ-') ? v : `REQ-${v}`;
  });
}

/** Empreinte SHA-256 d'un texte (synchronisation du registre généré). */
export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Résultat de l'analyse du §2. */
export interface ParsedRules {
  sourceSha256: string;
  entries: RuleRegistryEntry[];
}

/** Analyse le registre des règles d'échéance (§2). */
export function parseRuleRegistry(markdown: string): ParsedRules {
  const section = extractSection(markdown, '2');
  const rows = tableRows(section, '| # | RULE_CODE |');
  const entries: RuleRegistryEntry[] = [];
  for (const cells of rows) {
    if (cells.length !== 8) {
      throw new RegistryParseError(
        `ligne de règle à ${cells.length} colonnes : ${cells.join(' | ')}`,
      );
    }
    const [num, codeCell, moduleCell, day0, delay, computation, legalBasis, req] = cells as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const row = Number(num);
    if (!Number.isInteger(row))
      throw new RegistryParseError(`numéro de ligne illisible « ${num} »`);
    const retired = codeCell.includes('~~');
    const status = statusOf(computation, retired);
    const shape = status === 'active' ? shapeOf(computation) : null;
    if (status === 'active' && shape === null) {
      throw new RegistryParseError(`ligne ${row} : forme de calcul inconnue « ${computation} »`);
    }
    const codes = expandCodes(codeCell);
    for (const code of codes) {
      entries.push({
        row,
        code,
        module: toModule(moduleCell, `ligne ${row}`),
        isPattern: code.includes('<'),
        ...(codes.length > 1 ? { groupedWith: codes.filter((c) => c !== code) } : {}),
        day0,
        delay,
        shape,
        computation,
        legalBasis,
        reqs: reqList(req),
        status,
      });
    }
  }
  return { sourceSha256: sha256(section), entries };
}

/** Résultat de l'analyse du §3. */
export interface ParsedEvents {
  sourceSha256: string;
  prefixes: EventPrefixEntry[];
  /** Événements en vigueur. */
  events: EventRegistryEntry[];
  /** Lignes ~~barrées~~ (événements retirés ou remplacés). */
  retired: RetiredEventEntry[];
}

/** Analyse le registre des événements (§3.1 et §3.3). */
export function parseEventRegistry(markdown: string): ParsedEvents {
  const section = extractSection(markdown, '3');
  const prefixRows = tableRows(extractSubsection(section, '3.1'), '| Préfixe | Module |');
  const prefixes: EventPrefixEntry[] = [];
  for (const cells of prefixRows) {
    const [prefixCell = '', moduleCell = '', schemasCell = ''] = cells;
    const beforeEx = prefixCell.split('(ex-')[0] ?? '';
    const names = [...beforeEx.matchAll(/`([a-z]+)`/g)].map((m) => m[1] ?? '');
    const formerly = [...(prefixCell.split('(ex-')[1] ?? '').matchAll(/`([a-z0-9]+)\.\*`/g)].map(
      (m) => m[1] ?? '',
    );
    const moduleFormerly = [
      ...(moduleCell.split('(ex-')[1] ?? '').matchAll(/`([a-z0-9]+)\.\*`/g),
    ].map((m) => m[1] ?? '');
    const module = toModule(moduleCell, `préfixe ${prefixCell}`);
    for (const prefix of names) {
      prefixes.push({
        prefix,
        module,
        schemas: schemasCell.replace(/`/g, ''),
        ...(formerly.length + moduleFormerly.length > 0
          ? { formerly: [...formerly, ...moduleFormerly] }
          : {}),
      });
    }
  }
  const eventRows = tableRows(extractSubsection(section, '3.3'), '| Événement | Émetteur |');
  const events: EventRegistryEntry[] = [];
  const retired: RetiredEventEntry[] = [];
  for (const cells of eventRows) {
    if (cells.length !== 5) {
      throw new RegistryParseError(
        `ligne d'événement à ${cells.length} colonnes : ${cells.join(' | ')}`,
      );
    }
    const [nameCell, emitterCell, declared, announced, payload] = cells as [
      string,
      string,
      string,
      string,
      string,
    ];
    const name = stripCode(nameCell);
    if (nameCell.includes('~~')) {
      if (moduleList(declared, name).length + moduleList(announced, name).length > 0) {
        throw new RegistryParseError(`événement retiré ${name} avec des consommateurs`);
      }
      retired.push({ name, emitter: toModule(emitterCell, name), note: payload });
      continue;
    }
    events.push({
      name,
      emitter: toModule(emitterCell, name),
      declaredConsumers: moduleList(declared, name),
      announcedConsumers: moduleList(announced, name),
      payloadSummary: payload,
    });
  }
  return { sourceSha256: sha256(section), prefixes, events, retired };
}

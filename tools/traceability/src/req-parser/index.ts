/**
 * Analyseur de REQ (lot M7-05) : lit les tableaux de la section 2 (« Exigences réglementaires »)
 * des specs de module et produit le registre `M7Requirement` ; compare deux registres (ajouts,
 * changements, retraits explicites, disparitions sans retrait).
 *
 * Règles de lecture (M7 §3.1, étape 3 ; §12) :
 * - seules les lignes de tableau de la section `## 2.` dont la première cellule est un code
 *   `REQ-M<n>-NNN` comptent (les mentions ailleurs dans la spec sont des renvois) ;
 * - fonctions transverses (`docs/specs/ia/IA-NN_*.md`, codes `REQ-IA-NNN`, module `ia`) : la
 *   section des exigences est `## 2.` ou toute section `## <n>. Exigences…` (la §2 d'IA-01 décrit
 *   le gabarit du RSA ; ses exigences sont en §13) ;
 * - l'en-tête du tableau fixe les colonnes (REQ, Exigence, Base, Délai, Source, Statut) ;
 * - un code barré (`~~REQ-…~~`) ou un statut « retiré » vaut retrait explicite ;
 * - statut : « confirmé… » (y compris « confirmé ; détail à confirmer ») et « exigence interne »
 *   → `confirmed` (valeur prudente : un test est exigé) ; « à confirmer » → `to_confirm` ;
 * - une source « idem » reprend la dernière URL du même tableau ;
 * - un code en double dans une spec, une ligne mal formée ou un code d'un autre module est une
 *   erreur de spec (« Spec mal formée → CI en échec, message clair », §11).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';

/** Statut d'une exigence (`M7ReqStatus`). */
export type ReqStatus = 'confirmed' | 'to_confirm' | 'withdrawn';

/** Exigence lue dans une spec. */
export interface ParsedRequirement {
  code: string;
  /** `m0` … `m8`, ou `ia` (fonction transverse IA-01). */
  module: string;
  text: string;
  basis: string;
  timing: string | null;
  sourceUrl: string;
  status: ReqStatus;
  /** Statut tel qu'écrit dans la spec (sans mise en forme). */
  statusRaw: string;
  specPath: string;
  specGitBlob: string;
}

/** Erreur de spec (message clair, chemin et ligne). */
export interface SpecError {
  specPath: string;
  line: number;
  message: string;
}

/** Résultat de la lecture d'une spec. */
export interface ParsedSpec {
  requirements: ParsedRequirement[];
  errors: SpecError[];
}

/** Code d'exigence (contrats M7 : `reqCodeSchema`) : module `M0` à `M8` ou fonction `IA`. */
export const REQ_CODE_RE = /^REQ-(?:M[0-8]|IA)-\d{3}$/;
const REQ_ROW_RE = /^\|\s*(~~)?\s*(REQ-(?:M[0-8]|IA)-\d{3})\s*(~~)?\s*\|/;
const URL_RE = /https?:\/\/[^\s)|>\]]+/g;

/** Supprime la mise en forme Markdown d'une cellule (gras, italique, code, barré). */
export function plain(cell: string): string {
  return cell
    .replace(/~~/g, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/(^|\s)\*(\S[^*]*)\*/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Découpe une ligne de tableau Markdown en cellules (les `\|` échappés restent dans la cellule). */
export function splitRow(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < body.length; i += 1) {
    const ch = body.charAt(i);
    if (ch === '\\' && body[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/** Statut normalisé depuis la cellule « Statut ». */
export function normalizeStatus(raw: string): ReqStatus {
  const s = plain(raw).toLowerCase();
  if (/^(retir[ée]|withdrawn|supprim[ée])/.test(s)) return 'withdrawn';
  if (/^confirm[ée]/.test(s) || /^exigence interne/.test(s) || /^confirmed/.test(s)) {
    return 'confirmed';
  }
  return 'to_confirm';
}

type Column = 'code' | 'text' | 'basis' | 'timing' | 'source' | 'status';

function headerColumns(cells: string[]): Partial<Record<Column, number>> | undefined {
  const map: Partial<Record<Column, number>> = {};
  cells.forEach((c, i) => {
    const h = plain(c).toLowerCase();
    if (h === 'req' || h === 'id' || h === 'code') map.code = i;
    else if (h.startsWith('exigence')) map.text = i;
    else if (h.startsWith('base')) map.basis = i;
    else if (h.startsWith('délai') || h.startsWith('delai') || h.startsWith('fréquence')) {
      map.timing = i;
    } else if (h.startsWith('source')) map.source = i;
    else if (h.startsWith('statut') || h === 'status') map.status = i;
  });
  return map.code === 0 && map.text !== undefined && map.status !== undefined ? map : undefined;
}

/** Module attendu d'après le nom de fichier de la spec (`M4_…md` → `m4`, `IA-01_…md` → `ia`). */
export function moduleOfSpec(specPath: string): string | undefined {
  const m = /(?:^|\/)M(\d)_[^/]*\.md$/.exec(specPath);
  if (m) return `m${m[1]}`;
  return /(?:^|\/)IA-\d{2}_[^/]*\.md$/.test(specPath) ? 'ia' : undefined;
}

/** Module d'un code d'exigence (`REQ-M4-001` → `m4`, `REQ-IA-001` → `ia`). */
export function moduleOfCode(code: string): string | undefined {
  const m = /^REQ-(?:M(\d)|(IA))-\d{3}$/.exec(code);
  if (!m) return undefined;
  return m[1] !== undefined ? `m${m[1]}` : 'ia';
}

/** Vrai si le titre `## …` ouvre la section des exigences de la spec. */
function isRequirementsHeading(line: string, module: string | undefined): boolean {
  if (/^##\s+2\.(\s|$)/.test(line)) return true;
  return module === 'ia' && /^##\s+\d+\.\s+Exigences\b/i.test(line);
}

/** Lit les exigences de la section 2 d'une spec. */
export function parseSpecRequirements(
  specPath: string,
  content: string,
  specGitBlob: string,
): ParsedSpec {
  const lines = content.split(/\r?\n/);
  const requirements: ParsedRequirement[] = [];
  const errors: SpecError[] = [];
  const seen = new Set<string>();
  const expectedModule = moduleOfSpec(specPath);
  let inSection2 = false;
  let columns: Partial<Record<Column, number>> | undefined;
  let lastUrl = '';

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (/^##\s/.test(line)) {
      inSection2 = isRequirementsHeading(line, expectedModule);
      columns = undefined;
      return;
    }
    if (!inSection2 || !line.trim().startsWith('|')) return;
    const cells = splitRow(line);
    const header = headerColumns(cells);
    if (header) {
      columns = header;
      lastUrl = '';
      return;
    }
    const m = REQ_ROW_RE.exec(line);
    if (!m) return;
    const code = m[2] ?? '';
    if (!columns) {
      errors.push({
        specPath,
        line: lineNo,
        message: `${code} : ligne hors d'un tableau à en-tête « REQ | Exigence | … | Statut »`,
      });
      return;
    }
    const width = Math.max(...Object.values(columns).map((v) => v ?? 0)) + 1;
    if (cells.length !== width) {
      errors.push({
        specPath,
        line: lineNo,
        message: `${code} : ${cells.length} cellules au lieu de ${width} (barre verticale non échappée ?)`,
      });
      return;
    }
    if (seen.has(code)) {
      errors.push({ specPath, line: lineNo, message: `${code} : code en double dans la spec` });
      return;
    }
    seen.add(code);
    const module = moduleOfCode(code) ?? 'unknown';
    if (expectedModule && module !== expectedModule) {
      errors.push({
        specPath,
        line: lineNo,
        message: `${code} : code d'un autre module que la spec (${expectedModule.toUpperCase()})`,
      });
      return;
    }
    const cols = columns;
    const cell = (c: Column): string => {
      const i = cols[c];
      return i === undefined ? '' : (cells[i] ?? '');
    };
    const sourceCell = cell('source');
    const urls = sourceCell.match(URL_RE);
    let sourceUrl = urls?.[0] ?? '';
    if (urls) lastUrl = urls[urls.length - 1] ?? lastUrl;
    else if (
      /^\s*(idem|id\.|ibid)/i.test(plain(sourceCell)) ||
      plain(sourceCell).startsWith('URL')
    ) {
      sourceUrl = lastUrl;
    }
    if (!sourceUrl) sourceUrl = plain(sourceCell);
    const struck = Boolean(m[1] && m[3]);
    const statusRaw = plain(cell('status'));
    const timing = plain(cell('timing'));
    requirements.push({
      code,
      module,
      text: plain(cell('text')),
      basis: plain(cell('basis')),
      timing: timing === '' || timing === '—' ? null : timing,
      sourceUrl,
      status: struck ? 'withdrawn' : normalizeStatus(statusRaw),
      statusRaw,
      specPath,
      specGitBlob,
    });
  });
  return { requirements, errors };
}

/** Changement d'un registre à l'autre (`validation.requirement.changed`). */
export interface RequirementDiff {
  added: string[];
  changed: string[];
  /** Retraits explicites (statut `withdrawn`). */
  withdrawn: string[];
  /** Codes absents du nouveau registre sans retrait explicite (barrière CI, §12). */
  disappeared: string[];
}

/** Champs dont le changement compte comme une modification de l'exigence. */
const SIGNIFICANT: (keyof ParsedRequirement)[] = ['text', 'basis', 'timing', 'sourceUrl', 'status'];

/** Compare deux registres (précédent → courant). */
export function diffRequirements(
  previous: readonly (Pick<ParsedRequirement, 'code' | 'status'> & Partial<ParsedRequirement>)[],
  current: readonly ParsedRequirement[],
): RequirementDiff {
  const prev = new Map(previous.map((r) => [r.code, r]));
  const cur = new Map(current.map((r) => [r.code, r]));
  const out: RequirementDiff = { added: [], changed: [], withdrawn: [], disappeared: [] };
  for (const r of current) {
    const p = prev.get(r.code);
    if (!p) {
      out.added.push(r.code);
    } else if (r.status === 'withdrawn' && p.status !== 'withdrawn') {
      out.withdrawn.push(r.code);
    } else if (SIGNIFICANT.some((k) => k in p && p[k] !== r[k])) {
      out.changed.push(r.code);
    }
  }
  for (const p of previous) {
    if (!cur.has(p.code) && p.status !== 'withdrawn') out.disappeared.push(p.code);
  }
  for (const k of ['added', 'changed', 'withdrawn', 'disappeared'] as const) out[k].sort();
  return out;
}

/** Empreinte git d'un contenu (identique à `git hash-object`). */
export function gitBlobHash(content: string | Buffer): string {
  const buf = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

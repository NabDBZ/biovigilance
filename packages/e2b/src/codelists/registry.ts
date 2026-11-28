/**
 * Registre des listes de codes et chargeur de l'Appendix I(F).
 *
 * Le format interne d'échange est un CSV normalisé `list_id,code,label` (UTF-8, en-tête requis).
 * La conversion des fichiers officiels de l'Appendix I(F) vers ce format sera écrite dès que le
 * package ICH v1.11 sera disponible dans le dépôt (son format exact n'a pas pu être consulté :
 * site ICH inaccessible lors de la construction). Une liste chargée depuis le package remplace
 * la liste intégrée de même identifiant et porte `source = 'ich-package'`, `verified = true`.
 */
import { BUILTIN_CODE_LISTS, type CodeList } from './builtin.js';

export class CodeListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CodeListError';
  }
}

export class CodeListRegistry {
  private readonly lists = new Map<string, CodeList>();

  constructor(lists: readonly CodeList[] = BUILTIN_CODE_LISTS) {
    for (const l of lists) this.lists.set(l.id, { ...l, entries: [...l.entries] });
  }

  get(id: string): CodeList | undefined {
    return this.lists.get(id);
  }

  ids(): string[] {
    return [...this.lists.keys()].sort();
  }

  /** Vrai si `code` appartient à la liste `id`. Une liste inconnue lève une erreur. */
  has(id: string, code: string): boolean {
    const l = this.lists.get(id);
    if (!l) throw new CodeListError(`liste de codes inconnue : ${id}`);
    return l.entries.some((e) => e.code === code);
  }

  label(id: string, code: string): string | undefined {
    return this.lists.get(id)?.entries.find((e) => e.code === code)?.label;
  }

  /** Remplace (ou ajoute) des listes, par exemple celles du package ICH. */
  withLists(lists: readonly CodeList[]): CodeListRegistry {
    const merged = new Map(this.lists);
    for (const l of lists) merged.set(l.id, l);
    return new CodeListRegistry([...merged.values()]);
  }

  /** Listes encore non vérifiées contre le package ICH (à signaler en validation). */
  unverified(): string[] {
    return [...this.lists.values()].filter((l) => !l.verified).map((l) => l.id);
  }
}

/** Analyse un CSV normalisé `list_id,code,label` (guillemets doubles RFC 4180 acceptés). */
export function loadCodeListsCsv(
  csv: string,
  elements: Record<string, string> = {},
  source: CodeList['source'] = 'ich-package',
): CodeList[] {
  const rows = parseCsv(csv.replace(/^\uFEFF/, ''));
  const header = rows.shift();
  if (!header || header.join(',') !== 'list_id,code,label') {
    throw new CodeListError('en-tête attendu : list_id,code,label');
  }
  const byId = new Map<string, CodeList>();
  rows.forEach((row, i) => {
    if (row.length === 1 && row[0] === '') return;
    if (row.length !== 3) throw new CodeListError(`ligne ${i + 2} : 3 colonnes attendues`);
    const [id, code, label] = row as [string, string, string];
    if (!id || !code) throw new CodeListError(`ligne ${i + 2} : identifiant ou code vide`);
    let l = byId.get(id);
    if (!l) {
      l = {
        id,
        element: elements[id] ?? BUILTIN_CODE_LISTS.find((b) => b.id === id)?.element ?? '?',
        source,
        verified: source === 'ich-package',
        entries: [],
      };
      byId.set(id, l);
    }
    if (l.entries.some((e) => e.code === code)) {
      throw new CodeListError(`ligne ${i + 2} : code en double ${id}/${code}`);
    }
    l.entries.push({ code, label });
  });
  return [...byId.values()];
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (quoted) throw new CodeListError('guillemet non fermé');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export const defaultCodeLists = new CodeListRegistry();

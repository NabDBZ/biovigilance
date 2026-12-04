/**
 * Collecteur de tests (lot M7-06) : relève les références `REQ-M<n>-NNN` des tests du dépôt et
 * `REQ-IA-NNN` (fonction transverse IA-01) des tests du dépôt et les résultats JUnit, pour produire `M7TestCase` et `M7TestExecution`.
 *
 * Sources reconnues (rapprochement exact, aucune heuristique sur les commentaires) :
 * - Gherkin (`*.feature`) : étiquettes `@REQ-…` d'un scénario, plus celles de la fonctionnalité ;
 * - Vitest et Playwright (`*.test.ts(x)`, `*.spec.ts(x)`) : codes présents dans le **titre**
 *   d'un `describe`, `it`, `test` (formes `@REQ-…`, `[REQ-…]` ou `REQ-…`), y compris
 *   `.skip`, `.only`, `.skipIf(…)`, `.runIf(…)`, `.each(…)`, `.concurrent` ;
 * - JUnit XML (rapporteur `junit` de Vitest ou de Playwright) : résultats par cas.
 * Un code cité seulement dans un commentaire n'est pas une preuve de test.
 *
 * @packageDocumentation
 */

/** Type de test (`M7TestType`). */
export type TestType = 'iq' | 'oq' | 'pq' | 'unit' | 'e2e' | 'acceptance' | 'manual';

/** Résultat d'exécution (`M7TestResult`). */
export type TestResult = 'pass' | 'fail' | 'blocked' | 'not_run';

/** Cas de test relevé. */
export interface CollectedTestCase {
  /** Chemin + titre (unique). */
  key: string;
  type: TestType;
  filePath: string;
  title: string;
  line: number;
  reqCodes: string[];
  /** Vrai si le cas s'exécute (Vitest, Playwright) ; faux pour un scénario Gherkin seul. */
  executable: boolean;
}

const CODE_RE = /REQ-(?:M[0-8]|IA)-\d{3}/g;

/** Codes REQ cités dans un texte (dédoublonnés, triés). */
export function reqCodesIn(text: string): string[] {
  return [...new Set(text.match(CODE_RE) ?? [])].sort();
}

/** Type d'un test d'après son chemin. */
export function testTypeOf(filePath: string): TestType {
  if (filePath.endsWith('.feature') || /(^|\/)tests?\/acceptance\//.test(filePath)) {
    return 'acceptance';
  }
  if (/\.spec\.tsx?$/.test(filePath) || /(^|\/)e2e\//.test(filePath)) return 'e2e';
  if (/(^|\/)tools\/iq\//.test(filePath)) return 'iq';
  return 'unit';
}

const SCENARIO_RE =
  /^\s*(Scénario|Scenario|Plan du scénario|Plan du Scénario|Scenario Outline|Exemple|Example)\s*:\s*(.+?)\s*$/;
const FEATURE_RE = /^\s*(Fonctionnalité|Feature)\s*:/;

/** Scénarios Gherkin d'un fichier `.feature`. */
export function collectFromFeature(filePath: string, content: string): CollectedTestCase[] {
  const out: CollectedTestCase[] = [];
  let pendingTags: string[] = [];
  let featureTags: string[] = [];
  content.split(/\r?\n/).forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) return;
    if (trimmed.startsWith('@')) {
      pendingTags.push(...reqCodesIn(trimmed));
      return;
    }
    if (FEATURE_RE.test(line)) {
      featureTags = pendingTags;
      pendingTags = [];
      return;
    }
    const m = SCENARIO_RE.exec(line);
    if (m) {
      const title = `${m[1]}: ${m[2]}`;
      out.push({
        key: `${filePath}::${title}`,
        type: 'acceptance',
        filePath,
        title,
        line: idx + 1,
        reqCodes: [...new Set([...featureTags, ...pendingTags])].sort(),
        executable: false,
      });
      pendingTags = [];
    } else if (trimmed !== '') {
      pendingTags = [];
    }
  });
  return out;
}

const MODIFIER = String.raw`(?:\.(?:skip|only|todo|concurrent|sequential|fails|serial|parallel|fixme|slow)|\.(?:skipIf|runIf|each|for|describe|step)\((?:[^()]|\([^()]*\))*\))*`;
const CALL_RE = new RegExp(
  String.raw`(?<![\w$.])(describe|it|test|suite|bench)${MODIFIER}\s*\(\s*(['"\`])((?:\\.|(?!\2)[\s\S])*?)\2`,
  'g',
);

/** Titres de tests Vitest ou Playwright citant au moins un REQ. */
export function collectFromTsTest(filePath: string, content: string): CollectedTestCase[] {
  const out: CollectedTestCase[] = [];
  const seen = new Map<string, number>();
  for (const m of content.matchAll(CALL_RE)) {
    const title = (m[3] ?? '')
      .replace(/\\(['"`\\])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    const reqCodes = reqCodesIn(title);
    if (reqCodes.length === 0) continue;
    const line = content.slice(0, m.index).split('\n').length;
    const base = `${filePath}::${m[1]}::${title}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({
      key: n === 1 ? base : `${base}#${n}`,
      type: testTypeOf(filePath),
      filePath,
      title,
      line,
      reqCodes,
      executable: true,
    });
  }
  return out;
}

/** Fichier de test reconnu par le collecteur. */
export function isTestFile(filePath: string): boolean {
  return /\.feature$/.test(filePath) || /\.(test|spec)\.(ts|tsx|mts|js|mjs)$/.test(filePath);
}

/** Collecte les cas d'un fichier selon son extension. */
export function collectFromFile(filePath: string, content: string): CollectedTestCase[] {
  return filePath.endsWith('.feature')
    ? collectFromFeature(filePath, content)
    : collectFromTsTest(filePath, content);
}

/** Résultat JUnit d'un cas. */
export interface JunitCase {
  /** Attribut `classname` (Vitest : chemin du fichier). */
  classname: string;
  /** Attribut `name` (Vitest : « describe > it »). */
  name: string;
  /** Attribut `file`, s'il existe (Playwright). */
  file?: string;
  result: TestResult;
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m?.[1] === undefined ? undefined : decodeXml(m[1]);
}

/** Lit un rapport JUnit XML. */
export function parseJunit(xml: string): JunitCase[] {
  const out: JunitCase[] = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const m of xml.matchAll(re)) {
    const tag = m[1] ?? '';
    const body = m[3] ?? '';
    let result: TestResult = 'pass';
    if (/<(failure|error)\b/.test(body)) result = 'fail';
    else if (/<skipped\b/.test(body)) result = 'not_run';
    const file = attr(tag, 'file');
    out.push({
      classname: attr(tag, 'classname') ?? '',
      name: attr(tag, 'name') ?? '',
      ...(file ? { file } : {}),
      result,
    });
  }
  return out;
}

const RANK: Record<TestResult, number> = { fail: 3, blocked: 2, pass: 1, not_run: 0 };

/**
 * Rapproche les résultats JUnit des cas exécutables : même fichier (suffixe de chemin) et titre
 * égal au dernier segment du nom JUnit ou contenu dans celui-ci (titre d'un `describe`). Le pire
 * résultat l'emporte quand plusieurs cas JUnit correspondent (un `describe` couvre ses tests).
 */
export function matchJunit(
  cases: readonly CollectedTestCase[],
  junit: readonly JunitCase[],
): Map<string, TestResult> {
  const out = new Map<string, TestResult>();
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  for (const tc of cases) {
    if (!tc.executable) continue;
    for (const j of junit) {
      const file = j.file ?? j.classname;
      if (!file || !(tc.filePath.endsWith(file) || file.endsWith(tc.filePath))) continue;
      const segments = norm(j.name).split(' > ').map(norm);
      if (!segments.includes(norm(tc.title))) continue;
      const prev = out.get(tc.key);
      if (!prev || RANK[j.result] > RANK[prev]) out.set(tc.key, j.result);
    }
  }
  return out;
}

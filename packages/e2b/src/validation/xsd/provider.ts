/**
 * Fournisseurs de schémas XSD.
 *
 * - `FileSystemXsdProvider` lit un répertoire de schémas (ex. `schemas/ich/1.11/…` extrait par
 *   `scripts/fetch-ich-package.ts`), vérifie leurs sommes contre le manifeste et marque le jeu
 *   comme officiel seulement si le manifeste l'atteste.
 * - `testOnlyXsdProvider()` charge `schemas/test-only/BIOVIGIL-TEST-ONLY-minimal-icsr.xsd`, un
 *   schéma MINIMAL écrit pour les tests du paquet. Ce n'est PAS la XSD ICH : il ne contrôle que
 *   l'enveloppe et ne doit jamais servir à déclarer un message conforme.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface XsdFile {
  fileName: string;
  contents: string;
}

export interface XsdBundle {
  /** Nom (relatif) du schéma d'entrée parmi `files`. */
  entry: string;
  files: XsdFile[];
}

export interface XsdProvider {
  readonly id: string;
  /** Vrai seulement pour les schémas officiels ICH vérifiés par somme. */
  readonly official: boolean;
  /** Provenance (URL et date de consultation) pour la traçabilité (REQ-M1-038). */
  readonly source: string;
  load(): Promise<XsdBundle>;
}

export class XsdProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XsdProviderError';
  }
}

/** Racine du paquet (fonctionne depuis `src/` comme depuis `dist/`). */
export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export interface ManifestLike {
  status: string;
  packageVersion: string | null;
  zipUrl: string | null;
  retrievedAt: string | null;
  files: { path: string; sha256: string }[];
}

export class FileSystemXsdProvider implements XsdProvider {
  readonly official: boolean;
  readonly source: string;

  constructor(
    readonly id: string,
    private readonly dir: string,
    private readonly entry: string,
    private readonly opts: { manifest?: ManifestLike; packageRoot?: string; source?: string } = {},
  ) {
    const m = opts.manifest;
    this.official = m?.status === 'fetched';
    this.source =
      opts.source ??
      (m && this.official
        ? `${m.zipUrl ?? '?'} (package ${m.packageVersion ?? '?'}, consulté le ${m.retrievedAt ?? '?'})`
        : 'local (non officiel)');
  }

  async load(): Promise<XsdBundle> {
    if (!existsSync(this.dir))
      throw new XsdProviderError(`répertoire de schémas absent : ${this.id}`);
    const files = walk(this.dir)
      .filter((p) => p.endsWith('.xsd'))
      .map((p) => ({ abs: p, fileName: relative(this.dir, p).split(sep).join('/') }));
    if (!files.some((f) => f.fileName === this.entry)) {
      throw new XsdProviderError(`schéma d'entrée introuvable : ${this.entry}`);
    }
    const m = this.opts.manifest;
    const root = this.opts.packageRoot ?? PACKAGE_ROOT;
    const out: XsdFile[] = [];
    for (const f of files) {
      const buf = readFileSync(f.abs);
      if (m && this.official) {
        const rel = relative(root, f.abs).split(sep).join('/');
        const expected = m.files.find((x) => x.path === rel)?.sha256;
        const actual = createHash('sha256').update(buf).digest('hex');
        if (expected !== actual) throw new XsdProviderError(`somme SHA-256 non conforme : ${rel}`);
      }
      out.push({ fileName: f.fileName, contents: buf.toString('utf8') });
    }
    return { entry: this.entry, files: out };
  }
}

export const TEST_ONLY_XSD = 'BIOVIGIL-TEST-ONLY-minimal-icsr.xsd';

/** Schéma minimal de TEST (non officiel). */
export function testOnlyXsdProvider(): XsdProvider {
  return new FileSystemXsdProvider(
    'biovigil-test-only-minimal',
    join(PACKAGE_ROOT, 'schemas', 'test-only'),
    TEST_ONLY_XSD,
    { source: 'BioVigil — schéma minimal de test, NON officiel' },
  );
}

/**
 * Schémas officiels ICH s'ils ont été récupérés (manifeste `fetched`), sinon `undefined`.
 * `entry` : chemin relatif du schéma d'entrée (ex. `…/multicacheschemas/MCCI_IN200100UV01.xsd`),
 * à renseigner d'après le contenu réel du package.
 */
export function ichXsdProvider(entry: string, packageRoot = PACKAGE_ROOT): XsdProvider | undefined {
  const manifestPath = join(packageRoot, 'ich-package', 'manifest.json');
  if (!existsSync(manifestPath)) return undefined;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ManifestLike;
  if (manifest.status !== 'fetched' || !manifest.packageVersion) return undefined;
  return new FileSystemXsdProvider(
    `ich-e2b-r3@${manifest.packageVersion}`,
    join(packageRoot, 'schemas', 'ich', manifest.packageVersion),
    entry,
    { manifest, packageRoot },
  );
}

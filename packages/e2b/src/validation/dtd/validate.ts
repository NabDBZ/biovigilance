/**
 * Validation DTD (E2B(R2), DTD ICH ICSR 2.1).
 *
 * `xmllint-wasm` est compilé sans validation DTD : ce module utilise le binaire système
 * `xmllint` (libxml2-utils) en `--dtdvalid --nonet`, avec des fichiers temporaires privés
 * supprimés aussitôt. La DTD officielle n'est pas fournie (site ICH inaccessible) : l'appelant
 * la passe ; les tests utilisent `schemas/test-only/BIOVIGIL-TEST-ONLY-minimal-ichicsr.dtd`
 * (NON officielle).
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { report, type ValidationIssue, type ValidationReport } from '../report.js';
import { redactLibxmlMessage } from '../xsd/validate.js';

export interface DtdSource {
  id: string;
  official: boolean;
  contents: string;
}

export class XmllintUnavailableError extends Error {
  constructor() {
    super('binaire xmllint introuvable : validation DTD impossible');
    this.name = 'XmllintUnavailableError';
  }
}

function run(bin: string, args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: 30_000 }, (err, _stdout, stderr) => {
      const e = err as (NodeJS.ErrnoException & { code?: number | string }) | null;
      if (e && e.code === 'ENOENT') reject(new XmllintUnavailableError());
      else resolve({ code: e ? Number(e.code ?? 1) : 0, stderr: String(stderr) });
    });
  });
}

/** Vrai si un binaire `xmllint` est utilisable. */
export async function xmllintAvailable(bin = 'xmllint'): Promise<boolean> {
  try {
    await run(bin, ['--version']);
    return true;
  } catch {
    return false;
  }
}

export async function validateDtd(
  xml: string,
  dtd: DtdSource,
  bin = 'xmllint',
): Promise<ValidationReport> {
  const dir = mkdtempSync(join(tmpdir(), 'biovigil-e2b-dtd-'));
  try {
    writeFileSync(join(dir, 'message.xml'), xml, { mode: 0o600 });
    writeFileSync(join(dir, 'ichicsr.dtd'), dtd.contents, { mode: 0o600 });
    const { code, stderr } = await run(bin, [
      '--noout',
      '--nonet',
      '--dtdvalid',
      join(dir, 'ichicsr.dtd'),
      join(dir, 'message.xml'),
    ]);
    const ruleId = dtd.official ? 'DTD-ICH' : 'DTD-TEST-ONLY';
    const issues: ValidationIssue[] = stderr
      .split('\n')
      .map((l) => /message\.xml:(\d+): (?:[^:]*: )*?(?:validity |parser )?error ?: (.*)$/.exec(l))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => ({
        ruleId,
        path: `ligne ${m[1]}`,
        severity: 'error',
        message: redactLibxmlMessage(m[2] ?? ''),
      }));
    if (code !== 0 && issues.length === 0) {
      issues.push({ ruleId, path: '/', severity: 'error', message: 'document rejeté par la DTD' });
    }
    if (!dtd.official) {
      issues.push({
        ruleId: 'DTD-NOT-OFFICIAL',
        path: '/',
        severity: 'warning',
        message: `DTD non officielle (${dtd.id}) : la conformité ICH ICSR 2.1 n'est pas démontrée`,
      });
    }
    return report(issues);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

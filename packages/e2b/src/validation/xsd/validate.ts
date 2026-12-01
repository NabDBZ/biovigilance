/**
 * Validation XSD par `xmllint-wasm` (libxml2 compilé en WebAssembly : aucun binaire système requis).
 * Les messages de libxml2 peuvent citer des valeurs du document : elles sont masquées avant
 * d'entrer dans le rapport (aucune PII dans `ruleResults`).
 */
import { validateXML } from 'xmllint-wasm';
import { report, type ValidationIssue, type ValidationReport } from '../report.js';
import type { XsdProvider } from './provider.js';

const DOC_NAME = 'message.xml';

/** Masque les valeurs citées par libxml2 (`The value '…'`, `'…' is not …`, contenu de texte). */
export function redactLibxmlMessage(message: string): string {
  return message
    .replace(/(value|Value) '[^']*'/g, "$1 '«masqué»'")
    .replace(/'[^']*'( is not (?:a valid|accepted|an element|facet-valid))/g, "'«masqué»'$1")
    .replace(/\[facet '([^']*)'\] The value '[^']*'/g, "[facet '$1'] The value '«masqué»'")
    .replace(/(Character content other than whitespace is not allowed)[^.]*/g, '$1');
}

function elementPath(message: string): string | undefined {
  const m = /Element '(?:\{[^}]*\})?([^']+)'/.exec(message);
  return m?.[1];
}

export async function validateXsd(xml: string, provider: XsdProvider): Promise<ValidationReport> {
  const bundle = await provider.load();
  const entry = bundle.files.find((f) => f.fileName === bundle.entry);
  /* v8 ignore next */
  if (!entry) throw new Error('schéma d’entrée absent du lot');
  const result = await validateXML({
    xml: [{ fileName: DOC_NAME, contents: xml }],
    schema: [entry],
    preload: bundle.files.filter((f) => f !== entry),
  });
  const issues: ValidationIssue[] = result.errors.map((e) => {
    const el = elementPath(e.message);
    const line = e.loc?.lineNumber;
    return {
      ruleId: provider.official ? 'XSD-ICH' : 'XSD-TEST-ONLY',
      path:
        [el, line !== undefined ? `ligne ${line}` : undefined].filter(Boolean).join(' @ ') || '/',
      severity: 'error',
      message: redactLibxmlMessage(e.message),
    };
  });
  if (!result.valid && issues.length === 0) {
    issues.push({
      ruleId: provider.official ? 'XSD-ICH' : 'XSD-TEST-ONLY',
      path: '/',
      severity: 'error',
      message: 'document rejeté par la validation XSD',
    });
  }
  if (!provider.official) {
    issues.push({
      ruleId: 'XSD-NOT-OFFICIAL',
      path: '/',
      severity: 'warning',
      message: `schéma non officiel (${provider.id}) : la conformité ISO/HL7 27953-2 n'est pas démontrée`,
    });
  }
  return report(issues);
}

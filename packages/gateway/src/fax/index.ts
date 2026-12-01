/**
 * Canal télécopieur (lot M6-19 ; §3.2 étape 4, §11.2 ; REQ-M6-024).
 *
 * **Aucune transmission réelle** : le fournisseur de télécopie n'est pas choisi (démarche 12) et
 * aucun numéro réel n'est préréglé. L'envoi passe par l'interface {@link FaxTransport}, dont les
 * seules implémentations sont {@link DisabledFaxTransport} (défaut) et {@link RecordingFaxTransport}
 * (essais). Sans transport actif, BioVigil prépare la page de garde (sans renseignement
 * personnel) et l'utilisateur envoie manuellement, puis consigne le rapport de transmission
 * (saisie manuelle consignée : numéro appelé, nombre de pages, résultat).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';

/** Numéro de télécopieur : 10 ou 11 chiffres (indicatif 1 facultatif), séparateurs tolérés. */
export function normalizeFaxNumber(raw: string): string | undefined {
  const digits = raw.replace(/[\s().+-]/g, '');
  if (!/^\d{10,11}$/.test(digits)) return undefined;
  if (digits.length === 11 && !digits.startsWith('1')) return undefined;
  return digits.length === 10 ? `1${digits}` : digits;
}

/** Valide une liste de numéros (vide : non configuré). */
export function validateFaxNumbers(numbers: readonly string[] | undefined): {
  ok: boolean;
  invalid: number;
  numbers: string[];
} {
  const list = [...new Set((numbers ?? []).map((n) => n.trim()).filter(Boolean))];
  const normalized = list.map(normalizeFaxNumber);
  const invalid = normalized.filter((n) => !n).length;
  return {
    ok: list.length > 0 && invalid === 0,
    invalid,
    numbers: normalized.filter((n): n is string => Boolean(n)),
  };
}

/** Page de garde : texte brut, sans PII. */
export function faxCoverPage(input: {
  reference: string;
  authority: string;
  pages: number;
  date: Date;
}): { text: string; sha256: string } {
  const text = [
    'PAGE DE GARDE / FAX COVER SHEET',
    `Référence BioVigil : ${input.reference}`,
    `Autorité : ${input.authority}`,
    `Date (UTC) : ${input.date.toISOString()}`,
    `Pages (page de garde non comprise) : ${input.pages}`,
    '',
    'Message généré par BioVigil. Aucun renseignement personnel sur cette page.',
  ].join('\n');
  return { text, sha256: createHash('sha256').update(text).digest('hex') };
}

/** Rapport de transmission du fournisseur (ou saisi à la main). */
export interface FaxReport {
  /** Numéro appelé. */
  to: string;
  pages: number;
  result: 'ok' | 'failed';
  completedAt: Date;
}

/** Transport de télécopie (fournisseur à choisir : démarche 12). */
export interface FaxTransport {
  readonly name: string;
  /** Faux : aucun envoi possible. */
  readonly enabled: boolean;
  send(job: { coverSha256: string; pages: number; to: string }): Promise<FaxReport>;
}

/** Transport désactivé (défaut). */
export class DisabledFaxTransport implements FaxTransport {
  readonly name = 'disabled';
  readonly enabled = false;
  async send(): Promise<FaxReport> {
    throw new Error('m6.fax.transport_disabled');
  }
}

/** Doublure d'essai : enregistre, n'envoie rien. */
export class RecordingFaxTransport implements FaxTransport {
  readonly name = 'recording';
  readonly enabled = true;
  readonly sent: { to: string; pages: number; coverSha256: string }[] = [];
  constructor(
    private readonly clock: () => Date = () => new Date(),
    private readonly result: 'ok' | 'failed' = 'ok',
  ) {}
  async send(job: { coverSha256: string; pages: number; to: string }): Promise<FaxReport> {
    this.sent.push({ ...job });
    return { to: job.to, pages: job.pages, result: this.result, completedAt: this.clock() };
  }
}

/** Contrôle d'un rapport : numéro appelé configuré, pages complètes, résultat. */
export function checkFaxReport(
  report: Pick<FaxReport, 'to' | 'pages' | 'result'>,
  expected: { numbers: readonly string[]; pages: number },
): string[] {
  const problems: string[] = [];
  const to = normalizeFaxNumber(report.to);
  if (!to || (expected.numbers.length > 0 && !expected.numbers.includes(to)))
    problems.push('number_mismatch');
  if (report.pages < expected.pages) problems.push('pages_missing');
  if (report.result !== 'ok') problems.push('transmission_failed');
  return problems;
}

/**
 * Page de signatures (manifestation, M0 §10.4 ; gabarit `TPL-CORE-SIGPAGE` ; REQ-M0-031) : pour
 * chaque signature valide, nom imprimé et titre, signification (énoncé dans la langue du
 * document), date et heure en heure de l'Est avec le décalage UTC, identifiant de signature, puis,
 * sous la ligne du signataire, la raison de la signature si elle existe, précédée de son libellé
 * dans la langue du document ; en bas, le hachage SHA-256 de la version.
 *
 * Une raison marquée `reasonRecordOnly` n'est **jamais** reproduite : elle reste inscrite à
 * l'enregistrement de signature (lien indissociable, piste d'audit, écrans internes de BioVigil)
 * mais ne sort pas dans le DOCX ni dans le PDF/A. C'est le cas de la mention « Rédaction assistée
 * par IA » (IA-01 §7, REQ-IA-012) : décision QO-IA-07 du 2026-12-04, la mention ne figure pas dans
 * le rapport remis à Santé Canada. Le tri se fait sur cette marque structurée, jamais sur le texte.
 *
 * Le PDF n'est pas une signature en soi : le lien probant est l'enregistrement `Signature` et le
 * hachage (REQ-M0-027 ; QO-77 : PAdES désactivé).
 *
 * La page est ajoutée au contenu TipTap figé **avant** la conversion : elle est rendue dans le
 * même DOCX puis dans le même PDF/A (polices incorporées), sans retouche du PDF produit.
 *
 * @packageDocumentation
 */
import type { Locale, SignatureView } from '@biovigil/contracts';
import { messages } from '@biovigil/i18n';
import { formatMessage } from '../docx/labels.js';
import type { TiptapDoc, TiptapNode } from '../docx/tiptap-json.js';

/** Fuseau d'affichage des dates de signature. */
export const SIGNATURE_TIME_ZONE = 'America/Toronto';

/** Date et heure en heure de l'Est avec le décalage UTC (ex. `2026-12-01 10:15:30 HE (UTC−05:00)`). */
export function formatEasternDateTime(instant: string | Date, locale: Locale): string {
  const at = typeof instant === 'string' ? new Date(instant) : instant;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SIGNATURE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(at);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '';
  const offset = get('timeZoneName').replace('GMT', 'UTC').replace('-', '−') || 'UTC';
  const zone = messages[locale].core.timezone.eastern;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')} ${zone} (${offset})`;
}

const text = (value: string, marks?: TiptapNode['marks']): TiptapNode => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});
const paragraph = (...content: TiptapNode[]): TiptapNode => ({ type: 'paragraph', content });
const cell = (header: boolean, ...lines: string[]): TiptapNode => ({
  type: header ? 'tableHeader' : 'tableCell',
  content: lines.filter((l) => l.length > 0).map((l) => paragraph(text(l))),
});

/** Entrée de la page de signatures. */
export interface SignaturePageInput {
  number: string;
  version: string;
  title: string;
  /** Hachage SHA-256 de la version (`document_versions.hash_sha256`). */
  hashSha256: string;
  /** Signatures de la version (les signatures invalidées sont exclues). */
  signatures: readonly SignatureView[];
  locale: Locale;
}

/** Nœuds TipTap de la page de signatures (saut de page compris). */
export function signaturePageNodes(input: SignaturePageInput): TiptapNode[] {
  const m = messages[input.locale].core.documents.signaturePage;
  const valid = input.signatures.filter((s) => !s.invalidatedAt);
  const header: TiptapNode = {
    type: 'tableRow',
    content: [
      cell(true, m.columns.signer),
      cell(true, m.columns.meaning),
      cell(true, m.columns.signedAt),
      cell(true, m.columns.signatureId),
    ],
  };
  const rows: TiptapNode[] = valid.flatMap((s) => {
    const signer: TiptapNode = {
      type: 'tableRow',
      content: [
        cell(false, s.signerPrintedName, s.signerTitle ?? ''),
        cell(false, m.meanings[s.meaning], s.statement[input.locale]),
        cell(false, formatEasternDateTime(s.signedAt, input.locale)),
        cell(false, s.id),
      ],
    };
    // Raison réservée à l'enregistrement (QO-IA-07) : jamais rendue.
    const reason = s.reasonRecordOnly ? undefined : s.reason?.trim();
    if (!reason) return [signer];
    // Texte enregistré avec la signature, reproduit tel quel (lien indissociable) ; seul le
    // libellé suit la langue du document.
    return [
      signer,
      {
        type: 'tableRow',
        content: [
          {
            type: 'tableCell',
            attrs: { colspan: 4 },
            content: [paragraph(text(`${m.reasonLabel} `, [{ type: 'bold' }]), text(reason))],
          },
        ],
      },
    ];
  });
  return [
    { type: 'pageBreak' },
    { type: 'heading', attrs: { level: 1 }, content: [text(m.title)] },
    paragraph(
      text(
        formatMessage(m.intro, {
          number: input.number,
          version: input.version,
          title: input.title,
        }),
      ),
    ),
    { type: 'table', content: [header, ...rows] },
    paragraph(text(m.hashLabel, [{ type: 'bold' }])),
    paragraph(text(input.hashSha256, [{ type: 'code' }])),
    paragraph(text(m.notice, [{ type: 'italic' }])),
  ];
}

/** Contenu figé suivi de la page de signatures. */
export function withSignaturePage(content: TiptapDoc, input: SignaturePageInput): TiptapDoc {
  return { ...content, content: [...content.content, ...signaturePageNodes(input)] };
}

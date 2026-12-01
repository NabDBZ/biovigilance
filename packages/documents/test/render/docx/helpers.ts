import JSZip from 'jszip';
import mammoth from 'mammoth';

/** Contenu lisible d'un DOCX produit : XML des parties et HTML de mammoth. */
export interface OpenedDocx {
  documentXml: string;
  headersXml: string;
  footersXml: string;
  stylesXml: string;
  numberingXml: string;
  coreXml: string;
  html: string;
  rawText: string;
  messages: string[];
}

/** Texte des éléments `w:t` d'une partie XML. */
export function xmlText(xml: string): string {
  return [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('');
}

/** Ouvre un DOCX (dézippage + mammoth). */
export async function openDocx(bytes: Uint8Array): Promise<OpenedDocx> {
  const zip = await JSZip.loadAsync(bytes);
  const read = async (path: string) => (await zip.file(path)?.async('string')) ?? '';
  const partsMatching = async (re: RegExp) =>
    (
      await Promise.all(
        Object.keys(zip.files)
          .filter((name) => re.test(name))
          .sort()
          .map((name) => read(name)),
      )
    ).join('\n');
  const buffer = Buffer.from(bytes);
  const html = await mammoth.convertToHtml({ buffer });
  const raw = await mammoth.extractRawText({ buffer });
  return {
    documentXml: await read('word/document.xml'),
    headersXml: await partsMatching(/^word\/header\d*\.xml$/),
    footersXml: await partsMatching(/^word\/footer\d*\.xml$/),
    stylesXml: await read('word/styles.xml'),
    numberingXml: await read('word/numbering.xml'),
    coreXml: await read('docProps/core.xml'),
    html: html.value,
    rawText: raw.value,
    messages: html.messages.map((m) => `${m.type}: ${m.message}`),
  };
}

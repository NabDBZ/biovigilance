// Doublures de test de `@biovigil/ai` : paquet synthétique, TransferGuard simulé, journal capturé.
import {
  BiovigilError,
  type RequestContext,
  type TransferGuard,
  type UUID,
} from '@biovigil/contracts';
import { createStructuredLogger } from '@biovigil/security';

export const SHA = 'b'.repeat(64);
export const REPORT_ID = '0193a3c4-0000-7000-8000-00000000a001';
export const PASSAGE_ID = '0193a3c4-0000-7000-8000-00000000b001';
export const DOC_ID = '0193a3c4-0000-7000-8000-00000000c001';
export const ORG_ID = '0193a3c4-0000-7000-8000-00000000d001';
export const ctx = { correlationId: 'test' } as unknown as RequestContext;

/** Passage synthétique de monographie fictive. */
export const passage = (label: string, text: string, inputType = 'monograph_passage') => ({
  label,
  inputType,
  passageId: PASSAGE_ID,
  sourceDocumentId: DOC_ID,
  sectionPath: ['PART I', 'WARNINGS AND PRECAUTIONS', 'Hepatic'],
  pageStart: 9,
  pageEnd: 9,
  text,
  sha256: SHA,
});

/** Paquet synthétique (produit fictif « Synthaprine »). */
export const pkg = (items: unknown[], extra: Record<string, unknown> = {}) => ({
  reportId: REPORT_ID,
  section: 'asr.6.5',
  language: 'en',
  promptVersion: 'asr-6.5-v1',
  instructions: 'Summarise the special population data for the reporting period.',
  items,
  ...extra,
});

export const SAFE_ITEMS = [
  passage(
    'P1',
    'Synthaprine should be used with caution in patients 65 years of age and older. Dose adjustment is not required.',
  ),
  passage(
    'P2',
    'In a case series of hepatic events, transaminase elevations above 3 times the upper limit of normal were reported in 4 of 120 patients aged 18 to 65 years.',
    'pubmed_abstract',
  ),
  {
    label: 'P3',
    inputType: 'snapshot_aggregate',
    name: 'interval_case_count',
    value: 12,
    snapshotSha256: SHA,
  },
];

/** TransferGuard simulé : enregistre les appels ; refuse si `deny`. */
export class FakeTransferGuard implements TransferGuard {
  calls: { organizationId: UUID; containsPii: boolean; purpose: string }[] = [];
  constructor(private readonly deny = false) {}
  assertAllowed(
    _ctx: RequestContext,
    input: { organizationId: UUID; containsPii: boolean; purpose: string },
  ): Promise<{ authorizationId?: UUID }> {
    this.calls.push(input);
    if (this.deny) {
      return Promise.reject(
        new BiovigilError('TRANSFER_NOT_AUTHORIZED', 'errors.transfer.not_authorized', {
          organizationId: input.organizationId,
        }),
      );
    }
    return Promise.resolve({});
  }
}

/** Journal structuré dont les lignes sont capturées. */
export function capturedLogger() {
  const lines: string[] = [];
  return { lines, logger: createStructuredLogger({ sink: (l) => lines.push(l), level: 'debug' }) };
}

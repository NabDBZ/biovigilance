// IA-01 §5.1 et §8 : garde sortante — liste blanche, PII (initiales, âge), TransferGuard, journal
// sans PII. Données synthétiques seulement.
import { describe, expect, it } from 'vitest';
import { aiErrorReason, OutboundGuard } from '../src/index.js';
import {
  capturedLogger,
  ctx,
  FakeTransferGuard,
  ORG_ID,
  passage,
  pkg,
  SAFE_ITEMS,
} from './helpers.js';

const FAKE = { kind: 'fake' as const, external: false };
const BEDROCK = { kind: 'bedrock' as const, external: true };

function setup(deny = false) {
  const transferGuard = new FakeTransferGuard(deny);
  const { lines, logger } = capturedLogger();
  const guard = new OutboundGuard({ transferGuard, logger });
  return { guard, transferGuard, lines };
}

const reasonOf = async (p: Promise<unknown>) => aiErrorReason(await p.catch((e: unknown) => e));

describe('REQ-IA-003 OutboundGuard : liste blanche des types d’entrée', () => {
  it.each(['icsr_case', 'line_listing', 'embase_abstract', 'licensed_pdf'])(
    'refuse le type « %s » avant tout appel (ni validation, ni TransferGuard)',
    async (type) => {
      const { guard, transferGuard, lines } = setup();
      const input = pkg([...SAFE_ITEMS, passage('P9', 'Synthetic case narrative.', type)]);
      expect(
        await reasonOf(
          guard.check(ctx, input, { provider: BEDROCK, providerOrganizationId: ORG_ID }),
        ),
      ).toBe('input_type_not_allowed');
      expect(transferGuard.calls).toHaveLength(0);
      expect(lines.join('\n')).not.toContain('Synthetic case narrative');
    },
  );

  it('accepte les 5 types de la liste blanche et rend une trace sans texte', async () => {
    const { guard, lines } = setup();
    const items = [
      ...SAFE_ITEMS,
      passage('P4', 'Health Canada advises caution.', 'hc_public_notice'),
      passage('P5', 'Open access passage.', 'pmc_oa_passage'),
    ];
    const { trace } = await guard.check(ctx, pkg(items), {
      provider: FAKE,
      providerOrganizationId: '',
    });
    expect(trace.inputTypes).toEqual({
      pubmed_abstract: 1,
      pmc_oa_passage: 1,
      monograph_passage: 1,
      hc_public_notice: 1,
      snapshot_aggregate: 1,
    });
    expect(JSON.stringify(trace)).not.toContain('caution');
    expect(lines.join('\n')).not.toContain('caution');
    expect(lines.join('\n')).toContain('ai.outbound.allowed');
  });

  it('refuse un paquet mal formé (chemins seulement)', async () => {
    const { guard } = setup();
    expect(
      await reasonOf(
        guard.check(ctx, pkg(SAFE_ITEMS, { section: 'asr.4' }), {
          provider: FAKE,
          providerOrganizationId: '',
        }),
      ),
    ).toBe('invalid_package');
  });
});

describe('REQ-IA-004 OutboundGuard : aucune PII vers le modèle (QO-IA-03)', () => {
  const PII_TEXTS = [
    'Patient J.D. developed jaundice after 3 weeks of Synthaprine.',
    'A 45-year-old woman developed jaundice after 3 weeks of Synthaprine.',
    'The patient, aged 72, developed jaundice.',
    'Initials: KL; hepatic failure was reported.',
    'Une patiente de 72 ans a présenté un ictère.',
    'Le patient, âgé de 45 ans, a présenté un ictère.',
  ];

  it.each(PII_TEXTS)('refuse un paquet avec initiales ou âge de patient : %s', async (text) => {
    const { guard, lines } = setup();
    const input = pkg([...SAFE_ITEMS, passage('P8', text, 'pubmed_abstract')]);
    const error = await guard
      .check(ctx, input, { provider: FAKE, providerOrganizationId: '' })
      .catch((e: unknown) => e);
    expect(aiErrorReason(error)).toBe('pii_detected');
    // Ni l'erreur ni le journal ne contiennent le texte.
    expect(JSON.stringify(error)).not.toContain(text.slice(0, 20));
    expect(lines.join('\n')).not.toContain(text.slice(0, 20));
    expect(lines.join('\n')).toContain('items[3].text');
  });

  it('REQ-IA-004 REQ-IA-018 refuse une PII dans la consigne de régénération saisie par le relecteur', async () => {
    const { guard } = setup();
    const input = pkg(SAFE_ITEMS, { regenerationHint: 'Add the case of Mrs Tremblay.' });
    expect(
      await reasonOf(guard.check(ctx, input, { provider: FAKE, providerOrganizationId: '' })),
    ).toBe('pii_detected');
  });

  it('fournisseur externe : TransferGuard est consulté avec `containsPii`, puis la PII est refusée quand même', async () => {
    const { guard, transferGuard } = setup();
    const input = pkg([...SAFE_ITEMS, passage('P8', 'A 45-year-old man was hospitalised.')]);
    expect(
      await reasonOf(
        guard.check(ctx, input, { provider: BEDROCK, providerOrganizationId: ORG_ID }),
      ),
    ).toBe('pii_detected');
    expect(transferGuard.calls).toEqual([
      { organizationId: ORG_ID, containsPii: true, purpose: 'ai.asr_drafting' },
    ]);
  });
});

describe('OutboundGuard : TransferGuard et organisation du fournisseur', () => {
  it('externe sans organisation configurée : refus', async () => {
    const { guard, transferGuard } = setup();
    expect(
      await reasonOf(
        guard.check(ctx, pkg(SAFE_ITEMS), { provider: BEDROCK, providerOrganizationId: '' }),
      ),
    ).toBe('provider_organization_missing');
    expect(transferGuard.calls).toHaveLength(0);
  });

  it('externe : appel autorisé sans PII ; refus de TransferGuard propagé', async () => {
    const ok = setup();
    await ok.guard.check(ctx, pkg(SAFE_ITEMS), {
      provider: BEDROCK,
      providerOrganizationId: ORG_ID,
    });
    expect(ok.transferGuard.calls).toEqual([
      { organizationId: ORG_ID, containsPii: false, purpose: 'ai.asr_drafting' },
    ]);
    const denied = setup(true);
    expect(
      await reasonOf(
        denied.guard.check(ctx, pkg(SAFE_ITEMS), {
          provider: BEDROCK,
          providerOrganizationId: ORG_ID,
        }),
      ),
    ).toBe('transfer_not_authorized');
  });

  it('faux fournisseur (interne) : TransferGuard n’est pas consulté', async () => {
    const { guard, transferGuard } = setup();
    await guard.check(ctx, pkg(SAFE_ITEMS), { provider: FAKE, providerOrganizationId: '' });
    expect(transferGuard.calls).toHaveLength(0);
  });
});

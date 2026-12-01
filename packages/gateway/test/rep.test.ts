// M6-06 — import et contrôle du XML REP (REQ-M6-015, REQ-M6-017 : I06, I08, I09, I11).
// XML synthétiques : les noms d'éléments autres que `product_name`, `company_id` et
// `software_version` (cités par la spec) sont arbitraires.
import { describe, expect, it } from 'vitest';
import { M6_REP_TEMPLATE_VERSIONS, analyzeRepXml } from '../src/rep/index.js';

const rt = (
  o: { code?: string; product?: string; company?: string; version?: string; extra?: string } = {},
) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<synthetic_rt>
  <software_version>${o.version ?? M6_REP_TEMPLATE_VERSIONS.rt}</software_version>
  <company_id>${o.company ?? '123456'}</company_id>
  <product_name>${o.product ?? 'PRODUIT SYNTH'}</product_name>
  <champ_synth>${o.code ?? 'p123456'}</champ_synth>${o.extra ?? ''}
</synthetic_rt>`;
const base = {
  kind: 'rt' as const,
  fileName: 'rt-synth.xml',
  acceptedVersions: [M6_REP_TEMPLATE_VERSIONS.rt],
};
const codes = (f: { ruleCode: string; severity: string }[]) =>
  f.filter((x) => x.severity === 'error').map((x) => x.ruleCode);

describe('analyse du XML REP', () => {
  it('@REQ-M6-015 XML conforme : champs lus, seule l’absence de XSD est signalée (avertissement)', async () => {
    const a = await analyzeRepXml(rt(), {
      ...base,
      expectedDossierCode: 'p123456',
      profileCompanyId: '123456',
    });
    expect(a).toMatchObject({
      wellFormed: true,
      dossierCode: 'p123456',
      companyId: '123456',
      productName: 'PRODUIT SYNTH',
      templateVersionAccepted: true,
    });
    expect(a.findings.map((f) => `${f.ruleCode}:${f.severity}`)).toEqual(['REP-XSD:warning']);
  });

  it('@REQ-M6-017 I06 : numéro du XML différent du dossier', async () => {
    const a = await analyzeRepXml(rt({ code: 'p654321' }), {
      ...base,
      expectedDossierCode: 'p123456',
    });
    expect(codes(a.findings)).toContain('NONECTD-I06');
  });

  it('@REQ-M6-017 I06 : numéros multiples ; I08 : aucun numéro conforme', async () => {
    expect(
      codes((await analyzeRepXml(rt({ extra: '<autre>p999999</autre>' }), base)).findings),
    ).toContain('NONECTD-I06');
    expect(codes((await analyzeRepXml(rt({ code: 'x12' }), base)).findings)).toContain(
      'NONECTD-I08',
    );
  });

  it('@REQ-M6-017 I09 et I11 : champs vides, version non acceptée', async () => {
    const a = await analyzeRepXml(rt({ product: '', company: '', version: '1999-01-01' }), base);
    expect(codes(a.findings).sort()).toEqual(['NONECTD-I09', 'NONECTD-I09', 'NONECTD-I11']);
    expect(a.templateVersionAccepted).toBe(false);
  });

  it('XML mal formé, nom de fichier, XSD fournie, profil divergent, champs paramétrés', async () => {
    expect((await analyzeRepXml('<a><b></a>', base)).wellFormed).toBe(false);
    const a = await analyzeRepXml(rt({ extra: '<act>NDS</act>' }), {
      ...base,
      fileName: 'transaction.xml',
      profileCompanyId: '000001',
      xsdValidate: () => ['e1'],
      fieldMap: { regulatoryActivityType: 'act' },
    });
    expect(a.findings.map((f) => f.ruleCode)).toEqual(
      expect.arrayContaining(['REP-NAME', 'REP-XSD', 'BV-REP-COMPANY']),
    );
    expect(a.regulatoryActivityType).toBe('NDS');
    const pi = await analyzeRepXml(rt({ product: '' }), {
      ...base,
      kind: 'pi',
      fileName: 'pi.xml',
      xsdValidate: () => [],
    });
    expect(codes(pi.findings)).toEqual([]);
  });
});

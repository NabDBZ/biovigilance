import { describe, expect, it } from 'vitest';
import { batchEl, noClinical, serializeBatchR3 } from '../src/r3/serializer/batch.js';
import { escapeXml, el, toXml } from '../src/xml/builder.js';
import { kid, kids, parseXml, path, text, attr, XmlParseError } from '../src/xml/parser.js';
import { fromHl7Ts, toHl7Date, toHl7Ts } from '../src/time.js';
import { HL7_MAPPING_STATUS, OID, localId } from '../src/r3/hl7.js';
import { syntheticBatch, syntheticIcsr } from './support/synthetic.js';
import type { XmlElement } from '../src/xml/builder.js';

function findAll(e: XmlElement, name: string): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (x: XmlElement) => {
    if (x.name === name) out.push(x);
    kids(x).forEach(walk);
  };
  walk(e);
  return out;
}

describe('XML : construction et analyse', () => {
  it('échappe le texte et les attributs', () => {
    expect(escapeXml('a<b>&"c"')).toBe('a&lt;b&gt;&amp;"c"');
    expect(escapeXml('"x"\n', true)).toBe('&quot;x&quot;&#10;');
    const xml = toXml(el('r', { a: 'x"y', skip: undefined }, el('t', {}, 'a & b'), 'mixed'), false);
    expect(xml).toContain('<r a="x&quot;y">');
    expect(xml).toContain('<t>a &amp; b</t>');
    const back = parseXml(xml);
    expect(text(kid(back, 't'))).toBe('a & b');
    expect(attr(back, 'a')).toBe('x"y');
  });

  it('refuse un document mal formé ou avec entités, sans divulguer le contenu', () => {
    expect(() => parseXml('<a><b></a>')).toThrow(XmlParseError);
    expect(() => parseXml('<!DOCTYPE a [<!ENTITY x "SYNTH">]><a>&x;</a>')).toThrow(/entités/);
    try {
      parseXml('<a>SYNTH-SECRET</b>');
    } catch (e) {
      expect(String(e)).not.toContain('SYNTH-SECRET');
    }
  });

  it('navigue dans l’arbre', () => {
    const r = parseXml('<a xmlns="urn:x"><b><c>1</c></b><b/><![CDATA[z]]></a>');
    expect(kids(r, 'b')).toHaveLength(2);
    expect(text(path(r, 'b', 'c'))).toBe('1');
    expect(text(kid(r, 'zz'))).toBeUndefined();
    expect(kids(undefined)).toEqual([]);
    expect(text(path(r, 'b'))).toBe('');
  });
});

describe('HL7 TS', () => {
  it('convertit une Date UTC et inversement', () => {
    const d = new Date(Date.UTC(2027, 2, 2, 4, 30, 5));
    expect(toHl7Ts(d)).toBe('20270302043005+0000');
    expect(toHl7Date(d)).toBe('20270302');
    expect(fromHl7Ts('20270302043005+0000')?.toISOString()).toBe(d.toISOString());
    expect(fromHl7Ts('202703012330-0500')?.toISOString()).toBe('2027-03-02T04:30:00.000Z');
    expect(fromHl7Ts('2027')?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(fromHl7Ts('bad')).toBeUndefined();
  });
});

describe('sérialiseur R3 — enveloppe, sections C et D', () => {
  const xml = serializeBatchR3(syntheticBatch(), noClinical);
  const root = parseXml(xml);
  const inv = path(root, 'PORR_IN049016UV', 'controlActProcess', 'subject', 'investigationEvent')!;

  it('le statut de la correspondance HL7 est signalé comme non vérifié', () => {
    expect(HL7_MAPPING_STATUS).toBe('unverified-pending-ich-package');
  });

  it('REQ-M1-037 : un lot contient un message et un seul ICSR', () => {
    expect(root.name).toBe('MCCI_IN200100UV01');
    expect(kids(root, 'PORR_IN049016UV')).toHaveLength(1);
    expect(findAll(root, 'investigationEvent')).toHaveLength(1);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });

  it('N.1 et N.2.r : identifiants et horodatages avec fuseau', () => {
    expect(attr(kid(root, 'id'), 'extension')).toBe('SYNTH-BATCH-0001');
    expect(attr(kid(root, 'creationTime'), 'value')).toMatch(/\+0000$/);
    expect(attr(path(root, 'sender', 'device', 'id'), 'extension')).toBe('SYNTH-SENDER');
    expect(attr(path(root, 'receiver', 'device', 'id'), 'root')).toBe(OID.batchReceiver);
    const msg = kid(root, 'PORR_IN049016UV');
    expect(attr(kid(msg, 'id'), 'extension')).toBe('SYNTH-MSG-0001');
  });

  it('C.1.1 et C.1.8.1 sont émis avec leurs racines', () => {
    const ids = kids(inv, 'id');
    expect(ids.map((i) => attr(i, 'root'))).toEqual([OID.safetyReportId, OID.worldwideUid]);
    expect(attr(ids[0], 'extension')).toMatch(/^CA-BIOMED-[0-9]{10}$/);
  });

  it('REQ-M1-037 : C.2.r.5 (priorityNumber) apparaît exactement une fois', () => {
    expect(findAll(inv, 'priorityNumber')).toHaveLength(1);
  });

  it('D.1 masqué émet nullFlavor MSK ; décès, parent, étude, documents et littérature', () => {
    const i = syntheticIcsr();
    i.d = {
      name: { nullFlavor: 'MSK' },
      birthDate: { nullFlavor: 'MSK' },
      sex: { nullFlavor: 'UNK' },
      ageGroup: '5',
      heightCm: 160,
      gestationAtOnset: { value: 20, unit: 'wk' },
      lastMenstrualDate: '20260601',
      medicalHistory: [
        {
          term: { version: '29.1', code: '10020772' },
          startDate: '2020',
          continuing: true,
          comments: 'SYNTHETIC',
          familyHistory: false,
          endDate: { nullFlavor: 'UNK' },
        },
      ],
      medicalHistoryText: 'SYNTHETIC history',
      concomitantTherapies: true,
      pastDrugs: [
        {
          name: 'SYNTH-Drug',
          startDate: '2019',
          indication: { version: '29.1', code: '10020772' },
          reaction: { version: '29.1', code: '10037844' },
        },
      ],
      death: {
        date: '20270305',
        reportedCauses: [{ term: { version: '29.1', code: '10011906' } }, { text: 'SYNTHETIC' }],
        autopsyDone: true,
        autopsyCauses: [{ term: { version: '29.1', code: '10011906' }, text: 'SYNTH' }],
      },
      parent: {
        name: 'SYP',
        sex: '2',
        age: { value: 30, unit: 'a' },
        lastMenstrualDate: '20260601',
        weightKg: 60,
        heightCm: 165,
        medicalHistory: [{ term: { version: '29.1', code: '10020772' } }],
        medicalHistoryText: 'SYNTHETIC parent history',
      },
    };
    i.c.study = {
      registrations: [{ number: 'SYNTH-REG-1', country: 'CA' }, { number: 'SYNTH-REG-2' }],
      name: 'SYNTH PSP',
      sponsorStudyNumber: 'SYNTH-PSP-1',
      studyType: '3',
    };
    i.c.documents = [
      { description: 'SYNTH doc', attachment: { mediaType: 'text/plain', base64: 'U1lOVEg=\n' } },
      { description: 'SYNTH doc 2' },
    ];
    i.c.literature = [
      { reference: 'SYNTH A. Fictional case. J Synth. 2027;1:1-2.' },
      { reference: 'SYNTH B.', document: { mediaType: 'application/pdf', base64: 'AA==' } },
    ];
    i.c.otherCaseIdentifiers = true;
    i.c.otherIdentifiers = [{ source: 'SYNTH-PARTNER', caseId: 'SYNTH-P-1' }];
    i.c.linkedReports = ['CA-BIOMED-2027000002'];
    i.c.nullificationAmendment = '1';
    i.c.nullificationReason = 'SYNTHETIC duplicate';
    i.c.primarySources = [
      {
        title: 'Dr',
        givenName: { nullFlavor: 'MSK' },
        middleName: 'SYNTH',
        familyName: { nullFlavor: 'MSK' },
        telephone: { nullFlavor: 'MSK' },
        qualification: { nullFlavor: 'UNK' },
        department: 'SYNTH dept',
        primaryForRegulatory: true,
      },
      { middleName: 'SYNTH', telephone: '000', primaryForRegulatory: false },
      { primaryForRegulatory: false },
    ];
    i.c.sender = {
      ...i.c.sender,
      title: 'M.',
      givenName: 'SYNTH',
      familyName: 'SYNTH',
      telephone: '000',
      fax: '001',
      street: '1 rue SYNTH',
      state: 'QC',
      postcode: 'H0H0H0',
    };
    const x = toXml(batchEl(syntheticBatch(i), noClinical));
    const r = parseXml(x);
    expect(x).toContain('<name nullFlavor="MSK"/>');
    expect(x).toContain('<birthTime nullFlavor="MSK"/>');
    expect(x).toContain('<administrativeGenderCode nullFlavor="UNK"/>');
    expect(findAll(r, 'deceasedInd')).toHaveLength(1);
    expect(findAll(r, 'researchStudy')).toHaveLength(1);
    expect(findAll(r, 'bibliographicDesignationText')).toHaveLength(2);
    expect(findAll(r, 'role')).toHaveLength(1);
    expect(findAll(r, 'priorityNumber')).toHaveLength(1);
    expect(x).toContain('representation="B64">U1lOVEg=</text>');
  });

  it('identifiant local déterministe (UUID) avec extension', () => {
    const a = localId('R1');
    expect(a.attrs.root).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(localId('R1').attrs.root).toBe(a.attrs.root);
    expect(a.attrs.extension).toBe('R1');
  });
});

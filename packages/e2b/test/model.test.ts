import { describe, expect, it } from 'vitest';
import {
  AckSchema,
  BatchSchema,
  Hl7TsSchema,
  IcsrSchema,
  isNullFlavored,
  CauseSchema,
} from '../src/model/index.js';
import { syntheticBatch, syntheticIcsr } from './support/synthetic.js';

describe('modèle canonique E2B', () => {
  it('accepte un ICSR synthétique complet et applique les valeurs par défaut', () => {
    const icsr = IcsrSchema.parse(syntheticIcsr());
    expect(icsr.f).toEqual([]);
    expect(icsr.c.documents).toEqual([]);
    expect(icsr.d.medicalHistory).toEqual([]);
  });

  it('REQ-M1-037 : C.1.1 doit suivre pays-entreprise-numéro sans tiret dans le segment entreprise', () => {
    const bad = syntheticIcsr();
    bad.c.safetyReportId = 'CA-BIO-MED-1';
    expect(IcsrSchema.safeParse(bad).success).toBe(false);
    bad.c.safetyReportId = 'CA-BIOMED-2027000001';
    expect(IcsrSchema.safeParse(bad).success).toBe(true);
  });

  it('exige au moins une réaction et un produit', () => {
    expect(IcsrSchema.safeParse(syntheticIcsr({ e: [] })).success).toBe(false);
    expect(IcsrSchema.safeParse(syntheticIcsr({ g: [] })).success).toBe(false);
  });

  it('valide les horodatages HL7 TS (dates partielles ; fuseau requis avec l’heure)', () => {
    for (const ok of ['2027', '202703', '20270302', '20270302101500+0000', '202703021015-0500']) {
      expect(Hl7TsSchema.safeParse(ok).success, ok).toBe(true);
    }
    for (const ko of ['27', '2027-03-02', '20270302101500', 'abc']) {
      expect(Hl7TsSchema.safeParse(ko).success, ko).toBe(false);
    }
  });

  it('admet les nullFlavor sur les champs PII (MSK)', () => {
    const i = syntheticIcsr();
    i.d.name = { nullFlavor: 'MSK' };
    const parsed = IcsrSchema.parse(i);
    expect(isNullFlavored(parsed.d.name)).toBe(true);
    expect(isNullFlavored('SYN')).toBe(false);
    i.d.name = { nullFlavor: 'XYZ' as 'MSK' };
    expect(IcsrSchema.safeParse(i).success).toBe(false);
  });

  it('refuse un champ inconnu (modèle strict)', () => {
    const i = { ...syntheticIcsr(), extra: 1 };
    expect(IcsrSchema.safeParse(i).success).toBe(false);
  });

  it('une cause de décès exige un terme ou un texte', () => {
    expect(CauseSchema.safeParse({}).success).toBe(false);
    expect(CauseSchema.safeParse({ text: 'SYNTHETIC' }).success).toBe(true);
  });

  it('valide un lot et un ACK', () => {
    expect(BatchSchema.parse(syntheticBatch()).batchType).toBe('ichicsr');
    const ack = AckSchema.parse({
      ackBatchNumber: 'SYNTH-ACK-1',
      senderId: 'SYNTH-RECEIVER',
      receiverId: 'SYNTH-SENDER',
      creationTime: '20270311090000+0000',
      ackedBatchNumber: 'SYNTH-BATCH-0001',
      batchCode: 'AA',
    });
    expect(ack.messages).toEqual([]);
    expect(ack.syntax).toBe('R3');
    expect(AckSchema.safeParse({ ...ack, batchCode: 'XX' }).success).toBe(false);
  });
});

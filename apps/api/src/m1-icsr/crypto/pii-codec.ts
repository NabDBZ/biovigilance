/**
 * Codec PII de M1 : chiffre les champs PII d'un déclarant, d'un patient ou d'un intake avant
 * l'écriture (colonnes `Bytes`), calcule les index aveugles, et déchiffre pour un usage motivé
 * (`display_unmasked`, `export`, `e2b_generation` : chaque déchiffrement est audité `view_pii` par
 * `PiiCrypto`). Le codec dépend seulement de l'interface `PiiCrypto` des contrats : le simulacre
 * `FakePiiCrypto` (`@biovigil/testing`) en test, `packages/security` (M0-16) en production.
 *
 * @packageDocumentation
 */
import type {
  EntityRef,
  PiiCrypto,
  PiiDecryptPurpose,
  RequestContext,
  UUID,
} from '@biovigil/contracts';
import { IcsrBlindIndexer } from './blind-index.js';
import {
  PATIENT_PII_FIELDS,
  PII_MASK_KIND,
  REPORTER_PII_FIELDS,
  caseScope,
  intakeScope,
  type PatientPiiField,
  type ReporterPiiField,
} from './pii-fields.js';

/** Valeurs PII en clair d'un déclarant. */
export type ReporterPiiInput = Partial<Record<ReporterPiiField, string | undefined>>;

/** Valeurs PII en clair d'un patient (`recordNumbers` est sérialisé en JSON). */
export interface PatientPiiInput {
  initials?: string | undefined;
  recordNumbers?: readonly { kind: string; value: string }[] | undefined;
  birthDate?: string | undefined;
  lastMenstrualDate?: string | undefined;
  deathDate?: string | undefined;
  parent?: string | undefined;
}

/** Champs chiffrés (`null` si absents). */
export type EncryptedFields<F extends string> = Record<F, Uint8Array | null>;

/** Déclarant chiffré, prêt à l'écriture. */
export interface EncryptedReporter extends EncryptedFields<ReporterPiiField> {
  nameHmac: string | null;
}

/** Patient chiffré, prêt à l'écriture. */
export interface EncryptedPatient extends EncryptedFields<PatientPiiField> {
  initialsHmac: string | null;
  birthDateHmac: string | null;
  /** Descripteur structuré « numéro » présent (REQ-M1-006), sans révéler le numéro. */
  hasRecordNumber: boolean;
}

/** Codec PII de M1. */
export class IcsrPiiCodec {
  readonly blind: IcsrBlindIndexer;

  constructor(private readonly pii: PiiCrypto) {
    this.blind = new IcsrBlindIndexer(pii);
  }

  private async enc(
    scope: EntityRef,
    value: string | undefined | null,
  ): Promise<Uint8Array | null> {
    return value === undefined || value === null || value === ''
      ? null
      : this.pii.encrypt(scope, value);
  }

  /** Chiffre les PII d'un déclarant (portée : le cas). */
  async encryptReporter(caseId: UUID, input: ReporterPiiInput): Promise<EncryptedReporter> {
    const scope = caseScope(caseId);
    const out = {
      nameHmac: this.blind.reporterName(input.givenName, input.familyName),
    } as EncryptedReporter;
    for (const f of REPORTER_PII_FIELDS) out[f] = await this.enc(scope, input[f]);
    return out;
  }

  /** Chiffre les PII d'un patient (portée : le cas). */
  async encryptPatient(caseId: UUID, input: PatientPiiInput): Promise<EncryptedPatient> {
    const scope = caseScope(caseId);
    const numbers = input.recordNumbers?.filter((r) => r.value.trim() !== '') ?? [];
    return {
      initials: await this.enc(scope, input.initials),
      recordNumbers: numbers.length ? await this.pii.encrypt(scope, JSON.stringify(numbers)) : null,
      birthDate: await this.enc(scope, input.birthDate),
      lastMenstrualDate: await this.enc(scope, input.lastMenstrualDate),
      deathDate: await this.enc(scope, input.deathDate),
      parent: await this.enc(scope, input.parent),
      initialsHmac: this.blind.patientInitials(input.initials),
      birthDateHmac: this.blind.patientBirthDate(input.birthDate),
      hasRecordNumber: numbers.length > 0,
    };
  }

  /** Chiffre le texte libre d'un intake. */
  async encryptIntakeSummary(intakeId: UUID, text: string | undefined): Promise<Uint8Array | null> {
    return this.enc(intakeScope(intakeId), text);
  }

  /** Déchiffre une valeur (audit `view_pii` par `PiiCrypto`). */
  async decrypt(
    ctx: RequestContext,
    scope: EntityRef,
    value: Uint8Array | null | undefined,
    purpose: PiiDecryptPurpose,
  ): Promise<string | undefined> {
    return value ? this.pii.decrypt(ctx, scope, value, purpose) : undefined;
  }

  /** Masque d'affichage d'un champ (indépendant de la valeur ; `undefined` si absent). */
  mask(field: ReporterPiiField | PatientPiiField, present: boolean): string | undefined {
    return present ? this.pii.mask('', PII_MASK_KIND[field]) : undefined;
  }

  /** Vue masquée d'un patient chiffré : seules les présences sont révélées. */
  maskedPatient(
    p: Partial<EncryptedFields<PatientPiiField>>,
  ): Partial<Record<PatientPiiField, string>> {
    const out: Partial<Record<PatientPiiField, string>> = {};
    for (const f of PATIENT_PII_FIELDS) {
      const m = this.mask(f, Boolean(p[f]));
      if (m !== undefined) out[f] = m;
    }
    return out;
  }

  /** Vue masquée d'un déclarant chiffré. */
  maskedReporter(
    r: Partial<EncryptedFields<ReporterPiiField>>,
  ): Partial<Record<ReporterPiiField, string>> {
    const out: Partial<Record<ReporterPiiField, string>> = {};
    for (const f of REPORTER_PII_FIELDS) {
      const m = this.mask(f, Boolean(r[f]));
      if (m !== undefined) out[f] = m;
    }
    return out;
  }
}

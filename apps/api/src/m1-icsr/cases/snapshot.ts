/**
 * Instantané canonique d'une version de cas (lot M1-19) : JSON canonique (clés triées, RFC 8785
 * pour les types utilisés) **sans PII** — chaque champ PII est remplacé par une référence
 * `{"$pii": <sha256 du chiffré>}`, de sorte qu'une modification d'une PII change le hachage sans
 * l'exposer. L'instantané est calculé côté serveur, signé (`reviewed`, `approved`) par
 * `@biovigil/esign` et figé au verrouillage (`snapshot`, `snapshotSha256`).
 *
 * @packageDocumentation
 */
import { createHash } from 'node:crypto';
import type { EntityRef, JsonValue } from '@biovigil/contracts';
import type { CaseRecord, VersionRecord, VersionSections } from '../store/model.js';

/** SHA-256 hexadécimal. */
export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Valeur JSON sans `undefined`, PII remplacées par leur référence. */
export function toCanonicalValue(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Uint8Array) return { $pii: sha256Hex(value) };
  if (Array.isArray(value)) return value.map(toCanonicalValue);
  if (typeof value === 'object') {
    const out: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = toCanonicalValue(v);
    }
    return out;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  return value as JsonValue;
}

/** Sérialisation canonique (clés triées, sans espaces). */
export function canonicalJson(value: JsonValue): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k] as JsonValue)}`).join(',')}}`;
}

/** Instantané canonique d'une version (sans PII). */
export function buildSnapshot(
  c: CaseRecord,
  v: VersionRecord,
  sections: VersionSections,
): JsonValue {
  return toCanonicalValue({
    case: {
      caseNumber: c.caseNumber,
      safetyReportId: c.safetyReportId,
      worldwideUid: c.worldwideUid,
      firstSender: c.firstSender,
      reportType: c.reportType,
      sourceNature: c.sourceNature,
      initialReceiptAt: c.initialReceiptAt,
      isDomestic: c.isDomestic,
      occurrenceCountry: c.occurrenceCountry,
      primarySourceCountry: c.primarySourceCountry,
      isSerious: c.isSerious,
      isUnexpectedAnySuspect: c.isUnexpectedAnySuspect,
      licensorPartnerId: c.licensorPartnerId,
      cvAerNumber: c.cvAerNumber,
    },
    version: {
      versionNo: v.versionNo,
      kind: v.kind,
      latestInfoAt: v.latestInfoAt,
      significantNewInfo: v.significantNewInfo,
      day0At: v.day0At,
      changeSummary: v.changeSummary,
      nullificationReason: v.nullificationReason,
      meddraVersion: v.meddraVersion,
      rsiVersionId: v.rsiVersionId,
    },
    sections,
  });
}

/**
 * Hachage d'une cible « instantané d'entité » tel que le calcule `@biovigil/esign`
 * (`sha256(JCS({entity, snapshot}))`) : permet de vérifier qu'une signature porte sur la version
 * telle qu'elle est au moment du verrouillage.
 */
export function signedTargetHash(entity: EntityRef, snapshot: JsonValue): string {
  return sha256Hex(canonicalJson({ entity: { ...entity }, snapshot }));
}

/** Hachage de l'instantané seul (`snapshotSha256`). */
export function snapshotHash(snapshot: JsonValue): string {
  return sha256Hex(canonicalJson(snapshot));
}

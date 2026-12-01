/**
 * Extension Prisma des colonnes PII (M0 §5.1) : les colonnes marquées `/// @pii` sont des `Bytes`
 * chiffrées en enveloppe avec la clé de données de l'enregistrement.
 *
 * - **écriture** (`create`, `createMany`, `update`, `upsert`) : la valeur en clair est chiffrée
 *   avant l'envoi à la base, et l'index aveugle (`*_bidx`) éventuel est calculé ; l'identifiant
 *   de l'enregistrement (UUID v7 généré par l'application) doit être connu pour choisir la clé ;
 * - **lecture** : la valeur chiffrée est remplacée par son masque (masquage par défaut,
 *   REQ-M0-063). Le démasquage passe par `PiiCrypto.decrypt` (permission et audit `view_pii`),
 *   à partir des octets lus par un client sans cette extension ;
 * - un filtre `where` sur une colonne chiffrée est refusé : chercher par l'index aveugle ;
 * - `updateMany` sur une colonne chiffrée est refusé (une clé par enregistrement).
 *
 * L'objet retourné se passe à `prisma.$extends(…)` ; il ne dépend pas du client généré.
 *
 * @packageDocumentation
 */
import {
  BiovigilError,
  type EntityRef,
  type ModuleCode,
  type PiiMaskKind,
  type UUID,
} from '@biovigil/contracts';
import type { BlindIndexer } from './blind-index.js';
import type { EnvelopeEncryption } from './envelope.js';
import { maskPii } from './mask.js';

/** Colonne PII d'un modèle. */
export interface PiiFieldConfig {
  /** Nature du masque affiché à la lecture. */
  mask: PiiMaskKind;
  /** Colonne d'index aveugle alimentée à l'écriture (ex. `fullNameBidx`). */
  blindIndexColumn?: string;
  /** Nom logique du champ pour la clé HMAC (défaut : `<entityType>.<colonne>`). */
  blindIndexField?: string;
}

/** Modèle Prisma qui porte des colonnes PII. */
export interface PiiModelConfig {
  module: ModuleCode;
  entityType: string;
  /** Colonne d'identifiant (défaut : `id`). */
  idField?: string;
  fields: Record<string, PiiFieldConfig>;
}

/** Options de l'extension. */
export interface PiiExtensionOptions {
  encryption: EnvelopeEncryption;
  blindIndex?: BlindIndexer;
  /** Par nom de modèle Prisma (ex. `SyntheticPatient`). */
  models: Record<string, PiiModelConfig>;
}

/** Paramètres reçus par `$allOperations` (sous-ensemble utilisé). */
export interface PrismaOperationParams {
  model?: string;
  operation: string;
  args: Record<string, unknown> | undefined;
  query: (args: unknown) => Promise<unknown>;
}

type Data = Record<string, unknown>;

const isObject = (v: unknown): v is Data =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);

/** Construit l'extension Prisma (`prisma.$extends(piiPrismaExtension({...}))`). */
export function piiPrismaExtension(options: PiiExtensionOptions) {
  const scopeOf = (cfg: PiiModelConfig, id: unknown): EntityRef => {
    if (typeof id !== 'string' || id.length === 0) {
      throw new BiovigilError('VALIDATION', 'errors.pii.scope_id_required', {
        entityType: cfg.entityType,
      });
    }
    return { module: cfg.module, type: cfg.entityType, id: id as UUID };
  };

  const plainValue = (cfg: PiiModelConfig, field: string, v: unknown): string | null => {
    const raw = isObject(v) && 'set' in v ? v.set : v;
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string') {
      throw new BiovigilError('VALIDATION', 'errors.pii.plaintext_string_expected', {
        entityType: cfg.entityType,
        field,
      });
    }
    return raw;
  };

  const sealData = async (cfg: PiiModelConfig, data: unknown, id: unknown): Promise<unknown> => {
    if (!isObject(data)) return data;
    const touched = Object.entries(cfg.fields).filter(([f]) => f in data);
    if (touched.length === 0) return data;
    const scope = scopeOf(cfg, id);
    const out: Data = { ...data };
    for (const [field, fc] of touched) {
      const plain = plainValue(cfg, field, data[field]);
      out[field] =
        plain === null ? null : Buffer.from(await options.encryption.encrypt(scope, plain));
      if (fc.blindIndexColumn) {
        if (!options.blindIndex) throw new Error('index aveugle demandé sans BlindIndexer');
        out[fc.blindIndexColumn] =
          plain === null
            ? null
            : options.blindIndex.compute(plain, fc.blindIndexField ?? `${cfg.entityType}.${field}`);
      }
    }
    return out;
  };

  const maskResult = (cfg: PiiModelConfig, result: unknown): unknown => {
    if (Array.isArray(result)) return result.map((r) => maskResult(cfg, r));
    if (!isObject(result)) return result;
    const out: Data = { ...result };
    for (const [field, fc] of Object.entries(cfg.fields)) {
      if (out[field] instanceof Uint8Array) out[field] = maskPii(out[field], fc.mask);
    }
    return out;
  };

  const assertNoEncryptedFilter = (cfg: PiiModelConfig, where: unknown) => {
    if (!isObject(where)) return;
    for (const field of Object.keys(cfg.fields)) {
      if (field in where) {
        throw new BiovigilError('VALIDATION', 'errors.pii.filter_on_encrypted_field', {
          entityType: cfg.entityType,
          field,
        });
      }
    }
  };

  return {
    name: 'biovigil-pii',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: PrismaOperationParams) {
          const cfg = model ? options.models[model] : undefined;
          if (!cfg) return query(args);
          const idField = cfg.idField ?? 'id';
          const a: Data = { ...(args ?? {}) };
          assertNoEncryptedFilter(cfg, a.where);
          const whereId = isObject(a.where) ? a.where[idField] : undefined;
          switch (operation) {
            case 'create':
              a.data = await sealData(cfg, a.data, isObject(a.data) ? a.data[idField] : undefined);
              break;
            case 'createMany':
            case 'createManyAndReturn': {
              const rows = Array.isArray(a.data) ? a.data : [a.data];
              a.data = await Promise.all(
                rows.map((r) => sealData(cfg, r, isObject(r) ? r[idField] : undefined)),
              );
              break;
            }
            case 'update':
              a.data = await sealData(cfg, a.data, whereId);
              break;
            case 'upsert':
              a.create = await sealData(
                cfg,
                a.create,
                isObject(a.create) ? (a.create[idField] ?? whereId) : whereId,
              );
              a.update = await sealData(cfg, a.update, whereId);
              break;
            case 'updateMany':
            case 'updateManyAndReturn':
              if (isObject(a.data) && Object.keys(cfg.fields).some((f) => f in (a.data as Data))) {
                throw new BiovigilError('VALIDATION', 'errors.pii.update_many_encrypted', {
                  entityType: cfg.entityType,
                });
              }
              break;
            default:
              break;
          }
          return maskResult(cfg, await query(a));
        },
      },
    },
  };
}

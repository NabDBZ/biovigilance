/**
 * Garde sortante de l'IA (IA-01 §5.1, §8) : contrôle **chaque** paquet avant tout appel à un
 * fournisseur, dans cet ordre :
 *
 * 1. **Liste blanche** des types d'entrée (`AI_INPUT_TYPES`) : tout autre type est refusé avant
 *    même la validation du paquet (Embase, PDF sous licence, cas M1, line listing…) ;
 * 2. validation du paquet (`aiDraftInputPackageSchema`) ;
 * 3. détection des PII dans tout texte envoyé (consignes, consigne de régénération, passages,
 *    chemins de section, agrégats) ;
 * 4. pour un fournisseur externe, `TransferGuard.assertAllowed({organizationId, containsPii,
 *    purpose})` (contrat `packages/contracts/src/security.ts`, Loi 25 art. 17) ;
 * 5. refus de **toute** PII, même si une autorisation de communication existe (D1 : données
 *    publiques seulement ; QO-IA-03).
 *
 * Le journal (`@biovigil/security`, caviardé) ne contient que des types, des identifiants et des
 * hachages de passages, jamais leur texte.
 *
 * @packageDocumentation
 */
import {
  AI_INPUT_TYPES,
  aiDraftInputPackageSchema,
  isAllowedAiInputType,
  type AiDraftInputPackage,
  type AiInputType,
} from '@biovigil/contracts/ai';
import {
  isBiovigilError,
  type RequestContext,
  type TransferGuard,
  type UUID,
} from '@biovigil/contracts';
import { createStructuredLogger, type StructuredLogger } from '@biovigil/security';
import { aiError } from './errors.js';
import { heuristicPiiDetector, type PiiDetector, type PiiFinding } from './pii-detector.js';
import type { LlmProvider } from './provider.js';

/** Finalité déclarée à TransferGuard. */
export const AI_TRANSFER_PURPOSE = 'ai.asr_drafting';

/** Dépendances de la garde. */
export interface OutboundGuardDeps {
  transferGuard: TransferGuard;
  piiDetector?: PiiDetector;
  logger?: StructuredLogger;
}

/** Contexte d'un contrôle. */
export interface OutboundCheckOptions {
  provider: Pick<LlmProvider, 'kind' | 'external'>;
  /** Organisation du fournisseur (`m2.ai.provider_organization_id`) ; vide = refus si externe. */
  providerOrganizationId: string;
}

/** Résultat d'un contrôle réussi : paquet validé et trace sans texte. */
export interface OutboundCheckResult {
  package: AiDraftInputPackage;
  /** Trace d'audit : types, identifiants et hachages des passages (jamais le texte). */
  trace: {
    reportId: UUID;
    section: string;
    provider: string;
    inputTypes: Partial<Record<AiInputType, number>>;
    passages: { label: string; passageId?: UUID; sha256: string }[];
    authorizationId?: UUID;
  };
}

const SAFE_TOKEN = /^[a-z][a-z0-9_]{0,39}$/;
/** Valeur sûre à journaliser pour un type d'entrée reçu (il vient de l'appelant). */
const safeType = (t: unknown) => (typeof t === 'string' && SAFE_TOKEN.test(t) ? t : '[invalid]');

/** Textes d'un paquet soumis à la détection des PII. */
function textFields(pkg: AiDraftInputPackage): { path: string; text: string }[] {
  const out = [{ path: 'instructions', text: pkg.instructions }];
  if (pkg.regenerationHint) out.push({ path: 'regenerationHint', text: pkg.regenerationHint });
  pkg.items.forEach((item, i) => {
    if (item.inputType === 'snapshot_aggregate') {
      out.push({ path: `items[${i}].name`, text: item.name });
      out.push({ path: `items[${i}].value`, text: String(item.value) });
    } else {
      out.push({ path: `items[${i}].text`, text: item.text });
      item.sectionPath.forEach((s, j) =>
        out.push({ path: `items[${i}].sectionPath[${j}]`, text: s }),
      );
    }
  });
  return out;
}

/** Garde sortante. */
export class OutboundGuard {
  private readonly detector: PiiDetector;
  private readonly log: StructuredLogger;

  constructor(private readonly deps: OutboundGuardDeps) {
    this.detector = deps.piiDetector ?? heuristicPiiDetector;
    this.log = (deps.logger ?? createStructuredLogger()).child({ component: 'ai.outbound_guard' });
  }

  /**
   * Contrôle un paquet avant l'envoi.
   *
   * @throws {BiovigilError} `input_type_not_allowed`, `invalid_package`, `pii_detected`,
   *   `provider_organization_missing`, `transfer_not_authorized`
   */
  async check(
    ctx: RequestContext,
    input: unknown,
    options: OutboundCheckOptions,
  ): Promise<OutboundCheckResult> {
    const provider = options.provider.kind;
    // 1. Liste blanche, avant toute autre lecture du contenu.
    const items = (input as { items?: unknown } | null)?.items;
    if (Array.isArray(items)) {
      const index = items.findIndex(
        (it) => !isAllowedAiInputType((it as { inputType?: unknown } | null)?.inputType),
      );
      if (index >= 0) {
        const type = safeType((items[index] as { inputType?: unknown } | null)?.inputType);
        return this.refuse('input_type_not_allowed', { provider, index, inputType: type });
      }
    }
    // 2. Validation.
    const parsed = aiDraftInputPackageSchema.safeParse(input);
    if (!parsed.success) {
      return this.refuse('invalid_package', {
        provider,
        paths: parsed.error.issues.slice(0, 10).map((i) => i.path.join('.') || '(racine)'),
      });
    }
    const pkg = parsed.data;
    // 3. Détection des PII (constats sans valeur).
    const findings: PiiFinding[] = this.detector.detect(textFields(pkg));
    const containsPii = findings.length > 0;
    const base = { provider, reportId: pkg.reportId, section: pkg.section };
    // 4. TransferGuard pour un fournisseur externe.
    let authorizationId: UUID | undefined;
    if (options.provider.external) {
      if (!options.providerOrganizationId) {
        return this.refuse('provider_organization_missing', base);
      }
      try {
        ({ authorizationId } = await this.deps.transferGuard.assertAllowed(ctx, {
          organizationId: options.providerOrganizationId as UUID,
          containsPii,
          purpose: AI_TRANSFER_PURPOSE,
        }));
      } catch (error) {
        if (isBiovigilError(error) && error.code === 'TRANSFER_NOT_AUTHORIZED') {
          return this.refuse('transfer_not_authorized', { ...base, containsPii });
        }
        throw error;
      }
    }
    // 5. Aucune PII vers le modèle, même autorisée (D1 : données publiques seulement).
    if (containsPii) {
      return this.refuse('pii_detected', {
        ...base,
        findings: findings.slice(0, 20).map((f) => ({ path: f.path, kind: f.kind })),
      });
    }
    const inputTypes: Partial<Record<AiInputType, number>> = {};
    for (const t of AI_INPUT_TYPES) {
      const n = pkg.items.filter((i) => i.inputType === t).length;
      if (n > 0) inputTypes[t] = n;
    }
    const trace: OutboundCheckResult['trace'] = {
      reportId: pkg.reportId,
      section: pkg.section,
      provider,
      inputTypes,
      passages: pkg.items.map((i) =>
        i.inputType === 'snapshot_aggregate'
          ? { label: i.label, sha256: i.snapshotSha256 }
          : { label: i.label, passageId: i.passageId, sha256: i.sha256 },
      ),
      ...(authorizationId ? { authorizationId } : {}),
    };
    this.log.info('ai.outbound.allowed', {
      reportId: trace.reportId,
      section: trace.section,
      provider,
      inputTypes,
      itemCount: pkg.items.length,
    });
    return { package: pkg, trace };
  }

  private refuse(
    reason: Parameters<typeof aiError>[0],
    details: Record<
      string,
      string | number | boolean | string[] | { path: string; kind: string }[]
    >,
  ): never {
    this.log.warn('ai.outbound.refused', { reason, ...details });
    throw aiError(reason, details);
  }
}

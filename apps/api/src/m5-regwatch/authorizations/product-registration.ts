/**
 * `GET /products/:id/registration` (écran E2 « Fiche produit » ; lu aussi par M2) : teneurs et
 * DIN du référentiel de M0, autorisations du produit, jalons qui le visent, concédant retenu
 * (fiche à l'étape `agreement_signed` ou `loa_received`). Lecture seule.
 *
 * @packageDocumentation
 */
import type { RequestContext, UUID } from '@biovigil/contracts';
import { fail, read, type M5Platform } from '../common/platform.js';
import type { M5Store } from '../store/store.js';
import type { AuthorizationService } from './authorization.service.js';

/** Fiche d'enregistrement d'un produit (contrat `m5ProductRegistrationSchema`). */
export async function productRegistration(
  p: M5Platform,
  store: M5Store,
  authorizations: AuthorizationService,
  ctx: RequestContext,
  productId: string,
) {
  await read(p, ctx, 'm5.authorization.read');
  const product = await p.referentials.getProduct(productId as UUID).catch(() => undefined);
  if (!product) fail('NOT_FOUND', 'product_not_found', { id: productId });
  const auths = await authorizations.list(ctx, { productId });
  const milestones = (await store.milestones.list())
    .filter((m) => !m.deletedAt && m.productIds.includes(productId))
    .sort((a, b) => a.planCode.localeCompare(b.planCode))
    .map((m) => ({ milestoneId: m.id, planCode: m.planCode, status: m.status }));
  const deal = (await store.deals.list({ productId })).find(
    (d) => !d.deletedAt && ['agreement_signed', 'loa_received'].includes(d.stage),
  );
  return {
    productId,
    presentations: product.presentations.map((x) => ({
      presentationId: x.id,
      din: x.din ?? null,
      strength: x.strength ?? null,
    })),
    authorizations: auths,
    milestones,
    licensorPartnerId: deal?.partnerId ?? null,
    currentLabellingDocumentVersionId: null,
  };
}

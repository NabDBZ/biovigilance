/**
 * Barrière de déploiement (M7 §12) : le pipeline interroge `GET /api/v1/m7/releases/:id/gate`
 * avec le compte de service (permission `m7.release.gate`) et refuse de déployer tant que la
 * réponse n'est pas `allowed=true` (VSR approuvé, EFVP à jour, aucun REQ non couvert, aucun test
 * en échec). Toute erreur (réseau, réponse invalide, statut HTTP) vaut refus.
 *
 * @packageDocumentation
 */

/** Réponse de la barrière (`m7ReleaseGateSchema`). */
export interface DeployGateResponse {
  releaseId?: string;
  allowed: boolean;
  reasons: string[];
}

/** Paramètres de l'appel. */
export interface DeployGateInput {
  apiUrl: string;
  releaseId: string;
  token?: string | undefined;
  fetchImpl?: typeof fetch;
}

/** Interroge la barrière ; refus en cas de doute. */
export async function checkDeployGate(input: DeployGateInput): Promise<DeployGateResponse> {
  const f = input.fetchImpl ?? fetch;
  const url = `${input.apiUrl.replace(/\/$/, '')}/api/v1/m7/releases/${encodeURIComponent(input.releaseId)}/gate`;
  try {
    const res = await f(url, {
      headers: {
        accept: 'application/json',
        ...(input.token ? { authorization: `Bearer ${input.token}` } : {}),
      },
    });
    if (!res.ok) return { allowed: false, reasons: [`http_${res.status}`] };
    const body = (await res.json()) as Partial<DeployGateResponse>;
    if (typeof body.allowed !== 'boolean' || !Array.isArray(body.reasons)) {
      return { allowed: false, reasons: ['invalid_response'] };
    }
    return { allowed: body.allowed === true && body.reasons.length === 0, reasons: body.reasons };
  } catch {
    return { allowed: false, reasons: ['unreachable'] };
  }
}

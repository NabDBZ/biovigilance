/**
 * Politique réseau du fournisseur auto-hébergé (IA-01 §4.2, options B et C) :
 *
 * - l'hôte de l'URL de base doit figurer dans la **liste blanche** `m2.ai.self_hosted.allowed_hosts` ;
 * - l'URL doit être en **HTTPS**, sauf pour un hôte listé dans `m2.ai.self_hosted.private_http_hosts`
 *   (lui-même dans la liste blanche) **et** manifestement interne : adresse IP privée ou de bouclage,
 *   nom sans point, ou nom sous un suffixe interne (`.internal`, `.local`, `.lan`, `.intranet`,
 *   `.corp`, `.home.arpa`, `localhost`) ;
 * - aucune information d'identification, requête ni fragment dans l'URL (le jeton passe par
 *   l'en-tête `Authorization`, jamais par l'URL).
 *
 * Les motifs de refus sont des codes, jamais l'URL complète (elle pourrait contenir un secret).
 *
 * @packageDocumentation
 */

/** Motifs de refus d'un point de terminaison. */
export type EndpointProblem =
  | 'base_url'
  | 'invalid_url'
  | 'credentials_in_url'
  | 'query_in_url'
  | 'host_not_allowed'
  | 'https_required'
  | 'private_host_required';

/** Point de terminaison accepté. */
export interface ResolvedEndpoint {
  /** URL de `chat/completions`. */
  url: string;
  host: string;
  protocol: 'https' | 'http';
}

const INTERNAL_SUFFIXES = ['.internal', '.local', '.lan', '.intranet', '.corp', '.home.arpa'];

/** Vrai si une adresse IPv4 est privée (RFC 1918), de bouclage ou de liaison locale. */
function isPrivateIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** Vrai si un hôte est manifestement interne (condition du HTTP sans TLS). */
export function isInternalHost(host: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return isPrivateIpv4(host);
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (!host.includes('.')) return true;
  return INTERNAL_SUFFIXES.some((s) => host.endsWith(s));
}

/** Résout l'URL de `chat/completions`, ou le motif de refus. */
export function resolveChatEndpoint(input: {
  baseUrl: string;
  allowedHosts: readonly string[];
  privateHttpHosts: readonly string[];
}): { ok: true; endpoint: ResolvedEndpoint } | { ok: false; problem: EndpointProblem } {
  if (!input.baseUrl) return { ok: false, problem: 'base_url' };
  let url: URL;
  try {
    url = new URL(input.baseUrl);
  } catch {
    return { ok: false, problem: 'invalid_url' };
  }
  if (url.username || url.password) return { ok: false, problem: 'credentials_in_url' };
  if (url.search || url.hash) return { ok: false, problem: 'query_in_url' };
  const host = url.hostname.toLowerCase();
  const allowed = new Set(input.allowedHosts.map((h) => h.toLowerCase()));
  if (!allowed.has(host)) return { ok: false, problem: 'host_not_allowed' };
  let protocol: ResolvedEndpoint['protocol'];
  if (url.protocol === 'https:') {
    protocol = 'https';
  } else if (url.protocol === 'http:') {
    const privateHttp = new Set(input.privateHttpHosts.map((h) => h.toLowerCase()));
    if (!privateHttp.has(host)) return { ok: false, problem: 'https_required' };
    if (!isInternalHost(host)) return { ok: false, problem: 'private_host_required' };
    protocol = 'http';
  } else {
    return { ok: false, problem: 'https_required' };
  }
  const path = url.pathname.replace(/\/+$/, '');
  return {
    ok: true,
    endpoint: { url: `${url.origin}${path}/chat/completions`, host, protocol },
  };
}

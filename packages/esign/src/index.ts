/**
 * `@biovigil/esign` — signatures électroniques de BioVigil (lot M0-25 ; M0 §2.4, §7.1.5 ;
 * DC-M0-ESIGN, INT-04).
 *
 * ```ts
 * const reauth = new ReauthCoordinator({
 *   provider,                                   // OidcIdentityProvider (Entra ID)
 *   exchanger: new OidcCodeExchanger({ issuer, clientId, clientSecret }),
 *   pending: new RedisReauthPendingStore(redis),
 *   redirectUri: `${WEB_BASE_URL}/fr/esign/return`,
 * });
 * const esign = new PrismaEsignService({ db, audit, events, authz, reauth, settings, sealer });
 * const challenge = await esign.createChallenge(ctx, { target, meaning: 'approved' });
 * // … le navigateur suit challenge.reauthUrl, puis :
 * const { idToken } = await reauth.complete({ userId, state, code });
 * const signature = await esign.sign(ctx, { challengeId: challenge.challengeId, idToken });
 * ```
 *
 * @packageDocumentation
 */
export * from './declaration.js';
export * from './freshness.js';
export * from './reauth.js';
export * from './rules.js';
export * from './service.js';
export * from './statements.js';

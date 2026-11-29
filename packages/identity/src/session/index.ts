/**
 * `@biovigil/identity/session` — inactivité, MFA, verrouillage et sessions Redis (lot M0-12 ;
 * REQ-M0-009, REQ-M0-014, REQ-M0-015 ; QO-61).
 *
 * ```ts
 * const login = new OidcLoginService({
 *   …,
 *   sessions: new RedisSessionStore(redis),
 *   options: { redirectUri, ...sessionPolicyOptions({ settings, lockout: new RedisLoginLockout(redis) }) },
 * });
 * ```
 *
 * @packageDocumentation
 */
export * from './lockout.js';
export * from './policy.js';
export * from './redis-session-store.js';

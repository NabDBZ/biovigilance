/**
 * `@biovigil/ai` — rédaction assistée par IA du RSA (IA-01, lot L2).
 *
 * ```ts
 * const { settings } = await loadAiSettings(settingsService, loadAiEnv());
 * const provider = createLlmProvider(settings);            // désactivé par défaut
 * const guard = new OutboundGuard({ transferGuard });
 * const { package: pkg, trace } = await guard.check(ctx, rawPackage, {
 *   provider,
 *   providerOrganizationId: settings.providerOrganizationId,
 * });
 * const result = await provider.generate({
 *   system: pkg.instructions,
 *   messages: packageToMessages(pkg),
 *   schema: aiSectionOutputSchema,
 *   maxOutputTokens: 4000,
 * });
 * ```
 *
 * @packageDocumentation
 */
export * from './errors.js';
export * from './provider.js';
export * from './package-message.js';
export * from './fake-provider.js';
export * from './bedrock/converse-format.js';
export * from './bedrock/bedrock-ergo-provider.js';
export * from './self-hosted/chat-format.js';
export * from './self-hosted/endpoint-policy.js';
export * from './self-hosted/self-hosted-provider.js';
export * from './pii-detector.js';
export * from './outbound-guard.js';
export * from './config.js';
export * from './factory.js';

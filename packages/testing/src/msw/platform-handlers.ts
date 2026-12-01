/**
 * Gestionnaires MSW des routes de plateforme de M0 utiles aux écrans (demande de contrat
 * `2026-11-29-m0-documents-ui`, point 7), remontés du serveur d'API simulé de `apps/web` :
 *
 * - `GET /me` (utilisateur courant : annuaire synthétique de `core.authz`) ;
 * - `GET /document-versions/{id}/content` (contenu, révision et instantané des champs) ;
 * - `GET /audit-events/entity/{module}/{type}/{id}` (historique nominatif) ;
 * - `GET /referentials/{kind}` (produits et présentations synthétiques) ;
 * - `POST /document-versions/{id}/submit-for-review` avec planification de
 *   `CORE_SIGNATURE_STEP`, puis échéance marquée respectée à la dernière signature ;
 * - réauthentification OIDC simulée (`POST /esign/challenges` → IdP fictif
 *   `/mock-idp/authorize` → `POST /esign/reauth/complete` → `POST /esign/signatures`) ;
 * - URL de téléchargement servie en HTTP (`/mock-files/{id}`) ;
 * - `GET /tasks/today` et `POST /tasks` (endpoints ajoutés par M0-46, hors `M0_ROUTES`) ;
 * - configuration (M0-50) : `GET /settings`, `GET /feature-flags`, `GET|POST /config-changes`,
 *   approbation à deux personnes et rejet, `GET /system/info` (inventaire synthétique) ;
 * - utilisateurs (M0-14) : `GET /users` (annuaire synthétique) et `GET /access-report` (CSV).
 *
 * À placer **avant** {@link createBusinessHandlers} (les routes communes sont remplacées).
 * Données synthétiques seulement ; aucun secret.
 *
 * @packageDocumentation
 */
import { endOfTorontoDay, formatInstant, torontoDateOf } from '@biovigil/deadlines';
import { KNOWN_FLAGS } from '../settings/defaults.js';
import type { ConfigChangeRequestRecord } from '../settings/in-memory-settings.js';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { z } from 'zod';
import {
  auditEventViewSchema,
  CORE_SIGNATURE_STEP,
  isBiovigilError,
  m0Api,
  signatureChallengeSchema,
  signatureViewSchema,
  type RequestContext,
  type UUID,
  type VersionView,
} from '@biovigil/contracts';
import type { InMemoryBusiness } from '../business.js';

/** Options des gestionnaires de plateforme. */
export interface PlatformHandlersOptions {
  /** Contexte de la requête (défaut : acteur par défaut du cœur). */
  context?: (request: Request) => RequestContext;
  /** Origine publique de l'API simulée (IdP fictif, téléchargements). */
  origin: string;
  /** Page de retour de la réauthentification (`…/documents/sign/callback`). */
  reauthRedirectUri: string;
  /** Langue de l'utilisateur courant (défaut `fr`). */
  locale?: (request: Request) => 'fr' | 'en';
  /** Flags côté client renvoyés par `GET /me` (défaut : aucun). */
  clientFlags?: Record<string, boolean>;
}

const API = '/api/v1/m0';

const versionRef = (id: UUID) => ({ module: 'm0' as const, type: 'document_version', id });

/**
 * Soumission en revue puis échéance `CORE_SIGNATURE_STEP` rattachée à la version (le simulacre
 * de documents ne la planifie pas ; le service réel en crée une par étape).
 */
export async function submitWithSignatureDeadlines(
  biz: InMemoryBusiness,
  ctx: RequestContext,
  versionId: UUID,
): Promise<VersionView> {
  const view = await biz.documents.submitForReview(ctx, versionId);
  const next = view.steps.find((s) => s.status === 'pending');
  await biz.core.transaction(ctx, async (tctx) => {
    await biz.deadlines.schedule(tctx, {
      rule: CORE_SIGNATURE_STEP.code,
      entity: versionRef(versionId),
      day0: biz.core.clock.today(),
      day0Evidence: { note: `soumission en revue, version ${view.version}` },
      owner: next?.assignee ? { role: next.assignee } : { userId: ctx.actor.id },
    });
  });
  return view;
}

/** Échéance ouverte d'une version marquée respectée quand plus aucune étape n'est en attente. */
export async function closeSignatureStepDeadline(
  biz: InMemoryBusiness,
  ctx: RequestContext,
  versionId: UUID,
  signatureId: UUID,
): Promise<void> {
  if (biz.documents.getVersion(versionId).status === 'in_review') return;
  const open = (await biz.deadlines.listForEntity(versionRef(versionId)))
    .filter((d) => d.rule === CORE_SIGNATURE_STEP.code && d.status === 'open' && !d.metAt)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const first = open[0];
  if (!first) return;
  await biz.core.transaction(ctx, (tctx) =>
    biz.deadlines.markMet(tctx, first.id, { kind: 'document_signed', ref: signatureId }),
  );
}

/** Date civile `AAAA-MM-JJ` d'une date de `@biovigil/deadlines`. */
function isoDateOf(d: { year: number; month: number; day: number }): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.year, 4)}-${p(d.month)}-${p(d.day)}`;
}

/** Exécute un gestionnaire et convertit les erreurs BioVigil en réponse d'erreur du contrat. */
export async function guardedResponse(
  request: Request,
  fn: () => Promise<Response>,
): Promise<Response> {
  const correlationId = request.headers.get('x-correlation-id') ?? 'msw-correlation';
  try {
    return await fn();
  } catch (e) {
    if (isBiovigilError(e)) {
      return HttpResponse.json(e.toResponse(correlationId), { status: e.httpStatus });
    }
    return HttpResponse.json(
      { error: { code: 'INVALID_STATE', i18nKey: 'errors.internal', correlationId } },
      { status: 500 },
    );
  }
}

/** Crée les gestionnaires MSW de plateforme (à placer avant les gestionnaires métier). */
export function createPlatformHandlers(
  biz: InMemoryBusiness,
  options: PlatformHandlersOptions,
): HttpHandler[] {
  const contextOf = options.context ?? (() => biz.core.ctx);
  const guarded = guardedResponse;
  /** Codes de réauthentification en attente (code → défi, utilisateur). */
  const reauthCodes = new Map<string, { challengeId: UUID; userId: UUID }>();

  const changeView = (r: ConfigChangeRequestRecord) =>
    m0Api.configChangeViewSchema.parse({
      id: r.id,
      target: { kind: r.targetKind, key: r.targetKey },
      proposed: r.proposed,
      ...(r.current !== null ? { current: r.current } : {}),
      reason: r.reason,
      status: r.status,
      proposedBy: r.proposedBy,
      ...(r.approvedBy ? { approvedBy: r.approvedBy } : {}),
      ...(r.appliedAt ? { appliedAt: r.appliedAt } : {}),
      createdAt: r.createdAt,
    });
  const forbidden = () =>
    HttpResponse.json(
      { error: { code: 'FORBIDDEN', i18nKey: 'errors.forbidden' } },
      { status: 403 },
    );
  const has = (request: Request, ...perms: string[]) =>
    perms.some((p) => contextOf(request).actor.permissions.has(p));
  const settings = biz.core.settings;

  return [
    http.get(`*${API}/users`, ({ request }) =>
      guarded(request, async () => {
        if (!has(request, 'core.user.manage')) return forbidden();
        const rows = await biz.core.authz.listAuthorizedUsers();
        const items = rows.map((u) =>
          m0Api.userViewSchema.parse({
            id: u.userId,
            email: u.email,
            displayName: u.displayName,
            locale: 'fr',
            status: u.status,
            isServiceAccount: false,
            roles: u.roles.map((r, i) => ({
              id: `${u.userId.slice(0, 24)}${String(i).padStart(12, '0')}`,
              userId: u.userId,
              roleCode: r.code,
              validFrom: r.validFrom,
              ...(r.validTo ? { validTo: r.validTo } : {}),
              requestedBy: u.userId,
              state: 'active',
            })),
          }),
        );
        return HttpResponse.json({ items });
      }),
    ),
    http.get(`*${API}/access-report`, ({ request }) =>
      guarded(request, async () => {
        if (!has(request, 'core.access.report')) return forbidden();
        const rows = await biz.core.authz.listAuthorizedUsers();
        const lines = [
          'user_id,display_name,email,status,role',
          ...rows.flatMap((u) =>
            u.roles.map((r) => [u.userId, u.displayName, u.email, u.status, r.code].join(',')),
          ),
        ];
        return new HttpResponse(`${lines.join('\r\n')}\r\n`, {
          headers: {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': 'attachment; filename="biovigil-acces-simule.csv"',
          },
        });
      }),
    ),
    http.get(`*${API}/settings`, ({ request }) =>
      guarded(request, async () =>
        has(request, 'core.settings.propose')
          ? HttpResponse.json(m0Api.settingsResponseSchema.parse(settings.allSettings()))
          : forbidden(),
      ),
    ),
    http.get(`*${API}/feature-flags`, ({ request }) =>
      guarded(request, async () => {
        const approved = settings.approvedFlags();
        const declared = [
          ...KNOWN_FLAGS.map((f) => ({ ...f, prudentDefault: f.prudentDefault as unknown })),
          ...settings.declaredFlags().map((f) => ({
            key: f.key,
            prudentDefault: f.prudentDefault as unknown,
            ownerModule: f.key.split('.')[0] as 'm0',
            descriptionKey: f.descriptionKey,
          })),
        ];
        return HttpResponse.json(
          declared
            .sort((a, b) => a.key.localeCompare(b.key))
            .map((f) => {
              const value = f.key in approved ? approved[f.key] : f.prudentDefault;
              return m0Api.featureFlagViewSchema.parse({
                key: f.key,
                enabled: typeof value === 'boolean' ? value : true,
                prudentDefault: f.prudentDefault,
                ownerModule: f.ownerModule,
                descriptionKey: f.descriptionKey,
                version: 1,
              });
            }),
        );
      }),
    ),
    http.get(`*${API}/config-changes`, ({ request }) =>
      guarded(request, async () => {
        if (
          !has(
            request,
            'core.settings.propose',
            'core.settings.approve',
            'core.flags.propose',
            'core.flags.approve',
          )
        )
          return forbidden();
        return HttpResponse.json({ items: settings.listChanges().map(changeView) });
      }),
    ),
    http.post(`*${API}/config-changes`, ({ request }) =>
      guarded(request, async () => {
        const body = (await request.json()) as {
          target: { kind: never; key: string };
          proposed: never;
          reason: string;
        };
        const { changeRequestId } = await settings.proposeChange(
          contextOf(request),
          body.target,
          body.proposed,
          body.reason,
        );
        const created = settings.changeRequest(changeRequestId) as ConfigChangeRequestRecord;
        return HttpResponse.json(changeView(created), {
          status: 201,
        });
      }),
    ),
    http.post(`*${API}/config-changes/:id/approve`, ({ request, params }) =>
      guarded(request, async () =>
        HttpResponse.json(
          changeView(await settings.approveChange(contextOf(request), params.id as UUID)),
        ),
      ),
    ),
    http.post(`*${API}/config-changes/:id/reject`, ({ request, params }) =>
      guarded(request, async () => {
        const { reason } = m0Api.reasonBodySchema.parse(await request.json());
        return HttpResponse.json(
          changeView(await settings.rejectChange(contextOf(request), params.id as UUID, reason)),
        );
      }),
    ),
    http.get(`*${API}/system/info`, ({ request }) =>
      guarded(request, async () =>
        has(request, 'core.system.info')
          ? HttpResponse.json(
              m0Api.systemInfoResponseSchema.parse({
                application: { version: '0.0.0-simulee', commitSha: 'simule' },
                contractsVersion: '0.3.0',
                components: [{ name: 'api-simulee', version: '0.0.0' }],
                migrations: ['0001_core'],
                configHash: '0'.repeat(64),
                dataRegion: 'canadaeast',
              }),
            )
          : forbidden(),
      ),
    ),
    http.get(`*${API}/tasks/today`, ({ request }) =>
      guarded(request, async () => {
        const ctx = contextOf(request);
        const url = new URL(request.url);
        const q = m0Api.todayTasksQuerySchema.parse(Object.fromEntries(url.searchParams));
        const nowMs = biz.core.clock.now().getTime();
        const today = torontoDateOf(nowMs);
        const end = endOfTorontoDay(today);
        const page = await biz.tasks.myQueue(ctx, {
          includeRoleQueues: q.includeRoleQueues ?? true,
        });
        const items = page.items
          .filter((x) => !q.module || x.module === q.module)
          .filter((x) => x.dueAt !== undefined && Date.parse(x.dueAt) <= end);
        return HttpResponse.json(
          m0Api.todayTasksResponseSchema.parse({
            date: isoDateOf(today),
            endOfDay: formatInstant(end),
            overdueCount: items.filter((x) => Date.parse(x.dueAt as string) < nowMs).length,
            page: { items },
          }),
        );
      }),
    ),
    http.post(`*${API}/tasks`, ({ request }) =>
      guarded(request, async () => {
        const ctx = contextOf(request);
        const body = m0Api.createTaskBodySchema.parse(await request.json());
        if (!ctx.actor.permissions.has('core.task.assign')) {
          return HttpResponse.json(
            { error: { code: 'FORBIDDEN', i18nKey: 'errors.forbidden' } },
            { status: 403 },
          );
        }
        return HttpResponse.json(await biz.tasks.create(ctx, body), { status: 201 });
      }),
    ),
    http.get(`*${API}/me`, ({ request }) =>
      guarded(request, async () => {
        const ctx = contextOf(request);
        const user = biz.core.authz.user(ctx.actor.id);
        return HttpResponse.json(
          m0Api.meResponseSchema.parse({
            id: ctx.actor.id,
            email: user?.email ?? 'utilisateur@exemple.test',
            displayName: user?.displayName ?? 'Utilisateur synthétique',
            locale: options.locale?.(request) ?? 'fr',
            status: 'active',
            isServiceAccount: ctx.actor.kind === 'service',
            roles: [...ctx.actor.roles].sort(),
            permissions: [...ctx.actor.permissions].sort(),
            flags: options.clientFlags ?? {},
            esignDeclarationVersion: '1',
          }),
        );
      }),
    ),
    http.get(`*${API}/document-versions/:id/content`, ({ request, params }) =>
      guarded(request, async () => {
        const id = params.id as UUID;
        biz.documents.getVersion(id);
        return HttpResponse.json(
          m0Api.versionContentSchema.parse({
            tiptapJson: biz.documents.versionContent(id) ?? { type: 'doc', content: [] },
            revision: biz.documents.versionRevision(id) ?? 0,
          }),
        );
      }),
    ),
    http.post(`*${API}/document-versions/:id/submit-for-review`, ({ request, params }) =>
      guarded(request, async () => {
        const view = await submitWithSignatureDeadlines(biz, contextOf(request), params.id as UUID);
        return HttpResponse.json(view);
      }),
    ),
    http.post(`*${API}/esign/challenges`, ({ request }) =>
      guarded(request, async () => {
        const body = (await request.json()) as never;
        const challenge = await biz.esign.createChallenge(contextOf(request), body);
        const nonce = new URL(challenge.reauthUrl).searchParams.get('nonce') ?? '';
        const reauthUrl =
          `${options.origin}/mock-idp/authorize?prompt=login&max_age=0&acr_values=mfa` +
          `&nonce=${nonce}&state=${challenge.challengeId}`;
        return HttpResponse.json(signatureChallengeSchema.parse({ ...challenge, reauthUrl }), {
          status: 201,
        });
      }),
    ),
    http.post(`*${API}/esign/reauth/complete`, ({ request }) =>
      guarded(request, async () => {
        const body = z
          .object({ state: z.string().uuid(), code: z.string().min(1) })
          .strict()
          .parse(await request.json());
        const pending = reauthCodes.get(body.code);
        reauthCodes.delete(body.code);
        const ctx = contextOf(request);
        if (!pending || pending.challengeId !== body.state || pending.userId !== ctx.actor.id) {
          return HttpResponse.json(
            { error: { code: 'REAUTH_REQUIRED', i18nKey: 'esign.errors.reauth_failed' } },
            { status: 401 },
          );
        }
        const idToken = biz.oidc.issueIdToken({
          sub: ctx.actor.id,
          nonce: biz.esign.nonceOf(pending.challengeId) ?? '',
          name: biz.core.authz.user(ctx.actor.id)?.displayName ?? 'Utilisateur synthétique',
        });
        return HttpResponse.json({
          purpose: 'signature',
          challengeId: pending.challengeId,
          idToken,
        });
      }),
    ),
    http.post(`*${API}/esign/signatures`, ({ request }) =>
      guarded(request, async () => {
        const ctx = contextOf(request);
        const signature = await biz.esign.sign(ctx, (await request.json()) as never);
        const target = biz.esign.targetOf(signature.id);
        if (target?.kind === 'document_version') {
          await closeSignatureStepDeadline(biz, ctx, target.versionId, signature.id);
        }
        return HttpResponse.json(signatureViewSchema.parse(signature), { status: 201 });
      }),
    ),
    http.get(`*${API}/audit-events/entity/:module/:type/:id`, ({ request, params }) =>
      guarded(request, async () => {
        const entity = { module: params.module, type: params.type, id: params.id } as never;
        const events = await biz.core.audit.history(contextOf(request), entity);
        return HttpResponse.json(z.array(auditEventViewSchema).parse(events));
      }),
    ),
    http.get(`*${API}/referentials/:kind`, ({ request, params }) =>
      guarded(request, async () => {
        const products = await biz.core.referentials.listProducts();
        const items =
          params.kind === 'product'
            ? products
            : params.kind === 'presentation'
              ? products.flatMap((p) => p.presentations)
              : [];
        return HttpResponse.json({ items, total: items.length });
      }),
    ),
    http.get(`*${API}/files/:id/download-url`, ({ request, params }) =>
      guarded(request, async () => {
        const memory = await biz.core.storage.signedDownloadUrl(
          contextOf(request),
          params.id as UUID,
          300,
        );
        return HttpResponse.json({
          url: `${options.origin}/mock-files/${String(params.id)}?u=${encodeURIComponent(memory)}`,
          expiresAt: new Date(biz.core.clock.now().getTime() + 300_000).toISOString(),
        });
      }),
    ),
    http.get('*/mock-files/:id', ({ request }) =>
      guarded(request, async () => {
        const memory = new URL(request.url).searchParams.get('u') ?? '';
        const { fileId, bytes } = biz.core.storage.resolveSignedUrl(memory);
        const head = biz.core.storage.head(fileId);
        return new HttpResponse(bytes, {
          headers: {
            'content-type': head?.mime ?? 'application/octet-stream',
            'content-disposition': `attachment; filename="${head?.filename ?? fileId}"`,
          },
        });
      }),
    ),
    // IdP fictif : réauthentification « réussie » (MFA comprise) puis retour vers l'application.
    http.get('*/mock-idp/authorize', ({ request }) => {
      const url = new URL(request.url);
      const challengeId = (url.searchParams.get('state') ?? '') as UUID;
      const code = globalThis.crypto.randomUUID();
      reauthCodes.set(code, { challengeId, userId: contextOf(request).actor.id });
      const back = new URL(options.reauthRedirectUri);
      back.searchParams.set('state', challengeId);
      back.searchParams.set('code', code);
      return new HttpResponse(null, { status: 302, headers: { location: back.toString() } });
    }),
  ];
}

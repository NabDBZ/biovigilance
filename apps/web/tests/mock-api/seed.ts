/**
 * Données **synthétiques** du serveur d'API simulé (démo D1, lot M0-35) : simulacres métier de
 * `@biovigil/testing` (documents, signatures, exports, échéances), trois utilisateurs fictifs et
 * quelques documents. Aucune donnée réelle (produits fictifs, DIN `99xxxxxx`, `exemple.test`).
 */
import {
  CORE_SIGNATURE_STEP,
  type JsonValue,
  type RequestContext,
  type SignatureMeaning,
  type UUID,
} from '@biovigil/contracts';
import {
  createInMemoryBusiness,
  createInMemoryCore,
  FakeClock,
  idTokenForChallenge,
  SEED_IDS,
  type InMemoryBusiness,
} from '@biovigil/testing';

/** Horloge réelle (les comptes à rebours du navigateur comparent à l'heure réelle). */
class LiveClock extends FakeClock {
  override now(): Date {
    return new Date();
  }
}

/** Utilisateurs fictifs de la démonstration, choisis par le témoin `bv_mock_user`. */
export const MOCK_USERS = {
  author: {
    id: '0190a000-0000-7000-8000-00000000d101' as UUID,
    roles: ['pv_specialist'],
    displayName: 'Camille Rédactrice (synthétique)',
    email: 'redaction@exemple.test',
  },
  reviewer: {
    id: '0190a000-0000-7000-8000-00000000d102' as UUID,
    roles: ['qa'],
    displayName: 'Dominique Réviseure AQ (synthétique)',
    email: 'aq@exemple.test',
  },
  approver: {
    id: '0190a000-0000-7000-8000-00000000d103' as UUID,
    roles: ['pv_head'],
    displayName: 'Alex Responsable PV (synthétique)',
    email: 'pv@exemple.test',
  },
  templateManager: {
    id: '0190a000-0000-7000-8000-00000000d104' as UUID,
    roles: ['regulatory_affairs'],
    displayName: 'Sam Gestion des gabarits (synthétique)',
    email: 'ar@exemple.test',
  },
} as const;

export type MockUserKey = keyof typeof MOCK_USERS;

/** État du serveur simulé. */
export interface MockState {
  biz: InMemoryBusiness;
  contextFor(user: MockUserKey): RequestContext;
}

const versionRef = (id: UUID) => ({ module: 'm0' as const, type: 'document_version', id });

/**
 * Soumission en revue, puis une échéance `CORE_SIGNATURE_STEP` rattachée à la version (le
 * simulacre de documents ne la planifie pas ; le service réel en crée une par étape, rattachée à
 * l'entité `signature_step`, que la vue publique d'une version n'expose pas encore).
 */
export async function submitWithDeadlines(
  biz: InMemoryBusiness,
  ctx: RequestContext,
  versionId: UUID,
) {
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

/** Échéance ouverte d'une version, marquée respectée quand plus aucune étape n'est en attente. */
export async function closeStepDeadline(
  biz: InMemoryBusiness,
  ctx: RequestContext,
  versionId: UUID,
  signatureId: UUID,
) {
  if (biz.documents.getVersion(versionId).status === 'in_review') return;
  const open = (await biz.deadlines.listForEntity(versionRef(versionId)))
    .filter((d) => d.rule === CORE_SIGNATURE_STEP.code && d.status === 'open' && !d.metAt)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const first = open[0];
  if (!first) return;
  await biz.core.transaction(ctx, (tctx) =>
    biz.deadlines.markMet(tctx, first.id, {
      kind: 'document_signed',
      ref: signatureId,
    }),
  );
}

const text = (value: string, marks?: string[]): JsonValue => ({
  type: 'text',
  text: value,
  ...(marks ? { marks: marks.map((type) => ({ type })) } : {}),
});
const paragraph = (...content: JsonValue[]): JsonValue => ({ type: 'paragraph', content });
const heading = (level: number, value: string): JsonValue => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});
const field = (key: string): JsonValue => ({
  type: 'mergeField',
  attrs: { key, fallback: null, locked: false },
});

/** Contenu TipTap du gabarit de SOP synthétique. */
function sopTemplateContent(): JsonValue {
  return {
    type: 'doc',
    content: [
      heading(1, 'Procédure normalisée (gabarit synthétique)'),
      paragraph(
        text('Numéro : '),
        field('doc.number'),
        text(' — titulaire : '),
        field('org.legal_name'),
      ),
      heading(2, '1. Objet'),
      paragraph(
        text('Décrire l’objet de la procédure pour le produit '),
        field('product.brand_name'),
        text('.'),
      ),
      heading(2, '2. Responsabilités'),
      paragraph(text('Responsable de la pharmacovigilance ; assurance qualité.')),
      heading(2, '3. Historique des révisions'),
      paragraph(text('Version 0.1 : création.', ['italic'])),
    ],
  };
}

function simpleContent(title: string, body: string): JsonValue {
  return { type: 'doc', content: [heading(1, title), paragraph(text(body))] };
}

/** Construit l'état initial : utilisateurs, gabarit signé et documents d'exemple. */
export async function createMockState(): Promise<MockState> {
  const core = createInMemoryCore({ clock: new LiveClock() });
  const biz = createInMemoryBusiness({ core, rules: [CORE_SIGNATURE_STEP] });
  for (const u of Object.values(MOCK_USERS)) {
    core.authz.registerUser({
      userId: u.id,
      displayName: u.displayName,
      email: u.email,
      status: 'active',
      roles: u.roles.map((code) => ({ code, validFrom: '2026-01-01T00:00:00.000Z' })),
    });
  }
  const contexts = Object.fromEntries(
    Object.entries(MOCK_USERS).map(([key, u]) => [
      key,
      core.context({ actor: { id: u.id, roles: [...u.roles] } }),
    ]),
  ) as Record<MockUserKey, RequestContext>;
  const state: MockState = { biz, contextFor: (user) => contexts[user] };

  const sign = async (ctx: RequestContext, versionId: UUID, meaning: SignatureMeaning) => {
    const c = await biz.esign.createChallenge(ctx, {
      target: { kind: 'document_version', documentVersionId: versionId },
      meaning,
    });
    const signature = await biz.esign.sign(ctx, {
      challengeId: c.challengeId,
      idToken: idTokenForChallenge(biz.oidc, c.reauthUrl, { sub: ctx.actor.id }),
    });
    await closeStepDeadline(biz, ctx, versionId, signature.id);
  };
  const plan = [
    { order: 1, meaning: 'reviewed' as const, assigneeRole: 'qa' },
    { order: 2, meaning: 'approved' as const, assigneeRole: 'pv_head' },
  ];
  const product = { module: 'm0' as const, type: 'product', id: SEED_IDS.productA };
  const productB = { module: 'm0' as const, type: 'product', id: SEED_IDS.productB };
  const presentation = { module: 'm0' as const, type: 'presentation', id: SEED_IDS.presentationA1 };

  // Gabarit de SOP, signé (un gabarit n'est utilisable qu'une fois signé, M0 §10.1).
  const template = await biz.documents.create(contexts.templateManager, {
    type: 'template',
    title: 'Gabarit de procédure normalisée (synthétique)',
    module: 'm0',
    language: 'fr',
    classificationCode: 'CORE-TPL',
    source: { kind: 'generated', tiptapJson: sopTemplateContent() },
    signaturePlanOverride: plan,
  });
  await submitWithDeadlines(biz, contexts.templateManager, template.currentVersion.id);
  await sign(contexts.reviewer, template.currentVersion.id, 'reviewed');
  await sign(contexts.approver, template.currentVersion.id, 'approved');

  // Politique signée, rattachée au produit A et à sa présentation.
  const policy = await biz.documents.create(contexts.author, {
    type: 'policy',
    title: 'Politique synthétique de gestion des signaux',
    module: 'm0',
    language: 'fr',
    classificationCode: 'CORE-POL',
    links: [{ entity: product }, { entity: presentation, role: 'reference' }],
    source: {
      kind: 'generated',
      tiptapJson: simpleContent(
        'Politique synthétique',
        'Texte de démonstration, sans valeur réglementaire.',
      ),
    },
    signaturePlanOverride: plan,
  });
  await submitWithDeadlines(biz, contexts.author, policy.currentVersion.id);
  await sign(contexts.reviewer, policy.currentVersion.id, 'reviewed');
  await sign(contexts.approver, policy.currentVersion.id, 'approved');

  // Note en anglais, en revue (produit B).
  const memo = await biz.documents.create(contexts.author, {
    type: 'correspondence',
    title: 'Synthetic internal memo',
    module: 'm0',
    language: 'en',
    classificationCode: 'CORE-MEMO',
    links: [{ entity: productB }],
    source: {
      kind: 'generated',
      tiptapJson: simpleContent('Synthetic memo', 'Demonstration text.'),
    },
    signaturePlanOverride: plan,
  });
  await submitWithDeadlines(biz, contexts.author, memo.currentVersion.id);

  return state;
}

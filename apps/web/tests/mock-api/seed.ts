/**
 * Données **synthétiques** du serveur d'API simulé (démo D1, lot M0-35) : simulacres métier de
 * `@biovigil/testing` (documents, signatures, exports, échéances), trois utilisateurs fictifs et
 * quelques documents. Aucune donnée réelle (produits fictifs, DIN `99xxxxxx`, `exemple.test`).
 */
import {
  CORE_SIGNATURE_STEP,
  type JsonValue,
  type NotificationTemplateDef,
  type RequestContext,
  type SignatureMeaning,
  type UUID,
} from '@biovigil/contracts';
import {
  closeSignatureStepDeadline,
  submitWithSignatureDeadlines,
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
  admin: {
    id: '0190a000-0000-7000-8000-00000000d105' as UUID,
    roles: ['admin_system'],
    displayName: 'Lou Administration (synthétique)',
    email: 'admin@exemple.test',
  },
  inspector: {
    id: '0190a000-0000-7000-8000-00000000d106' as UUID,
    roles: ['read_only_auditor'],
    displayName: 'Inspecteur fictif (synthétique)',
    email: 'inspection@exemple.test',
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

/** Aides remontées dans `@biovigil/testing` (demande de contrat m0-documents-ui, point 7). */
export const submitWithDeadlines = submitWithSignatureDeadlines;
export const closeStepDeadline = closeSignatureStepDeadline;

const versionRef = (id: UUID) => ({ module: 'm0' as const, type: 'document_version', id });

/** Gabarit « rappel d'échéance » de M0 (copie synthétique de `@biovigil/notifications`). */
const DEADLINE_REMINDER_TEMPLATE: NotificationTemplateDef = {
  code: 'core.deadline_reminder',
  module: 'm0',
  channels: ['in_app', 'email'],
  params: { rule: 'enum', dueAt: 'date' },
  subjectKey: 'core.notifications.templates.deadline_reminder.subject',
  bodyKey: 'core.notifications.templates.deadline_reminder.body',
};

/** 23:59 HE du jour courant (approximation d'affichage pour les données de démonstration). */
function endOfTodayToronto(nowMs: number): number {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(nowMs));
  for (const offset of ['-05:00', '-04:00']) {
    const t = Date.parse(`${day}T23:59:00${offset}`);
    const back = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(t));
    if (back.startsWith(day) && back.endsWith('23')) return t;
  }
  return nowMs + 3_600_000;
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
  const biz = createInMemoryBusiness({
    core,
    rules: [CORE_SIGNATURE_STEP],
    notificationTemplates: [
      DEADLINE_REMINDER_TEMPLATE,
      {
        ...DEADLINE_REMINDER_TEMPLATE,
        code: 'core.deadline_escalated',
        params: { rule: 'enum', dueAt: 'date', level: 'count' },
        subjectKey: 'core.notifications.templates.deadline_escalated.subject',
        bodyKey: 'core.notifications.templates.deadline_escalated.body',
      },
      {
        ...DEADLINE_REMINDER_TEMPLATE,
        code: 'core.daily_digest',
        channels: ['email'],
        params: { count: 'count' },
        subjectKey: 'core.notifications.templates.daily_digest.subject',
        bodyKey: 'core.notifications.templates.daily_digest.body',
      },
    ],
  });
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

  // File de travail de l'AQ (lot M0-48) : une tâche en retard qui lui est attribuée, une tâche
  // de la file « qa » échue ce soir, une autre dans trois jours. L'auteur n'a aucune tâche.
  const memoVersion = versionRef(memo.currentVersion.id);
  const policyVersion = versionRef(policy.currentVersion.id);
  const nowMs = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  await biz.tasks.create(contexts.approver, {
    type: 'core.signature.step',
    entity: policyVersion,
    assigneeUserId: MOCK_USERS.reviewer.id,
    dueAt: iso(nowMs - 2 * 3_600_000),
    priority: 'high',
  });
  await biz.tasks.create(contexts.approver, {
    type: 'core.signature.step',
    entity: memoVersion,
    assigneeRole: 'qa',
    dueAt: iso(Math.max(nowMs + 60_000, endOfTodayToronto(nowMs) - 60_000)),
  });
  await biz.tasks.create(contexts.approver, {
    type: 'core.import.review',
    entity: memoVersion,
    assigneeRole: 'qa',
    dueAt: iso(nowMs + 3 * 86_400_000),
    priority: 'low',
  });
  await biz.notifications.notify(contexts.approver, {
    template: DEADLINE_REMINDER_TEMPLATE.code,
    to: [{ userId: MOCK_USERS.reviewer.id }],
    params: {
      rule: { kind: 'enum', value: 'core_signature_step' },
      dueAt: { kind: 'date', value: iso(nowMs + 86_400_000) },
    },
    entity: memoVersion,
  });

  // Index de recherche (E12) : documents d'exemple et un rappel inaccessible à la rédactrice.
  const searchEntries = [
    {
      id: policy.id,
      title: `${policy.number} ${policy.title}`,
      body: 'Gestion des signaux de pharmacovigilance pour le méthylphénidate (synthétique).',
      language: 'fr' as const,
      docType: 'policy',
      status: 'signed',
      requiredPermission: 'core.document.read',
      occurredAt: '2024-03-01T15:00:00Z',
    },
    {
      id: memo.id,
      title: `${memo.number} ${memo.title}`,
      body: 'Pharmacovigilance memo about methylphenidate labelling (synthetic).',
      language: 'en' as const,
      docType: 'correspondence',
      status: 'in_review',
      requiredPermission: 'core.document.read',
      occurredAt: '2026-05-01T15:00:00Z',
    },
  ];
  for (const e of searchEntries) {
    await biz.search.index(contexts.approver, {
      source: { module: 'm0', type: 'document', id: e.id },
      title: e.title,
      body: e.body,
      language: e.language,
      docType: e.docType,
      status: e.status,
      dins: ['99000001'],
      confidentiality: 'internal',
      requiredPermission: e.requiredPermission,
      occurredAt: e.occurredAt,
      urlPath: `/documents/${e.id}`,
    });
  }
  await biz.search.index(contexts.approver, {
    source: { module: 'm4', type: 'recall', id: '0190a000-0000-7000-8000-00000000e401' as UUID },
    title: 'Rappel synthétique de pharmacovigilance',
    body: 'Rappel volontaire synthétique, méthylphénidate.',
    language: 'fr',
    docType: 'recall',
    status: 'open',
    confidentiality: 'confidential',
    requiredPermission: 'm4.recall.read',
    occurredAt: '2025-01-01T15:00:00Z',
    urlPath: '/m4/recalls/synthetique',
  });
  return state;
}

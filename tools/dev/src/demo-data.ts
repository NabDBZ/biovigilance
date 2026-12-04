/**
 * Données de démonstration **SYNTHÉTIQUES** par module (INT-FINAL), créées une seule fois par
 * base, par l'API réelle (audit, événements et échéances comme en usage normal) : chaque écran
 * principal de M0 à M7 est peuplé (M6 : profil de l’entreprise seulement ; IA : RSA fictif et sources, flag désactivé). Aucune donnée réelle : textes marqués `SYNTHÉTIQUE`, produits
 * et substances du jeu `seed/synthetic`, MedDRA fictif (codes 19999xxx).
 *
 * Les appels utilisent le bouchon OIDC de développement (`dev-stub`, refusé en production) au nom
 * des comptes synthétiques ; le rôle de chaque étape est choisi d'après les permissions réelles
 * de `GET /me`. Aucune étape ne signe (les signatures exigent une réauthentification : voir le
 * parcours de test de `docs/DEMARRAGE_LOCAL.md`).
 *
 * @packageDocumentation
 */
import { PrismaClient } from '@prisma/client';
import { seedAiDemo } from './ai-demo.js';

/** Préfixe des libellés de démonstration (repère d'idempotence). */
export const DEMO_MARK = 'SYNTHÉTIQUE';

/** Préfixe des jetons du bouchon de développement de l'API. */
const DEV_STUB_PREFIX = 'dev-stub.';

/** Jeton du bouchon de développement pour un compte synthétique (jamais en production). */
export function devUserToken(sub: string, role: string): string {
  const claims = { sub, kind: 'user', roles: [role, 'employee'] };
  return `${DEV_STUB_PREFIX}${Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url')}`;
}

interface CallResult {
  status: number;
  body: Record<string, unknown>;
}

/** Client minimal de l'API au nom d'un compte synthétique. */
export class DemoApi {
  private readonly perms = new Map<string, Set<string>>();

  constructor(
    private readonly apiUrl: string,
    /** Rôle → identifiant d'utilisateur. */
    readonly users: ReadonlyMap<string, string>,
  ) {}

  async call(role: string, method: string, path: string, body?: unknown): Promise<CallResult> {
    const sub = this.users.get(role);
    if (!sub) throw new Error(`compte synthétique absent : ${role}`);
    const res = await fetch(`${this.apiUrl}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${devUserToken(sub, role)}`,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, body: json };
  }

  /** Appel qui doit réussir (2xx) ; l'erreur ne porte que le code et la clé, jamais de PII. */
  async ok(
    role: string,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<CallResult['body']> {
    const r = await this.call(role, method, path, body);
    if (r.status >= 300) {
      const err = (r.body.error ?? {}) as { code?: string; i18nKey?: string; details?: unknown };
      const details = JSON.stringify(err.details ?? {}).slice(0, 300);
      throw new Error(
        `${method} ${path} → ${r.status} ${err.code ?? ''} ${err.i18nKey ?? ''} ${details}`,
      );
    }
    return r.body;
  }

  /** Téléverse un fichier (`POST /m0/files`, multipart) ; renvoie son identifiant. */
  async upload(role: string, fileName: string, mime: string, bytes: Uint8Array): Promise<string> {
    const sub = this.users.get(role);
    if (!sub) throw new Error(`compte synthétique absent : ${role}`);
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: mime }), fileName);
    const res = await fetch(`${this.apiUrl}/api/v1/m0/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${devUserToken(sub, role)}`, accept: 'application/json' },
      body: form,
    });
    const json = (await res.json().catch(() => ({}))) as { fileId?: string };
    if (res.status >= 300 || !json.fileId) throw new Error(`POST /m0/files → ${res.status}`);
    return json.fileId;
  }

  /** Premier rôle (dans l'ordre donné) qui détient toutes les permissions (`GET /me`). */
  async who(
    permission: string | readonly string[],
    prefer: readonly string[] = [...this.users.keys()],
  ): Promise<string> {
    const wanted = typeof permission === 'string' ? [permission] : permission;
    for (const role of prefer) {
      if (!this.perms.has(role)) {
        const me = await this.call(role, 'GET', '/m0/me');
        this.perms.set(role, new Set((me.body.permissions as string[] | undefined) ?? []));
      }
      if (wanted.every((p) => this.perms.get(role)?.has(p))) return role;
    }
    throw new Error(`aucun compte synthétique ne détient ${wanted.join(' + ')}`);
  }
}

/** Identifiants du jeu synthétique utilisés par les étapes. */
export interface DemoRefs {
  substanceIds: string[];
  presentationIds: string[];
  productIds: string[];
  meddraPtCode?: number;
}

/** Étape de démonstration d'un module. */
export interface DemoStep {
  module: string;
  label: string;
  /** Vrai si le module a déjà des données (étape sautée : idempotence par module). */
  present(prisma: PrismaClient): Promise<boolean>;
  run(api: DemoApi, refs: DemoRefs, prisma: PrismaClient): Promise<number>;
}

const any = async (count: Promise<number>) => (await count) > 0;

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const PV_ROLES = ['pv_specialist', 'pv_head', 'medical_reviewer', 'qa'];
const SUPPLY_ROLES = ['qa', 'regulatory_affairs', 'qp_rsd', 'pv_head'];

/** Étapes par module (M0 à M7). */
export const DEMO_STEPS: readonly DemoStep[] = [
  {
    module: 'M0',
    label: 'vérification de la chaîne d’audit',
    // Alimente l'indicateur « dernière vérification » de l'accueil de l'AQ (résultat réel, calculé).
    present: (db) => any(db.auditEvent.count({ where: { action: 'verify_chain' } })),
    async run(api) {
      const role = await api.who('core.audit.verify_chain', ['qa', 'admin_system']);
      await api.ok(role, 'POST', '/m0/audit-chain/verify', {});
      return 1;
    },
  },
  {
    module: 'M0',
    label: 'documents',
    present: (db) => any(db.document.count({ where: { title: { startsWith: DEMO_MARK } } })),
    async run(api) {
      const role = await api.who('core.document.create', ['pv_specialist', 'qa', 'pv_head']);
      const titles = [
        `${DEMO_MARK} — SOP de démonstration : réception des cas`,
        `${DEMO_MARK} — SOP de démonstration : revue de la littérature`,
      ];
      let n = 0;
      for (const [i, title] of titles.entries()) {
        const doc = await api.ok(role, 'POST', '/m0/documents', {
          type: 'sop',
          title,
          module: 'm0',
          language: 'fr',
          classificationCode: 'PV-03-02',
          source: {
            kind: 'generated',
            tiptapJson: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: `${DEMO_MARK} : contenu fictif de démonstration.` },
                  ],
                },
              ],
            },
          },
        });
        n++;
        // La première est soumise en revue : tâches et échéances `CORE_SIGNATURE_STEP` (AQ).
        const versionId = (doc.currentVersion as { id?: string } | undefined)?.id;
        if (i === 0 && versionId) {
          await api.ok(role, 'POST', `/m0/document-versions/${versionId}/submit-for-review`);
        }
      }
      return n;
    },
  },
  {
    module: 'M1',
    label: 'cas',
    present: (db) => any(db.icsrCase.count()),
    async run(api, refs) {
      const role = await api.who('m1.intake.submit', PV_ROLES);
      const presentation = refs.presentationIds[0];
      let n = 0;
      for (const [i, event] of [
        `${DEMO_MARK} somnolence après la prise`,
        `${DEMO_MARK} céphalée légère`,
      ].entries()) {
        const awareAt = hoursAgo(6 + i * 24);
        const form = await api.ok(role, 'POST', '/m1/intakes/internal-form', {
          awareAt,
          reporter: { isSelf: false, qualification: 'physician', name: `${DEMO_MARK} Dre Fictive` },
          patient: { initials: 'SY', sex: i === 0 ? 'female' : 'male', age: `${40 + i} ans` },
          products: [{ name: `${DEMO_MARK} Bio-Produit fictif` }],
          event: { description: event },
        });
        const id = form.id as string;
        const criteria = Object.fromEntries(
          ['reporter', 'patient', 'suspectProduct', 'event'].map((k) => [
            k,
            { met: true, metAt: awareAt },
          ]),
        );
        await api.ok(role, 'POST', `/m1/intakes/${id}/validity`, {
          criteria,
          descriptors: {
            reporter: { qualification: 'physician', hasName: true },
            patient: {
              sex: 'female',
              ageAtOnset: { value: 40 + i, unit: 'year' },
              hasInitials: true,
            },
            suspectProduct: {
              nameAsReported: `${DEMO_MARK} Bio-Produit fictif`,
              ...(presentation ? { productPresentationId: presentation } : {}),
            },
            event: { described: true },
          },
        });
        await api.ok(role, 'POST', `/m1/intakes/${id}/link`, {
          mode: 'new_case',
          meddraVersion: '29.1',
        });
        n++;
      }
      return n;
    },
  },
  {
    module: 'M2',
    label: 'signal',
    present: (db) => any(db.m2Signal.count()),
    async run(api, refs) {
      const role = await api.who('m2.signal.create', PV_ROLES);
      await api.ok(role, 'POST', '/m2/signals', {
        substanceId: refs.substanceIds[0],
        presentationIds: refs.presentationIds.slice(0, 1),
        title: `${DEMO_MARK} — signal de démonstration (somnolence)`,
        meddraPtCode: refs.meddraPtCode ?? 19999001,
        meddraVersion: '29.1',
        sourceType: 'icsr_case_series',
      });
      return 1;
    },
  },
  {
    module: 'M3',
    label: 'stratégies',
    present: (db) => any(db.m3LitStrategy.count()),
    async run(api, refs) {
      const role = await api.who('m3.strategy.edit', PV_ROLES);
      let n = 0;
      for (const substanceId of refs.substanceIds.slice(0, 2)) {
        await api.ok(role, 'POST', '/m3/strategies', { substanceId });
        n++;
      }
      return n;
    },
  },
  {
    module: 'M4',
    label: 'plainte et pénurie',
    present: async (db) => (await db.m4Complaint.count()) > 0 && (await db.m4Shortage.count()) > 0,
    async run(api, refs) {
      // Description en PII : la saisie exige aussi le démasquage.
      const complaintRole = await api.who(['m4.complaint.create', 'core.pii.unmask'], SUPPLY_ROLES);
      await api.ok(complaintRole, 'POST', '/m4/complaints', {
        receivedAt: hoursAgo(3),
        channel: 'email',
        reporterType: 'pharmacist',
        productPresentationId: refs.presentationIds[0],
        category: 'packaging',
        description: `${DEMO_MARK} — plainte fictive : étui endommagé à la réception.`,
        hasAdverseEvent: false,
      });
      const shortageRole = await api.who('m4.shortage.manage', SUPPLY_ROLES);
      await api.ok(shortageRole, 'POST', '/m4/shortages', {
        productPresentationId: refs.presentationIds[1] ?? refs.presentationIds[0],
        determinedAt: hoursAgo(2),
        reasonFr: `${DEMO_MARK} — retard fictif d'approvisionnement en principe actif.`,
        reasonEn: `${DEMO_MARK} — fictitious active ingredient supply delay.`,
      });
      return 2;
    },
  },
  {
    module: 'M5',
    label: 'autorisation',
    present: (db) => any(db.m5AuthorizationDetail.count()),
    async run(api, refs) {
      const role = await api.who('m5.authorization.write', ['regulatory_affairs', 'qa', 'pv_head']);
      await api.ok(role, 'POST', '/m5/authorizations', {
        subtype: 'din_application_div1',
        productIds: refs.productIds.slice(0, 1),
        presentationIds: refs.presentationIds.slice(0, 1),
        scenario: 'A',
        authority: 'HC_PDD',
        plannedSubmissionAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        notes: `${DEMO_MARK} — demande de DIN fictive (démonstration).`,
      });
      return 1;
    },
  },
  {
    module: 'M6',
    label: 'profil de l’entreprise',
    // Profil synthétique sans numéro de compagnie REP (format à confirmer, QO-28 : aucune valeur
    // inventée) : l'écran « Profil et contacts » s'ouvre et invite à le compléter.
    present: (db) => any(db.m6CompanyProfile.count()),
    async run(api) {
      const role = await api.who('m6.profile.manage', ['regulatory_affairs', 'pv_head']);
      await api.ok(role, 'PUT', '/m6/company-profile', {
        reason: `${DEMO_MARK} — création du profil de démonstration.`,
      });
      return 1;
    },
  },
  {
    module: 'M7',
    label: 'changement et déviation',
    present: async (db) =>
      (await db.m7ChangeRequest.count()) > 0 && (await db.m7Deviation.count()) > 0,
    async run(api) {
      const changeRole = await api.who('m7.change.create', ['qa', 'admin_system', 'pv_head']);
      await api.ok(changeRole, 'POST', '/m7/changes', {
        title: `${DEMO_MARK} — changement de démonstration`,
        description: `${DEMO_MARK} — ajout fictif d'un champ à l'écran de réception.`,
        reason: `${DEMO_MARK} — demande fictive des utilisateurs.`,
        category: 'minor',
      });
      const devRole = await api.who('m7.deviation.open', ['qa', 'pv_head']);
      await api.ok(devRole, 'POST', '/m7/deviations', {
        planned: false,
        source: 'process',
        description: `${DEMO_MARK} — déviation fictive : étape de revue sautée.`,
        detectedAt: hoursAgo(5),
        ownerId: api.users.get('qa'),
      });
      return 2;
    },
  },
  {
    // IA-01 (L8) : RSA fictif `hc_asr` de « Velquorastat » et ses sources IA. Le flag de l'assistant
    // reste désactivé (valeur prudente) : il s'active localement par demande de changement.
    module: 'IA',
    label: 'RSA Velquorastat et sources',
    present: (db) => any(db.m2PeriodicReport.count({ where: { format: 'hc_asr' } })),
    run: (api, _refs, prisma) => seedAiDemo(api, prisma),
  },
];

/**
 * Crée les données de démonstration des modules qui n'en ont pas encore (idempotent par module).
 * Renvoie un résumé par module ; une étape en échec n'arrête pas les suivantes (son erreur est
 * résumée sans PII).
 */
export async function seedDemoData(input: {
  apiUrl: string;
  env: Record<string, string>;
}): Promise<string[]> {
  const prisma = new PrismaClient({ datasourceUrl: input.env.DATABASE_URL });
  try {
    const users = await prisma.user.findMany({
      where: { isServiceAccount: false, oidcSubject: { startsWith: 'synthetic-' } },
      select: { id: true, oidcSubject: true },
    });
    const api = new DemoApi(
      input.apiUrl,
      new Map(users.map((u) => [u.oidcSubject.replace(/^synthetic-/, ''), u.id])),
    );
    const [substances, presentations, products, pt] = await Promise.all([
      prisma.substance.findMany({ where: { deletedAt: null }, orderBy: { id: 'asc' }, take: 3 }),
      prisma.productPresentation.findMany({ orderBy: { id: 'asc' }, take: 3 }),
      prisma.product.findMany({ orderBy: { id: 'asc' }, take: 3 }),
      prisma.meddraPt.findFirst({ where: { version: '29.1' }, orderBy: { code: 'asc' } }),
    ]);
    const refs: DemoRefs = {
      substanceIds: substances.map((s) => s.id),
      presentationIds: presentations.map((p) => p.id),
      productIds: products.map((p) => p.id),
      ...(pt ? { meddraPtCode: pt.code } : {}),
    };
    const summary: string[] = [];
    for (const step of DEMO_STEPS) {
      try {
        if (await step.present(prisma)) {
          summary.push(`${step.module} ${step.label} : déjà présentes`);
          continue;
        }
        summary.push(`${step.module} ${step.label} : ${await step.run(api, refs, prisma)}`);
      } catch (error) {
        summary.push(
          `${step.module} ${step.label} : échec (${error instanceof Error ? error.message : 'erreur'})`,
        );
      }
    }
    return summary;
  } finally {
    await prisma.$disconnect();
  }
}

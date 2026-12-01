// RBAC, démasquage et audit (lot M1-34) : `rbac.feature`. Données 100 % synthétiques.
import 'reflect-metadata';
import { M1_PERMISSIONS, M1_UNMASK_REASONS } from '@biovigil/contracts/m1';
import { describe, expect, it } from 'vitest';
import {
  catalogRoutes,
  declaredRoutes,
  permissionsByRole,
} from '../../../src/m1-icsr/auth/route-matrix.js';
import { CasesController } from '../../../src/m1-icsr/cases/cases.controller.js';
import { DuplicateService } from '../../../src/m1-icsr/duplicates/duplicate.service.js';
import { InMemoryDuplicateStore } from '../../../src/m1-icsr/duplicates/store.js';
import { ExportService } from '../../../src/m1-icsr/exports/export.service.js';
import { FollowUpService } from '../../../src/m1-icsr/followup/followup.service.js';
import { InMemoryFollowUpStore } from '../../../src/m1-icsr/followup/store.js';
import { M1_CONTROLLERS } from '../../../src/m1-icsr/m1-icsr.controllers.js';
import { M4BridgeService } from '../../../src/m1-icsr/m4-bridge/m4-bridge.service.js';
import { containsCanary, dump } from '../../../src/m1-icsr/test-support/canary.js';
import { caseWithSections } from '../../../src/m1-icsr/test-support/cases.js';
import { createM1TestBed } from '../../../src/m1-icsr/test-support/setup.js';
import { attachRequestContext } from '@biovigil/identity/guard';

describe('RBAC, démasquage et audit (M1-34)', () => {
  it('@REQ-M1-032 Scénario: tout endpoint déclare son accès et suit le catalogue', () => {
    const declared = declaredRoutes(M1_CONTROLLERS as never);
    expect(declared.length).toBeGreaterThan(60);
    // Refus par défaut : aucun endpoint sans déclaration d'accès.
    expect(declared.filter((d) => !d.access)).toEqual([]);
    // Chaque route du catalogue existe et exige la même permission.
    const missing: string[] = [];
    const wrong: string[] = [];
    for (const r of catalogRoutes()) {
      const path = r.path.startsWith('/api/') ? r.path : `/api/v1/m1${r.path}`;
      const d = declared.find((x) => x.method === r.method && x.path === path);
      if (!d) missing.push(`${r.method} ${path}`);
      else if (d.access !== r.access) wrong.push(`${r.method} ${path}: ${d.access} ≠ ${r.access}`);
    }
    expect(wrong).toEqual([]);
    // Routes du catalogue sans contrôleur : liste connue et bornée (lots hors périmètre).
    expect(missing, 'routes du catalogue sans contrôleur').toEqual([]);
  });

  it('@REQ-M1-032 @REQ-M1-034 Scénario: la matrice des rôles respecte le §4', () => {
    const roles = permissionsByRole();
    const all = (r: string) => [
      ...(roles.get(r)?.always ?? []),
      ...(roles.get(r)?.conditional ?? []),
    ];
    // Tout employé : seulement le formulaire interne.
    expect(all('employee')).toEqual(['m1.intake.submit']);
    // Séparation des tâches : seul pv_head approuve, annule, soumet et active.
    for (const code of [
      'm1.case.approve',
      'm1.case.nullify',
      'm1.message.submit',
      'm1.rsi.manage',
    ]) {
      const holders = M1_PERMISSIONS.find((p) => p.code === code)!.defaultRoles;
      expect(holders).toContain('pv_head');
      expect(holders).not.toContain('pv_specialist');
      expect(holders).not.toContain('employee');
    }
    expect(M1_PERMISSIONS.find((p) => p.code === 'm1.case.approve')!.defaultRoles).toEqual([
      'pv_head',
    ]);
    expect(M1_PERMISSIONS.find((p) => p.code === 'm1.case.nullify')!.defaultRoles).toEqual([
      'pv_head',
    ]);
    // L'auditeur en lecture seule n'écrit, ne signe ni ne soumet rien.
    const writes =
      /\.(edit|code|transition|submit|approve|nullify|manage|create|decide|import|load|activate|review_sign|confirm|propose|validate|exclude|generate|run)$/;
    const auditorWrites = all('read_only_auditor').filter(
      (c) => writes.test(c) && c !== 'm1.export.generate' && c !== 'm1.pii.unmask',
    );
    expect(auditorWrites).toEqual([]);
    // Démasquage : jamais pour admin_system, qa, qp_rsd et employé ; auditeur seulement sous condition.
    for (const r of ['admin_system', 'qa', 'qp_rsd', 'employee', 'regulatory_affairs']) {
      expect(all(r)).not.toContain('m1.pii.unmask');
    }
    expect(roles.get('read_only_auditor')?.conditional).toContain('m1.pii.unmask');
    expect(roles.get('read_only_auditor')?.always).not.toContain('m1.pii.unmask');
    // Journal d'audit : admin_system, pv_head, qa, auditeur.
    expect(M1_PERMISSIONS.find((p) => p.code === 'm1.audit.read')!.defaultRoles.sort()).toEqual(
      ['admin_system', 'pv_head', 'qa', 'read_only_auditor'].sort(),
    );
    // Le qp_rsd lit les cas de substances désignées sans PII et le tableau de bord.
    expect(all('qp_rsd')).toEqual(
      expect.arrayContaining(['m1.controlled_case.read', 'm1.dashboard.read']),
    );
    expect(all('qp_rsd')).not.toContain('m1.case.edit');
    // Démasquage : liste de motifs paramétrée, jamais vide.
    expect(M1_UNMASK_REASONS.length).toBeGreaterThan(0);
  });

  it('@REQ-M1-032 Scénario: démasquage motivé, audité, refusé sans permission', async () => {
    const t = createM1TestBed();
    const st = await caseWithSections(t);
    const controller = new CasesController(t.platform, t.repo, t.intakes, t.cases, t.triage);
    const req = (ctx: ReturnType<typeof t.as>) => {
      const r = {};
      attachRequestContext(r, {
        correlationId: ctx.correlationId,
        locale: ctx.locale,
        receivedAt: '2027-03-04T15:00:00.000Z' as never,
        actor: ctx.actor,
      });
      return r;
    };
    const before = t.core.audit.all().length;
    const reason = M1_UNMASK_REASONS[0];
    const clear = JSON.stringify(
      await controller.get({ id: st.case.id }, { unmask: reason }, req(t.as('pv_specialist'))),
    );
    expect(clear).toContain('SYNTHCANARY');
    const views = t.core.audit
      .all()
      .slice(before)
      .filter((a) => a.action === 'view_pii');
    expect(views.length).toBeGreaterThan(0);
    expect(dump(views)).toContain(String(reason));
    // Masqué par défaut ; refusé pour un rôle sans la permission.
    const masked = JSON.stringify(
      await controller.get({ id: st.case.id }, {}, req(t.as('pv_specialist'))),
    );
    expect(masked).not.toContain('SYNTHCANARY');
    await expect(
      controller.get({ id: st.case.id }, { unmask: reason }, req(t.as('qa'))),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('@REQ-M1-032 Scénario: chaque écriture est auditée et aucune PII n’en sort', async () => {
    const t = createM1TestBed();
    const bridge = new M4BridgeService(t.platform, t.repo, t.cases);
    const dups = new DuplicateService(
      t.platform,
      t.repo,
      new InMemoryDuplicateStore(),
      t.cases,
      t.intakes,
    );
    const followUps = new FollowUpService(t.platform, t.cases, new InMemoryFollowUpStore());
    const exports = new ExportService(t.platform, t.repo, t.cases, {
      renderDocument: async () => ({
        fileId: '019acb00-0000-7000-9000-0000000e7777' as never,
        sha256: 'a'.repeat(64),
      }),
      putFile: async () => ({
        fileId: '019acb00-0000-7000-9000-0000000e7778' as never,
        sha256: 'b'.repeat(64),
      }),
    });
    const a = await caseWithSections(t);
    const b = await caseWithSections(t);
    const ctx = t.as('pv_specialist');
    // Cas grave et imprévu pour le suivi.
    await t.core.transactions.run(t.as('pv_head'), async (tctx) => {
      await t.repo.updateCase(tctx, {
        ...(await t.cases.requireCase(a.case.id)),
        isSerious: true,
        isUnexpectedAnySuspect: true,
      });
    });
    const writes: [string, () => Promise<unknown>][] = [
      ['flag', () => bridge.addFlag(ctx, a.case.id, { situation: 'diversion' })],
      ['duplicate screen', () => dups.screenCase(ctx, b.case.id)],
      [
        'follow-up',
        () =>
          followUps.create(ctx, a.case.id, {
            channel: 'email',
            templateKey: 'standard',
            questionCodes: ['outcome'],
            language: 'fr',
          }),
      ],
      ['export', () => exports.cioms(ctx, a.case.id, { format: 'docx' })],
    ];
    for (const [name, run] of writes) {
      const before = t.core.audit.all().length;
      await run();
      expect(t.core.audit.all().length, `audit de « ${name} »`).toBeGreaterThan(before);
    }
    expect(containsCanary(t.core.audit.all())).toBe(false);
    expect(containsCanary(t.core.events.published())).toBe(false);
  });
});

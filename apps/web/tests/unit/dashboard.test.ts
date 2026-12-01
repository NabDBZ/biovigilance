import type { UUID } from '@biovigil/contracts';
import { describe, expect, it } from 'vitest';
import {
  complianceRate,
  daysSince,
  dueWithin,
  isLate,
  moduleOfRule,
  overdueByModule,
  pendingSignaturesOlderThan,
} from '../../app/[locale]/(core)/_widgets/indicators';
import { SHELL_WIDGETS, registerShellEntries } from '../../app/[locale]/(core)/_shell/entries';
import { NavRegistry } from '../../app/[locale]/(core)/_shell/nav-registry';
import { isRole, permissionsForRoles } from '../../app/[locale]/(core)/_shell/roles';
import { allows, effectivePermissions, gateAllows } from '../../app/[locale]/(core)/_shell/session';
import { WidgetRegistry } from '../../app/[locale]/(core)/_shell/widget-registry';
import type { DeadlineView } from '../../app/[locale]/(core)/tasks/_lib/work-api';

// Lot M0-49 : accueil par rôle (widgets filtrés par permission) et indicateurs AQ.
const NOW = new Date('2026-11-29T17:00:00.000Z');
let n = 0;
function deadline(
  rule: string,
  status: DeadlineView['status'],
  dueAt: string,
  extra: Partial<DeadlineView> = {},
): DeadlineView {
  n++;
  return {
    id: `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}` as UUID,
    rule,
    ruleVersion: 1,
    entity: {
      module: 'm0',
      type: 'document_version',
      id: '0190a000-0000-7000-8000-0000000000aa' as UUID,
    },
    day0: '2026-11-20',
    dueAt,
    status,
    escalationLevel: 0,
    ...extra,
  };
}

describe('indicateurs de l’accueil', () => {
  const items = [
    deadline('CORE_SIGNATURE_STEP', 'open', '2026-11-28T04:59:59.000Z'), // en retard (non marquée)
    deadline('M1_ICSR_15D', 'missed', '2026-11-20T04:59:59.000Z'),
    deadline('M1_ICSR_15D', 'met', '2026-11-10T04:59:59.000Z'),
    deadline('M1_ICSR_15D', 'met', '2026-11-12T04:59:59.000Z', { lateByMinutes: 30 }),
    deadline('M4_RECALL', 'open', '2026-12-02T04:59:59.000Z'),
    deadline('M4_RECALL', 'waived', '2026-11-15T04:59:59.000Z'),
    deadline('M4_RECALL', 'met', '2026-09-15T04:59:59.000Z'),
  ];

  it('module d’une règle et retard prudent (ouverte dépassée = en retard)', () => {
    expect(moduleOfRule('CORE_SIGNATURE_STEP')).toBe('m0');
    expect(moduleOfRule('M4_RECALL')).toBe('m4');
    expect(moduleOfRule('XX')).toBeUndefined();
    expect(isLate(items[0] as DeadlineView, NOW)).toBe(true);
    expect(overdueByModule(items, NOW)).toEqual([
      { module: 'm0', count: 1 },
      { module: 'm1', count: 1 },
    ]);
  });

  it('taux de respect sur 30 et 90 jours : retard ou dispense exclus du numérateur', () => {
    // 30 jours : ouverte dépassée, manquée, à temps, en retard (dispense exclue) → 1/4.
    expect(complianceRate(items, NOW, 30)).toEqual({ rate: 0.25, onTime: 1, total: 4 });
    // 90 jours : + la respectée du 15 septembre → 2/5.
    expect(complianceRate(items, NOW, 90)).toEqual({ rate: 0.4, onTime: 2, total: 5 });
    expect(complianceRate([], NOW, 30)).toBeNull();
  });

  it('échéances à J-5 et signatures en attente depuis plus de 3 jours', () => {
    expect(dueWithin(items, NOW, 5).map((d) => d.rule)).toEqual([
      'CORE_SIGNATURE_STEP',
      'M4_RECALL',
    ]);
    expect(pendingSignaturesOlderThan(items, NOW, 3)).toBe(1);
    expect(
      pendingSignaturesOlderThan(
        [
          deadline('CORE_SIGNATURE_STEP', 'open', '2026-12-01T04:59:59.000Z', {
            day0: '2026-11-27',
          }),
        ],
        NOW,
        3,
      ),
    ).toBe(0);
  });
});

describe('jours depuis un contrôle (indicateurs de l’AQ)', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  it('compte les jours entiers écoulés', () => {
    expect(daysSince('2026-11-19T12:00:00Z', now)).toBe(12);
    expect(daysSince('2026-11-30T13:00:00Z', now)).toBe(0);
  });
  it('0 si la date est dans le futur ou illisible', () => {
    expect(daysSince('2026-12-05T00:00:00Z', now)).toBe(0);
    expect(daysSince('pas une date', now)).toBe(0);
  });
});

describe('accueil par rôle', () => {
  const widgets = new WidgetRegistry();
  registerShellEntries(new NavRegistry(), widgets);
  const visible = (roles: string[]) =>
    widgets
      .visibleFor(
        // Permissions de l'API simulées par la table des rôles (lecture de `GET /me`).
        effectivePermissions({
          roles,
          permissions: [...permissionsForRoles(roles.filter(isRole))],
        }),
      )
      .map((w) => w.id);

  it('chaque widget de la coquille est déclaré une fois', () => {
    expect(new Set(SHELL_WIDGETS.map((w) => w.id)).size).toBe(SHELL_WIDGETS.length);
  });

  it('l’AQ voit ses indicateurs ; le spécialiste PV non ; l’employé ne voit que ses tâches', () => {
    expect(visible(['qa'])).toContain('core.qa');
    expect(visible(['pv_specialist'])).not.toContain('core.qa');
    expect(visible(['pv_specialist'])).toEqual(
      expect.arrayContaining(['core.today', 'core.deadlines', 'core.toSign', 'core.recent']),
    );
    expect(visible(['employee'])).toEqual(['core.today', 'core.notifications']);
  });

  it('permissions effectives : celles de l’API plus les permissions d’affichage des rôles', () => {
    const p = effectivePermissions({ roles: ['employee', 'inconnu'], permissions: ['m9.x'] });
    expect(p.has('m9.x')).toBe(true);
    // INT-FINAL : la table des rôles n'accorde plus que des permissions d'affichage.
    expect(p.has('core.task.read')).toBe(true);
    expect(p.has('core.search.use')).toBe(false);
    expect(
      effectivePermissions({ roles: ['qp_rsd'], permissions: ['core.audit.read'] }).has(
        'core.audit.read:all',
      ),
    ).toBe(false);
    expect(
      effectivePermissions({ roles: ['qa'], permissions: ['core.audit.read'] }).has(
        'core.audit.read:all',
      ),
    ).toBe(true);
    expect(effectivePermissions({ roles: ['qa'], permissions: [] }).has('core.qa.dashboard')).toBe(
      true,
    );
    expect(allows(p, [])).toBe(true);
    expect(allows(p, ['core.user.manage'])).toBe(false);
    expect(permissionsForRoles(['qa']).has('core.qa.dashboard')).toBe(true);
  });
});

describe('accueil déconnecté : aucun widget sans session', () => {
  it('un widget sans permission exigée (notifications) n’est rendu qu’avec une session ouverte', () => {
    expect(gateAllows({ status: 'anonymous' }, [])).toBe(false);
    expect(gateAllows({ status: 'loading' }, [])).toBe(false);
    expect(gateAllows({ status: 'error' }, [])).toBe(false);
    const ready = {
      status: 'ready' as const,
      me: {} as never,
      permissions: new Set(['core.task.read']),
    };
    expect(gateAllows(ready, [])).toBe(true);
    expect(gateAllows(ready, ['core.task.read'])).toBe(true);
    expect(gateAllows(ready, ['core.user.manage'])).toBe(false);
  });
});

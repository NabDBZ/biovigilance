# language: fr
# Tests d'acceptation M6 (spec §13) — démarches externes, barrière du mode direct, demande de
# soumission (INT-02). Implémentation : apps/api/test/m6/m6-04-submissions-gate.test.ts.
Fonctionnalité: Barrière du mode direct et demande de soumission

  @REQ-M6-002 @REQ-M6-007
  Scénario: Mode direct interdit sans inscription en production
    Étant donné l'inscription "fda_esg_account_prod" au statut "test_passed"
    Quand regulatory_affairs demande le mode "direct" pour "cesg_as2"
    Alors la demande est refusée avec la clé "m6.errors.enrollment_not_production"
    Et le canal reste en mode "package"

  @REQ-M6-024 @REQ-M6-025
  Scénario: Repli télécopieur pour un ICSR sans inscription E2B
    Étant donné l'inscription "tpmo_e2b_prod" au statut "not_started"
    Quand M1 appelle POST /api/v1/m6/submissions pour un message E2B (autorité "HC_CV")
    Alors une transmission "fax" vers Canada Vigilance est proposée
    Et le canal "email" est refusé pour l'autorité "HC_CV"

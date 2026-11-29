# language: fr
# Tests d'acceptation M6 (spec §13) — file d'envoi (lot M6-12).
# Implémentation : apps/api/test/m6/m6-12-queue.test.ts, apps/worker/test/m6-queue.test.ts.
Fonctionnalité: File d'envoi des transmissions

  @REQ-M6-010
  Scénario: Une seule transaction en vol par dossier
    Étant donné le dossier "e123456" avec une transmission au statut "mdn_received"
    Quand un utilisateur met en file la séquence "0004" du même dossier
    Alors la transmission reste "queued"
    Et elle ne part qu'après l'ACK Receipt de la séquence "0003"

  @REQ-M6-011
  Scénario: Pas de renvoi automatique sans accusé
    Étant donné une transmission au statut "mdn_received" depuis 5 heures ouvrables
    Quand la règle M6_CESG_HC_ACK_OVERDUE s'exécute
    Alors une tâche "Écrire à hc.cesg-pcde.sc@canada.ca" est créée pour regulatory_affairs
    Et aucune nouvelle transmission n'est créée

  @REQ-M6-012
  Scénario: Paquet de plus de 10 Go
    Étant donné un paquet de 10,5 Go
    Quand l'utilisateur demande l'envoi par le CESG
    Alors l'envoi est refusé et le canal "physical_media" est proposé

  @REQ-M6-036 @REQ-M6-037
  Scénario: Intégrité et conservation de la preuve
    Étant donné un paquet signé
    Quand un octet du fichier stocké diffère du manifeste
    Alors la mise en file est bloquée avec l'erreur "m6.errors.hash_mismatch"
    Et l'événement est audité

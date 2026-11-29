# Demande de contrat — M0 : suppression logique des rattachements de documents

- **Demandeur** : agent M0, flux C (lot M0-23 « Dépôt documentaire »)
- **Date** : 2026-11-29
- **Modules impactés** : M0 (dépôt documentaire) ; lecture seule pour M1 à M7 (`listForEntity`)

## Besoin

`DocumentService.unlink(ctx, documentId, entity, reason)` retire un rattachement avec un motif
obligatoire. La table `document_links` (M0 §5.2, `core.prisma`) n'a pas de colonne de suppression
logique : M0-23 supprime donc la ligne, et l'état antérieur (entité, rôles) et le motif restent dans
la piste d'audit (`unlink`). La règle « jamais de suppression physique d'un enregistrement
réglementé » (`CLAUDE.md` §2) est respectée par l'audit, mais la base ne montre plus le lien retiré.

## Proposition

Ajouter à `DocumentLink` :

```prisma
deletedAt    DateTime? @map("deleted_at") @db.Timestamptz(6)
deletedBy    String?   @map("deleted_by") @db.Uuid
deleteReason String?   @map("delete_reason")
```

et remplacer la clé primaire composite par un `id` UUID v7 avec un index unique partiel
`(document_id, entity_module, entity_type, entity_id, link_role) WHERE deleted_at IS NULL`, pour
permettre un nouveau rattachement après un retrait.

Événement facultatif `core.document.unlinked` (`documentId`, `entity`, `role`), à inscrire au
registre 04 §3 si un module en a besoin (aucun consommateur déclaré à ce jour).

## En attendant

Retrait physique audité (`eslint-disable` justifié dans
`packages/documents/src/repository/repository.ts`).

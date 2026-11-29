-- M0-59c « Corrections de contrat pour la démo D2 » (décisions DECISIONS_2026-11-29.md).
--
-- 1. audit_events.metadata (demande 2026-11-28-m0-audit-metadata §1) : métadonnées sans PII de
--    l'événement (finalité d'un démasquage, format d'un export, destruction cryptographique…),
--    couvertes par le hachage à partir de schema_version = 2 ; les événements schema_version = 1
--    (métadonnées sous la clé réservée `$metadata` de `after`) restent vérifiés par l'algorithme 1.
--    La table reste en ajout seulement (déclencheurs inchangés).
-- 2. audit_anchors.file_id (même demande §3) : objet WORM de l'ancrage (`ObjectStore.put`) ;
--    object_key garde la clé de stockage.
-- 3. event_outbox.actor_kind (demande 2026-11-28-m0-outbox-actor-kind) : nature de l'acteur de
--    l'enveloppe (user, service, system). Le déclencheur biovigil_event_outbox_guard la fige comme
--    les autres colonnes (seuls published_at et attempts évoluent).
-- 4. document_links : suppression logique (demande 2026-11-29-m0-document-links-suppression-logique,
--    acceptée avec modification) : deleted_at, deleted_by, delete_reason, renseignés ensemble. La
--    clé primaire composite est conservée (un index unique partiel n'est pas représentable dans le
--    schéma Prisma 6.19) : un nouveau rattachement du même lien réactive la ligne ; chaque retrait
--    et chaque rattachement restent dans la piste d'audit.

-- AlterTable
ALTER TABLE "audit_events" ADD COLUMN "metadata" JSONB;

-- AlterTable
ALTER TABLE "audit_anchors" ADD COLUMN "file_id" UUID;

-- AlterTable
ALTER TABLE "event_outbox" ADD COLUMN "actor_kind" "ActorType";

-- AlterTable
ALTER TABLE "document_links" ADD COLUMN "deleted_at" TIMESTAMPTZ(6),
ADD COLUMN "deleted_by" UUID,
ADD COLUMN "delete_reason" TEXT;

-- AddForeignKey
ALTER TABLE "audit_anchors" ADD CONSTRAINT "audit_anchors_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contrôles (non représentés dans le schéma Prisma).
ALTER TABLE "audit_events"
    ADD CONSTRAINT "audit_events_metadata_object_chk"
        CHECK ("metadata" IS NULL OR jsonb_typeof("metadata") = 'object'),
    ADD CONSTRAINT "audit_events_metadata_version_chk"
        CHECK ("metadata" IS NULL OR "schema_version" >= 2);

ALTER TABLE "document_links"
    ADD CONSTRAINT "document_links_soft_delete_chk" CHECK (
        ("deleted_at" IS NULL AND "deleted_by" IS NULL AND "delete_reason" IS NULL)
        OR ("deleted_at" IS NOT NULL AND "deleted_by" IS NOT NULL
            AND length(btrim("delete_reason")) > 0)
    );

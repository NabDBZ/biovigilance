-- Migration M2-15 : éléments de veille étrangère (boîte de tri, M2 §3.5 étape 1 et §9 écran 10).
-- Chaque élément provient d'une exécution de veille (`m2_foreign_watch_run`, ajout seulement) et
-- n'est jamais supprimé physiquement (déclencheur commun de M2).

CREATE TABLE "m2_foreign_watch_item" (
    "id" UUID NOT NULL,
    "watch_run_id" UUID NOT NULL,
    "authority_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "source_url" TEXT,
    "published_at" TIMESTAMPTZ,
    "matched_substance_ids" UUID[],
    "foreign_action_id" UUID,
    "dismissed_at" TIMESTAMPTZ,
    "dismiss_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,
    "deleted_reason" TEXT,
    CONSTRAINT "m2_foreign_watch_item_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "m2_foreign_watch_item_authority_id_created_at_idx"
    ON "m2_foreign_watch_item"("authority_id", "created_at");

ALTER TABLE "m2_foreign_watch_item" ADD CONSTRAINT "m2_foreign_watch_item_watch_run_id_xfk"
    FOREIGN KEY ("watch_run_id") REFERENCES "m2_foreign_watch_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_watch_item" ADD CONSTRAINT "m2_foreign_watch_item_authority_id_xfk"
    FOREIGN KEY ("authority_id") REFERENCES "m2_foreign_authority"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_watch_item" ADD CONSTRAINT "m2_foreign_watch_item_foreign_action_id_xfk"
    FOREIGN KEY ("foreign_action_id") REFERENCES "m2_foreign_action"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m2_foreign_watch_item" ADD CONSTRAINT "m2_foreign_watch_item_dismiss_chk"
    CHECK (("dismissed_at" IS NULL) = ("dismiss_reason" IS NULL));

CREATE TRIGGER "m2_foreign_watch_item_no_delete" BEFORE DELETE ON "m2_foreign_watch_item"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m2_foreign_watch_item_no_truncate" BEFORE TRUNCATE ON "m2_foreign_watch_item"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

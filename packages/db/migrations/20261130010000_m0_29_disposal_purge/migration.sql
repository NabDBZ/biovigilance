-- M0-29 « Conservation, gels et destruction » : la garde d'immuabilité des versions admet
-- l'effacement du contenu d'une version, et seulement lui, pendant l'exécution d'une demande de
-- destruction **approuvée** qui vise le document (paramètre de transaction
-- `biovigil.disposal_request_id`, fixé par `PrismaRetentionService.executeDisposal`). Toute autre
-- modification d'une version figée ou signée reste refusée (M0 §3.2 ; REQ-M0-027, REQ-M0-061).

CREATE OR REPLACE FUNCTION "biovigil_document_version_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_frozen  text[] := ARRAY['in_review', 'approved'];
    v_signed  text[] := ARRAY['signed', 'submitted', 'superseded', 'obsolete'];
    v_old     text := OLD."status"::text;
    v_new     text;
    v_allowed boolean;
    v_disposal text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: DELETE refusé sur document_versions (aucune suppression physique)'
            USING ERRCODE = 'P0001';
    END IF;
    v_new := NEW."status"::text;
    -- M0-29 : effacement du contenu à l'exécution d'une destruction approuvée (REQ-M0-061).
    -- Seuls le contenu (brouillon, figé, champs fusionnés, état collaboratif) passe à NULL ;
    -- identité, statut, hachage et métadonnées restent (fiche résiduelle).
    v_disposal := NULLIF(current_setting('biovigil.disposal_request_id', true), '');
    IF v_disposal IS NOT NULL THEN
        IF EXISTS (
               SELECT 1 FROM "disposal_requests" d
                WHERE d."id" = v_disposal::uuid
                  AND d."status" = 'approved'
                  AND NEW."document_id" = ANY (d."document_ids"))
           AND NEW."content_ref" IS NULL AND NEW."frozen_content" IS NULL
           AND NEW."merge_snapshot" IS NULL AND NEW."yjs_state" IS NULL
           AND (to_jsonb(NEW) - 'content_ref' - 'frozen_content' - 'merge_snapshot' - 'yjs_state' - 'updated_at')
               IS NOT DISTINCT FROM
               (to_jsonb(OLD) - 'content_ref' - 'frozen_content' - 'merge_snapshot' - 'yjs_state' - 'updated_at') THEN
            RETURN NEW;
        END IF;
    END IF;
    -- Identité de la version : jamais modifiée.
    IF NEW."id" <> OLD."id" OR NEW."document_id" <> OLD."document_id"
       OR NEW."version" <> OLD."version" OR NEW."major" <> OLD."major" OR NEW."minor" <> OLD."minor"
       OR NEW."created_by" <> OLD."created_by" OR NEW."created_at" <> OLD."created_at" THEN
        RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: identité d''une version de document non modifiable'
            USING ERRCODE = 'P0001';
    END IF;
    IF v_old = ANY (v_signed) THEN
        v_allowed := (v_old = 'signed' AND v_new IN ('signed', 'submitted', 'superseded', 'obsolete'))
                  OR (v_old = 'submitted' AND v_new IN ('submitted', 'superseded', 'obsolete'))
                  OR (v_old = v_new);
        IF NOT v_allowed THEN
            RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: transition % → % refusée pour une version signée', v_old, v_new
                USING ERRCODE = 'P0001';
        END IF;
        IF (to_jsonb(NEW) - 'status' - 'superseded_by_id' - 'updated_at')
           IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'superseded_by_id' - 'updated_at') THEN
            RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: une version signée est immuable (statut %)', v_old
                USING ERRCODE = 'P0001';
        END IF;
        IF OLD."superseded_by_id" IS NOT NULL
           AND NEW."superseded_by_id" IS DISTINCT FROM OLD."superseded_by_id" THEN
            RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: version de remplacement déjà fixée'
                USING ERRCODE = 'P0001';
        END IF;
        RETURN NEW;
    END IF;
    IF v_old = ANY (v_frozen) AND v_new <> 'draft' THEN
        -- Figée : contenu, instantané, hachage et contenu du brouillon inchangés jusqu'à la
        -- signature (seuls le statut, le verrou et la date d'entrée en vigueur évoluent).
        IF (to_jsonb(NEW) - 'status' - 'locked_at' - 'effective_at' - 'updated_at')
           IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'locked_at' - 'effective_at' - 'updated_at') THEN
            RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: contenu figé d''une version % non modifiable', v_old
                USING ERRCODE = 'P0001';
        END IF;
        IF v_new = ANY (v_signed) AND (v_old <> 'approved' OR v_new <> 'signed') THEN
            RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: transition % → % refusée', v_old, v_new
                USING ERRCODE = 'P0001';
        END IF;
        IF v_new = 'signed' AND (NEW."locked_at" IS NULL OR NEW."hash_sha256" IS NULL) THEN
            RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: une version signée exige locked_at et hash_sha256'
                USING ERRCODE = 'P0001';
        END IF;
        RETURN NEW;
    END IF;
    IF v_old = 'draft' AND v_new <> 'draft' AND v_new <> 'in_review' THEN
        RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: transition draft → % refusée', v_new USING ERRCODE = 'P0001';
    END IF;
    IF v_old = 'draft' AND v_new = 'in_review' AND NEW."hash_sha256" IS NULL THEN
        RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: une version en revue exige hash_sha256' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

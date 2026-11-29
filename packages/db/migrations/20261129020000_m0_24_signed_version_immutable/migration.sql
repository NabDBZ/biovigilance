-- M0-24 « Cycle de vie et plans de signatures » : immuabilité technique des versions figées et
-- signées (M0 §3.2, §5.2 ; REQ-M0-027, REQ-M0-030, REQ-M0-040).
--
-- 1. document_versions : aucune suppression ; une version figée (in_review, approved) ne change
--    ni de contenu figé, ni d'instantané des champs, ni de hachage, sauf retour à draft (rejet,
--    échec de rendu) ; une version signée (signed, submitted, superseded, obsolete) est immuable,
--    hormis les transitions permises de la machine à états (signed → submitted | superseded |
--    obsolete ; submitted → superseded | obsolete) et la référence de remplacement.
-- 2. signature_steps : aucune suppression ; aucune modification une fois la version signée.
-- 3. document_renditions : ajout seulement (un rendu enregistré n'est jamais modifié).
--
-- Le contenu du brouillon (content_ref, yjs_state, revision) reste modifiable à l'état draft.

CREATE FUNCTION "biovigil_document_version_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_frozen  text[] := ARRAY['in_review', 'approved'];
    v_signed  text[] := ARRAY['signed', 'submitted', 'superseded', 'obsolete'];
    v_old     text := OLD."status"::text;
    v_new     text;
    v_allowed boolean;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: DELETE refusé sur document_versions (aucune suppression physique)'
            USING ERRCODE = 'P0001';
    END IF;
    v_new := NEW."status"::text;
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

CREATE TRIGGER "document_versions_immutable" BEFORE UPDATE OR DELETE ON "document_versions"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_document_version_guard"();

CREATE FUNCTION "biovigil_signature_steps_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_status text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: DELETE refusé sur signature_steps' USING ERRCODE = 'P0001';
    END IF;
    SELECT "status"::text INTO v_status FROM "document_versions" WHERE "id" = OLD."document_version_id";
    IF v_status IN ('signed', 'submitted', 'superseded', 'obsolete') THEN
        RAISE EXCEPTION 'BIOVIGIL_IMMUTABLE: étape de signature d''une version signée non modifiable'
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "signature_steps_immutable" BEFORE UPDATE OR DELETE ON "signature_steps"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_signature_steps_guard"();

CREATE TRIGGER "document_renditions_append_only" BEFORE UPDATE OR DELETE ON "document_renditions"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "document_renditions_no_truncate" BEFORE TRUNCATE ON "document_renditions"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "document_versions_no_truncate" BEFORE TRUNCATE ON "document_versions"
    FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"();

REVOKE DELETE, TRUNCATE ON "document_versions", "signature_steps" FROM biovigil_app;
REVOKE UPDATE, DELETE, TRUNCATE ON "document_renditions" FROM biovigil_app;

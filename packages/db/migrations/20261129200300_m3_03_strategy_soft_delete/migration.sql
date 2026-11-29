-- Migration du lot M3-03 (propriété M3) : stratégies versionnées.
-- Termes et requêtes d'un brouillon remplacés par suppression logique (aucune suppression physique).
ALTER TABLE "m3_lit_strategy_term" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);
ALTER TABLE "m3_lit_strategy_query" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

-- Une version approuvée est figée : ses termes et requêtes ne changent plus (seul le retrait de la
-- version, par son statut, est permis).
CREATE FUNCTION "m3_strategy_children_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM "m3_lit_strategy" s
               WHERE s."id" = NEW."strategy_id" AND s."status" <> 'draft') THEN
        RAISE EXCEPTION 'M3_STRATEGY_LOCKED: stratégie % hors brouillon, figée', NEW."strategy_id"
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "m3_lit_strategy_term_guard" BEFORE INSERT OR UPDATE ON "m3_lit_strategy_term"
    FOR EACH ROW EXECUTE FUNCTION "m3_strategy_children_guard"();
CREATE TRIGGER "m3_lit_strategy_query_guard" BEFORE INSERT OR UPDATE ON "m3_lit_strategy_query"
    FOR EACH ROW EXECUTE FUNCTION "m3_strategy_children_guard"();

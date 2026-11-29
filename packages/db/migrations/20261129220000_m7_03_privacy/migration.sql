-- Migration du lot M7-03 (propriété M7) : Loi 25 (EFVP, communications hors Québec,
-- registre des incidents de confidentialité, avis). Champs PII en Bytes chiffrés par l'application.
-- Partie 1 générée par `prisma migrate diff` ; partie 2 en SQL brut.


-- CreateTable
CREATE TABLE "m7_privacy_impact_assessment" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "subject_ref" TEXT NOT NULL,
    "system_id" UUID,
    "data_categories" TEXT[],
    "destinations" TEXT[],
    "legal_regime_assessment" TEXT,
    "risks" JSONB NOT NULL,
    "measures" JSONB NOT NULL,
    "responsable_consulted_at" TIMESTAMPTZ(6),
    "conclusion" TEXT,
    "document_version_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approved_at" TIMESTAMPTZ(6),
    "approved_signature_id" UUID,
    "next_review_at" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_privacy_impact_assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_cross_border_transfer" (
    "id" UUID NOT NULL,
    "supplier_id" UUID,
    "destination" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "efvp_id" UUID NOT NULL,
    "agreement_doc_version_id" UUID NOT NULL,
    "active_from" DATE NOT NULL,
    "active_to" DATE,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_cross_border_transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_privacy_incident" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "info_description" BYTEA NOT NULL,
    "circumstances" BYTEA NOT NULL,
    "occurred_from" TIMESTAMPTZ(6),
    "occurred_to" TIMESTAMPTZ(6),
    "aware_at" TIMESTAMPTZ(6) NOT NULL,
    "affected_count" INTEGER,
    "affected_count_approx" BOOLEAN NOT NULL DEFAULT false,
    "risk_assessment" BYTEA,
    "serious_harm_risk" BOOLEAN,
    "cai_notice_at" TIMESTAMPTZ(6),
    "persons_notice_at" TIMESTAMPTZ(6),
    "public_notice" BOOLEAN NOT NULL DEFAULT false,
    "public_notice_reason" TEXT,
    "measures" BYTEA,
    "responsable_consulted_at" TIMESTAMPTZ(6),
    "status" TEXT NOT NULL DEFAULT 'reported',
    "retention_until" DATE NOT NULL,
    "linked_pv_case_ref" TEXT,
    "reported_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_privacy_incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_privacy_notice" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "recipient" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(6) NOT NULL,
    "document_version_id" UUID NOT NULL,
    "channel_submission_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_privacy_notice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m7_privacy_impact_assessment_number_key" ON "m7_privacy_impact_assessment"("number");

-- CreateIndex
CREATE UNIQUE INDEX "m7_privacy_incident_number_key" ON "m7_privacy_incident"("number");

-- CreateIndex
CREATE INDEX "m7_privacy_notice_incident_id_idx" ON "m7_privacy_notice"("incident_id");

-- AddForeignKey
ALTER TABLE "m7_cross_border_transfer" ADD CONSTRAINT "m7_cross_border_transfer_efvp_id_fkey" FOREIGN KEY ("efvp_id") REFERENCES "m7_privacy_impact_assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m7_privacy_notice" ADD CONSTRAINT "m7_privacy_notice_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "m7_privacy_incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ═══════════════════════════════════════════════════════════════════════════
-- Partie 2 — SQL brut (03_plan_agents.md §8.7)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères (suffixe _xfk)
ALTER TABLE "m7_privacy_impact_assessment" ADD CONSTRAINT "m7_privacy_impact_assessment_system_id_xfk"
    FOREIGN KEY ("system_id") REFERENCES "m7_system_inventory_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_privacy_impact_assessment" ADD CONSTRAINT "m7_privacy_impact_assessment_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_privacy_impact_assessment" ADD CONSTRAINT "m7_privacy_impact_assessment_approved_signature_id_xfk"
    FOREIGN KEY ("approved_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_cross_border_transfer" ADD CONSTRAINT "m7_cross_border_transfer_supplier_id_xfk"
    FOREIGN KEY ("supplier_id") REFERENCES "m7_supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_cross_border_transfer" ADD CONSTRAINT "m7_cross_border_transfer_agreement_doc_version_id_xfk"
    FOREIGN KEY ("agreement_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_privacy_incident" ADD CONSTRAINT "m7_privacy_incident_reported_by_id_xfk"
    FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_privacy_notice" ADD CONSTRAINT "m7_privacy_notice_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_privacy_notice" ADD CONSTRAINT "m7_privacy_notice_channel_submission_id_xfk"
    FOREIGN KEY ("channel_submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles
ALTER TABLE "m7_privacy_impact_assessment" ADD CONSTRAINT "m7_privacy_impact_assessment_chk"
    CHECK ("number" ~ '^BIO-EFVP-[0-9]{4}-[0-9]{3,6}$'
        AND "trigger" IN ('new_system', 'redesign', 'outside_quebec', 'new_supplier', 'new_purpose')
        AND "status" IN ('draft', 'in_review', 'approved', 'superseded')
        AND ("conclusion" IS NULL OR "conclusion" IN ('adequate', 'adequate_with_measures', 'not_adequate')));
-- REQ-M7-036 / 040 : une EFVP approuvée est signée, conclut à l'adéquation, a consulté le
-- responsable et, pour une communication hors Québec, évalue le régime juridique (art. 17).
ALTER TABLE "m7_privacy_impact_assessment" ADD CONSTRAINT "m7_privacy_impact_assessment_approved_chk"
    CHECK ("status" <> 'approved' OR (
        "approved_at" IS NOT NULL AND "approved_signature_id" IS NOT NULL
        AND "responsable_consulted_at" IS NOT NULL
        AND "conclusion" IN ('adequate', 'adequate_with_measures')
        AND ("trigger" <> 'outside_quebec' OR length(btrim(coalesce("legal_regime_assessment", ''))) > 0)));
ALTER TABLE "m7_cross_border_transfer" ADD CONSTRAINT "m7_cross_border_transfer_chk"
    CHECK ("status" IN ('draft', 'active', 'suspended', 'ended')
        AND ("active_to" IS NULL OR "active_to" >= "active_from"));
-- Art. 17 : un flux hors Québec n'est actif qu'avec une EFVP approuvée.
CREATE FUNCTION "m7_transfer_efvp_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."status" = 'active' AND NOT EXISTS (
        SELECT 1 FROM "m7_privacy_impact_assessment" e WHERE e."id" = NEW."efvp_id" AND e."status" = 'approved') THEN
        RAISE EXCEPTION 'M7_ART17_EFVP_REQUIRED: flux % sans EFVP approuvée', NEW."id" USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "m7_transfer_efvp_guard" BEFORE INSERT OR UPDATE ON "m7_cross_border_transfer"
    FOR EACH ROW EXECUTE FUNCTION "m7_transfer_efvp_guard"();

ALTER TABLE "m7_privacy_incident" ADD CONSTRAINT "m7_privacy_incident_chk"
    CHECK ("number" ~ '^BIO-INC-RP-[0-9]{4}-[0-9]{3,6}$'
        AND "status" IN ('reported', 'contained', 'assessed_low', 'assessed_serious', 'notified', 'closed')
        AND ("affected_count" IS NULL OR "affected_count" >= 0)
        AND ("occurred_to" IS NULL OR "occurred_from" IS NULL OR "occurred_to" >= "occurred_from")
        AND ("public_notice" = false OR length(btrim(coalesce("public_notice_reason", ''))) > 0));
-- REQ-M7-039 : conservation d'au moins 5 ans depuis la prise de connaissance (QO-75).
ALTER TABLE "m7_privacy_incident" ADD CONSTRAINT "m7_privacy_incident_retention_chk"
    CHECK ("retention_until" >= (("aware_at" AT TIME ZONE 'America/Toronto') + interval '5 years')::date);
ALTER TABLE "m7_privacy_incident" ADD CONSTRAINT "m7_privacy_incident_serious_chk"
    CHECK ("status" NOT IN ('assessed_low', 'assessed_serious', 'notified')
        OR ("serious_harm_risk" IS NOT NULL AND "risk_assessment" IS NOT NULL
            AND "responsable_consulted_at" IS NOT NULL));
ALTER TABLE "m7_privacy_notice" ADD CONSTRAINT "m7_privacy_notice_chk"
    CHECK ("recipient" IN ('cai', 'person', 'public', 'other_body'));

-- 2.3 Registre : avis en ajout seulement ; aucune suppression physique
CREATE TRIGGER "m7_privacy_notice_append_only" BEFORE UPDATE ON "m7_privacy_notice"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['m7_privacy_impact_assessment', 'm7_cross_border_transfer',
        'm7_privacy_incident', 'm7_privacy_notice'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_delete', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;

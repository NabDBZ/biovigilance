-- Migration du lot M7-02 (propriété M7) : qualité (déviations, CAPA, PNF, formation,
-- qualifications, fournisseurs, audits, inspections, continuité, saisies rétrospectives).
-- Partie 1 générée par `prisma migrate diff` ; partie 2 en SQL brut.


-- CreateTable
CREATE TABLE "m7_deviation" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "planned" BOOLEAN NOT NULL,
    "source" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "entity_ref" TEXT,
    "detected_at" TIMESTAMPTZ(6) NOT NULL,
    "root_cause" TEXT,
    "systemic" BOOLEAN,
    "impact_assessment" TEXT,
    "status" TEXT NOT NULL DEFAULT 'opened',
    "approved_before_at" TIMESTAMPTZ(6),
    "applied_at" TIMESTAMPTZ(6),
    "owner_id" UUID NOT NULL,
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_deviation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_capa" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" UUID NOT NULL,
    "gvp_risk_level" INTEGER,
    "action_type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "implemented_at" TIMESTAMPTZ(6),
    "effectiveness_criteria" TEXT NOT NULL,
    "effectiveness_checked_at" TIMESTAMPTZ(6),
    "effective" BOOLEAN,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_capa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_sop" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "title_fr" TEXT NOT NULL,
    "title_en" TEXT NOT NULL,
    "document_id" UUID,
    "current_version_id" UUID,
    "effective_date" DATE,
    "review_interval_months" INTEGER NOT NULL DEFAULT 24,
    "next_review_at" DATE,
    "owner_id" UUID,
    "platform_features" TEXT[],
    "regulatory_refs" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'planned',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_sop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_training_requirement" (
    "id" UUID NOT NULL,
    "sop_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT true,
    "blocks_function" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_training_requirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_training_assignment" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "sop_id" UUID NOT NULL,
    "sop_version_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "method" TEXT,
    "score" INTEGER,
    "signature_id" UUID,
    "trainer_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'assigned',
    "waiver_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_training_assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_qualification" (
    "id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "job_description_version_id" UUID,
    "cv_document_id" UUID,
    "pv_designation" TEXT,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_qualification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_supplier" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "partner_id" UUID,
    "service_type" TEXT NOT NULL,
    "agreement_doc_ids" UUID[],
    "qualification_status" TEXT NOT NULL DEFAULT 'pending',
    "last_audit_at" DATE,
    "next_review_at" DATE,
    "data_outside_quebec" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_audit" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "auditor_person_id" UUID NOT NULL,
    "planned_at" DATE NOT NULL,
    "performed_at" DATE,
    "report_version_id" UUID,
    "management_reviewed_at" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_audit_finding" (
    "id" UUID NOT NULL,
    "audit_id" UUID NOT NULL,
    "severity" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "capa_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_audit_finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_inspection_event" (
    "id" UUID NOT NULL,
    "authority" TEXT NOT NULL,
    "announced_at" TIMESTAMPTZ(6),
    "start_at" TIMESTAMPTZ(6),
    "end_at" TIMESTAMPTZ(6),
    "inspectors" BYTEA,
    "exit_notice_version_id" UUID,
    "rating" TEXT,
    "response_due_at" TIMESTAMPTZ(6),
    "response_sent_submission_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'announced',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_inspection_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_inspection_observation" (
    "id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "risk_level" INTEGER NOT NULL,
    "upgraded" BOOLEAN NOT NULL DEFAULT false,
    "repeat" BOOLEAN NOT NULL DEFAULT false,
    "category" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "response_text" TEXT,
    "capa_ids" UUID[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_inspection_observation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_inspector_request" (
    "id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL,
    "description" TEXT NOT NULL,
    "assignee_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "provided_at" TIMESTAMPTZ(6),
    "provided_refs" TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_inspector_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_inspector_session" (
    "id" UUID NOT NULL,
    "inspection_id" UUID,
    "user_id" UUID NOT NULL,
    "scope_modules" TEXT[],
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "opened_by_id" UUID NOT NULL,
    "justification" TEXT NOT NULL,
    "m0_session_id" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_inspector_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_continuity_activation" (
    "id" UUID NOT NULL,
    "level" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "ended_at" TIMESTAMPTZ(6),
    "declared_by_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "offline_kit_version" TEXT,
    "backlog_count" INTEGER,
    "reconciliation_version_id" UUID,
    "reconciliation_signed_at" TIMESTAMPTZ(6),
    "deviation_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_continuity_activation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_retro_entry" (
    "id" UUID NOT NULL,
    "activation_id" UUID NOT NULL,
    "entity_ref" TEXT NOT NULL,
    "entered_by_id" UUID NOT NULL,
    "entered_at" TIMESTAMPTZ(6) NOT NULL,
    "original_scan_version_id" UUID,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_retro_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m7_continuity_test" (
    "id" UUID NOT NULL,
    "performed_at" TIMESTAMPTZ(6) NOT NULL,
    "type" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "report_version_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m7_continuity_test_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m7_deviation_number_key" ON "m7_deviation"("number");

-- CreateIndex
CREATE INDEX "m7_deviation_status_idx" ON "m7_deviation"("status");

-- CreateIndex
CREATE UNIQUE INDEX "m7_capa_number_key" ON "m7_capa"("number");

-- CreateIndex
CREATE INDEX "m7_capa_source_type_source_id_idx" ON "m7_capa"("source_type", "source_id");

-- CreateIndex
CREATE UNIQUE INDEX "m7_sop_code_key" ON "m7_sop"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m7_training_requirement_sop_id_role_key" ON "m7_training_requirement"("sop_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "m7_training_assignment_user_id_sop_version_id_key" ON "m7_training_assignment"("user_id", "sop_version_id");

-- CreateIndex
CREATE INDEX "m7_audit_finding_audit_id_idx" ON "m7_audit_finding"("audit_id");

-- CreateIndex
CREATE UNIQUE INDEX "m7_inspection_observation_inspection_id_number_key" ON "m7_inspection_observation"("inspection_id", "number");

-- CreateIndex
CREATE INDEX "m7_inspector_request_inspection_id_idx" ON "m7_inspector_request"("inspection_id");

-- CreateIndex
CREATE INDEX "m7_retro_entry_activation_id_idx" ON "m7_retro_entry"("activation_id");

-- AddForeignKey
ALTER TABLE "m7_audit_finding" ADD CONSTRAINT "m7_audit_finding_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "m7_audit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ═══════════════════════════════════════════════════════════════════════════
-- Partie 2 — SQL brut (03_plan_agents.md §8.7)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères vers core.prisma et vers les tables M7 sans relation Prisma (suffixe _xfk)
ALTER TABLE "m7_deviation" ADD CONSTRAINT "m7_deviation_owner_id_xfk"
    FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_capa" ADD CONSTRAINT "m7_capa_owner_id_xfk"
    FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_sop" ADD CONSTRAINT "m7_sop_document_id_xfk"
    FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_sop" ADD CONSTRAINT "m7_sop_current_version_id_xfk"
    FOREIGN KEY ("current_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_sop" ADD CONSTRAINT "m7_sop_owner_id_xfk"
    FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_training_requirement" ADD CONSTRAINT "m7_training_requirement_sop_id_xfk"
    FOREIGN KEY ("sop_id") REFERENCES "m7_sop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_training_assignment" ADD CONSTRAINT "m7_training_assignment_user_id_xfk"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_training_assignment" ADD CONSTRAINT "m7_training_assignment_sop_id_xfk"
    FOREIGN KEY ("sop_id") REFERENCES "m7_sop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_training_assignment" ADD CONSTRAINT "m7_training_assignment_sop_version_id_xfk"
    FOREIGN KEY ("sop_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_training_assignment" ADD CONSTRAINT "m7_training_assignment_signature_id_xfk"
    FOREIGN KEY ("signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_training_assignment" ADD CONSTRAINT "m7_training_assignment_trainer_id_xfk"
    FOREIGN KEY ("trainer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_qualification" ADD CONSTRAINT "m7_qualification_person_id_xfk"
    FOREIGN KEY ("person_id") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_qualification" ADD CONSTRAINT "m7_qualification_job_description_version_id_xfk"
    FOREIGN KEY ("job_description_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_qualification" ADD CONSTRAINT "m7_qualification_cv_document_id_xfk"
    FOREIGN KEY ("cv_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_supplier" ADD CONSTRAINT "m7_supplier_organization_id_xfk"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_supplier" ADD CONSTRAINT "m7_supplier_partner_id_xfk"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_audit" ADD CONSTRAINT "m7_audit_auditor_person_id_xfk"
    FOREIGN KEY ("auditor_person_id") REFERENCES "persons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_audit" ADD CONSTRAINT "m7_audit_report_version_id_xfk"
    FOREIGN KEY ("report_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_audit_finding" ADD CONSTRAINT "m7_audit_finding_capa_id_xfk"
    FOREIGN KEY ("capa_id") REFERENCES "m7_capa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspection_event" ADD CONSTRAINT "m7_inspection_event_exit_notice_version_id_xfk"
    FOREIGN KEY ("exit_notice_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspection_event" ADD CONSTRAINT "m7_inspection_event_response_sent_submission_id_xfk"
    FOREIGN KEY ("response_sent_submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspection_observation" ADD CONSTRAINT "m7_inspection_observation_inspection_id_xfk"
    FOREIGN KEY ("inspection_id") REFERENCES "m7_inspection_event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspector_request" ADD CONSTRAINT "m7_inspector_request_inspection_id_xfk"
    FOREIGN KEY ("inspection_id") REFERENCES "m7_inspection_event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspector_request" ADD CONSTRAINT "m7_inspector_request_assignee_id_xfk"
    FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspector_session" ADD CONSTRAINT "m7_inspector_session_inspection_id_xfk"
    FOREIGN KEY ("inspection_id") REFERENCES "m7_inspection_event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspector_session" ADD CONSTRAINT "m7_inspector_session_user_id_xfk"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_inspector_session" ADD CONSTRAINT "m7_inspector_session_opened_by_id_xfk"
    FOREIGN KEY ("opened_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_continuity_activation" ADD CONSTRAINT "m7_continuity_activation_declared_by_id_xfk"
    FOREIGN KEY ("declared_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_continuity_activation" ADD CONSTRAINT "m7_continuity_activation_reconciliation_version_id_xfk"
    FOREIGN KEY ("reconciliation_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_continuity_activation" ADD CONSTRAINT "m7_continuity_activation_deviation_id_xfk"
    FOREIGN KEY ("deviation_id") REFERENCES "m7_deviation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_retro_entry" ADD CONSTRAINT "m7_retro_entry_activation_id_xfk"
    FOREIGN KEY ("activation_id") REFERENCES "m7_continuity_activation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_retro_entry" ADD CONSTRAINT "m7_retro_entry_entered_by_id_xfk"
    FOREIGN KEY ("entered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_retro_entry" ADD CONSTRAINT "m7_retro_entry_verified_by_id_xfk"
    FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_retro_entry" ADD CONSTRAINT "m7_retro_entry_original_scan_version_id_xfk"
    FOREIGN KEY ("original_scan_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_continuity_test" ADD CONSTRAINT "m7_continuity_test_report_version_id_xfk"
    FOREIGN KEY ("report_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Liens des tables de validation (lot M7-01) vers les déviations
ALTER TABLE "m7_test_execution" ADD CONSTRAINT "m7_test_execution_deviation_id_xfk"
    FOREIGN KEY ("deviation_id") REFERENCES "m7_deviation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "m7_audit_trail_review" ADD CONSTRAINT "m7_audit_trail_review_deviation_id_xfk"
    FOREIGN KEY ("deviation_id") REFERENCES "m7_deviation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles
ALTER TABLE "m7_deviation" ADD CONSTRAINT "m7_deviation_chk"
    CHECK ("number" ~ '^BIO-DEV-[0-9]{4}-[0-9]{3,6}$'
        AND "source" IN ('process', 'validation', 'audit', 'inspection', 'continuity', 'system_incident')
        AND "status" IN ('opened', 'under_investigation', 'capa_required', 'closed_no_capa', 'closed'));
-- REQ-M7-027 : une déviation planifiée n'est appliquée qu'après son approbation.
ALTER TABLE "m7_deviation" ADD CONSTRAINT "m7_deviation_planned_chk"
    CHECK ("applied_at" IS NULL OR ("planned" AND "approved_before_at" IS NOT NULL
        AND "approved_before_at" <= "applied_at"));
ALTER TABLE "m7_capa" ADD CONSTRAINT "m7_capa_chk"
    CHECK ("number" ~ '^BIO-CAPA-[0-9]{4}-[0-9]{3,6}$'
        AND "source_type" IN ('deviation', 'audit', 'inspection', 'periodic_review', 'privacy_incident', 'complaint')
        AND "action_type" IN ('corrective', 'preventive')
        AND "status" IN ('planned', 'in_progress', 'implemented', 'effectiveness_check', 'closed', 'reopened')
        AND ("gvp_risk_level" IS NULL OR "gvp_risk_level" BETWEEN 1 AND 3));
-- Une CAPA n'est close qu'après la vérification de son efficacité (REQ-M7-027).
ALTER TABLE "m7_capa" ADD CONSTRAINT "m7_capa_closed_chk"
    CHECK ("status" <> 'closed' OR ("effectiveness_checked_at" IS NOT NULL AND "effective" IS TRUE));
ALTER TABLE "m7_sop" ADD CONSTRAINT "m7_sop_chk"
    CHECK ("code" ~ '^PNF-[A-Z]{2,4}-[0-9]{3}$'
        AND "family" IN ('PV', 'QA', 'CSV', 'RSD', 'RA', 'PRP')
        AND "status" IN ('planned', 'draft', 'effective', 'under_revision', 'retired')
        AND "review_interval_months" BETWEEN 1 AND 120);
ALTER TABLE "m7_sop" ADD CONSTRAINT "m7_sop_effective_chk"
    CHECK ("status" <> 'effective' OR ("current_version_id" IS NOT NULL AND "effective_date" IS NOT NULL));
ALTER TABLE "m7_training_assignment" ADD CONSTRAINT "m7_training_assignment_chk"
    CHECK ("status" IN ('assigned', 'completed', 'overdue', 'waived')
        AND ("method" IS NULL OR "method" IN ('read_and_understand', 'session', 'quiz', 'practical'))
        AND ("score" IS NULL OR "score" BETWEEN 0 AND 100)
        AND ("status" <> 'completed' OR ("completed_at" IS NOT NULL AND "signature_id" IS NOT NULL))
        AND ("status" <> 'waived' OR length(btrim(coalesce("waiver_reason", ''))) > 0));
ALTER TABLE "m7_qualification" ADD CONSTRAINT "m7_qualification_chk"
    CHECK (("pv_designation" IS NULL OR "pv_designation" IN ('pv_responsible', 'pv_alternate', 'qhcp', 'qp_rsd', 'aqp_rsd'))
        AND ("valid_to" IS NULL OR "valid_to" >= "valid_from"));
ALTER TABLE "m7_supplier" ADD CONSTRAINT "m7_supplier_chk"
    CHECK ("service_type" IN ('hosting', 'idp', 'email', 'fax', 'as2', 'pv_vendor', 'licensor', 'cmo', '3pl')
        AND "qualification_status" IN ('pending', 'qualified', 'conditional', 'disqualified'));
ALTER TABLE "m7_audit" ADD CONSTRAINT "m7_audit_chk" CHECK ("type" IN ('internal', 'supplier', 'partner_pv'));
ALTER TABLE "m7_audit_finding" ADD CONSTRAINT "m7_audit_finding_chk" CHECK ("severity" IN ('critical', 'major', 'minor'));
ALTER TABLE "m7_inspection_event" ADD CONSTRAINT "m7_inspection_event_chk"
    CHECK ("authority" IN ('HC_GVP', 'HC_GMP', 'HC_OCS', 'other')
        AND "status" IN ('announced', 'in_progress', 'exit_notice_received', 'responded', 'closed')
        AND ("rating" IS NULL OR "rating" IN ('C', 'NC')));
ALTER TABLE "m7_inspection_observation" ADD CONSTRAINT "m7_inspection_observation_chk"
    CHECK ("risk_level" BETWEEN 1 AND 3);
ALTER TABLE "m7_inspector_request" ADD CONSTRAINT "m7_inspector_request_chk"
    CHECK ("due_at" > "requested_at" AND "due_at" <= "requested_at" + interval '72 hours');
ALTER TABLE "m7_inspector_session" ADD CONSTRAINT "m7_inspector_session_chk"
    CHECK ("ends_at" > "starts_at" AND cardinality("scope_modules") >= 1
        AND length(btrim("justification")) > 0);
ALTER TABLE "m7_continuity_activation" ADD CONSTRAINT "m7_continuity_activation_chk"
    CHECK ("level" IN ('N1', 'N2', 'N3') AND ("ended_at" IS NULL OR "ended_at" >= "started_at"));
ALTER TABLE "m7_retro_entry" ADD CONSTRAINT "m7_retro_entry_verify_chk"
    CHECK (("verified_by_id" IS NULL) = ("verified_at" IS NULL)
        AND ("verified_by_id" IS NULL OR "verified_by_id" <> "entered_by_id"));
ALTER TABLE "m7_continuity_test" ADD CONSTRAINT "m7_continuity_test_chk"
    CHECK ("type" IN ('tabletop', 'technical', 'full'));

-- 2.3 Aucune suppression physique (sauf la matrice de formation, paramétrage audité) ; constats d'audit et tests de continuité en ajout seulement
CREATE TRIGGER "m7_audit_finding_append_only" BEFORE UPDATE ON "m7_audit_finding"
    FOR EACH ROW WHEN (OLD."capa_id" IS NOT NULL OR (to_jsonb(NEW) - 'capa_id') <> (to_jsonb(OLD) - 'capa_id'))
    EXECUTE FUNCTION "biovigil_forbid_modification"();
CREATE TRIGGER "m7_continuity_test_append_only" BEFORE UPDATE ON "m7_continuity_test"
    FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"();
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['m7_deviation', 'm7_capa', 'm7_sop',
        'm7_training_assignment', 'm7_qualification', 'm7_supplier', 'm7_audit', 'm7_audit_finding',
        'm7_inspection_event', 'm7_inspection_observation', 'm7_inspector_request',
        'm7_inspector_session', 'm7_continuity_activation', 'm7_retro_entry', 'm7_continuity_test'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_delete', t);
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
    END LOOP;
END;
$$;

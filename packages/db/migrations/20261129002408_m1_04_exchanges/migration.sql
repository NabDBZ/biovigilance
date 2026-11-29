-- Migration du lot M1-04 (propriété M1) : messages E2B, ACK, partenaires, RSI, déclarabilité, MedDRA.
-- Partie 1 générée par `prisma migrate dev --create-only` après rebasage sur main ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, MedDRA active unique, immuabilité.

-- CreateEnum
CREATE TYPE "Destination" AS ENUM ('HC_CV', 'LICENSOR');

-- CreateEnum
CREATE TYPE "E2bFormat" AS ENUM ('R3', 'R2', 'CIOMS_PDF');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('generated', 'validation_failed', 'valid', 'approved_for_submission', 'queued', 'sent', 'ack_accepted', 'ack_error', 'ack_rejected', 'superseded');

-- CreateEnum
CREATE TYPE "AckBatchCode" AS ENUM ('AA', 'AE', 'AR');

-- CreateEnum
CREATE TYPE "AckMessageCode" AS ENUM ('CA', 'CR');

-- CreateEnum
CREATE TYPE "DuplicateDecision" AS ENUM ('pending', 'duplicate', 'not_duplicate', 'followup_of');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('planned', 'sent', 'answered', 'no_answer', 'closed');

-- CreateEnum
CREATE TYPE "ExchangeDirection" AS ENUM ('inbound', 'outbound');

-- CreateTable
CREATE TABLE "icsr_reference_safety_info" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "document_version_id" UUID NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6),
    "meddra_version" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approved_signature_id" UUID,
    "activated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icsr_reference_safety_info_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_rsi_term" (
    "id" UUID NOT NULL,
    "rsi_id" UUID NOT NULL,
    "pt_code" INTEGER NOT NULL,
    "qualifier" TEXT,
    "fatal_listed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "icsr_rsi_term_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_expectedness" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "reaction_id" UUID NOT NULL,
    "rsi_id" UUID NOT NULL,
    "system_proposal" BOOLEAN NOT NULL,
    "expected" BOOLEAN NOT NULL,
    "rationale" TEXT,
    "assessed_by_id" UUID NOT NULL,
    "assessed_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "icsr_expectedness_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_other_identifier" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,

    CONSTRAINT "icsr_other_identifier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_linked_report" (
    "id" UUID NOT NULL,
    "from_case_id" UUID NOT NULL,
    "to_case_id" UUID,
    "external_id" TEXT,
    "link_type" TEXT NOT NULL,

    CONSTRAINT "icsr_linked_report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_duplicate_candidate" (
    "id" UUID NOT NULL,
    "intake_id" UUID,
    "case_a_id" UUID,
    "case_b_id" UUID NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "rule_hits" JSONB NOT NULL,
    "decision" "DuplicateDecision" NOT NULL DEFAULT 'pending',
    "master_case_id" UUID,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "rationale" TEXT,

    CONSTRAINT "icsr_duplicate_candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_reportability_decision" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "destination" "Destination" NOT NULL,
    "partner_id" UUID,
    "required" BOOLEAN NOT NULL,
    "rule_code" TEXT,
    "rule_set_version" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "deadline_id" UUID,
    "decided_by_id" UUID NOT NULL,
    "decided_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "icsr_reportability_decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_follow_up_request" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "reporter_ref" UUID,
    "attempt_no" INTEGER NOT NULL,
    "channel" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "document_version_id" UUID,
    "planned_at" TIMESTAMPTZ(6) NOT NULL,
    "sent_at" TIMESTAMPTZ(6),
    "due_at" TIMESTAMPTZ(6),
    "answered_at" TIMESTAMPTZ(6),
    "status" "FollowUpStatus" NOT NULL DEFAULT 'planned',
    "stop_reason" TEXT,

    CONSTRAINT "icsr_follow_up_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_e2b_message" (
    "id" UUID NOT NULL,
    "case_version_id" UUID NOT NULL,
    "destination" "Destination" NOT NULL,
    "partner_id" UUID,
    "format" "E2bFormat" NOT NULL,
    "profile" TEXT NOT NULL,
    "batch_number" TEXT NOT NULL,
    "message_number" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "receiver_id" TEXT NOT NULL,
    "report_kind" "VersionKind" NOT NULL,
    "xml_attachment_id" UUID,
    "xml_sha256" CHAR(64),
    "xsd_valid" BOOLEAN,
    "rule_results" JSONB,
    "status" "MessageStatus" NOT NULL DEFAULT 'generated',
    "submission_signature_id" UUID,
    "submission_id" UUID,
    "sent_at" TIMESTAMPTZ(6),
    "superseded_by_id" UUID,
    "generated_by_id" UUID NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icsr_e2b_message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_e2b_ack" (
    "id" UUID NOT NULL,
    "message_id" UUID,
    "ack_attachment_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL,
    "ack_batch_ref" TEXT NOT NULL,
    "ack_message_ref" TEXT,
    "batch_code" "AckBatchCode" NOT NULL,
    "message_code" "AckMessageCode",
    "receiver_local_no" TEXT,
    "errors" JSONB,
    "reconciled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "icsr_e2b_ack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_sdea_terms" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "agreement_document_id" UUID NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL,
    "effective_to" TIMESTAMPTZ(6),
    "product_ids" UUID[],
    "inbound_serious_days" INTEGER NOT NULL,
    "inbound_non_serious_days" INTEGER NOT NULL,
    "outbound_serious_days" INTEGER NOT NULL,
    "outbound_non_serious_days" INTEGER NOT NULL,
    "day_type" TEXT NOT NULL DEFAULT 'calendar',
    "exchange_format" TEXT NOT NULL,
    "literature_owner" TEXT NOT NULL,
    "foreign_cases_scope" TEXT NOT NULL,
    "reconciliation_frequency" TEXT NOT NULL,
    "hc_submitter" TEXT NOT NULL DEFAULT 'biomed',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icsr_sdea_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_partner_exchange" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "case_version_id" UUID,
    "direction" "ExchangeDirection" NOT NULL,
    "partner_case_no" TEXT,
    "partner_aware_at" TIMESTAMPTZ(6),
    "due_at" TIMESTAMPTZ(6),
    "exchanged_at" TIMESTAMPTZ(6),
    "method" TEXT NOT NULL,
    "message_id" UUID,
    "acknowledged_at" TIMESTAMPTZ(6),
    "late_days" INTEGER,

    CONSTRAINT "icsr_partner_exchange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_partner_reconciliation" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "biomed_count" INTEGER NOT NULL,
    "partner_count" INTEGER NOT NULL,
    "discrepancies" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "document_version_id" UUID,

    CONSTRAINT "icsr_partner_reconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meddra_version" (
    "version" TEXT NOT NULL,
    "languages" TEXT[],
    "released_at" DATE NOT NULL,
    "loaded_at" TIMESTAMPTZ(6) NOT NULL,
    "files_sha256" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "activated_signature_id" UUID,

    CONSTRAINT "meddra_version_pkey" PRIMARY KEY ("version")
);

-- CreateTable
CREATE TABLE "meddra_llt" (
    "version" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_fr" TEXT,
    "pt_code" INTEGER NOT NULL,
    "current" BOOLEAN NOT NULL,

    CONSTRAINT "meddra_llt_pkey" PRIMARY KEY ("version","code")
);

-- CreateTable
CREATE TABLE "meddra_pt" (
    "version" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_fr" TEXT,
    "primary_soc" INTEGER NOT NULL,

    CONSTRAINT "meddra_pt_pkey" PRIMARY KEY ("version","code")
);

-- CreateTable
CREATE TABLE "meddra_hierarchy" (
    "version" TEXT NOT NULL,
    "pt_code" INTEGER NOT NULL,
    "hlt_code" INTEGER NOT NULL,
    "hlgt_code" INTEGER NOT NULL,
    "soc_code" INTEGER NOT NULL,
    "primary" BOOLEAN NOT NULL,

    CONSTRAINT "meddra_hierarchy_pkey" PRIMARY KEY ("version","pt_code","hlt_code","hlgt_code","soc_code")
);

-- CreateTable
CREATE TABLE "meddra_term_name" (
    "version" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_fr" TEXT,

    CONSTRAINT "meddra_term_name_pkey" PRIMARY KEY ("version","level","code")
);

-- CreateTable
CREATE TABLE "meddra_smq_content" (
    "version" TEXT NOT NULL,
    "smq_code" INTEGER NOT NULL,
    "term_code" INTEGER NOT NULL,
    "term_level" INTEGER NOT NULL,
    "scope" TEXT NOT NULL,

    CONSTRAINT "meddra_smq_content_pkey" PRIMARY KEY ("version","smq_code","term_code")
);

-- CreateIndex
CREATE INDEX "icsr_reference_safety_info_product_id_effective_from_idx" ON "icsr_reference_safety_info"("product_id", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_rsi_term_rsi_id_pt_code_key" ON "icsr_rsi_term"("rsi_id", "pt_code");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_expectedness_case_version_id_product_id_reaction_id_key" ON "icsr_expectedness"("case_version_id", "product_id", "reaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_other_identifier_source_identifier_key" ON "icsr_other_identifier"("source", "identifier");

-- CreateIndex
CREATE INDEX "icsr_duplicate_candidate_decision_idx" ON "icsr_duplicate_candidate"("decision");

-- CreateIndex
CREATE INDEX "icsr_reportability_decision_case_version_id_idx" ON "icsr_reportability_decision"("case_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_follow_up_request_case_id_attempt_no_key" ON "icsr_follow_up_request"("case_id", "attempt_no");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_e2b_message_batch_number_key" ON "icsr_e2b_message"("batch_number");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_e2b_message_message_number_key" ON "icsr_e2b_message"("message_number");

-- CreateIndex
CREATE UNIQUE INDEX "icsr_e2b_message_superseded_by_id_key" ON "icsr_e2b_message"("superseded_by_id");

-- CreateIndex
CREATE INDEX "icsr_e2b_message_status_idx" ON "icsr_e2b_message"("status");

-- CreateIndex
CREATE INDEX "icsr_e2b_message_case_version_id_idx" ON "icsr_e2b_message"("case_version_id");

-- CreateIndex
CREATE INDEX "icsr_e2b_ack_message_id_idx" ON "icsr_e2b_ack"("message_id");

-- CreateIndex
CREATE INDEX "icsr_sdea_terms_partner_id_effective_from_idx" ON "icsr_sdea_terms"("partner_id", "effective_from");

-- CreateIndex
CREATE INDEX "icsr_partner_exchange_partner_id_direction_idx" ON "icsr_partner_exchange"("partner_id", "direction");

-- CreateIndex
CREATE INDEX "meddra_llt_version_pt_code_idx" ON "meddra_llt"("version", "pt_code");

-- AddForeignKey
ALTER TABLE "icsr_case_version" ADD CONSTRAINT "icsr_case_version_rsi_version_id_fkey" FOREIGN KEY ("rsi_version_id") REFERENCES "icsr_reference_safety_info"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_rsi_term" ADD CONSTRAINT "icsr_rsi_term_rsi_id_fkey" FOREIGN KEY ("rsi_id") REFERENCES "icsr_reference_safety_info"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_expectedness" ADD CONSTRAINT "icsr_expectedness_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_expectedness" ADD CONSTRAINT "icsr_expectedness_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "icsr_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_expectedness" ADD CONSTRAINT "icsr_expectedness_reaction_id_fkey" FOREIGN KEY ("reaction_id") REFERENCES "icsr_reaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_expectedness" ADD CONSTRAINT "icsr_expectedness_rsi_id_fkey" FOREIGN KEY ("rsi_id") REFERENCES "icsr_reference_safety_info"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_other_identifier" ADD CONSTRAINT "icsr_other_identifier_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_linked_report" ADD CONSTRAINT "icsr_linked_report_from_case_id_fkey" FOREIGN KEY ("from_case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_linked_report" ADD CONSTRAINT "icsr_linked_report_to_case_id_fkey" FOREIGN KEY ("to_case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_duplicate_candidate" ADD CONSTRAINT "icsr_duplicate_candidate_intake_id_fkey" FOREIGN KEY ("intake_id") REFERENCES "icsr_intake"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_duplicate_candidate" ADD CONSTRAINT "icsr_duplicate_candidate_case_a_id_fkey" FOREIGN KEY ("case_a_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_duplicate_candidate" ADD CONSTRAINT "icsr_duplicate_candidate_case_b_id_fkey" FOREIGN KEY ("case_b_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_duplicate_candidate" ADD CONSTRAINT "icsr_duplicate_candidate_master_case_id_fkey" FOREIGN KEY ("master_case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_reportability_decision" ADD CONSTRAINT "icsr_reportability_decision_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_follow_up_request" ADD CONSTRAINT "icsr_follow_up_request_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_superseded_by_id_fkey" FOREIGN KEY ("superseded_by_id") REFERENCES "icsr_e2b_message"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_e2b_ack" ADD CONSTRAINT "icsr_e2b_ack_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "icsr_e2b_message"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_partner_exchange" ADD CONSTRAINT "icsr_partner_exchange_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "icsr_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_partner_exchange" ADD CONSTRAINT "icsr_partner_exchange_case_version_id_fkey" FOREIGN KEY ("case_version_id") REFERENCES "icsr_case_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icsr_partner_exchange" ADD CONSTRAINT "icsr_partner_exchange_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "icsr_e2b_message"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meddra_llt" ADD CONSTRAINT "meddra_llt_version_fkey" FOREIGN KEY ("version") REFERENCES "meddra_version"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meddra_pt" ADD CONSTRAINT "meddra_pt_version_fkey" FOREIGN KEY ("version") REFERENCES "meddra_version"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═══════════════════════════════════════════════════════════════════════════
-- Partie 2 — SQL brut (03_plan_agents.md §8.7)
-- ═══════════════════════════════════════════════════════════════════════════

-- 2.1 Clés étrangères vers core.prisma (suffixe _xfk : absentes du schéma Prisma)
ALTER TABLE "icsr_reference_safety_info" ADD CONSTRAINT "icsr_reference_safety_info_product_id_xfk"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_reference_safety_info" ADD CONSTRAINT "icsr_reference_safety_info_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_reference_safety_info" ADD CONSTRAINT "icsr_reference_safety_info_approved_signature_id_xfk"
    FOREIGN KEY ("approved_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_expectedness" ADD CONSTRAINT "icsr_expectedness_assessed_by_id_xfk"
    FOREIGN KEY ("assessed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_duplicate_candidate" ADD CONSTRAINT "icsr_duplicate_candidate_decided_by_id_xfk"
    FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_reportability_decision" ADD CONSTRAINT "icsr_reportability_decision_partner_id_xfk"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_reportability_decision" ADD CONSTRAINT "icsr_reportability_decision_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_reportability_decision" ADD CONSTRAINT "icsr_reportability_decision_decided_by_id_xfk"
    FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_follow_up_request" ADD CONSTRAINT "icsr_follow_up_request_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_partner_id_xfk"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_xml_attachment_id_xfk"
    FOREIGN KEY ("xml_attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_submission_signature_id_xfk"
    FOREIGN KEY ("submission_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_submission_id_xfk"
    FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_generated_by_id_xfk"
    FOREIGN KEY ("generated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_e2b_ack" ADD CONSTRAINT "icsr_e2b_ack_ack_attachment_id_xfk"
    FOREIGN KEY ("ack_attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_sdea_terms" ADD CONSTRAINT "icsr_sdea_terms_partner_id_xfk"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_sdea_terms" ADD CONSTRAINT "icsr_sdea_terms_agreement_document_id_xfk"
    FOREIGN KEY ("agreement_document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_partner_exchange" ADD CONSTRAINT "icsr_partner_exchange_partner_id_xfk"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_partner_reconciliation" ADD CONSTRAINT "icsr_partner_reconciliation_partner_id_xfk"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_partner_reconciliation" ADD CONSTRAINT "icsr_partner_reconciliation_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "meddra_version" ADD CONSTRAINT "meddra_version_activated_signature_id_xfk"
    FOREIGN KEY ("activated_signature_id") REFERENCES "signatures"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2.2 Contrôles (Prisma ignore les CHECK)
ALTER TABLE "icsr_reference_safety_info" ADD CONSTRAINT "icsr_rsi_status_chk"
    CHECK ("status" IN ('draft', 'active', 'retired'));
ALTER TABLE "icsr_reference_safety_info" ADD CONSTRAINT "icsr_rsi_period_chk"
    CHECK ("effective_to" IS NULL OR "effective_to" > "effective_from");
ALTER TABLE "icsr_reference_safety_info" ADD CONSTRAINT "icsr_rsi_active_signed_chk"
    CHECK ("status" = 'draft' OR ("approved_signature_id" IS NOT NULL AND "activated_at" IS NOT NULL));
ALTER TABLE "icsr_expectedness" ADD CONSTRAINT "icsr_expectedness_rationale_chk"
    CHECK ("expected" = "system_proposal" OR length(btrim(coalesce("rationale", ''))) > 0);
ALTER TABLE "icsr_linked_report" ADD CONSTRAINT "icsr_linked_report_type_chk"
    CHECK ("link_type" IN ('parent_child', 'same_patient', 'other') AND ("to_case_id" IS NOT NULL OR "external_id" IS NOT NULL));
ALTER TABLE "icsr_duplicate_candidate" ADD CONSTRAINT "icsr_duplicate_candidate_score_chk"
    CHECK ("score" BETWEEN 0 AND 100);
ALTER TABLE "icsr_duplicate_candidate" ADD CONSTRAINT "icsr_duplicate_candidate_decision_chk"
    CHECK ("decision" = 'pending' OR ("decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL));
ALTER TABLE "icsr_reportability_decision" ADD CONSTRAINT "icsr_reportability_decision_rule_chk"
    CHECK (("rule_code" IS NULL OR "rule_code" ~ '^M1_[A-Z0-9_]+$') AND ("required" = false OR "rule_code" IS NOT NULL)
       AND ("destination" <> 'LICENSOR' OR "partner_id" IS NOT NULL));
ALTER TABLE "icsr_follow_up_request" ADD CONSTRAINT "icsr_follow_up_request_chk"
    CHECK ("channel" IN ('email', 'phone', 'mail', 'partner') AND "attempt_no" >= 1
       -- Arrêt justifié (REQ-M1-014) : une demande close a une réponse ou un motif d'arrêt.
       AND ("status" <> 'closed' OR "stop_reason" IS NOT NULL OR "answered_at" IS NOT NULL));
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_sha_chk"
    CHECK ("xml_sha256" IS NULL OR "xml_sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_destination_chk"
    CHECK ("destination" <> 'LICENSOR' OR "partner_id" IS NOT NULL);
-- approved_for_submission et au-delà exigent la signature « submitted » (§3.4, INT-04)
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_signed_chk"
    CHECK ("status" IN ('generated', 'validation_failed', 'valid', 'superseded') OR "submission_signature_id" IS NOT NULL);
ALTER TABLE "icsr_sdea_terms" ADD CONSTRAINT "icsr_sdea_terms_chk"
    CHECK ("day_type" IN ('calendar', 'business')
       AND "exchange_format" IN ('e2b_r3', 'e2b_r2', 'cioms', 'line_listing')
       AND "literature_owner" IN ('biomed', 'partner')
       AND "reconciliation_frequency" IN ('monthly', 'quarterly')
       AND "hc_submitter" = 'biomed'
       AND "inbound_serious_days" >= 0 AND "inbound_non_serious_days" >= 0
       AND "outbound_serious_days" >= 0 AND "outbound_non_serious_days" >= 0
       AND ("effective_to" IS NULL OR "effective_to" > "effective_from"));
ALTER TABLE "icsr_partner_exchange" ADD CONSTRAINT "icsr_partner_exchange_method_chk"
    CHECK ("method" IN ('e2b', 'cioms', 'secure_email', 'portal', 'sftp'));
ALTER TABLE "icsr_partner_reconciliation" ADD CONSTRAINT "icsr_partner_reconciliation_chk"
    CHECK ("status" IN ('open', 'resolved') AND "period_end" > "period_start");
ALTER TABLE "meddra_version" ADD CONSTRAINT "meddra_version_format_chk"
    CHECK ("version" ~ '^[0-9]{1,2}\.[0-9]$' AND ("active" = false OR "activated_signature_id" IS NOT NULL));
ALTER TABLE "meddra_term_name" ADD CONSTRAINT "meddra_term_name_level_chk"
    CHECK ("level" IN ('hlt', 'hlgt', 'soc', 'smq'));
ALTER TABLE "meddra_smq_content" ADD CONSTRAINT "meddra_smq_content_scope_chk"
    CHECK ("scope" IN ('narrow', 'broad'));

-- 2.3 Une seule version MedDRA active (REQ-M1-020). Déclencheur : Prisma 6 ne représente pas
--     les index partiels.
CREATE FUNCTION "meddra_version_single_active"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."active" AND EXISTS (
        SELECT 1 FROM "meddra_version" WHERE "active" AND "version" <> NEW."version"
    ) THEN
        RAISE EXCEPTION 'BIOVIGIL_M1_MEDDRA_ACTIVE: une seule version MedDRA active'
            USING ERRCODE = '23505', HINT = 'Désactiver la version courante dans la même transaction.';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER "meddra_version_single_active" BEFORE INSERT OR UPDATE ON "meddra_version"
    FOR EACH ROW EXECUTE FUNCTION "meddra_version_single_active"();

-- 2.4 Immuabilité : caractère prévu et décisions de déclarabilité d'une version verrouillée
--     (fonction icsr_version_child_guard du lot M1-03). Les messages E2B évoluent après le
--     verrouillage (envoi, ACK) : leur machine à états est gardée par le service.
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['icsr_expectedness', 'icsr_reportability_decision'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "icsr_version_child_guard"(%L)',
            t || '_version_lock', t, 'version');
    END LOOP;
END;
$$;

-- 2.5 Aucune suppression physique des enregistrements réglementés d'échange (ACK, messages,
--     échanges, réconciliations, ententes, RSI) ; TRUNCATE interdit sur toutes les tables du lot.
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['icsr_e2b_message', 'icsr_e2b_ack', 'icsr_partner_exchange',
        'icsr_partner_reconciliation', 'icsr_sdea_terms', 'icsr_reference_safety_info',
        'icsr_reportability_decision', 'icsr_follow_up_request', 'icsr_duplicate_candidate',
        'icsr_other_identifier', 'icsr_linked_report', 'meddra_version'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_delete', t);
        EXECUTE format('REVOKE DELETE ON %I FROM biovigil_app', t);
    END LOOP;
    FOREACH t IN ARRAY ARRAY['icsr_e2b_message', 'icsr_e2b_ack', 'icsr_partner_exchange',
        'icsr_partner_reconciliation', 'icsr_sdea_terms', 'icsr_reference_safety_info', 'icsr_rsi_term',
        'icsr_expectedness', 'icsr_reportability_decision', 'icsr_follow_up_request',
        'icsr_duplicate_candidate', 'icsr_other_identifier', 'icsr_linked_report', 'meddra_version',
        'meddra_llt', 'meddra_pt', 'meddra_hierarchy', 'meddra_term_name', 'meddra_smq_content'] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "biovigil_forbid_modification"()',
            t || '_no_truncate', t);
        EXECUTE format('REVOKE TRUNCATE ON %I FROM biovigil_app', t);
    END LOOP;
END;
$$;

-- 2.6 Termes d'une RSI active : figés (une nouvelle RSI versionnée remplace l'ancienne).
CREATE FUNCTION "icsr_rsi_term_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_rsi uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD."rsi_id" ELSE NEW."rsi_id" END;
BEGIN
    IF EXISTS (SELECT 1 FROM "icsr_reference_safety_info" WHERE "id" = v_rsi AND "status" <> 'draft')
       OR (TG_OP = 'UPDATE' AND EXISTS (
           SELECT 1 FROM "icsr_reference_safety_info" WHERE "id" = OLD."rsi_id" AND "status" <> 'draft')) THEN
        RAISE EXCEPTION 'BIOVIGIL_M1_IMMUTABLE: termes d''une RSI activée (écriture refusée)'
            USING ERRCODE = 'P0001', HINT = 'Créer une nouvelle RSI (monographie versionnée).';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER "icsr_rsi_term_guard" BEFORE INSERT OR UPDATE OR DELETE ON "icsr_rsi_term"
    FOR EACH ROW EXECUTE FUNCTION "icsr_rsi_term_guard"();

-- M1 fin 2 : persistance des doublons (M1-18), suivis (M1-25), échanges et réconciliations
-- (M1-29), mode dégradé (M1-37) et index AER de l'extrait Canada Vigilance (M1-16). Aucune table
-- d'un autre module n'est modifiée.

-- AlterTable
ALTER TABLE "icsr_duplicate_candidate" ADD COLUMN     "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "first_approval" JSONB;

-- AlterTable
ALTER TABLE "icsr_follow_up_request" ADD COLUMN     "language" TEXT NOT NULL DEFAULT 'fr',
ADD COLUMN     "template_key" TEXT NOT NULL DEFAULT 'standard';

-- AlterTable
ALTER TABLE "icsr_partner_exchange" ADD COLUMN     "transfer_authorization_id" UUID;

-- AlterTable
ALTER TABLE "icsr_partner_reconciliation" ADD COLUMN     "signature_id" UUID,
ADD COLUMN     "signed_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "icsr_degraded_episode" (
    "id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "ended_at" TIMESTAMPTZ(6),
    "reason" TEXT NOT NULL,
    "drill" BOOLEAN NOT NULL DEFAULT false,
    "declared_by_id" UUID NOT NULL,

    CONSTRAINT "icsr_degraded_episode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_degraded_entry" (
    "id" UUID NOT NULL,
    "episode_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "intake_id" UUID,
    "case_id" UUID,
    "real_at" TIMESTAMPTZ(6) NOT NULL,
    "entered_at" TIMESTAMPTZ(6) NOT NULL,
    "channel" TEXT NOT NULL,
    "tracking_ref" TEXT,
    "task_id" UUID,

    CONSTRAINT "icsr_degraded_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icsr_cv_aer" (
    "aer_number" TEXT NOT NULL,
    "run_id" UUID NOT NULL,

    CONSTRAINT "icsr_cv_aer_pkey" PRIMARY KEY ("aer_number")
);

-- CreateIndex
CREATE INDEX "icsr_degraded_entry_episode_id_idx" ON "icsr_degraded_entry"("episode_id");

-- AddForeignKey
ALTER TABLE "icsr_degraded_entry" ADD CONSTRAINT "icsr_degraded_entry_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "icsr_degraded_episode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


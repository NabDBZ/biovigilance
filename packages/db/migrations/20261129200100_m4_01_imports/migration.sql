-- Migration du lot M4-01 : imports de stocks, ventes, clients et prévisions (M4 §5, §11.3) (propriété M4).
-- Partie 1 générée par `prisma migrate diff` après rebasage sur main (instructions M4 seulement) ;
-- partie 2 en SQL brut : clés étrangères vers core, contrôles, immuabilité.

-- CreateEnum
CREATE TYPE "M4ImportKind" AS ENUM ('inventory_snapshot', 'stock_movements', 'sales', 'customers', 'licensor_supply', 'demand_forecast', 'backorders');

-- CreateEnum
CREATE TYPE "M4ImportSource" AS ENUM ('erp_api', 'sftp_file', 'manual_upload');

-- CreateEnum
CREATE TYPE "M4ImportStatus" AS ENUM ('received', 'validating', 'rejected', 'accepted', 'superseded');

-- CreateEnum
CREATE TYPE "M4CustomerType" AS ENUM ('wholesaler', 'licensed_dealer', 'pharmacy', 'hospital', 'practitioner', 'exempted_person', 'minister', 'public_lab', 'licensor', 'other');

-- CreateEnum
CREATE TYPE "M4MovementType" AS ENUM ('receipt', 'import', 'sale', 'export', 'return_in', 'return_out', 'destruction', 'loss_explained', 'loss_unexplained', 'theft', 'adjustment', 'sample', 'quarantine_in', 'quarantine_out', 'transfer_out', 'transfer_in');

-- CreateTable
CREATE TABLE "m4_import_batch" (
    "id" UUID NOT NULL,
    "kind" "M4ImportKind" NOT NULL,
    "source" "M4ImportSource" NOT NULL,
    "schema_version" TEXT NOT NULL,
    "file_ref" TEXT,
    "sha256" TEXT NOT NULL,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "period_closed" BOOLEAN NOT NULL DEFAULT false,
    "facility_licence_id" UUID,
    "row_count" INTEGER NOT NULL,
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "warning_count" INTEGER NOT NULL DEFAULT 0,
    "status" "M4ImportStatus" NOT NULL DEFAULT 'received',
    "submitted_by_id" UUID NOT NULL,
    "accepted_by_id" UUID,
    "accepted_at" TIMESTAMPTZ(6),
    "supersedes_id" UUID,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "m4_import_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_import_error" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "row_number" INTEGER NOT NULL,
    "field" TEXT,
    "code" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "message" TEXT NOT NULL,

    CONSTRAINT "m4_import_error_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_customer" (
    "id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "type" "M4CustomerType" NOT NULL,
    "legal_name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "province" CHAR(2) NOT NULL,
    "rsd_licence_number" TEXT,
    "professional_licence_no" TEXT,
    "contact_name" TEXT,
    "contact_email" TEXT,
    "recall_contact_email" TEXT,
    "ramq_wholesaler" BOOLEAN NOT NULL DEFAULT false,
    "last_verified_at" TIMESTAMPTZ(6),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_reason" TEXT,

    CONSTRAINT "m4_customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_lot" (
    "id" UUID NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "lot_number" TEXT NOT NULL,
    "manufactured_at" DATE,
    "expires_at" DATE NOT NULL,
    "licensor_partner_id" UUID,
    "qty_manufactured_or_imported" INTEGER,

    CONSTRAINT "m4_lot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_stock_movement" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "erp_movement_id" TEXT NOT NULL,
    "type" "M4MovementType" NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "facility_licence_id" UUID,
    "lot_id" UUID NOT NULL,
    "location" TEXT NOT NULL DEFAULT 'available',
    "qty_units" INTEGER NOT NULL,
    "qty_base" DECIMAL(18,6),
    "customer_id" UUID,
    "is_sample" BOOLEAN NOT NULL DEFAULT false,
    "document_ref" TEXT,
    "written_order_ref" TEXT,
    "written_order_date" DATE,
    "correction_of_id" UUID,

    CONSTRAINT "m4_stock_movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_inventory_snapshot" (
    "id" UUID NOT NULL,
    "batch_id" UUID,
    "facility_licence_id" UUID,
    "as_of" TIMESTAMPTZ(6) NOT NULL,
    "is_physical_count" BOOLEAN NOT NULL DEFAULT false,
    "counted_by_id" UUID,
    "verified_by_id" UUID,
    "signed_doc_version_id" UUID,

    CONSTRAINT "m4_inventory_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_inventory_line" (
    "id" UUID NOT NULL,
    "snapshot_id" UUID NOT NULL,
    "lot_id" UUID NOT NULL,
    "location" TEXT NOT NULL,
    "qty_theoretical" INTEGER,
    "qty_physical" INTEGER,
    "qty_base" DECIMAL(18,6),

    CONSTRAINT "m4_inventory_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_supply_forecast" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "licensor_partner_id" UUID NOT NULL,
    "expected_receipt_week" DATE NOT NULL,
    "qty_units" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "delay_reason" TEXT,

    CONSTRAINT "m4_supply_forecast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_demand_forecast" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "week_start" DATE NOT NULL,
    "qty_units" INTEGER NOT NULL,

    CONSTRAINT "m4_demand_forecast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m4_backorder" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "as_of" DATE NOT NULL,
    "product_presentation_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "qty_units_backordered" INTEGER NOT NULL,
    "order_date" DATE NOT NULL,

    CONSTRAINT "m4_backorder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m4_import_batch_sha256_key" ON "m4_import_batch"("sha256");

-- CreateIndex
CREATE INDEX "m4_import_batch_kind_period_end_idx" ON "m4_import_batch"("kind", "period_end");

-- CreateIndex
CREATE INDEX "m4_import_error_batch_id_idx" ON "m4_import_error"("batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "m4_customer_external_id_key" ON "m4_customer"("external_id");

-- CreateIndex
CREATE UNIQUE INDEX "m4_lot_product_presentation_id_lot_number_key" ON "m4_lot"("product_presentation_id", "lot_number");

-- CreateIndex
CREATE INDEX "m4_stock_movement_lot_id_occurred_at_idx" ON "m4_stock_movement"("lot_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "m4_stock_movement_erp_movement_id_type_key" ON "m4_stock_movement"("erp_movement_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "m4_inventory_line_snapshot_id_lot_id_location_key" ON "m4_inventory_line"("snapshot_id", "lot_id", "location");

-- CreateIndex
CREATE UNIQUE INDEX "m4_demand_forecast_product_presentation_id_week_start_batch_key" ON "m4_demand_forecast"("product_presentation_id", "week_start", "batch_id");

-- CreateIndex
CREATE INDEX "m4_backorder_product_presentation_id_as_of_idx" ON "m4_backorder"("product_presentation_id", "as_of");

-- AddForeignKey
ALTER TABLE "m4_import_error" ADD CONSTRAINT "m4_import_error_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "m4_import_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m4_inventory_line" ADD CONSTRAINT "m4_inventory_line_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "m4_inventory_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════ Partie 2 (SQL brut) : clés étrangères, immuabilité ═════════════

-- 2.1 Clés étrangères vers core.prisma (aucune relation Prisma, décision M4-00 (e)). Suffixe « _xfk ».
ALTER TABLE "m4_import_batch" ADD CONSTRAINT "m4_import_batch_facility_licence_id_xfk"
    FOREIGN KEY ("facility_licence_id") REFERENCES "regulatory_authorizations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_import_batch" ADD CONSTRAINT "m4_import_batch_submitted_by_id_xfk"
    FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_import_batch" ADD CONSTRAINT "m4_import_batch_accepted_by_id_xfk"
    FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_lot" ADD CONSTRAINT "m4_lot_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_lot" ADD CONSTRAINT "m4_lot_licensor_partner_id_xfk"
    FOREIGN KEY ("licensor_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_stock_movement" ADD CONSTRAINT "m4_stock_movement_facility_licence_id_xfk"
    FOREIGN KEY ("facility_licence_id") REFERENCES "regulatory_authorizations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_inventory_snapshot" ADD CONSTRAINT "m4_inventory_snapshot_facility_licence_id_xfk"
    FOREIGN KEY ("facility_licence_id") REFERENCES "regulatory_authorizations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_inventory_snapshot" ADD CONSTRAINT "m4_inventory_snapshot_counted_by_id_xfk"
    FOREIGN KEY ("counted_by_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_inventory_snapshot" ADD CONSTRAINT "m4_inventory_snapshot_verified_by_id_xfk"
    FOREIGN KEY ("verified_by_id") REFERENCES "persons"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_inventory_snapshot" ADD CONSTRAINT "m4_inventory_snapshot_signed_doc_version_id_xfk"
    FOREIGN KEY ("signed_doc_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_supply_forecast" ADD CONSTRAINT "m4_supply_forecast_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_supply_forecast" ADD CONSTRAINT "m4_supply_forecast_licensor_partner_id_xfk"
    FOREIGN KEY ("licensor_partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_demand_forecast" ADD CONSTRAINT "m4_demand_forecast_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_backorder" ADD CONSTRAINT "m4_backorder_product_presentation_id_xfk"
    FOREIGN KEY ("product_presentation_id") REFERENCES "product_presentations"("id") ON DELETE RESTRICT;

-- 2.2 Clés étrangères internes à M4 sans relation Prisma (suffixe « _xfk », toléré par le test de dérive).
ALTER TABLE "m4_import_batch" ADD CONSTRAINT "m4_import_batch_supersedes_id_xfk"
    FOREIGN KEY ("supersedes_id") REFERENCES "m4_import_batch"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_stock_movement" ADD CONSTRAINT "m4_stock_movement_batch_id_xfk"
    FOREIGN KEY ("batch_id") REFERENCES "m4_import_batch"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_stock_movement" ADD CONSTRAINT "m4_stock_movement_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_stock_movement" ADD CONSTRAINT "m4_stock_movement_customer_id_xfk"
    FOREIGN KEY ("customer_id") REFERENCES "m4_customer"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_stock_movement" ADD CONSTRAINT "m4_stock_movement_correction_of_id_xfk"
    FOREIGN KEY ("correction_of_id") REFERENCES "m4_stock_movement"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_inventory_snapshot" ADD CONSTRAINT "m4_inventory_snapshot_batch_id_xfk"
    FOREIGN KEY ("batch_id") REFERENCES "m4_import_batch"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_inventory_line" ADD CONSTRAINT "m4_inventory_line_lot_id_xfk"
    FOREIGN KEY ("lot_id") REFERENCES "m4_lot"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_supply_forecast" ADD CONSTRAINT "m4_supply_forecast_batch_id_xfk"
    FOREIGN KEY ("batch_id") REFERENCES "m4_import_batch"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_demand_forecast" ADD CONSTRAINT "m4_demand_forecast_batch_id_xfk"
    FOREIGN KEY ("batch_id") REFERENCES "m4_import_batch"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_backorder" ADD CONSTRAINT "m4_backorder_batch_id_xfk"
    FOREIGN KEY ("batch_id") REFERENCES "m4_import_batch"("id") ON DELETE RESTRICT;
ALTER TABLE "m4_backorder" ADD CONSTRAINT "m4_backorder_customer_id_xfk"
    FOREIGN KEY ("customer_id") REFERENCES "m4_customer"("id") ON DELETE RESTRICT;

-- 2.3 Contrôles.
ALTER TABLE "m4_stock_movement" ADD CONSTRAINT "m4_stock_movement_qty_nonzero_chk" CHECK ("qty_units" <> 0);
ALTER TABLE "m4_import_batch" ADD CONSTRAINT "m4_import_batch_period_chk" CHECK ("period_start" <= "period_end");
ALTER TABLE "m4_import_batch" ADD CONSTRAINT "m4_import_batch_sha256_chk" CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "m4_import_error" ADD CONSTRAINT "m4_import_error_severity_chk" CHECK ("severity" IN ('blocking', 'warning'));

-- 2.4 Immuabilité (M4 §5, §12-4) : aucun UPDATE ni DELETE sur les mouvements et les erreurs ;
-- sur un lot d'import, seuls le statut, l'acceptation et les compteurs changent ; aucun DELETE.
CREATE FUNCTION "m4_refuse_change"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'M4_IMMUTABLE: % sur % refusé (correction par mouvement inverse)', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER "m4_stock_movement_immutable" BEFORE UPDATE OR DELETE ON "m4_stock_movement"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_change"();
CREATE TRIGGER "m4_import_error_immutable" BEFORE UPDATE OR DELETE ON "m4_import_error"
    FOR EACH ROW EXECUTE FUNCTION "m4_refuse_change"();

CREATE FUNCTION "m4_import_batch_guard"() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'M4_IMMUTABLE: DELETE sur m4_import_batch refusé' USING ERRCODE = 'P0001';
    END IF;
    IF (NEW.id, NEW.kind, NEW.source, NEW.schema_version, NEW.file_ref, NEW.sha256, NEW.period_start,
        NEW.period_end, NEW.period_closed, NEW.facility_licence_id, NEW.row_count, NEW.submitted_by_id,
        NEW.supersedes_id, NEW.received_at)
       IS DISTINCT FROM
       (OLD.id, OLD.kind, OLD.source, OLD.schema_version, OLD.file_ref, OLD.sha256, OLD.period_start,
        OLD.period_end, OLD.period_closed, OLD.facility_licence_id, OLD.row_count, OLD.submitted_by_id,
        OLD.supersedes_id, OLD.received_at) THEN
        RAISE EXCEPTION 'M4_IMMUTABLE: seuls le statut et l''acceptation d''un lot d''import changent'
            USING ERRCODE = 'P0001';
    END IF;
    IF OLD.status IN ('rejected', 'superseded') AND NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'M4_IMMUTABLE: lot % à l''état final %', OLD.id, OLD.status USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "m4_import_batch_guarded" BEFORE UPDATE OR DELETE ON "m4_import_batch"
    FOR EACH ROW EXECUTE FUNCTION "m4_import_batch_guard"();

-- M1-27 (intégration D2) : messages E2B et accusés reliés aux fichiers WORM et à la version de
-- document remise à M6, échéance de 15 jours conservée sur le message.
--
-- * `xml_attachment_id` et `ack_attachment_id` désignent un fichier stocké (`file_objects`, WORM) :
--   le socle n'expose pas d'API d'« attachments » ; M6 transmet l'accusé par son fichier.
-- * `document_version_id` : version de document M0 (rendition « original ») remise à
--   `POST /api/v1/m6/submissions` (INT-02).
-- * `deadline_id` : échéance réglementaire marquée `met` à l'ACK (INT-03).

ALTER TABLE "icsr_e2b_message" DROP CONSTRAINT "icsr_e2b_message_xml_attachment_id_xfk";
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_xml_attachment_id_xfk"
    FOREIGN KEY ("xml_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "icsr_e2b_ack" DROP CONSTRAINT "icsr_e2b_ack_ack_attachment_id_xfk";
ALTER TABLE "icsr_e2b_ack" ADD CONSTRAINT "icsr_e2b_ack_ack_attachment_id_xfk"
    FOREIGN KEY ("ack_attachment_id") REFERENCES "file_objects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "icsr_e2b_message" ADD COLUMN "document_version_id" UUID;
ALTER TABLE "icsr_e2b_message" ADD COLUMN "deadline_id" UUID;
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_document_version_id_xfk"
    FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "icsr_e2b_message" ADD CONSTRAINT "icsr_e2b_message_deadline_id_xfk"
    FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ACK : réception officielle portée par M6 (preuve INT-03) et un seul enregistrement par fichier.
ALTER TABLE "icsr_e2b_ack" ADD COLUMN "hc_official_receipt_at" TIMESTAMPTZ(6);
CREATE UNIQUE INDEX "icsr_e2b_ack_ack_attachment_id_key" ON "icsr_e2b_ack"("ack_attachment_id");

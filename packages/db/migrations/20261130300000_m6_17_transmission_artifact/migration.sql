-- Migration du lot M6-17 : pièce générée d'un envoi hors CESG (.eml, page de garde de télécopie),
-- objet WORM référencé par la transmission (propriété M6). Ajout seulement.

-- AlterTable
ALTER TABLE "m6_transmission" ADD COLUMN "artifact_ref" TEXT,
ADD COLUMN "artifact_sha256" CHAR(64);

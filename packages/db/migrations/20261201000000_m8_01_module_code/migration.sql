-- M8-01 (DC-M8-01) : code de module m8 dans l'énumération commune ModuleCode (échéance
-- M8_EXEC_MONTHLY_REPORT, documents et audit du module M8). Ajout seulement ; aucune table modifiée.
ALTER TYPE "ModuleCode" ADD VALUE IF NOT EXISTS 'm8';

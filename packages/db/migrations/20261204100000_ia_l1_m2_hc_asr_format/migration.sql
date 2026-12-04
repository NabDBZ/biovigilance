-- IA-01 lot L1 (demande de contrat 2026-12-04-ia-l1-contrats) : format `hc_asr` du RSA au format
-- Santé Canada de Biomed (gabarit TPL-M2-ASR-HC). Ajout seulement ; aucune table modifiée.
ALTER TYPE "M2ReportFormat" ADD VALUE IF NOT EXISTS 'hc_asr';

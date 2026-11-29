-- Migration du lot M5-28 (propriété M5) : prévision **saisie** d'un jalon, distincte de la
-- prévision **calculée** (`forecast_end_date` = max(prévision saisie, fin des prédécesseurs + décalage)).
ALTER TABLE "m5_milestone" ADD COLUMN "forecast_input_date" TIMESTAMPTZ(6);

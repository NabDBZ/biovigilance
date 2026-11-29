/**
 * Gabarit d'import des ventes `exposure_import_v1.csv` (M2 §11) : une ligne par DIN et par mois
 * (`AAAA-MM`), unités posologiques vendues ; `patients` et `prescriptions` facultatifs. Les
 * valeurs d'exemple sont fictives (DIN synthétiques 9999990x).
 *
 * @packageDocumentation
 */
export const EXPOSURE_CSV_TEMPLATE = [
  'din,month,units,patients,prescriptions',
  '99999901,2027-01,1200,,',
  '99999901,2027-02,1350,,',
  '',
].join('\n');

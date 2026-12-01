/**
 * Amorçage des classes de conservation de M0 pour la protection des renseignements personnels
 * (idempotent). La classe est créée **non approuvée** : l'AQ l'approuve par signature avant
 * qu'elle soit en vigueur (REQ-M0-054).
 *
 * @packageDocumentation
 */
import type { PrismaClient } from '@prisma/client';
import { PRIVACY_INCIDENT_REGISTER_CLASS } from './retention-governance.js';

/** Insère `PRIVACY_INCIDENT_REGISTER` si elle n'existe pas ; retourne le nombre de lignes créées. */
export async function seedPrivacyRetentionClasses(db: PrismaClient): Promise<number> {
  const c = PRIVACY_INCIDENT_REGISTER_CLASS;
  const { count } = await db.retentionClass.createMany({
    data: [
      {
        code: c.code,
        version: c.version,
        titleFr: c.titleFr,
        titleEn: c.titleEn,
        legalBasis: c.legalBasis,
        trigger: c.trigger,
        durationYears: c.durationYears,
        endAction: c.endAction,
      },
    ],
    skipDuplicates: true,
  });
  return count;
}

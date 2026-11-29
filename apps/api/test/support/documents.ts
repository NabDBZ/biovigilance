/**
 * Données de référence synthétiques du dépôt documentaire : plan de classement, classe de
 * conservation (25 ans, RAD C.01.020, REQ-M0-042), politique de type SOP (plan de signatures,
 * numérotation), produit et présentation fictifs.
 */
import type { PrismaClient } from '@prisma/client';

/** Code du nœud de classement synthétique. */
export const NODE_CODE = 'PV-03-02';

/** Données de référence. */
export interface DocumentFixtures {
  productId: string;
  presentationId: string;
  din: string;
}

export async function seedDocumentFixtures(prisma: PrismaClient): Promise<DocumentFixtures> {
  await prisma.retentionClass.create({
    data: {
      code: 'PV_RECORDS_25Y',
      version: 1,
      titleFr: 'Dossiers de pharmacovigilance (25 ans)',
      titleEn: 'Pharmacovigilance records (25 years)',
      legalBasis: 'RAD C.01.020(2)',
      trigger: 'created',
      durationYears: 25,
      endAction: 'review',
    },
  });
  await prisma.classificationNode.create({
    data: {
      code: NODE_CODE,
      titleFr: 'Procédures de pharmacovigilance',
      titleEn: 'Pharmacovigilance procedures',
      defaultRetentionClass: 'PV_RECORDS_25Y',
      defaultConfidentiality: 'internal',
    },
  });
  await prisma.classificationNode.create({
    data: {
      code: 'PV-RESTR',
      titleFr: 'Dossiers PV restreints',
      titleEn: 'Restricted PV records',
      defaultRetentionClass: 'PV_RECORDS_25Y',
      defaultConfidentiality: 'confidential',
    },
  });
  await prisma.documentTypePolicy.create({
    data: {
      documentType: 'sop',
      requiredSteps: [
        { order: 1, meaning: 'reviewed', role: 'qa' },
        { order: 2, meaning: 'approved', role: 'pv_head' },
      ],
      numberingPattern: 'BIO-SOP-{area}-{seq:3}',
      defaultRetention: 'PV_RECORDS_25Y',
      periodicReviewMonths: 24,
    },
  });
  const product = await prisma.product.create({
    data: {
      brandName: 'Bio-Produit fictif ER',
      dosageForm: 'tablet_er',
      route: 'oral',
      status: 'marketed',
    },
  });
  const presentation = await prisma.productPresentation.create({
    data: { productId: product.id, strength: '36 mg', din: '99000001', dinStatus: 'marketed' },
  });
  return { productId: product.id, presentationId: presentation.id, din: '99000001' };
}

/** Contenu TipTap synthétique. */
export function sopContent(text: string) {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Objet' }] },
      { type: 'paragraph', content: [{ type: 'text', text }] },
    ],
  };
}

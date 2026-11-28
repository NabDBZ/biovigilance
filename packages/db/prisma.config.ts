// Configuration Prisma de @biovigil/db (Prisma 6.19, schéma multifichier).
// Le dossier `schema/` contient `core.prisma` (M0) et, plus tard, les fichiers `m<n>*.prisma` des modules.
// Les migrations vivent dans `migrations/` ; la première est `0001_core` (nom imposé par M0 §14, lot M0-04).
// Prisma ne charge pas `.env` quand ce fichier existe : DATABASE_URL vient de l'environnement (CI, turbo).
import path from 'node:path';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: path.join('schema'),
  migrations: { path: path.join('migrations') },
});

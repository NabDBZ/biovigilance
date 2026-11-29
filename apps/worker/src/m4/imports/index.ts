/**
 * Relève SFTP des fichiers d'import de M4 (lot M4-04 ; M4 §11.3 « Transport ») : toutes les
 * 15 minutes, la tâche liste `/inbound/m4/<kind>/`, associe chaque fichier à son manifeste
 * (`<nom>.manifest.json`) et le dépose dans M4 (même service que `POST /api/v1/m4/imports`). Un
 * fichier sans manifeste est laissé en place ; un fichier déposé est déplacé (archive).
 *
 * @packageDocumentation
 */
import { parseM4ImportFileName } from '@biovigil/contracts/m4';
import type { M4JobDef } from '../jobs.js';

/** Port SFTP (serveur hébergé au Canada) et dépôt dans M4. */
export interface M4ImportInboxPort {
  list(): Promise<string[]>;
  read(path: string): Promise<string>;
  archive(path: string): Promise<void>;
  submit(file: { name: string; content: string; manifest: string }): Promise<void>;
}

/** Tâche de relève (15 min). */
export function importPickupJob(port: M4ImportInboxPort): M4JobDef {
  return {
    name: 'imports-sftp-pickup',
    every: 15 * 60_000,
    processor: {
      async run() {
        const files = await port.list();
        let submitted = 0;
        let skipped = 0;
        for (const path of files) {
          const name = path.split('/').at(-1) ?? path;
          if (name.endsWith('.manifest.json') || !parseM4ImportFileName(name)) continue;
          const manifestPath = `${path}.manifest.json`;
          if (!files.includes(manifestPath)) {
            skipped += 1;
            continue;
          }
          await port.submit({
            name,
            content: await port.read(path),
            manifest: await port.read(manifestPath),
          });
          await port.archive(path);
          await port.archive(manifestPath);
          submitted += 1;
        }
        return { submitted, skipped };
      },
    },
  };
}

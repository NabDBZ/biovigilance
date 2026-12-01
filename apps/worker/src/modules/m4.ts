/**
 * Fabrique du module M4 dans le travailleur (`WORKER_MODULES`, lot M4-24) : file BullMQ
 * `m4-jobs` avec les tâches répétées de M4 — relances des destinataires de rappel (chaque heure),
 * prévision des pénuries (06 h 30 HE), rapport mensuel RSD (07 h 00 HE : inventaire le dernier
 * jour du mois, brouillon le 3) et relève des imports (15 min, si une boîte de dépôt est
 * configurée).
 *
 * Le travailleur ordonnance ; l'API de M4 exécute (`/api/v1/m4/jobs/...`) avec le compte de
 * service de M4 (`M4_API_BASE_URL`, `M4_WORKER_TOKEN` : jeton court du compte de service, jamais
 * dans le code). Non monté (`undefined`) sans ces deux variables. Boîte de dépôt :
 * `M4_IMPORT_INBOX_DIR` (doublure locale du serveur SFTP ; aucun adaptateur SFTP réel livré).
 *
 * @packageDocumentation
 */
import { mkdir, readFile, readdir, rename, stat } from 'node:fs/promises';
import { DirectoryImportInbox, HttpM4JobPorts, type M4InboxFs } from '../m4/http-ports.js';
import { importPickupJob } from '../m4/imports/index.js';
import { M4JobsQueue, M4_JOBS_QUEUE, type M4JobDef } from '../m4/jobs.js';
import { recallNoticeJob } from '../m4/recall-notices/index.js';
import { rsdMonthlyJob } from '../m4/rsd-monthly/index.js';
import { shortageForecastJob } from '../m4/shortage-forecast/index.js';
import type { WorkerModuleFactory } from './index.js';

/** Système de fichiers réel de la boîte de dépôt. */
export const nodeInboxFs: M4InboxFs = {
  readdir: (dir) => readdir(dir),
  readFile: (path) => readFile(path, 'utf8'),
  rename: (from, to) => rename(from, to),
  mkdir: async (dir) => {
    await mkdir(dir, { recursive: true });
  },
  isDirectory: async (path) => {
    try {
      return (await stat(path)).isDirectory();
    } catch {
      return false;
    }
  },
};

/** Tâches de M4 à partir de l'environnement (exposé pour les tests). */
export function m4WorkerJobs(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
  fs: M4InboxFs = nodeInboxFs,
): M4JobDef[] | undefined {
  const base = env.M4_API_BASE_URL;
  const token = env.M4_WORKER_TOKEN;
  if (!base || !token) return undefined;
  const ports = new HttpM4JobPorts(base, () => token, fetchImpl);
  const jobs: M4JobDef[] = [
    recallNoticeJob(ports),
    shortageForecastJob(ports),
    rsdMonthlyJob(ports),
  ];
  if (env.M4_IMPORT_INBOX_DIR) {
    jobs.push(importPickupJob(new DirectoryImportInbox(env.M4_IMPORT_INBOX_DIR, fs, ports)));
  }
  return jobs;
}

/** Fabrique de M4. */
export const m4WorkerModule: WorkerModuleFactory = (ctx) => {
  const jobs = m4WorkerJobs(ctx.env);
  if (!jobs) return undefined;
  const queue = new M4JobsQueue({
    jobs,
    connection: ctx.connection,
    queueName: `${ctx.queuePrefix}-${M4_JOBS_QUEUE}`,
    ...(ctx.onError ? { onError: ctx.onError } : {}),
  });
  return {
    name: 'm4',
    start: () => queue.start(),
    close: () => queue.close(),
  };
};

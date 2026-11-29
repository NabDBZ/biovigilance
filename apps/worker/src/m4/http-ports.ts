/**
 * Ports des tâches de M4 vers l'API (lot M4-24) : le travailleur ordonnance, l'API de M4 exécute
 * (`/api/v1/m4/jobs/...`, compte de service de M4, permission `m4.job.run`). Les imports relevés
 * sont déposés par `POST /api/v1/m4/imports` (multipart : fichier + manifeste). Aucune PII dans
 * les échanges (identifiants seulement).
 *
 * @packageDocumentation
 */
import type { M4ImportInboxPort } from './imports/index.js';
import type { M4PendingConsignee, M4RecallNoticePort } from './recall-notices/index.js';
import type { M4RsdMonthlyPort } from './rsd-monthly/index.js';
import type { M4ShortageForecastPort } from './shortage-forecast/index.js';

/** Erreur d'appel de l'API (statut HTTP seulement : aucune donnée de la réponse). */
export class M4ApiError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
  ) {
    super(`API M4 : ${path} → HTTP ${status}`);
    this.name = 'M4ApiError';
  }
}

/** Client HTTP des tâches de M4. */
export class HttpM4JobPorts
  implements M4RecallNoticePort, M4ShortageForecastPort, M4RsdMonthlyPort
{
  constructor(
    private readonly baseUrl: string,
    private readonly token: () => Promise<string> | string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl.replace(/\/$/, '')}/api/v1/m4${path}`;
    const res = await this.fetchImpl(url, {
      method,
      headers: {
        authorization: `Bearer ${await this.token()}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new M4ApiError(path, res.status);
    return (await res.json()) as T;
  }

  // Relances.
  pendingConsignees(): Promise<M4PendingConsignee[]> {
    return this.call('GET', '/jobs/recall-follow-ups');
  }
  async recordFollowUp(recallId: string, consigneeId: string, at: string): Promise<void> {
    await this.call('POST', '/jobs/recall-follow-ups', { recallId, consigneeId, at });
  }

  // Prévision.
  presentations(): Promise<string[]> {
    return this.call('GET', '/jobs/shortage-forecast');
  }
  async run(productPresentationId: string, today: string): Promise<boolean> {
    const r = await this.call<{ signal: boolean }>('POST', '/jobs/shortage-forecast', {
      productPresentationId,
      today,
    });
    return r.signal;
  }

  // Rapport mensuel RSD.
  facilities(): Promise<string[]> {
    return this.call('GET', '/jobs/rsd-monthly');
  }
  async scheduleMonthEndCount(facilityLicenceId: string, day: string): Promise<void> {
    await this.call('POST', '/jobs/rsd-monthly/month-end-count', { facilityLicenceId, day });
  }
  async generateDraft(facilityLicenceId: string, period: string): Promise<void> {
    await this.call('POST', '/jobs/rsd-monthly/draft', { facilityLicenceId, period });
  }

  /** Dépôt d'un fichier relevé (multipart, même service que l'écran E16). */
  async submitImport(file: { name: string; content: string; manifest: string }): Promise<void> {
    const form = new FormData();
    form.append('file', new Blob([file.content], { type: 'text/plain' }), file.name);
    form.append(
      'manifest',
      new Blob([file.manifest], { type: 'application/json' }),
      `${file.name}.manifest.json`,
    );
    const path = '/imports';
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, '')}/api/v1/m4${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await this.token()}` },
      body: form,
    });
    // 409 : lot déjà déposé (empreinte identique, dépôt idempotent).
    if (!res.ok && res.status !== 409) throw new M4ApiError(path, res.status);
  }
}

/** Système de fichiers minimal de la boîte de dépôt (doublure locale du serveur SFTP). */
export interface M4InboxFs {
  readdir(dir: string): Promise<string[]>;
  readFile(path: string): Promise<string>;
  rename(from: string, to: string): Promise<void>;
  mkdir(dir: string): Promise<void>;
  isDirectory(path: string): Promise<boolean>;
}

/**
 * Boîte de dépôt sur un répertoire (`<racine>/inbound/m4/<kind>/`) : doublure de développement du
 * serveur SFTP hébergé au Canada (adaptateur SFTP réel à fournir par l'exploitation). Un fichier
 * déposé est déplacé dans `<racine>/archive/m4/<kind>/`.
 */
export class DirectoryImportInbox implements M4ImportInboxPort {
  constructor(
    private readonly root: string,
    private readonly fs: M4InboxFs,
    private readonly submitter: Pick<HttpM4JobPorts, 'submitImport'>,
  ) {}

  async list(): Promise<string[]> {
    const base = `${this.root.replace(/\/$/, '')}/inbound/m4`;
    if (!(await this.fs.isDirectory(base))) return [];
    const out: string[] = [];
    for (const kind of (await this.fs.readdir(base)).sort()) {
      const dir = `${base}/${kind}`;
      if (!(await this.fs.isDirectory(dir))) continue;
      for (const name of (await this.fs.readdir(dir)).sort()) out.push(`${dir}/${name}`);
    }
    return out;
  }

  read(path: string): Promise<string> {
    return this.fs.readFile(path);
  }

  async archive(path: string): Promise<void> {
    const to = path.replace('/inbound/m4/', '/archive/m4/');
    await this.fs.mkdir(to.slice(0, to.lastIndexOf('/')));
    await this.fs.rename(path, to);
  }

  submit(file: { name: string; content: string; manifest: string }): Promise<void> {
    return this.submitter.submitImport(file);
  }
}

/**
 * Transactions simulées : un `TxClient` factice, des crochets après validation et après
 * annulation, et un verrou exclusif qui imite `pg_advisory_xact_lock(AUDIT_CHAIN_LOCK_KEY)`.
 *
 * Un `TxClient` inconnu (par exemple un client Prisma simulé par un module) est traité comme une
 * transaction déjà validée : les écritures sont immédiates.
 *
 * @packageDocumentation
 */
import type { RequestContext, TxClient, TxRequestContext } from '@biovigil/contracts';

/** Verrou exclusif asynchrone (FIFO). */
export class AsyncMutex {
  private tail: Promise<void> = Promise.resolve();

  /** Attend le verrou ; retourne la fonction qui le libère. */
  async acquire(): Promise<() => void> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => (release = resolve));
    const previous = this.tail;
    this.tail = previous.then(() => next);
    await previous;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        release();
      }
    };
  }
}

interface TxState {
  id: number;
  open: boolean;
  onCommit: (() => void | Promise<void>)[];
  onRollback: (() => void)[];
  onFinally: (() => void)[];
  locks: Set<object>;
}

/** Gestionnaire des transactions simulées. */
export class InMemoryTransactions {
  private readonly states = new WeakMap<object, TxState>();
  private counter = 0;

  /** Ouvre une transaction ; à valider par {@link commit} ou annuler par {@link rollback}. */
  begin(): TxClient {
    const id = ++this.counter;
    const tx = Object.freeze({ inMemoryTransaction: id }) as unknown as TxClient;
    this.states.set(tx as object, {
      id,
      open: true,
      onCommit: [],
      onRollback: [],
      onFinally: [],
      locks: new Set(),
    });
    return tx;
  }

  /** Vrai si la transaction a été ouverte par ce gestionnaire et n'est pas terminée. */
  isOpen(tx: TxClient | undefined): boolean {
    return tx !== undefined && this.states.get(tx as object)?.open === true;
  }

  /** Vrai si la transaction a été ouverte par ce gestionnaire (ouverte ou terminée). */
  isManaged(tx: TxClient | undefined): boolean {
    return tx !== undefined && this.states.has(tx as object);
  }

  private stateOf(tx: TxClient): TxState | undefined {
    return this.states.get(tx as object);
  }

  /**
   * Exécute `fn` dans une transaction. Si `ctx.tx` est déjà une transaction ouverte, `fn` s'y
   * joint (pas de transaction imbriquée).
   */
  async run<T>(ctx: RequestContext, fn: (ctx: TxRequestContext) => Promise<T>): Promise<T> {
    if (ctx.tx && this.isOpen(ctx.tx)) return fn(ctx as TxRequestContext);
    const tx = this.begin();
    let result: T;
    try {
      result = await fn({ ...ctx, tx });
    } catch (error) {
      this.rollback(tx);
      throw error;
    }
    await this.commit(tx);
    return result;
  }

  /** Valide : exécute les crochets `afterCommit` puis libère les verrous. */
  async commit(tx: TxClient): Promise<void> {
    const st = this.stateOf(tx);
    if (!st?.open) throw new Error('transaction déjà terminée');
    st.open = false;
    try {
      for (const cb of st.onCommit) await cb();
    } finally {
      this.finish(st);
    }
  }

  /** Annule : exécute les crochets `onRollback` (ordre inverse) puis libère les verrous. */
  rollback(tx: TxClient): void {
    const st = this.stateOf(tx);
    if (!st?.open) return;
    st.open = false;
    try {
      for (const cb of [...st.onRollback].reverse()) cb();
    } finally {
      this.finish(st);
    }
  }

  private finish(st: TxState): void {
    for (const cb of st.onFinally) cb();
    st.onFinally = [];
  }

  /** Après validation (immédiatement si la transaction n'est pas gérée ici). */
  async afterCommit(tx: TxClient, cb: () => void | Promise<void>): Promise<void> {
    const st = this.stateOf(tx);
    if (!st) {
      await cb();
      return;
    }
    if (!st.open) throw new Error('transaction déjà terminée');
    st.onCommit.push(cb);
  }

  /** En cas d'annulation (aucun effet si la transaction n'est pas gérée ici). */
  onRollback(tx: TxClient, cb: () => void): void {
    const st = this.stateOf(tx);
    if (st?.open) st.onRollback.push(cb);
  }

  /**
   * Verrou de transaction (équivalent de `pg_advisory_xact_lock`) : tenu jusqu'à la fin de la
   * transaction gérée, ou le temps de `fn` pour une transaction non gérée.
   */
  async withXactLock<T>(tx: TxClient, mutex: AsyncMutex, fn: () => Promise<T> | T): Promise<T> {
    const st = this.stateOf(tx);
    if (st && !st.open) throw new Error('transaction déjà terminée');
    if (!st) {
      const release = await mutex.acquire();
      try {
        return await fn();
      } finally {
        release();
      }
    }
    if (!st.locks.has(mutex)) {
      const release = await mutex.acquire();
      st.locks.add(mutex);
      st.onFinally.push(() => {
        st.locks.delete(mutex);
        release();
      });
    }
    return fn();
  }
}

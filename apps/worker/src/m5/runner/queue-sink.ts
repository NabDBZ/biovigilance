/**
 * Destination BullMQ des commandes de M5 : file `m5-api`, consommée par le module M5 de l'API.
 * Les tâches sont conservées tant que l'API ne les a pas traitées (montage dégradé de l'API : la
 * file s'accumule, rien n'est perdu).
 *
 * @packageDocumentation
 */
import { Queue, type ConnectionOptions } from 'bullmq';
import { M5_API_QUEUE, m5QueueName, type M5ApiCommand, type M5CommandSink } from './commands.js';

/** Commandes de M5 versées dans la file `m5-api`. */
export class BullCommandSink implements M5CommandSink {
  readonly queueName: string;
  private readonly queue: Queue<M5ApiCommand>;

  constructor(connection: ConnectionOptions, queuePrefix: string) {
    this.queueName = m5QueueName(queuePrefix, M5_API_QUEUE);
    this.queue = new Queue<M5ApiCommand>(this.queueName, { connection });
  }

  async send(command: M5ApiCommand): Promise<void> {
    await this.queue.add(command.kind, command, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    });
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}

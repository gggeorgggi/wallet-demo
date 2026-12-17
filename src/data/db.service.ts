import {
  Inject,
  Injectable,
  Logger,
  OnApplicationShutdown,
} from '@nestjs/common';
import {
  Pool,
  type PoolClient,
  type QueryResult,
  type QueryResultRow,
} from 'pg';
import { DB_POOL } from './db.provider.js';

/**
 * The connection a transaction runs on. Only `query` is exposed: the service
 * owns BEGIN, COMMIT, ROLLBACK and returning the connection to the pool.
 * Functions that must run inside a caller's transaction take this as a parameter.
 */
export type DbClient = Pick<PoolClient, 'query'>;

@Injectable()
export class DbService implements OnApplicationShutdown {
  private readonly logger = new Logger(DbService.name);

  constructor(@Inject(DB_POOL) private readonly pool: Pool) {}

  /** Runs one statement on any free connection. Not for use inside a transaction. */
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<R>> {
    return this.pool.query<R>(text, params);
  }

  /**
   * Runs the callback inside one transaction and returns its result.
   * Commits if the callback resolves; rolls back and rethrows if it throws.
   * Every statement in the callback must go through the `client` it receives:
   * a query through the service or the pool runs on another connection,
   * outside the transaction.
   */
  async transaction<T>(callback: (client: DbClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    // Set when the connection can no longer be trusted, so it is destroyed
    // instead of being handed to the next caller mid-transaction.
    let brokenConnection: Error | undefined;

    // While a connection is checked out, the pool no longer listens for its
    // errors. If PostgreSQL drops it mid-transaction (restart, failover, an
    // admin kill), the 'error' event would have no listener and end the process.
    const onConnectionError = (error: Error) => {
      brokenConnection = error;
      this.logger.error(`Connection lost in a transaction: ${error.message}`);
    };
    client.on('error', onConnectionError);

    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        brokenConnection =
          rollbackError instanceof Error
            ? rollbackError
            : new Error(String(rollbackError));
        // Logged, not thrown: the caller needs the original error.
        this.logger.error(`Rollback failed: ${brokenConnection.message}`);
      }
      throw error;
    } finally {
      client.removeListener('error', onConnectionError);
      client.release(brokenConnection);
    }
  }

  /** Closes the pool after in-flight queries finish. Needs enableShutdownHooks(). */
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}

import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Pool } from 'pg';
import { envSchema } from '../src/config/env.schema.js';
import { DbModule } from '../src/data/db.module.js';
import { DB_POOL } from '../src/data/db.provider.js';
import { DbService } from '../src/data/db.service.js';

// Runs against the real wallet_test database (see test/test-env.ts).
// Nothing is mocked: the point is to prove what PostgreSQL actually does.
describe('DbService (integration)', () => {
  let moduleRef: TestingModule;
  let db: DbService;
  let pool: Pool;

  const TABLE = 'db_service_spec';

  async function rowCount(): Promise<number> {
    const result = await db.query<{ n: string }>(
      `SELECT count(*) AS n FROM ${TABLE}`,
    );
    return Number(result.rows[0].n);
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
        DbModule,
      ],
    }).compile();
    moduleRef.useLogger(false);
    await moduleRef.init();

    db = moduleRef.get(DbService);
    // The pool is private to DbModule; the test reaches in to observe it.
    pool = moduleRef.get<Pool>(DB_POOL, { strict: false });

    await db.query(`DROP TABLE IF EXISTS ${TABLE}`);
    await db.query(`CREATE TABLE ${TABLE} (id int PRIMARY KEY)`);
  });

  beforeEach(async () => {
    await db.query(`TRUNCATE ${TABLE}`);
  });

  afterAll(async () => {
    if (!pool.ended) {
      await db.query(`DROP TABLE IF EXISTS ${TABLE}`);
      await moduleRef.close();
    }
  });

  it('connects to the test database, not the development one', async () => {
    const result = await db.query<{ name: string }>(
      'SELECT current_database() AS name',
    );

    expect(result.rows[0].name).toBe('wallet_test');
  });

  describe('query', () => {
    it('binds parameters and returns typed rows', async () => {
      const result = await db.query<{ sum: number }>(
        'SELECT $1::int + $2::int AS sum',
        [2, 3],
      );

      expect(result.rows).toEqual([{ sum: 5 }]);
    });
  });

  describe('transaction', () => {
    it('commits when the callback resolves and returns its result', async () => {
      const result = await db.transaction(async (client) => {
        await client.query(`INSERT INTO ${TABLE} VALUES (1)`);
        await client.query(`INSERT INTO ${TABLE} VALUES (2)`);
        return 'done';
      });

      expect(result).toBe('done');
      expect(await rowCount()).toBe(2);
    });

    it('rolls back when the callback throws and rethrows the same error', async () => {
      const failure = new Error('insufficient funds');

      const attempt = db.transaction(async (client) => {
        await client.query(`INSERT INTO ${TABLE} VALUES (1)`);
        throw failure;
      });

      await expect(attempt).rejects.toBe(failure);
      expect(await rowCount()).toBe(0);
    });

    it('rolls back earlier statements when a later one fails in SQL', async () => {
      await db.query(`INSERT INTO ${TABLE} VALUES (1)`);

      const attempt = db.transaction(async (client) => {
        await client.query(`INSERT INTO ${TABLE} VALUES (2)`);
        await client.query(`INSERT INTO ${TABLE} VALUES (1)`); // duplicate key
      });

      // 23505 = unique_violation, the code the ledger's duplicate guard relies on.
      await expect(attempt).rejects.toMatchObject({ code: '23505' });
      expect(await rowCount()).toBe(1);
    });

    it('hides uncommitted rows from other connections', async () => {
      let seenFromOutside = -1;

      await db.transaction(async (client) => {
        await client.query(`INSERT INTO ${TABLE} VALUES (1)`);
        // db.query uses a different connection, outside this transaction.
        seenFromOutside = await rowCount();
      });

      expect(seenFromOutside).toBe(0);
      expect(await rowCount()).toBe(1);
    });

    it('returns the connection to the pool after success and after failure', async () => {
      for (let i = 0; i < 25; i++) {
        await db.transaction(async (client) => {
          await client.query('SELECT 1');
        });
        await db
          .transaction(() => Promise.reject(new Error('fail')))
          .catch(() => undefined);
      }

      // More iterations than the pool has connections: a leak would have
      // exhausted it and timed out before reaching this line.
      expect(pool.waitingCount).toBe(0);
      expect(pool.idleCount).toBe(pool.totalCount);
    });

    it('runs concurrent transactions on separate connections', async () => {
      const pids = await Promise.all(
        [1, 2, 3].map((id) =>
          db.transaction(async (client) => {
            await client.query(`INSERT INTO ${TABLE} VALUES ($1)`, [id]);
            const result = await client.query<{ pid: number }>(
              'SELECT pg_backend_pid() AS pid, pg_sleep(0.05)',
            );
            return result.rows[0].pid;
          }),
        ),
      );

      expect(new Set(pids).size).toBe(3);
      expect(await rowCount()).toBe(3);
    });

    it('keeps the original error and discards the connection when rollback fails', async () => {
      const failure = new Error('business failure');
      let killedPid = 0;

      const attempt = db.transaction(async (client) => {
        await client.query(`INSERT INTO ${TABLE} VALUES (1)`);
        const result = await client.query<{ pid: number }>(
          'SELECT pg_backend_pid() AS pid',
        );
        // Kill this transaction's own connection from another one,
        // so the ROLLBACK that follows the throw cannot succeed.
        killedPid = result.rows[0].pid;
        await db.query('SELECT pg_terminate_backend($1)', [killedPid]);
        throw failure;
      });

      await expect(attempt).rejects.toBe(failure);

      // The dead connection must not be handed out again: use every
      // connection the pool can hold, at once, and none may be the killed one.
      const pidsInUse = await Promise.all(
        Array.from({ length: 10 }, () =>
          db
            .query<{ pid: number }>(
              'SELECT pg_backend_pid() AS pid, pg_sleep(0.02)',
            )
            .then((r) => r.rows[0].pid),
        ),
      );
      expect(pidsInUse).not.toContain(killedPid);
      expect(pool.idleCount).toBe(pool.totalCount);
      // PostgreSQL rolled the work back when the connection died.
      expect(await rowCount()).toBe(0);
    });
  });

  describe('shutdown', () => {
    // Last on purpose: it closes the pool the other tests use.
    it('ends the pool when the application closes', async () => {
      await db.query(`DROP TABLE IF EXISTS ${TABLE}`);

      await moduleRef.close();

      expect(pool.ended).toBe(true);
      await expect(db.query('SELECT 1')).rejects.toThrow();
    });
  });
});

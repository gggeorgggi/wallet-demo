import { runner } from 'node-pg-migrate';
import { testEnv } from './test-env.js';

// Runs once before the end-to-end suite: brings the test database up to date,
// so tests always run against the current schema. Applied migrations are
// skipped, so this costs a few milliseconds when there is nothing new.
export async function setup(): Promise<void> {
  await runner({
    databaseUrl: testEnv.DATABASE_URL,
    dir: 'migrations',
    direction: 'up',
    migrationsTable: 'pgmigrations',
    log: () => {},
  });
}

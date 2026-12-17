import { FactoryProvider, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { AppEnv } from '../config/env.schema.js';

const logger = new Logger('Database');

export const DB_POOL = Symbol('DB_POOL');

export const dbPoolProvider: FactoryProvider<Pool> = {
  provide: DB_POOL,
  useFactory: (config: ConfigService<AppEnv, true>) => {
    const pool = new Pool({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      max: 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });

    pool.on('error', (error) => {
      logger.error(`Idle database connection failed: ${error.message}`);
    });

    return pool;
  },
  inject: [ConfigService],
};

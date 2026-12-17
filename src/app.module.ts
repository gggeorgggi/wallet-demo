import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller.js';
import { ConfigModule } from '@nestjs/config';
import { envSchema } from './config/env.schema.js';
import { DbModule } from './data/db.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envSchema,
    }),
    DbModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { setupApp } from './app.setup.js';
import { ConfigService } from '@nestjs/config';
import { AppEnv } from './config/env.schema.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  setupApp(app);
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);
  await app.listen(config.getOrThrow<number>('APP_PORT'));
}
await bootstrap();

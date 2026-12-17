import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DbService } from '../data/db.service.js';

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly db: DbService) {}

  // Liveness: is the process running?
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  // Readiness: can the app serve requests right now?
  @Get('ready')
  async ready() {
    try {
      await this.db.query('SELECT 1');
    } catch (error) {
      // The reason goes to the log only; the endpoint is public.
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Readiness check failed: ${reason}`);
      throw new ServiceUnavailableException({
        status: 'unavailable',
        database: 'down',
      });
    }
    return { status: 'ok', database: 'up' };
  }
}

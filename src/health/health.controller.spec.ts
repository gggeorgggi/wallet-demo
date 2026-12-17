import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DbService } from '../data/db.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  let controller: HealthController;
  const db = { query: vi.fn() };

  beforeEach(async () => {
    db.query.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: DbService, useValue: db }],
    })
      .setLogger({ log() {}, error() {}, warn() {} })
      .compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('live answers without touching the database', () => {
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('ready reports up when the database answers', async () => {
    db.query.mockResolvedValue({ rows: [] });

    await expect(controller.ready()).resolves.toEqual({
      status: 'ok',
      database: 'up',
    });
  });

  it('ready throws 503 when the database fails, without leaking the reason', async () => {
    db.query.mockRejectedValue(new Error('password authentication failed'));

    const error = await controller.ready().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toEqual({
      status: 'unavailable',
      database: 'down',
    });
  });
});

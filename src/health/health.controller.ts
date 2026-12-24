import { hostname } from 'node:os';
import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';
import { DatabaseHealthIndicator } from './indicators/database.health.js';
import { CacheHealthIndicator } from './indicators/cache.health.js';
import { Public } from '../domain/users/decorators/public.decorator.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: DatabaseHealthIndicator,
    private readonly cache: CacheHealthIndicator,
  ) {}

  @Get('live')
  live() {
    return {
      status: 'ok',
      instance: hostname(),
      uptimeSec: Math.round(process.uptime()),
    };
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check([
      () => this.db.isHealthy('database'),
      () => this.cache.isHealthy('cache'),
    ]);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { REDIS, type RedisClient } from '../../cache/cache.constants.js';

@Injectable()
export class CacheHealthIndicator {
  constructor(
    @Inject(REDIS) private readonly redis: RedisClient,
    private readonly indicator: HealthIndicatorService,
  ) {}

  async isHealthy(key: string) {
    const check = this.indicator.check(key);

    try {
      await this.redis.ping();

      return check.up();
    } catch (e) {
      return check.down({ message: (e as Error).message });
    }
  }
}

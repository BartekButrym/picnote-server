import { Inject, Injectable, Logger } from '@nestjs/common';
import { REDIS, type RedisClient } from './cache.constants.js';

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(@Inject(REDIS) private readonly redis: RedisClient) {}

  async getOrSet<T>(
    key: string,
    ttlSec: number,
    load: () => Promise<T>,
  ): Promise<T> {
    try {
      const hit = await this.redis.get(key);

      if (hit !== null) return JSON.parse(hit) as T;
    } catch (e) {
      this.logger.warn(`Cache GET failed for ${key}: ${(e as Error).message}`);
    }

    const value = await load();

    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
    } catch (e) {
      this.logger.warn(`Cache SET failed for ${key}: ${(e as Error).message}`);
    }

    return value;
  }

  async del(key: string) {
    try {
      await this.redis.del(key);
    } catch {
      /* TTL clears */
    }
  }
}

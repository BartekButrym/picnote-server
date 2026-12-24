import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { Redis, Cluster } from 'ioredis';
import { CacheService } from './cache.service.js';
import { REDIS, type RedisClient } from './cache.constants.js';
import { TypedConfigService } from '../config/typed-config.service.js';

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [TypedConfigService],
      useFactory: (config: TypedConfigService): RedisClient => {
        const raw = config.get('REDIS_URL', { infer: true });

        if (!config.get('REDIS_CLUSTER', { infer: true })) {
          return new Redis(raw); // locally
        }

        // ElastiCache Serverless: cluster mode + TLS (rediss://...)
        const url = new URL(raw);

        return new Cluster(
          [{ host: url.hostname, port: Number(url.port || 6379) }],
          {
            dnsLookup: (address, callback) => callback(null, address), // required for TLS in ElastiCache
            redisOptions: { tls: {} },
          },
        );
      },
    },
    CacheService,
  ],
  exports: [REDIS, CacheService],
})
export class CacheModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: RedisClient) {}

  async onApplicationShutdown() {
    await this.redis.quit();
  }
}

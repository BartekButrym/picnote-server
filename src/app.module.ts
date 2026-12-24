import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { envSchema } from './config/env.schema.js';
import { HealthModule } from './health/health.module.js';
import { DatabaseModule } from './database/database.module.js';
import { TypedConfigModule } from './config/typed-config.module.js';
import { AuthModule } from './domain/users/auth/auth.module.js';
import { AwsModule } from './aws/aws.module.js';
import { PostsModule } from './domain/posts/posts.module.js';
import { CacheModule } from './cache/cache.module.js';
import { REDIS, type RedisClient } from './cache/cache.constants.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => envSchema.parse(config),
    }),
    ScheduleModule.forRoot(),
    TypedConfigModule,
    DatabaseModule,
    CacheModule,
    ThrottlerModule.forRootAsync({
      inject: [REDIS],
      useFactory: (redis: RedisClient) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
        storage: new ThrottlerStorageRedisService(redis as never),
      }),
    }),
    HealthModule,
    AuthModule,
    AwsModule,
    PostsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

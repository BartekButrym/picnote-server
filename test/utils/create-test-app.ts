import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { PGlite } from '@electric-sql/pglite';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { Redis } from 'ioredis';
import { AppModule } from '../../src/app.module.js';
import { REDIS } from '../../src/cache/cache.constants.js';
import { configureApp } from '../../src/configure-app.js';
import { DRIZZLE } from '../../src/database/database.constants.js';
import { FakeSqs } from './fake-sqs.js';

/**
 * The whole application on an in-memory Postgres (PGlite) with the real
 * migrations applied. Redis, S3 and SQS clients are replaced with fakes.
 */
export async function createTestApp() {
  const pg = new PGlite();
  const db = drizzle({ client: pg });
  await migrate(db, { migrationsFolder: './drizzle' });

  const sqs = new FakeSqs();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DRIZZLE)
    .useValue(db)
    .overrideProvider(REDIS)
    .useValue(createFakeRedis())
    .overrideProvider(SQSClient)
    .useValue(sqs)
    .overrideProvider(S3Client)
    .useValue(createOfflineS3())
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();

  const close = async () => {
    await app.close();
    await pg.close();
  };

  return { app, sqs, close };
}

/**
 * Has to be a real Redis instance: given any other object, the throttler
 * storage would open its own connection. `lazyConnect` keeps it offline.
 */
function createFakeRedis() {
  const values = new Map<string, string>();

  return Object.assign(new Redis({ lazyConnect: true }), {
    get: (key: string) => Promise.resolve(values.get(key) ?? null),
    set: (key: string, value: string) => {
      values.set(key, value);
      return Promise.resolve('OK');
    },
    del: (key: string) => Promise.resolve(Number(values.delete(key))),
    // the throttler script: first hit, not blocked
    call: () => Promise.resolve([1, 60_000, 0, 0]),
    quit: () => Promise.resolve('OK'),
  });
}

/** Presigns URLs locally, and refuses to send anything */
function createOfflineS3() {
  const s3 = new S3Client({
    region: 'eu-central-1',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  });

  s3.send = () => {
    throw new Error('E2e tests must not call S3');
  };

  return s3;
}

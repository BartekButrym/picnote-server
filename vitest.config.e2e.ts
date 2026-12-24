import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // These win over .env, so the tests never see real hosts. The clients are
    // replaced in test/utils/create-test-app.ts; `.invalid` never resolves.
    env: {
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://localhost:5173',
      DB_HOST: 'db.invalid',
      DB_PORT: '5432',
      DB_USER: 'test',
      DB_PASSWORD: 'test',
      DB_NAME: 'test',
      DB_SSL: 'false',
      SESSION_TTL_DAYS: '7',
      REDIS_URL: 'redis://redis.invalid:6379',
      REDIS_CLUSTER: 'false',
      AWS_REGION: 'eu-central-1',
      S3_MEDIA_BUCKET: 'test-bucket',
      SQS_IMAGE_RESULTS_QUEUE_URL: 'https://sqs.invalid/results',
    },
  },
});

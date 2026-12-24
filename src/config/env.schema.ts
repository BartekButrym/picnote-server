import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().default(3000),
  CORS_ORIGINS: z.string().transform((v) => v.split(',').map((s) => s.trim())),

  DB_HOST: z.string(),
  DB_PORT: z.coerce.number().default(5432),
  DB_USER: z.string(),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string(),
  DB_SSL: bool,

  SESSION_TTL_DAYS: z.coerce.number().default(7),

  AWS_REGION: z.string().default('eu-central-1'),
  S3_MEDIA_BUCKET: z.string(),
  SQS_IMAGE_RESULTS_QUEUE_URL: z.url(),

  REDIS_URL: z.string(), // redis://localhost:6379 or rediss://...:6379
  REDIS_CLUSTER: bool, // true for ElastiCache Serverless
});

export type Env = z.infer<typeof envSchema>;

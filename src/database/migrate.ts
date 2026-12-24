import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { envSchema } from '../config/env.schema.js';

const env = envSchema
  .pick({
    DB_HOST: true,
    DB_PORT: true,
    DB_USER: true,
    DB_PASSWORD: true,
    DB_NAME: true,
    DB_SSL: true,
  })
  .parse(process.env);

const pool = new Pool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  ssl: env.DB_SSL ? { rejectUnauthorized: true } : false,
  max: 1,
});

try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: './drizzle' });
  console.log('Migrations applied');
} finally {
  await pool.end();
}

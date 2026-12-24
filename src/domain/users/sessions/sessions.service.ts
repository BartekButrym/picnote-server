import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../database/database.constants.js';
import { TypedConfigService } from '../../../config/typed-config.service.js';
import { sessions, users } from '../../../database/database.schema.js';
import { CacheService } from '../../../cache/cache.service.js';

export type AuthUser = { id: string; email: string };

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

const cacheKey = (id: string) => `session:${id}`;
const SESSION_CACHE_TTL_SEC = 300;

@Injectable()
export class SessionsService {
  private readonly ttlMs: number;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly cache: CacheService,
    config: TypedConfigService,
  ) {
    this.ttlMs =
      config.get('SESSION_TTL_DAYS', { infer: true }) * 24 * 60 * 60 * 1000;
  }

  async create(userId: string, meta: { userAgent?: string; ip?: string }) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.ttlMs);

    await this.db
      .insert(sessions)
      .values({ id: hashToken(token), userId, expiresAt, ...meta });

    return { token, expiresAt };
  }

  async validate(token: string) {
    const id = hashToken(token);
    const key = cacheKey(id);

    const row = await this.cache.getOrSet(
      key,
      SESSION_CACHE_TTL_SEC,
      async () => {
        const [r] = await this.db
          .select({
            user: { id: users.id, email: users.email },
            expiresAt: sessions.expiresAt,
          })
          .from(sessions)
          .innerJoin(users, eq(sessions.userId, users.id))
          .where(eq(sessions.id, id))
          .limit(1);

        return r
          ? { user: r.user as AuthUser, expiresAt: r.expiresAt.getTime() }
          : null;
      },
    );

    if (!row) return null;

    const left = row.expiresAt - Date.now();

    if (left <= 0) {
      await this.db.delete(sessions).where(eq(sessions.id, id));
      await this.cache.del(key);
      return null;
    }

    // sliding expiration: an active user will not be logged out in the middle of their work
    let expiresAt = new Date(row.expiresAt);
    let renewed = false;

    if (left < this.ttlMs / 2) {
      expiresAt = new Date(Date.now() + this.ttlMs);

      await this.db
        .update(sessions)
        .set({ expiresAt })
        .where(eq(sessions.id, id));
      await this.cache.del(key); // otherwise the old expiresAt stays cached

      renewed = true;
    }

    return { user: row.user, expiresAt, renewed };
  }

  async revoke(token: string | undefined) {
    if (!token) return;

    const id = hashToken(token);

    await this.db.delete(sessions).where(eq(sessions.id, id));
    // without this a logged-out session would still work for up to 5 minutes
    await this.cache.del(cacheKey(id));
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { lt, sql } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../../../database/database.constants.js';
import { sessions } from '../../../database/database.schema.js';

@Injectable()
export class SessionsCleanupService {
  private readonly logger = new Logger(SessionsCleanupService.name);

  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  @Cron('0 2 * * *', { name: 'sessions-cleanup' })
  async removeExpired() {
    const deleted = await this.db
      .delete(sessions)
      .where(lt(sessions.expiresAt, sql`now()`))
      .returning({ id: sessions.id });

    this.logger.log(`Removed ${deleted.length} expired sessions`);
  }
}

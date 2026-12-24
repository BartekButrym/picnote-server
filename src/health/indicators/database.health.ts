import { Inject, Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../database/database.constants.js';

@Injectable()
export class DatabaseHealthIndicator {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly indicator: HealthIndicatorService,
  ) {}

  async isHealthy(key: string) {
    const check = this.indicator.check(key);

    try {
      await this.db.execute(sql`select 1`);

      return check.up();
    } catch (e) {
      return check.down({ message: (e as Error).message });
    }
  }
}

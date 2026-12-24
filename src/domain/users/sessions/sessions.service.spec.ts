import { createHash } from 'node:crypto';
import { createFakeDb } from '../../../../test/utils/fake-db.js';
import type { CacheService } from '../../../cache/cache.service.js';
import type { TypedConfigService } from '../../../config/typed-config.service.js';
import { SessionsService } from './sessions.service.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-01-01T00:00:00.000Z');
const TOKEN = 'raw-token';
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const ID = sha256(TOKEN);

describe('SessionsService', () => {
  const user = { id: 'user-1', email: 'jan@example.com' };
  const cache = { getOrSet: vi.fn(), del: vi.fn() };
  let fake: ReturnType<typeof createFakeDb>;
  let sessions: SessionsService;

  const storedSession = (msLeft: number) =>
    fake.nextRows([user.id, user.email, new Date(NOW.getTime() + msLeft)]);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ now: NOW });
    // an always-empty cache
    cache.getOrSet.mockImplementation(
      (_key: string, _ttl: number, load: () => Promise<unknown>) => load(),
    );
    fake = createFakeDb();
    sessions = new SessionsService(
      fake.db,
      cache as unknown as CacheService,
      { get: () => 7 } as unknown as TypedConfigService,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('stores only the hash of a new token', async () => {
    const { token, expiresAt } = await sessions.create(user.id, {});

    const [sql] = fake.statements();
    expect(sql).toContain(sha256(token));
    expect(sql).not.toContain(token);
    expect(expiresAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
  });

  describe('validate', () => {
    it('accepts a fresh session without renewing it', async () => {
      storedSession(6 * DAY);

      await expect(sessions.validate(TOKEN)).resolves.toEqual({
        user,
        expiresAt: new Date(NOW.getTime() + 6 * DAY),
        renewed: false,
      });
      expect(fake.statements()).toHaveLength(1);
      expect(fake.statements()[0]).toContain(`"sessions"."id" = '${ID}'`);
    });

    it('renews a session past half of its lifetime', async () => {
      storedSession(3 * DAY);
      const expiresAt = new Date(NOW.getTime() + 7 * DAY);

      await expect(sessions.validate(TOKEN)).resolves.toEqual({
        user,
        expiresAt,
        renewed: true,
      });
      expect(fake.statements()[1]).toMatch(/^update "sessions"/);
      expect(fake.statements()[1]).toContain(expiresAt.toISOString());
      expect(cache.del).toHaveBeenCalledWith(`session:${ID}`);
    });

    it('rejects an expired session even when it comes from the cache', async () => {
      cache.getOrSet.mockResolvedValue({ user, expiresAt: NOW.getTime() });

      await expect(sessions.validate(TOKEN)).resolves.toBeNull();
      expect(fake.statements()).toEqual([
        `delete from "sessions" where "sessions"."id" = '${ID}'`,
      ]);
      expect(cache.del).toHaveBeenCalledWith(`session:${ID}`);
    });

    it('rejects an unknown token', async () => {
      await expect(sessions.validate(TOKEN)).resolves.toBeNull();
    });
  });

  describe('revoke', () => {
    it('removes the session from the database and the cache', async () => {
      await sessions.revoke(TOKEN);

      expect(fake.statements()).toEqual([
        `delete from "sessions" where "sessions"."id" = '${ID}'`,
      ]);
      expect(cache.del).toHaveBeenCalledWith(`session:${ID}`);
    });

    it('does nothing without a token', async () => {
      await sessions.revoke(undefined);

      expect(fake.query).not.toHaveBeenCalled();
    });
  });
});

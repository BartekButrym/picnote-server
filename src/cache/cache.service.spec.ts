import { Logger } from '@nestjs/common';
import type { RedisClient } from './cache.constants.js';
import { CacheService } from './cache.service.js';

describe('CacheService', () => {
  const redis = { get: vi.fn(), set: vi.fn(), del: vi.fn() };
  let cache: CacheService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    cache = new CacheService(redis as unknown as RedisClient);
  });

  it('returns the cached value without calling the loader', async () => {
    redis.get.mockResolvedValue('{"a":1}');
    const load = vi.fn();

    await expect(cache.getOrSet('key', 30, load)).resolves.toEqual({ a: 1 });
    expect(load).not.toHaveBeenCalled();
  });

  it('treats a cached null as a hit', async () => {
    redis.get.mockResolvedValue('null');
    const load = vi.fn();

    await expect(cache.getOrSet('key', 30, load)).resolves.toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('loads and stores the value with a TTL on a miss', async () => {
    redis.get.mockResolvedValue(null);

    await expect(
      cache.getOrSet('key', 30, () => Promise.resolve({ a: 1 })),
    ).resolves.toEqual({ a: 1 });
    expect(redis.set).toHaveBeenCalledWith('key', '{"a":1}', 'EX', 30);
  });

  it('keeps working when Redis is down', async () => {
    redis.get.mockRejectedValue(new Error('down'));
    redis.set.mockRejectedValue(new Error('down'));
    redis.del.mockRejectedValue(new Error('down'));

    await expect(
      cache.getOrSet('key', 30, () => Promise.resolve('fresh')),
    ).resolves.toBe('fresh');
    await expect(cache.del('key')).resolves.toBeUndefined();
  });

  it('propagates loader errors and does not cache them', async () => {
    redis.get.mockResolvedValue(null);

    await expect(
      cache.getOrSet('key', 30, () => Promise.reject(new Error('db error'))),
    ).rejects.toThrow('db error');
    expect(redis.set).not.toHaveBeenCalled();
  });
});

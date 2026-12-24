import { BadRequestException, NotFoundException } from '@nestjs/common';
import { createFakeDb, toRow } from '../../../test/utils/fake-db.js';
import type { S3StorageService } from '../../aws/s3-storage.service.js';
import type { CacheService } from '../../cache/cache.service.js';
import { type Post, posts } from '../../database/database.schema.js';
import { PostsService } from './posts.service.js';

const FEED_KEY = 'posts:feed';

describe('PostsService', () => {
  const post: Post = {
    id: 'post-1',
    authorId: 'author-1',
    title: 'Title',
    description: 'Description',
    status: 'ready',
    originalKey: 'uploads/post-1/upload-1',
    imageKey: 'large.webp',
    thumbKey: 'thumb.webp',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const pending: Post = {
    ...post,
    status: 'pending_upload',
    imageKey: null,
    thumbKey: null,
  };
  const upload = { url: 'https://upload.test', fields: {} };
  const storage = { createUploadForm: vi.fn(), getReadUrl: vi.fn() };
  const cache = { getOrSet: vi.fn(), del: vi.fn() };
  let fake: ReturnType<typeof createFakeDb>;
  let service: PostsService;

  beforeEach(() => {
    vi.resetAllMocks();
    storage.createUploadForm.mockResolvedValue(upload);
    storage.getReadUrl.mockImplementation((key: string) =>
      Promise.resolve(`signed:${key}`),
    );
    fake = createFakeDb();
    service = new PostsService(
      fake.db,
      storage as unknown as S3StorageService,
      cache as unknown as CacheService,
    );
  });

  it('create: saves the post and returns an upload form for the same key', async () => {
    fake.nextRows(toRow(posts, pending));

    const result = await service.create('author-1', {
      title: 'Title',
      description: 'Description',
      contentType: 'image/png',
    });

    const [key, contentType] = storage.createUploadForm.mock.calls[0];
    expect(key).toMatch(/^uploads\/[\w-]{36}\/[\w-]{36}$/);
    expect(contentType).toBe('image/png');
    expect(fake.statements()[0]).toContain(`'${key}'`);
    expect(fake.statements()[0]).toContain("'author-1'");
    expect(result.upload).toBe(upload);
    expect(result.post).toMatchObject({ imageUrl: null, thumbUrl: null });
    expect(result.post).not.toHaveProperty('originalKey');
  });

  it('listReady: signs URLs of cached posts and hides the S3 keys', async () => {
    cache.getOrSet.mockResolvedValue([
      { id: 'post-1', imageKey: 'large.webp', thumbKey: 'thumb.webp' },
    ]);

    await expect(service.listReady()).resolves.toEqual([
      {
        id: 'post-1',
        imageUrl: 'signed:large.webp',
        thumbUrl: 'signed:thumb.webp',
      },
    ]);
  });

  it('listReady: loads only ready posts', async () => {
    cache.getOrSet.mockImplementation(
      (_key: string, _ttl: number, load: () => Promise<unknown>) => load(),
    );

    await service.listReady();

    expect(fake.statements()[0]).toContain(`"posts"."status" = 'ready'`);
  });

  describe('findOne', () => {
    it('returns a ready post to any user', async () => {
      fake.nextRows(toRow(posts, post));

      const result = await service.findOne('post-1', 'stranger');

      expect(result).toMatchObject({
        id: 'post-1',
        imageUrl: 'signed:large.webp',
        thumbUrl: 'signed:thumb.webp',
      });
      expect(result).not.toHaveProperty('originalKey');
    });

    it('shows an unready post only to its author', async () => {
      fake.nextRows(toRow(posts, pending));
      await expect(
        service.findOne('post-1', 'author-1'),
      ).resolves.toMatchObject({ status: 'pending_upload' });

      fake.nextRows(toRow(posts, pending));
      await expect(service.findOne('post-1', 'stranger')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws when the post does not exist', async () => {
      await expect(service.findOne('post-1', 'author-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('rejects an empty update', async () => {
      await expect(service.update('post-1', 'author-1', {})).rejects.toThrow(
        BadRequestException,
      );
      expect(fake.query).not.toHaveBeenCalled();
    });

    it('changes the text, keeps the image and invalidates the feed', async () => {
      fake.nextRows(toRow(posts, { ...post, title: 'New' }));

      const result = await service.update('post-1', 'author-1', {
        title: 'New',
      });

      const [sql] = fake.statements();
      expect(sql).toContain(`"title" = 'New'`);
      expect(sql).not.toContain('pending_upload');
      expect(result.upload).toBeNull();
      expect(storage.createUploadForm).not.toHaveBeenCalled();
      expect(cache.del).toHaveBeenCalledWith(FEED_KEY);
    });

    it('starts a new upload when the image changes', async () => {
      fake.nextRows(toRow(posts, pending));

      const result = await service.update('post-1', 'author-1', {
        contentType: 'image/webp',
      });

      const [key, contentType] = storage.createUploadForm.mock.calls[0];
      expect(key).toMatch(/^uploads\/post-1\/[\w-]{36}$/);
      expect(contentType).toBe('image/webp');
      expect(fake.statements()[0]).toContain(`"original_key" = '${key}'`);
      expect(fake.statements()[0]).toContain(`"status" = 'pending_upload'`);
      expect(result.upload).toBe(upload);
    });

    it("does not touch someone else's post", async () => {
      await expect(
        service.update('post-1', 'stranger', { contentType: 'image/png' }),
      ).rejects.toThrow(NotFoundException);

      expect(fake.statements()[0]).toContain(
        `("posts"."id" = 'post-1' and "posts"."author_id" = 'stranger')`,
      );
      expect(storage.createUploadForm).not.toHaveBeenCalled();
      expect(cache.del).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes the post and invalidates the feed', async () => {
      fake.nextRows(['post-1']);

      await service.remove('post-1', 'author-1');

      expect(cache.del).toHaveBeenCalledWith(FEED_KEY);
    });

    it("does not delete someone else's post", async () => {
      await expect(service.remove('post-1', 'stranger')).rejects.toThrow(
        NotFoundException,
      );
      expect(fake.statements()[0]).toContain(
        `("posts"."id" = 'post-1' and "posts"."author_id" = 'stranger')`,
      );
    });
  });

  describe('applyImageResult', () => {
    const ready = {
      status: 'ready' as const,
      postId: 'post-1',
      originalKey: 'uploads/post-1/upload-1',
      imageKey: 'large.webp',
      thumbKey: 'thumb.webp',
    };

    it('publishes the post and invalidates the feed', async () => {
      fake.nextRows(['post-1']);

      await service.applyImageResult(ready);

      const [sql] = fake.statements();
      expect(sql).toContain(`"status" = 'ready'`);
      expect(sql).toContain(`"image_key" = 'large.webp'`);
      expect(sql).toContain(`"thumb_key" = 'thumb.webp'`);
      expect(cache.del).toHaveBeenCalledWith(FEED_KEY);
    });

    it('ignores duplicated results and results of a replaced upload', async () => {
      await service.applyImageResult(ready);

      expect(fake.statements()[0]).toContain(
        `("posts"."id" = 'post-1' and "posts"."status" = 'pending_upload' and "posts"."original_key" = 'uploads/post-1/upload-1')`,
      );
      expect(cache.del).not.toHaveBeenCalled();
    });

    it('marks the post as failed', async () => {
      fake.nextRows(['post-1']);

      await service.applyImageResult({
        status: 'failed',
        postId: 'post-1',
        originalKey: 'uploads/post-1/upload-1',
      });

      expect(fake.statements()[0]).toContain(`"status" = 'failed'`);
      expect(cache.del).not.toHaveBeenCalled();
    });
  });
});

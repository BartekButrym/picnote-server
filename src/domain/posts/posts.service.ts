import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { CreatePostDto } from './dto/create-post.dto.js';
import { Post, posts, users } from '../../database/database.schema.js';
import { type Database, DRIZZLE } from '../../database/database.constants.js';
import { S3StorageService } from '../../aws/s3-storage.service.js';
import { UpdatePostDto } from './dto/update-post.dto.js';
import { ImageResult } from './image-results.schema.js';
import { CacheService } from '../../cache/cache.service.js';

const FEED_KEY = 'posts:feed';
const FEED_TTL_SEC = 30;

@Injectable()
export class PostsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly storage: S3StorageService,
    private readonly cache: CacheService,
  ) {}

  async create(authorId: string, dto: CreatePostDto) {
    const id = randomUUID();
    const originalKey = `uploads/${id}/${randomUUID()}`;
    const [post] = await this.db
      .insert(posts)
      .values({
        id,
        authorId,
        title: dto.title,
        description: dto.description,
        originalKey,
      })
      .returning();
    const upload = await this.storage.createUploadForm(
      originalKey,
      dto.contentType,
    );

    return { post: await this.withUrls(post), upload };
  }

  async listReady(limit = 20) {
    const rows = await this.cache.getOrSet(FEED_KEY, FEED_TTL_SEC, () =>
      this.queryReadyPosts(limit),
    );

    return Promise.all(
      rows.map(async ({ imageKey, thumbKey, ...p }) => ({
        ...p,
        imageUrl: await this.storage.getReadUrl(imageKey!),
        thumbUrl: await this.storage.getReadUrl(thumbKey!),
      })),
    );
  }

  private queryReadyPosts(limit: number) {
    return this.db
      .select({
        id: posts.id,
        title: posts.title,
        description: posts.description,
        imageKey: posts.imageKey,
        thumbKey: posts.thumbKey,
        createdAt: posts.createdAt,
        author: { id: users.id, email: users.email },
      })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .where(eq(posts.status, 'ready'))
      .orderBy(desc(posts.createdAt))
      .limit(limit);
  }

  async listMine(authorId: string) {
    const rows = await this.db
      .select()
      .from(posts)
      .where(eq(posts.authorId, authorId))
      .orderBy(desc(posts.createdAt));

    return Promise.all(rows.map((p) => this.withUrls(p)));
  }

  async findOne(id: string, viewerId: string) {
    const [post] = await this.db
      .select()
      .from(posts)
      .where(eq(posts.id, id))
      .limit(1);

    if (!post || (post.status !== 'ready' && post.authorId !== viewerId)) {
      throw new NotFoundException();
    }

    return this.withUrls(post);
  }

  async update(id: string, authorId: string, dto: UpdatePostDto) {
    const { contentType, ...fields } = dto;

    if (!fields.title && !fields.description && !contentType) {
      throw new BadRequestException('Nothing to update');
    }

    const originalKey = contentType
      ? `uploads/${id}/${randomUUID()}`
      : undefined;

    const [post] = await this.db
      .update(posts)
      .set({
        ...fields,
        ...(originalKey && { originalKey, status: 'pending_upload' as const }),
      })
      .where(and(eq(posts.id, id), eq(posts.authorId, authorId)))
      .returning();

    if (!post) throw new NotFoundException();

    await this.cache.del(FEED_KEY);

    const upload = originalKey
      ? await this.storage.createUploadForm(originalKey, contentType!)
      : null;

    return { post: await this.withUrls(post), upload };
  }

  async remove(id: string, authorId: string) {
    const deleted = await this.db
      .delete(posts)
      .where(and(eq(posts.id, id), eq(posts.authorId, authorId)))
      .returning({ id: posts.id });

    if (deleted.length === 0) throw new NotFoundException();

    await this.cache.del(FEED_KEY);
  }

  /** Converts S3 keys into presigned URLs and does not expose the internal originalKey */
  private async withUrls({ imageKey, thumbKey, originalKey, ...p }: Post) {
    return {
      ...p,
      imageUrl: imageKey ? await this.storage.getReadUrl(imageKey) : null,
      thumbUrl: thumbKey ? await this.storage.getReadUrl(thumbKey) : null,
    };
  }

  async applyImageResult(r: ImageResult) {
    const updated = await this.db
      .update(posts)
      .set(
        r.status === 'ready'
          ? { status: 'ready', imageKey: r.imageKey, thumbKey: r.thumbKey }
          : { status: 'failed' },
      )
      .where(
        and(
          eq(posts.id, r.postId),
          eq(posts.status, 'pending_upload'),
          eq(posts.originalKey, r.originalKey),
        ),
      )
      .returning({ id: posts.id });

    // a new ready post invalidates the feed
    if (r.status === 'ready' && updated.length > 0) {
      await this.cache.del(FEED_KEY);
    }
  }
}

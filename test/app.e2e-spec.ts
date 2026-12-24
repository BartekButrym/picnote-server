import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './utils/create-test-app.js';
import type { FakeSqs } from './utils/fake-sqs.js';

type PostBody = { id: string; imageUrl: string | null };

describe('Picnote API (e2e)', () => {
  const credentials = {
    email: 'jan@example.com',
    password: 'correct-horse-battery',
  };
  let app: NestExpressApplication;
  let sqs: FakeSqs;
  let close: () => Promise<void>;

  /** A client with its own cookies, like a separate browser */
  const newClient = () => request.agent(app.getHttpServer());

  beforeEach(async () => {
    ({ app, sqs, close } = await createTestApp());
  });

  afterEach(async () => {
    await close();
  });

  it('registers an account and starts a session', async () => {
    const client = newClient();

    const registered = await client
      .post('/api/auth/register')
      .send(credentials)
      .expect(201);

    expect(registered.body).toEqual({
      id: expect.any(String),
      email: credentials.email,
    });
    expect(registered.headers['set-cookie'][0]).toMatch(/^sid=.+HttpOnly/);
    await client.get('/api/auth/me').expect(200, registered.body);
  });

  it('refuses to register the same email twice', async () => {
    await newClient().post('/api/auth/register').send(credentials).expect(201);

    await newClient()
      .post('/api/auth/register')
      .send({ ...credentials, email: 'JAN@example.com' })
      .expect(409);
  });

  it('logs in to an existing account and logs out', async () => {
    await newClient().post('/api/auth/register').send(credentials).expect(201);
    const client = newClient();
    await client.get('/api/auth/me').expect(401);

    const loggedIn = await client
      .post('/api/auth/login')
      .send(credentials)
      .expect(200);
    await client.get('/api/auth/me').expect(200, loggedIn.body);

    await client.post('/api/auth/logout').expect(204);
    // the server rejects the old token, even if someone kept the cookie
    await newClient()
      .get('/api/auth/me')
      .set('Cookie', loggedIn.headers['set-cookie'][0].split(';')[0])
      .expect(401);
  });

  it('creates a post and lists it once its image is processed', async () => {
    const author = newClient();
    await author.post('/api/auth/register').send(credentials).expect(201);

    const created = await author
      .post('/api/posts')
      .send({
        title: 'Sunset',
        description: 'By the sea',
        contentType: 'image/png',
      })
      .expect(201);
    const { post, upload } = created.body as {
      post: PostBody;
      upload: { fields: { key: string } };
    };
    expect(post).toMatchObject({
      title: 'Sunset',
      status: 'pending_upload',
      imageUrl: null,
    });

    // until the image is ready, only the author sees the post
    const mine = await author.get('/api/posts/mine').expect(200);
    expect(mine.body).toEqual([post]);
    await author.get('/api/posts').expect(200, []);

    sqs.push({
      postId: post.id,
      originalKey: upload.fields.key,
      status: 'ready',
      imageKey: 'media/large.webp',
      thumbKey: 'media/thumb.webp',
    });

    const feed = await vi.waitFor(async () => {
      const { body } = await author.get('/api/posts').expect(200);
      expect(body).toHaveLength(1);
      return body as PostBody[];
    });
    expect(feed[0]).toMatchObject({
      id: post.id,
      title: 'Sunset',
      description: 'By the sea',
      author: { email: credentials.email },
      imageUrl: expect.stringContaining('/media/large.webp?'),
      thumbUrl: expect.stringContaining('/media/thumb.webp?'),
    });
  });
});

import type { SQSEvent } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { s3Send, sqsSend, toBuffer } = vi.hoisted(() => {
  process.env.RESULTS_QUEUE_URL = 'https://sqs.test/results';
  return { s3Send: vi.fn(), sqsSend: vi.fn(), toBuffer: vi.fn() };
});

// The SDK and sharp are replaced completely, so the tests need neither
// AWS access nor the lambda's own node_modules.
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = s3Send;
  },
  GetObjectCommand: class {
    readonly type = 'get';
    constructor(readonly input: unknown) {}
  },
  PutObjectCommand: class {
    readonly type = 'put';
    constructor(readonly input: unknown) {}
  },
}));
vi.mock('@aws-sdk/client-sqs', () => ({
  SQSClient: class {
    send = sqsSend;
  },
  SendMessageCommand: class {
    constructor(readonly input: unknown) {}
  },
}));
vi.mock('sharp', () => ({
  default: () => {
    const image = {
      rotate: () => image,
      resize: () => image,
      webp: () => image,
      toBuffer,
    };
    return image;
  },
}));

import { handler } from './handler.js';

type Command = { type: string; input: Record<string, unknown> };

const record = (messageId: string, body: unknown) => ({
  messageId,
  body: JSON.stringify(body),
});
const upload = (key: string) => ({
  Records: [{ s3: { bucket: { name: 'media' }, object: { key } } }],
});
const run = (...records: ReturnType<typeof record>[]) =>
  handler({ Records: records } as unknown as SQSEvent);
const s3Inputs = (type: string) =>
  s3Send.mock.calls
    .map(([command]) => command as Command)
    .filter((command) => command.type === type)
    .map((command) => command.input);
const results = () =>
  sqsSend.mock.calls.map(
    ([command]) =>
      JSON.parse((command as Command).input.MessageBody as string) as unknown,
  );

describe('image processor', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    s3Send.mockResolvedValue({
      Body: { transformToByteArray: () => Promise.resolve(new Uint8Array(1)) },
    });
    toBuffer.mockResolvedValue(Buffer.from('webp'));
  });

  it('stores both sizes and reports the image as ready', async () => {
    const imageKey = 'media/posts/post-1/upload-1/large.webp';
    const thumbKey = 'media/posts/post-1/upload-1/thumb.webp';

    await expect(
      run(record('1', upload('uploads/post-1/upload-1'))),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(s3Inputs('put')).toEqual([
      expect.objectContaining({
        Bucket: 'media',
        Key: imageKey,
        ContentType: 'image/webp',
      }),
      expect.objectContaining({
        Bucket: 'media',
        Key: thumbKey,
        ContentType: 'image/webp',
      }),
    ]);
    expect(results()).toEqual([
      {
        postId: 'post-1',
        originalKey: 'uploads/post-1/upload-1',
        status: 'ready',
        imageKey,
        thumbKey,
      },
    ]);
  });

  it('reports a broken image as failed instead of retrying it', async () => {
    toBuffer.mockRejectedValue(new Error('unsupported image'));

    await expect(
      run(record('1', upload('uploads/post-1/upload-1'))),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(s3Inputs('put')).toEqual([]);
    expect(results()).toEqual([
      {
        postId: 'post-1',
        originalKey: 'uploads/post-1/upload-1',
        status: 'failed',
      },
    ]);
  });

  it('retries only the messages that failed', async () => {
    s3Send.mockRejectedValueOnce(new Error('S3 unavailable'));

    await expect(
      run(
        record('bad', upload('uploads/post-1/upload-1')),
        record('good', upload('uploads/post-2/upload-2')),
      ),
    ).resolves.toEqual({ batchItemFailures: [{ itemIdentifier: 'bad' }] });

    expect(results()).toEqual([
      expect.objectContaining({ postId: 'post-2', status: 'ready' }),
    ]);
  });

  it('decodes S3 object keys', async () => {
    await run(record('1', upload('uploads/post-1/my+photo%281%29')));

    expect(s3Inputs('get')).toEqual([
      { Bucket: 'media', Key: 'uploads/post-1/my photo(1)' },
    ]);
  });

  it('ignores the S3 test event', async () => {
    await expect(run(record('1', { Event: 's3:TestEvent' }))).resolves.toEqual({
      batchItemFailures: [],
    });
    expect(s3Send).not.toHaveBeenCalled();
  });
});

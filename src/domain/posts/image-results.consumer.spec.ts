import { setTimeout as sleep } from 'node:timers/promises';
import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  type SQSClient,
} from '@aws-sdk/client-sqs';
import { Logger } from '@nestjs/common';
import type { TypedConfigService } from '../../config/typed-config.service.js';
import { ImageResultsConsumer } from './image-results.consumer.js';
import type { PostsService } from './posts.service.js';

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }));

const QUEUE_URL = 'https://sqs.test/results';

describe('ImageResultsConsumer', () => {
  const result = {
    postId: '3f0f8a52-6f0b-4c1e-9d59-0d8f3f0f6a11',
    originalKey: 'uploads/post/upload',
    status: 'failed',
  };
  const message = (id: string, body: string) => ({
    MessageId: id,
    ReceiptHandle: `receipt-${id}`,
    Body: body,
  });
  const receive = vi.fn();
  const deleted: unknown[] = [];
  const posts = { applyImageResult: vi.fn() };
  let consumer: ImageResultsConsumer;
  let idle: Promise<void>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    deleted.length = 0;

    let markIdle: () => void;
    idle = new Promise((resolve) => (markIdle = resolve));
    // with nothing more queued, long polling waits until shutdown aborts it
    receive.mockImplementation(
      (abortSignal: AbortSignal) =>
        new Promise((_, reject) => {
          abortSignal.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
          markIdle();
        }),
    );

    const sqs = {
      send: (command: unknown, options?: { abortSignal: AbortSignal }) => {
        if (command instanceof ReceiveMessageCommand) {
          return receive(options!.abortSignal) as unknown;
        }
        if (command instanceof DeleteMessageCommand) {
          deleted.push(command.input);
        }
        return Promise.resolve({});
      },
    };
    consumer = new ImageResultsConsumer(
      sqs as unknown as SQSClient,
      posts as unknown as PostsService,
      { get: () => QUEUE_URL } as unknown as TypedConfigService,
    );
  });

  afterEach(() => {
    consumer.onApplicationShutdown();
  });

  it('applies a result and deletes the message', async () => {
    receive.mockResolvedValueOnce({
      Messages: [message('1', JSON.stringify(result))],
    });

    consumer.onApplicationBootstrap();
    await idle;

    expect(posts.applyImageResult).toHaveBeenCalledWith(result);
    expect(deleted).toEqual([
      { QueueUrl: QUEUE_URL, ReceiptHandle: 'receipt-1' },
    ]);
  });

  it('leaves failed messages in the queue and processes the rest', async () => {
    posts.applyImageResult.mockRejectedValueOnce(new Error('db error'));
    receive.mockResolvedValueOnce({
      Messages: [
        message('db-error', JSON.stringify(result)),
        message('not-json', '{'),
        // "ready" requires the image keys
        message('invalid', JSON.stringify({ ...result, status: 'ready' })),
        message('ok', JSON.stringify(result)),
      ],
    });

    consumer.onApplicationBootstrap();
    await idle;

    expect(posts.applyImageResult).toHaveBeenCalledTimes(2);
    expect(deleted).toEqual([
      { QueueUrl: QUEUE_URL, ReceiptHandle: 'receipt-ok' },
    ]);
  });

  it('backs off and polls again when receiving fails', async () => {
    receive.mockRejectedValueOnce(new Error('SQS unavailable'));

    consumer.onApplicationBootstrap();
    await idle;

    expect(sleep).toHaveBeenCalledWith(5000);
    expect(receive).toHaveBeenCalledTimes(2);
  });

  it('stops polling on shutdown', async () => {
    consumer.onApplicationBootstrap();
    await idle;

    consumer.onApplicationShutdown();
    await new Promise((resolve) => setImmediate(resolve));

    expect(receive).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

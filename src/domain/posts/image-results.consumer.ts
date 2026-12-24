import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import { setTimeout as sleep } from 'node:timers/promises';
import { PostsService } from './posts.service.js';
import { TypedConfigService } from '../../config/typed-config.service.js';
import { resultSchema } from './image-results.schema.js';

@Injectable()
export class ImageResultsConsumer
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ImageResultsConsumer.name);
  private readonly queueUrl: string;
  private readonly abort = new AbortController();
  private running = false;

  constructor(
    private readonly sqs: SQSClient,
    private readonly posts: PostsService,
    config: TypedConfigService,
  ) {
    this.queueUrl = config.get('SQS_IMAGE_RESULTS_QUEUE_URL', { infer: true });
  }

  onApplicationBootstrap() {
    this.running = true;
    void this.loop();
  }

  onApplicationShutdown() {
    this.running = false;
    this.abort.abort();
  }

  private async loop() {
    while (this.running) {
      try {
        const { Messages = [] } = await this.sqs.send(
          new ReceiveMessageCommand({
            QueueUrl: this.queueUrl,
            MaxNumberOfMessages: 10,
            WaitTimeSeconds: 20,
          }),
          { abortSignal: this.abort.signal },
        );
        for (const m of Messages) {
          try {
            await this.posts.applyImageResult(
              resultSchema.parse(JSON.parse(m.Body!)),
            );
            await this.sqs.send(
              new DeleteMessageCommand({
                QueueUrl: this.queueUrl,
                ReceiptHandle: m.ReceiptHandle,
              }),
            );
          } catch (e) {
            this.logger.error(`Message ${m.MessageId} failed`, e as Error);
          }
        }
      } catch (e) {
        if (!this.running) break;
        this.logger.error('SQS receive failed', e as Error);
        await sleep(5000);
      }
    }
  }
}

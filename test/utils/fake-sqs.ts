import {
  DeleteMessageCommand,
  type Message,
  ReceiveMessageCommand,
} from '@aws-sdk/client-sqs';

/** An in-memory queue behind the part of SQSClient that the app uses */
export class FakeSqs {
  private readonly messages: Message[] = [];
  private wake?: () => void;

  /** Puts a message in the queue, as the image processor would */
  push(body: unknown) {
    this.messages.push({
      MessageId: 'message',
      ReceiptHandle: 'receipt',
      Body: JSON.stringify(body),
    });
    this.wake?.();
  }

  send = async (command: unknown, options?: { abortSignal: AbortSignal }) => {
    if (command instanceof DeleteMessageCommand) return {};
    if (!(command instanceof ReceiveMessageCommand)) {
      throw new Error('Unexpected SQS command');
    }

    if (this.messages.length === 0) {
      // long polling: wait for a message or for the shutdown
      await new Promise<void>((resolve, reject) => {
        this.wake = resolve;
        options?.abortSignal.addEventListener('abort', () =>
          reject(new Error('aborted')),
        );
      });
    }

    return { Messages: this.messages.splice(0) };
  };
}

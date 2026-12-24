import type { S3Event, SQSBatchResponse, SQSEvent } from 'aws-lambda';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import sharp from 'sharp';

const s3 = new S3Client({});
const sqs = new SQSClient({});
const RESULTS_QUEUE_URL = process.env.RESULTS_QUEUE_URL!;
const CACHE = 'public, max-age=31536000, immutable';

export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const batchItemFailures: SQSBatchResponse['batchItemFailures'] = [];

  for (const record of event.Records) {
    try {
      const body = JSON.parse(record.body) as S3Event & { Event?: string };
      if (body.Event === 's3:TestEvent') continue;
      for (const r of body.Records ?? []) {
        const key = decodeURIComponent(r.s3.object.key.replace(/\+/g, ' '));
        await processObject(r.s3.bucket.name, key);
      }
    } catch (err) {
      console.error('Processing failed', record.messageId, err);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};

async function processObject(bucket: string, key: string) {
  const [, postId, uploadId] = key.split('/');
  const obj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const input = Buffer.from(await obj.Body!.transformToByteArray());

  let large: Buffer, thumb: Buffer;
  try {
    [large, thumb] = await Promise.all([
      sharp(input)
        .rotate()
        .resize({ width: 1600, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer(),
      sharp(input)
        .rotate()
        .resize({ width: 400, height: 400, fit: 'cover' })
        .webp({ quality: 75 })
        .toBuffer(),
    ]);
  } catch (e) {
    console.warn('Invalid image', key, e);
    await sendResult({ postId, originalKey: key, status: 'failed' });
    return;
  }

  const imageKey = `media/posts/${postId}/${uploadId}/large.webp`;
  const thumbKey = `media/posts/${postId}/${uploadId}/thumb.webp`;
  await Promise.all([
    s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: imageKey,
        Body: large,
        ContentType: 'image/webp',
        CacheControl: CACHE,
      }),
    ),
    s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: thumbKey,
        Body: thumb,
        ContentType: 'image/webp',
        CacheControl: CACHE,
      }),
    ),
  ]);
  await sendResult({
    postId,
    originalKey: key,
    status: 'ready',
    imageKey,
    thumbKey,
  });
}

const sendResult = (result: Record<string, string>) =>
  sqs.send(
    new SendMessageCommand({
      QueueUrl: RESULTS_QUEUE_URL,
      MessageBody: JSON.stringify(result),
    }),
  );

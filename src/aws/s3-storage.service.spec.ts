import { S3Client } from '@aws-sdk/client-s3';
import type { TypedConfigService } from '../config/typed-config.service.js';
import { S3StorageService } from './s3-storage.service.js';

// Presigning is a local computation: with static credentials the SDK sends nothing.
describe('S3StorageService', () => {
  const s3 = new S3Client({
    region: 'eu-central-1',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  });
  const send = vi.spyOn(s3, 'send');
  const storage = new S3StorageService(s3, {
    get: () => 'test-bucket',
  } as unknown as TypedConfigService);

  it('limits the upload to the given key, content type and 5 MB', async () => {
    const { fields } = await storage.createUploadForm(
      'uploads/post/file',
      'image/png',
    );
    const policy = JSON.parse(
      Buffer.from(fields.Policy, 'base64').toString(),
    ) as { conditions: unknown[] };

    expect(fields).toMatchObject({
      key: 'uploads/post/file',
      'Content-Type': 'image/png',
    });
    expect(policy.conditions).toEqual(
      expect.arrayContaining([
        ['content-length-range', 1, 5 * 1024 * 1024],
        ['eq', '$Content-Type', 'image/png'],
        { bucket: 'test-bucket' },
        { key: 'uploads/post/file' },
      ]),
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('creates a read URL that expires', async () => {
    const url = new URL(await storage.getReadUrl('media/large.webp', 60));

    expect(url.hostname).toContain('test-bucket');
    expect(url.pathname).toBe('/media/large.webp');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('60');
    expect(send).not.toHaveBeenCalled();
  });
});

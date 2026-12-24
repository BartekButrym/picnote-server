import { Injectable } from '@nestjs/common';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { TypedConfigService } from '../config/typed-config.service.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

@Injectable()
export class S3StorageService {
  private readonly bucket: string;

  constructor(
    private readonly s3: S3Client,
    config: TypedConfigService,
  ) {
    this.bucket = config.get('S3_MEDIA_BUCKET', { infer: true });
  }

  createUploadForm(key: string, contentType: string) {
    return createPresignedPost(this.s3, {
      Bucket: this.bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, MAX_UPLOAD_BYTES],
        ['eq', '$Content-Type', contentType],
      ],
      Fields: { 'Content-Type': contentType },
      Expires: 300,
    });
  }

  getReadUrl(key: string, expiresIn = 3600) {
    return getSignedUrl(
      this.s3,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn },
    );
  }
}

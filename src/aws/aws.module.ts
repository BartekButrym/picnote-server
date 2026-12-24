import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client } from '@aws-sdk/client-s3';
import { SQSClient } from '@aws-sdk/client-sqs';
import { TypedConfigService } from '../config/typed-config.service.js';
import { S3StorageService } from './s3-storage.service.js';

const region = (config: TypedConfigService) =>
  config.get('AWS_REGION', { infer: true });

@Global()
@Module({
  providers: [
    {
      provide: S3Client,
      inject: [ConfigService],
      useFactory: (config) => new S3Client({ region: region(config) }),
    },
    {
      provide: SQSClient,
      inject: [ConfigService],
      useFactory: (config) => new SQSClient({ region: region(config) }),
    },
    S3StorageService,
  ],
  exports: [S3Client, SQSClient, S3StorageService],
})
export class AwsModule {}

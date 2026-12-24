import { Global, Module } from '@nestjs/common';
import { TypedConfigService } from './typed-config.service.js';
import { ConfigService } from '@nestjs/config';

@Global()
@Module({
  providers: [{ provide: TypedConfigService, useExisting: ConfigService }],
  exports: [TypedConfigService],
})
export class TypedConfigModule {}

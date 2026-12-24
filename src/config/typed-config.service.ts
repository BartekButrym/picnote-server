import { ConfigService } from '@nestjs/config';
import { Env } from './env.schema.js';

export class TypedConfigService extends ConfigService<Env, true> {}

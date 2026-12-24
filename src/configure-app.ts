import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { TypedConfigService } from './config/typed-config.service.js';

/** HTTP setup shared by main.ts and the e2e tests */
export function configureApp(app: NestExpressApplication) {
  const config = app.get<TypedConfigService>(TypedConfigService);

  app.set('trust proxy', 1); // for ALB: correct req.ip (rate limiting) and req.protocol
  app.use(helmet()); // secure HTTP headers
  app.use(cookieParser()); // req.cookies
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type'],
    maxAge: 600,
  });
}

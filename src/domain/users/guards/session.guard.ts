import { Reflector } from '@nestjs/core';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SessionsService } from '../sessions/sessions.service.js';
import { TypedConfigService } from '../../../config/typed-config.service.js';
import {
  SESSION_COOKIE,
  sessionCookieOptions,
} from '../sessions/session-cookie.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly config: TypedConfigService,
  ) {}

  async canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);

    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<Request>();
    const token: string | undefined = req.cookies?.[SESSION_COOKIE];

    if (!token) throw new UnauthorizedException();

    const result = await this.sessions.validate(token);

    if (!result) throw new UnauthorizedException();

    req.user = result.user;

    if (result.renewed) {
      const isProd =
        this.config.get('NODE_ENV', { infer: true }) === 'production';

      ctx
        .switchToHttp()
        .getResponse<Response>()
        .cookie(
          SESSION_COOKIE,
          token,
          sessionCookieOptions(isProd, result.expiresAt),
        );
    }

    return true;
  }
}

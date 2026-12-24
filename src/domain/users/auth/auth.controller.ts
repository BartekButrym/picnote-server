import type { Request, Response } from 'express';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import {
  type AuthUser,
  SessionsService,
} from '../sessions/sessions.service.js';
import { TypedConfigService } from '../../../config/typed-config.service.js';
import { RegisterDto } from '../dto/register.dto.js';
import { LoginDto } from '../dto/login.dto.js';
import {
  baseCookieOptions,
  SESSION_COOKIE,
  sessionCookieOptions,
} from '../sessions/session-cookie.js';
import { CurrentUser } from '../decorators/current-user.decorator.js';
import { Public } from '../decorators/public.decorator.js';

@Controller('auth')
export class AuthController {
  private readonly isProd: boolean;

  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    config: TypedConfigService,
  ) {
    this.isProd = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  @Public()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.auth.register(dto);

    await this.startSession(user.id, req, res);

    return user;
  }

  @Public()
  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.auth.login(dto);

    await this.startSession(user.id, req, res);

    return user;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revoke(req.cookies[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, baseCookieOptions(this.isProd));
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  private async startSession(userId: string, req: Request, res: Response) {
    const { token, expiresAt } = await this.sessions.create(userId, {
      userAgent: req.get('user-agent'),
      ip: req.ip,
    });

    res.cookie(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(this.isProd, expiresAt),
    );
  }
}

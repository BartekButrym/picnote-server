import { APP_GUARD } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { PasswordService } from '../password/password.service.js';
import { SessionGuard } from '../guards/session.guard.js';
import { SessionsCleanupService } from '../sessions/sessions-cleanup.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionsService,
    PasswordService,
    SessionsCleanupService,
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [SessionsService],
})
export class AuthModule {}

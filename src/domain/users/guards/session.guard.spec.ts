import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { TypedConfigService } from '../../../config/typed-config.service.js';
import { Public } from '../decorators/public.decorator.js';
import type { SessionsService } from '../sessions/sessions.service.js';
import { SessionGuard } from './session.guard.js';

class TestController {
  @Public()
  open() {}

  closed() {}
}

describe('SessionGuard', () => {
  const user = { id: 'user-1', email: 'jan@example.com' };
  const expiresAt = new Date('2026-01-08T00:00:00.000Z');
  const sessions = { validate: vi.fn() };
  const config = { get: vi.fn() };
  const guard = new SessionGuard(
    new Reflector(),
    sessions as unknown as SessionsService,
    config as unknown as TypedConfigService,
  );

  const setup = (
    cookies: Record<string, string> = {},
    handler: 'open' | 'closed' = 'closed',
  ) => {
    const req: { cookies: typeof cookies; user?: unknown } = { cookies };
    const res = { cookie: vi.fn() };
    const ctx = {
      getHandler: () => TestController.prototype[handler],
      getClass: () => TestController,
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext;

    return { ctx, req, res };
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('lets everyone into @Public() routes', async () => {
    await expect(guard.canActivate(setup({}, 'open').ctx)).resolves.toBe(true);
    expect(sessions.validate).not.toHaveBeenCalled();
  });

  it('rejects a request without the session cookie', async () => {
    await expect(guard.canActivate(setup().ctx)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects an invalid session', async () => {
    sessions.validate.mockResolvedValue(null);
    const { ctx, req } = setup({ sid: 'bad' });

    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    expect(req.user).toBeUndefined();
  });

  it('attaches the user of a valid session', async () => {
    sessions.validate.mockResolvedValue({ user, expiresAt, renewed: false });
    const { ctx, req, res } = setup({ sid: 'token' });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(sessions.validate).toHaveBeenCalledWith('token');
    expect(req.user).toEqual(user);
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it.each([
    ['production', true],
    ['development', false],
  ])('refreshes a renewed cookie in %s (secure: %s)', async (env, secure) => {
    config.get.mockReturnValue(env);
    sessions.validate.mockResolvedValue({ user, expiresAt, renewed: true });
    const { ctx, res } = setup({ sid: 'token' });

    await guard.canActivate(ctx);

    expect(res.cookie).toHaveBeenCalledWith('sid', 'token', {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
    });
  });
});

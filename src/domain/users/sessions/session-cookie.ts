import type { CookieOptions } from 'express';

export const SESSION_COOKIE = 'sid';

export const baseCookieOptions = (isProd: boolean): CookieOptions => ({
  httpOnly: true,
  secure: isProd,
  sameSite: 'lax',
  path: '/',
});

export const sessionCookieOptions = (
  isProd: boolean,
  expiresAt: Date,
): CookieOptions => ({
  ...baseCookieOptions(isProd),
  expires: expiresAt,
});

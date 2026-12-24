import type { AuthUser } from '../domain/users/sessions/sessions.service.ts';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

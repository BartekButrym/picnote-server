import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { createFakeDb, toRow } from '../../../../test/utils/fake-db.js';
import { users } from '../../../database/database.schema.js';
import type { PasswordService } from '../password/password.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const user = {
    id: 'user-1',
    email: 'jan@example.com',
    passwordHash: 'stored-hash',
    createdAt: new Date(),
  };
  const passwords = { hash: vi.fn(), verify: vi.fn() };
  let fake: ReturnType<typeof createFakeDb>;
  let auth: AuthService;

  beforeEach(async () => {
    vi.resetAllMocks();
    fake = createFakeDb();
    auth = new AuthService(fake.db, passwords as unknown as PasswordService);
    passwords.hash.mockResolvedValueOnce('dummy-hash');
    await auth.onModuleInit();
  });

  describe('register', () => {
    const dto = { email: ' Jan@Example.com ', password: 'plain-password' };

    it('stores a normalized email and the hash, never the password', async () => {
      passwords.hash.mockResolvedValue('new-hash');
      fake.nextRows([user.id, user.email]);

      await expect(auth.register(dto)).resolves.toEqual({
        id: user.id,
        email: user.email,
      });

      const [sql] = fake.statements();
      expect(sql).toContain("'jan@example.com'");
      expect(sql).toContain("'new-hash'");
      expect(sql).not.toContain('plain-password');
    });

    it('reports a taken email as a conflict', async () => {
      fake.query.mockRejectedValue(
        Object.assign(new Error('duplicate key'), { code: '23505' }),
      );

      await expect(auth.register(dto)).rejects.toThrow(ConflictException);
    });

    it('does not disguise other database errors as a conflict', async () => {
      const cause = new Error('connection lost');
      fake.query.mockRejectedValue(cause);

      await expect(auth.register(dto)).rejects.toMatchObject({ cause });
    });
  });

  describe('login', () => {
    const dto = { email: ' Jan@Example.com ', password: 'plain-password' };

    it('returns the user without the password hash', async () => {
      fake.nextRows(toRow(users, user));
      passwords.verify.mockResolvedValue(true);

      await expect(auth.login(dto)).resolves.toEqual({
        id: user.id,
        email: user.email,
      });
      expect(passwords.verify).toHaveBeenCalledWith(
        'stored-hash',
        dto.password,
      );
      expect(fake.statements()[0]).toContain(
        `"users"."email" = 'jan@example.com'`,
      );
    });

    it('rejects a wrong password', async () => {
      fake.nextRows(toRow(users, user));
      passwords.verify.mockResolvedValue(false);

      await expect(auth.login(dto)).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
    });

    it('verifies a dummy hash for an unknown email and always rejects', async () => {
      passwords.verify.mockResolvedValue(true);

      await expect(auth.login(dto)).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
      expect(passwords.verify).toHaveBeenCalledWith('dummy-hash', dto.password);
    });
  });
});

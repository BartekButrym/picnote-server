import {
  ConflictException,
  Inject,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../database/database.constants.js';
import { PasswordService } from '../password/password.service.js';
import { RegisterDto } from '../dto/register.dto.js';
import { users } from '../../../database/database.schema.js';
import { LoginDto } from '../dto/login.dto.js';

@Injectable()
export class AuthService implements OnModuleInit {
  /**
   * This is a hash of a "dummy" password.
   * The login process checks the provided password
   * against this hash whenever a user does not exist.
   * As a result, the response time remains similar
   * regardless of whether the email address exists or not,
   * making it impossible to determine who has an account.
   */
  private dummyHash!: string;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly passwords: PasswordService,
  ) {}

  async onModuleInit() {
    this.dummyHash = await this.passwords.hash('dummy-password-for-timing');
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await this.passwords.hash(dto.password);

    try {
      const [user] = await this.db
        .insert(users)
        .values({ email, passwordHash })
        .returning({ id: users.id, email: users.email });

      return user;
    } catch (error: any) {
      if ((error?.code ?? error?.cause?.code) === '23505') {
        throw new ConflictException('Email already registered');
      }

      throw error;
    }
  }

  async login(dto: LoginDto) {
    const email = dto.email.trim().toLowerCase();
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    const ok = await this.passwords.verify(
      user?.passwordHash ?? this.dummyHash,
      dto.password,
    );

    if (!user || !ok) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return { id: user.id, email: user.email };
  }
}

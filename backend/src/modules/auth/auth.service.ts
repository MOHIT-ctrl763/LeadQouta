import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { signAccessToken, type UserRole } from '../../utils/jwt.js';
import { verifyPassword } from '../../utils/password.js';
import type { LoginInput } from './auth.schema.js';

export type UserStatusType = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface AuthUserRecord {
  id: string;
  fullName: string;
  email: string;
  mobile: string | null;
  role: UserRole;
  status: UserStatusType;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  mobile: string | null;
  role: UserRole;
  status: UserStatusType;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthUserRepository {
  findByEmail(email: string): Promise<AuthUserRecord | null>;
  findById(id: string): Promise<SafeUser | null>;
}

export function toSafeUser(user: AuthUserRecord): SafeUser {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export const prismaAuthUserRepository: AuthUserRepository = {
  async findByEmail(email: string): Promise<AuthUserRecord | null> {
    const user = await prisma.user.findUnique({
      where: { email },
    });
    return user;
  },

  async findById(id: string): Promise<SafeUser | null> {
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        email: true,
        mobile: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return user;
  },
};

export interface AuthService {
  login(input: LoginInput): Promise<{ accessToken: string; user: SafeUser }>;
  getCurrentUser(userId: string): Promise<SafeUser>;
}

export function createAuthService(
  repository: AuthUserRepository = prismaAuthUserRepository
): AuthService {
  return {
    async login(input: LoginInput): Promise<{ accessToken: string; user: SafeUser }> {
      const user = await repository.findByEmail(input.email);
      if (!user) {
        throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
      }

      const passwordMatches = await verifyPassword(input.password, user.passwordHash);
      if (!passwordMatches) {
        throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
      }

      if (user.status !== 'ACTIVE') {
        throw new AppError(403, 'User account is not active', 'ACCOUNT_INACTIVE');
      }

      const accessToken = signAccessToken({
        sub: user.id,
        email: user.email,
        role: user.role,
      });

      return {
        accessToken,
        user: toSafeUser(user),
      };
    },

    async getCurrentUser(userId: string): Promise<SafeUser> {
      const user = await repository.findById(userId);
      if (!user) {
        throw new AppError(401, 'User not found', 'UNAUTHORIZED');
      }

      if (user.status !== 'ACTIVE') {
        throw new AppError(403, 'User account is not active', 'ACCOUNT_INACTIVE');
      }

      return user;
    },
  };
}

export const authService = createAuthService();

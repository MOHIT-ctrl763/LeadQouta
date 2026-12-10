import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AppError } from './errors.js';

export const USER_ROLES = [
  'SUPER_ADMIN',
  'SALES_MANAGER',
  'SALES_EXECUTIVE',
  'QUOTATION_EXECUTIVE',
  'SENIOR_MANAGER',
  'UPPER_MANAGER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

const accessTokenPayloadSchema = z.object({
  sub: z.string().min(1),
  email: z.string().email(),
  role: z.enum(USER_ROLES),
});

export type AccessTokenPayload = z.infer<typeof accessTokenPayloadSchema>;

export function signAccessToken(
  payload: AccessTokenPayload,
  secret: string = env.jwtSecret,
  expiresIn: SignOptions['expiresIn'] = env.jwtExpiresIn as SignOptions['expiresIn']
): string {
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn,
  });
}

export function verifyAccessToken(token: string, secret: string = env.jwtSecret): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
    });
    const parsed = accessTokenPayloadSchema.safeParse(decoded);
    if (!parsed.success) {
      throw new AppError(401, 'Invalid token payload', 'INVALID_TOKEN');
    }
    return parsed.data;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(401, 'Invalid or expired access token', 'UNAUTHORIZED');
  }
}

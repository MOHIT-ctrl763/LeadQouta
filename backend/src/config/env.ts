import 'dotenv/config';
import crypto from 'node:crypto';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(16).optional(),
  JWT_EXPIRES_IN: z.string().min(1).default('1d'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.data;

if (data.NODE_ENV === 'production') {
  if (!data.DATABASE_URL) {
    console.error('DATABASE_URL is required in production.');
    process.exit(1);
  }
  if (!data.JWT_SECRET || data.JWT_SECRET.length < 32) {
    console.error('JWT_SECRET (at least 32 characters) is required in production.');
    process.exit(1);
  }
}

const resolvedJwtSecret = data.JWT_SECRET ?? crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: data.NODE_ENV,
  port: data.PORT,
  databaseUrl: data.DATABASE_URL,
  jwtSecret: resolvedJwtSecret,
  jwtExpiresIn: data.JWT_EXPIRES_IN,
} as const;

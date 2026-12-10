import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required').max(128, 'Password exceeds maximum length'),
});

export type LoginInput = z.infer<typeof loginSchema>;

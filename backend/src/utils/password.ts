import bcrypt from 'bcrypt';

const DEFAULT_BCRYPT_ROUNDS = 12;

export async function hashPassword(plainPassword: string, rounds = DEFAULT_BCRYPT_ROUNDS): Promise<string> {
  return bcrypt.hash(plainPassword, rounds);
}

export async function verifyPassword(plainPassword: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

import 'dotenv/config';
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = 12;

async function main() {
  const fullName = process.env.SEED_ADMIN_FULL_NAME?.trim() || 'Super Admin';
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const mobile = process.env.SEED_ADMIN_MOBILE?.trim() || null;
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!email) {
    throw new Error('SEED_ADMIN_EMAIL must be set in your .env file before running the seed script.');
  }

  if (!password || password.length < 8) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must be set in your .env file (minimum 8 characters) before running the seed script.'
    );
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const superAdmin = await prisma.user.upsert({
    where: { email },
    update: {
      fullName,
      mobile,
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      passwordHash,
    },
    create: {
      fullName,
      email,
      mobile,
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      passwordHash,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      mobile: true,
      role: true,
      status: true,
      createdAt: true,
    },
  });

  console.log('Seeded SUPER_ADMIN user:', {
    id: superAdmin.id,
    fullName: superAdmin.fullName,
    email: superAdmin.email,
    role: superAdmin.role,
    status: superAdmin.status,
  });
}

main()
  .catch((error) => {
    console.error('Seed failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

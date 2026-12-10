import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../app.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import { signAccessToken, verifyAccessToken } from '../../utils/jwt.js';
import {
  createAuthService,
  type AuthUserRecord,
  type AuthUserRepository,
} from './auth.service.js';

async function createTestFixture() {
  const passwordHash = await hashPassword('SuperSecret#123', 4);
  const now = new Date('2026-01-01T00:00:00.000Z');

  const users: AuthUserRecord[] = [
    {
      id: 'user-super-admin-1',
      fullName: 'Super Admin',
      email: 'admin@example.com',
      mobile: '+15550001111',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      passwordHash,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'user-inactive-2',
      fullName: 'Inactive Exec',
      email: 'inactive@example.com',
      mobile: null,
      role: 'SALES_EXECUTIVE',
      status: 'INACTIVE',
      passwordHash,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const repository: AuthUserRepository = {
    async findByEmail(email: string) {
      return users.find((u) => u.email === email) ?? null;
    },
    async findById(id: string) {
      const match = users.find((u) => u.id === id);
      if (!match) return null;
      const { passwordHash: _omitted, ...safe } = match;
      return safe;
    },
  };

  return {
    authService: createAuthService(repository),
    app: createApp({ authService: createAuthService(repository) }),
  };
}

test('password utility hashes and verifies passwords with bcrypt', async () => {
  const hash = await hashPassword('CorrectHorseBatteryStaple', 4);
  assert.notEqual(hash, 'CorrectHorseBatteryStaple');
  assert.equal(await verifyPassword('CorrectHorseBatteryStaple', hash), true);
  assert.equal(await verifyPassword('WrongPassword', hash), false);
});

test('jwt utility signs and verifies HS256 access tokens and rejects tampered tokens', () => {
  const token = signAccessToken({
    sub: 'user-1',
    email: 'admin@example.com',
    role: 'SUPER_ADMIN',
  });
  const payload = verifyAccessToken(token);
  assert.equal(payload.sub, 'user-1');
  assert.equal(payload.email, 'admin@example.com');
  assert.equal(payload.role, 'SUPER_ADMIN');

  assert.throws(() => verifyAccessToken(`${token}tampered`), /Invalid or expired/);
});

test('HTTP endpoints: /api/health, /api/auth/login, and JWT-protected /api/auth/me', async () => {
  const { app } = await createTestFixture();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. GET /api/health
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as { status: string };
    assert.equal(healthBody.status, 'ok');

    // 2. POST /api/auth/login validation failure
    const invalidPayloadRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email', password: '' }),
    });
    assert.equal(invalidPayloadRes.status, 400);

    // 3. POST /api/auth/login wrong password
    const wrongPasswordRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'wrong-password' }),
    });
    assert.equal(wrongPasswordRes.status, 401);

    // 4. POST /api/auth/login inactive account
    const inactiveRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'inactive@example.com', password: 'SuperSecret#123' }),
    });
    assert.equal(inactiveRes.status, 403);

    // 5. POST /api/auth/login valid SUPER_ADMIN
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'ADMIN@example.com', password: 'SuperSecret#123' }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as {
      accessToken: string;
      user: Record<string, unknown>;
    };
    assert.equal(typeof loginBody.accessToken, 'string');
    assert.equal(loginBody.user.email, 'admin@example.com');
    assert.equal(loginBody.user.role, 'SUPER_ADMIN');
    assert.equal('passwordHash' in loginBody.user, false);

    // 6. GET /api/auth/me without token
    const noTokenRes = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noTokenRes.status, 401);

    // 7. GET /api/auth/me with invalid token
    const badTokenRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badTokenRes.status, 401);

    // 8. GET /api/auth/me with valid token
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { authorization: `Bearer ${loginBody.accessToken}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as { user: Record<string, unknown> };
    assert.equal(meBody.user.id, 'user-super-admin-1');
    assert.equal(meBody.user.role, 'SUPER_ADMIN');
    assert.equal('passwordHash' in meBody.user, false);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

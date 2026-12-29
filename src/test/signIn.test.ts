// @vitest-environment edge-runtime
// Signs in through the real auth action against an in-memory backend.
import { register as registerRateLimiter } from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { exportJWK, exportPKCS8, generateKeyPair } from 'jose';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../convex/_generated/api';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.{ts,js}');
const email = 'awa@example.test';

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  vi.stubEnv('JWT_PRIVATE_KEY', await exportPKCS8(privateKey));
  vi.stubEnv('JWKS', JSON.stringify({ keys: [{ use: 'sig', ...(await exportJWK(publicKey)) }] }));
  vi.stubEnv('CONVEX_SITE_URL', 'https://example.test');
});

let t: ReturnType<typeof convexTest>;
const signIn = (password: string, address = email) =>
  t.action(api.auth.signIn, { provider: 'credentials', params: { email: address, password } });

beforeEach(() => {
  t = convexTest(schema, modules);
  registerRateLimiter(t);
});

describe('credentials sign-in', () => {
  it('creates an account, then accepts only its password', async () => {
    expect((await signIn('correct horse')).tokens).toBeTruthy();
    expect((await signIn('correct horse')).tokens).toBeTruthy();
    await expect(signIn('wrong horse')).rejects.toThrow(/Invalid email or password/);
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(1);
  });

  it('refuses a short password for a new account', async () => {
    await expect(signIn('short')).rejects.toThrow(/at least 8/);
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(0);
  });

  it('stops password guessing, even with the right password, without affecting others', async () => {
    await signIn('correct horse');
    for (let i = 0; i < 10; i++) await expect(signIn(`guess-${i}`)).rejects.toThrow(/Invalid/);
    await expect(signIn('correct horse')).rejects.toThrow(/Too many/);
    expect((await signIn('another one', 'modou@example.test')).tokens).toBeTruthy();
  });

  it('forgets failed attempts after a successful sign-in', async () => {
    await signIn('correct horse');
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 6; i++) await expect(signIn('nope nope')).rejects.toThrow(/Invalid/);
      expect((await signIn('correct horse')).tokens).toBeTruthy();
    }
  });
});

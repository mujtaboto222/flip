import { describe, expect, it } from 'vitest';
import type { CallableRequest } from 'firebase-functions/v2/https';
import { reasonArg, requireAdmin } from './admin.js';

const req = (token: Record<string, unknown> | null) => ({ auth: token ? { uid: 'u1', token } : undefined }) as unknown as CallableRequest;
describe('admin checks', () => {
  it('needs the admin claim', () => {
    expect(() => requireAdmin(req(null))).toThrow(/Sign in/);
    expect(() => requireAdmin(req({ admin: 'true' }))).toThrow(/Administrators/);
    expect(requireAdmin(req({ admin: true }))).toBe('u1');
  });
  it('cleans reasons', () => {
    expect(() => reasonArg('  ')).toThrow();
    expect(reasonArg(undefined, false)).toBe('');
    expect(reasonArg('a\u0000b\nc')).toBe('a b c');
    expect(reasonArg('x'.repeat(900))).toHaveLength(500);
  });
});

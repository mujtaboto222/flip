import { describe, expect, it } from 'vitest';
import { cleanVisit, makeToken, MAX_SECONDS, readToken, TOKEN_LIFE_MS } from './analytics.js';

const K = Buffer.alloc(32, 7), PID = 'p'.repeat(20);
describe('view tokens', () => {
  it('round-trips and rejects tampering, other keys and old tokens', () => {
    const t = makeToken(K, PID, 1000, 'nonce');
    expect(readToken(K, t, 2000)).toEqual({ pid: PID, nonce: 'nonce', at: 1000 });
    expect(readToken(K, t.replace(PID, 'q'.repeat(20)), 2000)).toBeNull();
    expect(readToken(Buffer.alloc(32, 8), t, 2000)).toBeNull();
    expect(readToken(K, t, 1000 + TOKEN_LIFE_MS + 1)).toBeNull();
    expect(readToken(K, 'a.b.c', 2000)).toBeNull();
    expect(readToken(K, 42, 2000)).toBeNull();
  });
});
describe('visit reports', () => {
  it('caps time and keeps distinct valid pages', () => {
    expect(cleanVisit({ seconds: 1e9, pages: [1, 1, 2, -1, 3.5, 'x', 999], last: true })).toEqual({ seconds: MAX_SECONDS, pages: [1, 2], last: true });
    expect(cleanVisit({ seconds: -1, pages: [] })).toBeNull();
    expect(cleanVisit(null)).toBeNull();
  });
});

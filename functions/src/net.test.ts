import { describe, expect, it } from 'vitest';
import { clientIp } from './net.js';

describe('clientIp', () => {
  it('uses the last forwarded address, which the caller cannot forge', () => {
    expect(clientIp({ headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.9' }, ip: '1.2.3.4' })).toBe('203.0.113.9');
  });
  it('falls back to the socket address, then to unknown', () => {
    expect(clientIp({ headers: {}, ip: '198.51.100.2' })).toBe('198.51.100.2');
    expect(clientIp(undefined)).toBe('unknown');
  });
  it('handles a repeated header', () => {
    expect(clientIp({ headers: { 'x-forwarded-for': ['9.9.9.9', '203.0.113.7'] } })).toBe('203.0.113.7');
  });
});

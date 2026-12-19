import { describe, expect, it } from 'vitest';
import { cleanPhone, cleanProfile, safeUrl } from './profile';

describe('profile cleaning', () => {
  it('only keeps http(s) links', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('data:text/html,hi')).toBe('');
    expect(safeUrl('linkedin.com/in/dr-a')).toBe('https://linkedin.com/in/dr-a');
    expect(safeUrl('https://clinic.example/')).toBe('https://clinic.example/');
    expect(safeUrl('localhost')).toBe('');
  });
  it('phones', () => {
    expect(cleanPhone('+966 50 123 4567')).toBe('+966501234567');
    expect(cleanPhone('abc')).toBe('');
  });
  it('drops unknown keys, clips lengths and empty entries', () => {
    const p = cleanProfile({ fullName: 'x'.repeat(500), education: [{ id: '1', title: '', org: '', start: '', end: '', detail: '' }, { id: '2', title: 'BDS', org: 'KSU', start: '2015', end: '2020', detail: '' }], ...({ isAdmin: true } as object) });
    expect(p.fullName.length).toBe(120);
    expect(p.education).toHaveLength(1);
    expect((p as unknown as Record<string, unknown>).isAdmin).toBeUndefined();
  });
});

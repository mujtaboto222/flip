import { describe, expect, it, vi } from 'vitest';
vi.stubGlobal('addEventListener', () => {});
const { safeNext } = await import('./router');

describe('safeNext', () => {
  it('allows same-site paths only', () => {
    expect(safeNext('/app/cases')).toBe('/app/cases');
    expect(safeNext('https://evil.example')).toBe('/app');
    expect(safeNext('//evil.example')).toBe('/app');
    expect(safeNext('/\\evil.example')).toBe('/app');
    expect(safeNext(null)).toBe('/app');
  });
});

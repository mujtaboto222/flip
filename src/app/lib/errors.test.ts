import { describe, expect, it } from 'vitest';
import { fnMessage } from './errors';
describe('fnMessage', () => {
  it('keeps our messages without the status suffix, hides everything else', () => {
    expect(fnMessage({ code: 'functions/failed-precondition', message: 'Remove this case first. [400]' }, 'x')).toBe('Remove this case first.');
    expect(fnMessage({ code: 'functions/internal', message: 'stack...' }, 'fallback')).toBe('fallback');
    expect(fnMessage(new Error('boom'), 'fallback')).toBe('fallback');
  });
});

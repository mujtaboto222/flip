import { describe, expect, it } from 'vitest';
import { authMessage, cleanText, isEmail, passwordProblem, passphraseProblem } from './validate';

describe('validation', () => {
  it('emails', () => {
    expect(isEmail('dr@clinic.com')).toBe(true);
    expect(isEmail('dr@clinic')).toBe(false);
    expect(isEmail('a b@c.com')).toBe(false);
  });
  it('passwords', () => {
    expect(passwordProblem('short1')).toMatch(/10/);
    expect(passwordProblem('onlyletters!!')).toMatch(/number/);
    expect(passwordProblem('smile-2026-portfolio')).toBeNull();
  });
  it('text cleanup', () => {
    expect(cleanText('  Dr   Jane \n Doe ', 50)).toBe('Dr Jane Doe');
    expect(cleanText('x'.repeat(10), 4)).toBe('xxxx');
  });
  it('auth messages never leak raw codes', () => {
    expect(authMessage('auth/invalid-credential')).not.toContain('auth/');
    expect(authMessage('weird/code')).toBe('Something went wrong. Please try again.');
  });
});

describe('passphraseProblem', () => {
  it('needs length, variety, and no email', () => {
    expect(passphraseProblem('short words')).toMatch(/12/);
    expect(passphraseProblem('aaaaaaaaaaaaaaaa')).toMatch(/varied/);
    expect(passphraseProblem('sara.harbi likes tea', 'sara.harbi@clinic.example')).toMatch(/email/);
    expect(passphraseProblem('copper lantern orbit maple')).toBeNull();
  });
});

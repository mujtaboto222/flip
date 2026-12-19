// Input checks shared by forms. Server-side rules enforce the security-relevant ones again.
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());

export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (!/[a-z]/i.test(pw) || !/[0-9]/.test(pw)) return 'Use letters and at least one number.';
  return null;
}

/** Vault passphrase: protects clinical content, so stricter than the account password. */
export function passphraseProblem(p: string, email?: string | null): string | null {
  const t = p.normalize('NFKC');
  if (t.length < 12) return 'Use at least 12 characters. A few unrelated words work well.';
  if (new Set(t.toLowerCase()).size < 6) return 'Use more varied characters.';
  const local = email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && t.toLowerCase().includes(local)) return 'Do not include your email address.';
  return null;
}

export const cleanText = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Firebase Auth error codes → calm, specific messages. Never echo raw server text. */
export function authMessage(code: string | undefined): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return 'That email and password do not match an account.';
    case 'auth/email-already-in-use': return 'An account with this email already exists. Sign in instead.';
    case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request': return 'The Google window was closed before signing in.';
    case 'auth/network-request-failed': return 'No connection. Check your internet and try again.';
    case 'auth/requires-recent-login': return 'For your security, sign in again before doing this.';
    case 'auth/weak-password': return 'Choose a stronger password.';
    default: return 'Something went wrong. Please try again.';
  }
}

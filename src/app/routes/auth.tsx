import { useState, type FormEvent } from 'react';
import { AuthLayout, ErrorNote } from '../ui/AuthLayout';
import { auth } from '../../shared/firebase';
import { navigate } from '../lib/router';
import { authMessage, isEmail, passwordProblem } from '../lib/validate';
import { reloadSession, resendVerification, sendReset, signInEmail, signInGoogle, signOutNow, signUpEmail, useSession } from '../lib/auth';

const code = (e: unknown) => (e as { code?: string })?.code;

function GoogleButton({ onError }: { onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn block" type="button" disabled={busy}
      onClick={async () => { setBusy(true); try { await signInGoogle(); } catch (e) { onError(authMessage(code(e))); } finally { setBusy(false); } }}>
      Continue with Google
    </button>
  );
}

export function SignIn() {
  const [email, setEmail] = useState(''), [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (!isEmail(email)) return setError('Enter a valid email address.');
    setBusy(true);
    try { await signInEmail(email, pw); } catch (err) { setError(authMessage(code(err))); } finally { setBusy(false); }
  };
  return (
    <AuthLayout>
      <h1>Sign in</h1>
      <GoogleButton onError={setError} />
      <div className="divider">or</div>
      <form className="stack" onSubmit={submit} noValidate>
        <label className="field"><span>Email</span><input className="input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="field"><span>Password</span><input className="input" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
        <ErrorNote text={error} />
        <button className="btn primary block" disabled={busy || !email || !pw}>Sign in</button>
      </form>
      <p className="small muted"><a href="/reset" onClick={e => { e.preventDefault(); navigate('/reset'); }}>Forgot password?</a> · New here? <a href="/signup" onClick={e => { e.preventDefault(); navigate('/signup'); }}>Create an account</a></p>
    </AuthLayout>
  );
}

export function SignUp() {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (!isEmail(email)) return setError('Enter a valid email address.');
    const p = passwordProblem(pw); if (p) return setError(p);
    if (!agree) return setError('Please accept the Terms and Privacy Policy to continue.');
    setBusy(true);
    try { await signUpEmail(email, pw); navigate('/verify', true); } catch (err) { setError(authMessage(code(err))); } finally { setBusy(false); }
  };
  return (
    <AuthLayout>
      <h1>Create your account</h1>
      <GoogleButton onError={setError} />
      <div className="divider">or</div>
      <form className="stack" onSubmit={submit} noValidate>
        <label className="field"><span>Email</span><input className="input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="field"><span>Password</span><input className="input" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} />
          <span className="faint small" style={{ marginTop: 6 }}>At least 10 characters, with letters and a number.</span></label>
        <label className="row small muted"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> I accept the Terms of Service and Privacy Policy.</label>
        <ErrorNote text={error} />
        <button className="btn primary block" disabled={busy}>Create account</button>
      </form>
      <p className="small muted">Already have an account? <a href="/signin" onClick={e => { e.preventDefault(); navigate('/signin'); }}>Sign in</a></p>
    </AuthLayout>
  );
}

export function VerifyEmail() {
  const s = useSession();
  const [note, setNote] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const email = s.status === 'signed-in' ? s.user.email : '';
  return (
    <AuthLayout>
      <h1>Check your email</h1>
      <p className="muted">We sent a verification link to <strong>{email}</strong>. Open it, then come back here.</p>
      <ErrorNote text={error} />
      {note && <p className="notice ok">{note}</p>}
      <button className="btn primary block" onClick={async () => { setError(null); await reloadSession(); if (!(await isVerifiedNow())) setError('Not verified yet. Open the link in the email first.'); }}>I have verified my email</button>
      <button className="btn block" onClick={async () => { try { await resendVerification(); setNote('A new link is on its way.'); } catch (e) { setError(authMessage(code(e))); } }}>Send the link again</button>
      <button className="btn ghost block" onClick={() => signOutNow()}>Use a different account</button>
    </AuthLayout>
  );
}
async function isVerifiedNow() {
  return auth.currentUser?.emailVerified === true;
}

export function ResetPassword() {
  const [email, setEmail] = useState(''), [sent, setSent] = useState(false), [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (!isEmail(email)) return setError('Enter a valid email address.');
    try { await sendReset(email); } catch (err) { if (code(err) !== 'auth/user-not-found') return setError(authMessage(code(err))); }
    setSent(true);   // same answer whether or not the account exists
  };
  return (
    <AuthLayout>
      <h1>Reset your password</h1>
      <p className="muted small">Resetting your sign-in password does not unlock encrypted cases. You will still need your vault passphrase or recovery key.</p>
      {sent ? <p className="notice ok">If an account exists for that email, a reset link is on its way.</p> : (
        <form className="stack" onSubmit={submit} noValidate>
          <label className="field"><span>Email</span><input className="input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          <ErrorNote text={error} />
          <button className="btn primary block">Send reset link</button>
        </form>
      )}
      <p className="small muted"><a href="/signin" onClick={e => { e.preventDefault(); navigate('/signin'); }}>Back to sign in</a></p>
    </AuthLayout>
  );
}

import { useMemo, useState, type FormEvent } from 'react';
import { AuthLayout, ErrorNote } from '../ui/AuthLayout';
import { prepareVault, saveVault, unlock } from '../lib/vault';
import { signOutNow, type Session } from '../lib/auth';
import { passphraseProblem } from '../lib/validate';
import { BRAND } from '../../shared/config';

type SignedIn = Extract<Session, { status: 'signed-in' }>;
type Prepared = Awaited<ReturnType<typeof prepareVault>>;

const RememberBox = ({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) => (
  <label className="check">
    <input type="checkbox" checked={value} onChange={e => onChange(e.target.checked)} />
    <span>Keep unlocked on this computer<br /><span className="faint small">Leave this off on a shared or clinic computer. Signing out always locks it.</span></span>
  </label>
);

// Onboarding step 2. Creates the master key on this device. Nothing reaches the server until the
// user has proved they saved the recovery key, and then only in wrapped form.
export function VaultSetup({ session }: { session: SignedIn }) {
  const [stage, setStage] = useState<'passphrase' | 'recovery' | 'confirm'>('passphrase');
  const [pass, setPass] = useState(''), [pass2, setPass2] = useState('');
  const [remember, setRemember] = useState(true);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [saved, setSaved] = useState(false);
  const [answers, setAnswers] = useState(['', '']);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const groups = prepared?.recoveryKey.split('-') ?? [];
  const asked = useMemo(() => {
    const a = 1 + Math.floor(Math.random() * 6), b = 7 + Math.floor(Math.random() * 6);
    return [a, b];
  }, [prepared]);

  const createKeys = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    const problem = passphraseProblem(pass, session.user.email);
    if (problem) return setError(problem);
    if (pass !== pass2) return setError('The two passphrases do not match.');
    setBusy(true);
    try { setPrepared(await prepareVault(pass)); setStage('recovery'); }
    catch { setError('This browser could not create encryption keys. Update it and try again.'); }
    finally { setBusy(false); }
  };

  const copy = () => { if (prepared) void navigator.clipboard.writeText(prepared.recoveryKey); };
  const download = () => {
    if (!prepared) return;
    const text = `${BRAND.name} recovery key\n\n${prepared.recoveryKey}\n\nAccount: ${session.user.email ?? ''}\nCreated: ${new Date().toISOString().slice(0, 10)}\n\n`
      + `This key opens your encrypted cases if you forget your passphrase. Keep it offline and private.\n`
      + `${BRAND.name} does not have a copy and cannot recover it.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${BRAND.name.replace(/\s+/g, '-').toLowerCase()}-recovery-key.txt` });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const finish = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (!prepared) return;
    const norm = (s: string) => s.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (norm(answers[0]!) !== groups[asked[0]! - 1] || norm(answers[1]!) !== groups[asked[1]! - 1]) {
      return setError('Those groups do not match. Go back and check your saved key.');
    }
    setBusy(true);
    try { await saveVault(session.user.uid, prepared, remember); }
    catch { setError('Could not save. Check your connection and try again.'); setBusy(false); }
  };

  return (
    <AuthLayout>
      <p className="eyebrow">Step 2 of 2</p>
      {stage === 'passphrase' && <>
        <h1>Protect your cases</h1>
        <p className="muted">Clinical photographs and notes are encrypted on this computer before upload. Your passphrase opens them. It is separate from your sign-in password, and we never receive it, so we cannot reset it.</p>
        <form className="stack" onSubmit={createKeys} noValidate>
          <label className="field"><span>Vault passphrase</span><input className="input" type="password" autoComplete="new-password" value={pass} onChange={e => setPass(e.target.value)} placeholder="At least 12 characters" /></label>
          <label className="field"><span>Repeat passphrase</span><input className="input" type="password" autoComplete="new-password" value={pass2} onChange={e => setPass2(e.target.value)} /></label>
          <RememberBox value={remember} onChange={setRemember} />
          <ErrorNote text={error} />
          <button className="btn primary block" disabled={busy}>{busy ? 'Creating keys…' : 'Create my keys'}</button>
        </form>
      </>}

      {stage === 'recovery' && prepared && <>
        <h1>Save your recovery key</h1>
        <p className="muted">If you forget your passphrase, this key is the only way to open your cases. Store it offline: printed, or in a password manager.</p>
        <div className="recovery-key" aria-label="Recovery key">{groups.map((g, i) => <span key={i}><small>{i + 1}</small>{g}</span>)}</div>
        <div className="row"><button type="button" className="btn" onClick={copy}>Copy</button><button type="button" className="btn" onClick={download}>Download as text file</button></div>
        <label className="check"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /><span>I have saved my recovery key. I understand {BRAND.name} cannot recover it.</span></label>
        <button className="btn primary block" disabled={!saved} onClick={() => { setError(null); setStage('confirm'); }}>Continue</button>
      </>}

      {stage === 'confirm' && <>
        <h1>Check your saved key</h1>
        <p className="muted">From the key you saved, type group {asked[0]} and group {asked[1]}.</p>
        <form className="stack" onSubmit={finish} noValidate>
          {[0, 1].map(i => (
            <label className="field" key={i}><span>Group {asked[i]}</span>
              <input className="input mono" maxLength={4} autoComplete="off" spellCheck={false} value={answers[i]} onChange={e => setAnswers(a => a.map((v, j) => j === i ? e.target.value : v))} /></label>
          ))}
          <ErrorNote text={error} />
          <button className="btn primary block" disabled={busy}>{busy ? 'Saving…' : 'Finish setup'}</button>
          <button type="button" className="btn ghost block" onClick={() => setStage('recovery')}>Show the key again</button>
        </form>
      </>}
    </AuthLayout>
  );
}

// Shown on a new browser, after sign-out, or when "keep unlocked" was off.
export function VaultUnlock({ session, hasPassphrase }: { session: SignedIn; hasPassphrase: boolean }) {
  const [method, setMethod] = useState<'passphrase' | 'recovery'>(hasPassphrase ? 'passphrase' : 'recovery');
  const [secret, setSecret] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    if (!secret.trim()) return setError(method === 'passphrase' ? 'Enter your vault passphrase.' : 'Enter your recovery key.');
    setBusy(true);
    try { await unlock(session.user.uid, method, secret, remember); }
    catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setError(msg === 'Wrong key' ? (method === 'passphrase' ? 'That passphrase does not open your vault.' : 'That recovery key does not open your vault.') : msg.startsWith('The recovery key') ? msg : 'Could not unlock. Try again.');
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <h1>Unlock your cases</h1>
      <p className="muted">Signed in as {session.user.email}. Your cases are encrypted; unlock them on this computer to continue.</p>
      <form className="stack" onSubmit={submit} noValidate>
        {method === 'passphrase'
          ? <label className="field"><span>Vault passphrase</span><input className="input" type="password" autoComplete="current-password" autoFocus value={secret} onChange={e => setSecret(e.target.value)} /></label>
          : <label className="field"><span>Recovery key</span><input className="input mono" autoComplete="off" spellCheck={false} autoFocus value={secret} onChange={e => setSecret(e.target.value)} placeholder="XXXX-XXXX-…" /></label>}
        <RememberBox value={remember} onChange={setRemember} />
        <ErrorNote text={error} />
        <button className="btn primary block" disabled={busy}>{busy ? 'Unlocking…' : 'Unlock'}</button>
        {hasPassphrase && <button type="button" className="btn ghost block" onClick={() => { setSecret(''); setError(null); setMethod(m => m === 'passphrase' ? 'recovery' : 'passphrase'); }}>
          {method === 'passphrase' ? 'Use my recovery key instead' : 'Use my passphrase instead'}</button>}
        <button type="button" className="btn ghost block" onClick={() => void signOutNow()}>Sign out</button>
      </form>
      <p className="faint small">Lost both your passphrase and recovery key? Encrypted cases cannot be opened by anyone, including us.</p>
    </AuthLayout>
  );
}

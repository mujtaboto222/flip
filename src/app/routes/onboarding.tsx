import { useState, type FormEvent } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { LEGAL, SPECIALTIES } from '../../shared/config';
import { AuthLayout, ErrorNote } from '../ui/AuthLayout';
import { reloadSession, type Session } from '../lib/auth';
import { cleanText } from '../lib/validate';

/** What is stored when the user accepts the current Terms and Privacy Policy (firestore.rules checks the time). */
export const legalAcceptance = () => ({ terms: LEGAL.terms.version, privacy: LEGAL.privacy.version, acceptedAt: serverTimestamp() });

export function LegalCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="row small muted" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ marginTop: 3 }} />
      <span>I accept the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> and the <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
  );
}

// Step 1 of onboarding: specialty and the basics of the professional profile.
// The encryption vault (passphrase + recovery key) is set up before the first clinical case (Phase 3).
export function Onboarding({ session }: { session: Extract<Session, { status: 'signed-in' }> }) {
  const [fullName, setFullName] = useState(session.user.displayName ?? '');
  const [title, setTitle] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    const name = cleanText(fullName, 120);
    if (!name) return setError('Enter your name as it should appear on your portfolio.');
    if (!specialty) return setError('Choose your specialty.');
    if (!agree) return setError('Please accept the Terms of Service and Privacy Policy to continue.');
    setBusy(true);
    try {
      const uid = session.user.uid, batch = writeBatch(db);
      batch.set(doc(db, 'users', uid), { specialty, onboarded: true, legal: legalAcceptance(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      batch.set(doc(db, 'profiles', uid), { fullName: name, title: cleanText(title, 120), specialty, email: session.user.email ?? '', updatedAt: serverTimestamp() }, { merge: true });
      await batch.commit();
      await reloadSession();
    } catch { setError('Could not save. Check your connection and try again.'); } finally { setBusy(false); }
  };

  return (
    <AuthLayout>
      <p className="eyebrow">Step 1 of 2</p>
      <h1>Your professional profile</h1>
      <p className="muted">This appears on your portfolios. You can add qualifications, experience and contacts later.</p>
      <form className="stack" onSubmit={submit} noValidate>
        <label className="field"><span>Full name</span><input className="input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Dr Sara Al-Harbi" /></label>
        <label className="field"><span>Professional title (optional)</span><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Specialist Orthodontist" /></label>
        <label className="field"><span>Specialty</span>
          <select className="input" value={specialty} onChange={e => setSpecialty(e.target.value)}>
            <option value="" disabled>Choose…</option>
            {SPECIALTIES.map(s => <option key={s}>{s}</option>)}
          </select></label>
        <LegalCheck checked={agree} onChange={setAgree} />
        <ErrorNote text={error} />
        <button className="btn primary block" disabled={busy}>Continue</button>
      </form>
    </AuthLayout>
  );
}

import { useState, type FormEvent } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { BLOCKED_COUNTRIES, LEGAL, LOCAL_LAW_DECLARATION, SPECIALTIES } from '../../shared/config';
import { countries } from '../../shared/countries';
import { AuthLayout, ErrorNote } from '../ui/AuthLayout';
import { reloadSession, type Session } from '../lib/auth';
import { cleanText } from '../lib/validate';

/** What is stored when the user accepts the current Terms and Privacy Policy (firestore.rules checks the time). */
export const legalAcceptance = () => ({ terms: LEGAL.terms.version, privacy: LEGAL.privacy.version, acceptedAt: serverTimestamp() });

export function LegalCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="row small muted" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ marginTop: 3 }} />
      <span>I accept the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> (with the <a href="/dpa" target="_blank" rel="noopener">Data Processing Agreement</a>) and have read the <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
  );
}

/** The dentist, not the service, answers for the law where they practise (Terms §4). */
export function LocalLawCheck({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="row small muted" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ marginTop: 3 }} />
      <span>{LOCAL_LAW_DECLARATION} If they do not allow it, please do not sign up.</span></label>
  );
}

export const BLOCKED_NOTE = 'The service is not open yet to dentists who practise in this country. Your account holds nothing but your sign-in; you can sign out and come back later.';
export function CountryField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="field"><span>Country where you practise</span>
      <select className="input" value={value} onChange={e => onChange(e.target.value)}>
        <option value="" disabled>Choose…</option>
        {countries().map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select></label>
  );
}

// Step 1 of onboarding: specialty and the basics of the professional profile.
// The encryption vault (passphrase + recovery key) is set up before the first clinical case (Phase 3).
export function Onboarding({ session }: { session: Extract<Session, { status: 'signed-in' }> }) {
  const [fullName, setFullName] = useState(session.user.displayName ?? '');
  const [title, setTitle] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [country, setCountry] = useState(''), [agree, setAgree] = useState(false), [lawful, setLawful] = useState(false);
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    const name = cleanText(fullName, 120);
    if (!name) return setError('Enter your name as it should appear on your portfolio.');
    if (!specialty) return setError('Choose your specialty.');
    if (!country) return setError('Choose the country where you practise.');
    if (BLOCKED_COUNTRIES.includes(country)) return setError(BLOCKED_NOTE);
    if (!lawful) return setError('Please confirm that the rules where you practise allow you to use this service.');
    if (!agree) return setError('Please accept the Terms of Service and Privacy Policy to continue.');
    setBusy(true);
    try {
      const uid = session.user.uid, batch = writeBatch(db);
      batch.set(doc(db, 'users', uid), { specialty, country, onboarded: true, legal: legalAcceptance(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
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
        <CountryField value={country} onChange={setCountry} />
        <LocalLawCheck checked={lawful} onChange={setLawful} />
        <LegalCheck checked={agree} onChange={setAgree} />
        <ErrorNote text={error} />
        <button className="btn primary block" disabled={busy}>Continue</button>
      </form>
    </AuthLayout>
  );
}

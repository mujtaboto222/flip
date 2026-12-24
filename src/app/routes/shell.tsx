import { useEffect, useState, type ReactNode } from 'react';
import { doc, getDoc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../shared/firebase';
import { BRAND, LEGAL } from '../../shared/config';
import { CountryField, LegalCheck, LocalLawCheck, legalAcceptance } from './onboarding';
import { navigate, usePath } from '../lib/router';
import { deleteAccount, signOutNow, type Session } from '../lib/auth';
import { exportMyData } from '../lib/export';
import { lockVault } from '../lib/vault';
import { fnMessage } from '../lib/errors';
import { authMessage } from '../lib/validate';
import { ProfileEditor } from './profile';
import { CaseBuilder, CaseLibrary } from './cases';
import { PortfolioList } from './portfolios';
import { PortfolioBuilder } from './portfolio-editor';
import { Analytics } from './analytics';
import { Overview, PlanMeter } from './overview';
import { Templates } from './templates';
import { Admin } from './admin';

type SignedIn = Extract<Session, { status: 'signed-in' }>;
const NAV: [string, string][] = [
  ['/app', 'Overview'], ['/app/portfolios', 'My Portfolios'], ['/app/cases', 'Case Library'],
  ['/app/analytics', 'Analytics'], ['/app/templates', 'Templates'], ['/app/subscription', 'Subscription'], ['/app/settings', 'Settings'],
];

function Link({ to, label }: { to: string; label: string }) {
  const path = usePath();
  const current = path === to || (to === '/app/settings' && path === '/app/profile') || (to !== '/app' && path.startsWith(to + '/'));
  return <a href={to} aria-current={current ? 'page' : undefined} onClick={e => { e.preventDefault(); navigate(to); }}>{label}</a>;
}

export function Shell({ session }: { session: SignedIn }) {
  const path = usePath();
  const [isAdmin, setIsAdmin] = useState(false);
  const [openReports, setOpenReports] = useState(0);
  // A waiting report is shown on the Admin link, so a patient's complaint is seen on the next visit.
  useEffect(() => { if (isAdmin) httpsCallable<unknown, { openReports: number }>(functions, 'adminOverview')().then(r => setOpenReports(r.data.openReports), () => undefined); }, [isAdmin]);
  useEffect(() => {
    const u = session.user;
    // roles/{uid} is the source of truth; adminSync brings the token claim in step with it.
    u.getIdTokenResult().then(t => setIsAdmin(t.claims.admin === true), () => undefined);
    httpsCallable<unknown, { admin: boolean; changed: boolean }>(functions, 'adminSync')()
      .then(r => r.data.changed ? u.getIdTokenResult(true).then(t => setIsAdmin(t.claims.admin === true)) : undefined, () => undefined);
  }, [session.user]);
  const caseId = path.match(/^\/app\/cases\/([A-Za-z0-9]{20})$/)?.[1];
  const portfolioId = path.match(/^\/app\/portfolios\/([A-Za-z0-9]{20})$/)?.[1];
  const page = caseId ? 'Case Library' : portfolioId ? 'My Portfolios' : path === '/app/admin' && isAdmin ? 'Admin' : path === '/app/profile' || path === '/app/settings/account' ? 'Settings' : NAV.find(([p]) => p === path)?.[1] ?? 'Overview';
  return (
    <div className={`shell${portfolioId ? ' editing' : ''}`}>
      {/* The portfolio editor has its own menu in this place; its back arrow leads out. */}
      {!portfolioId && <aside className="side" aria-label="Main menu">
        <div className="brand">{BRAND.name}</div>
        <nav className="nav" aria-label="Main">{NAV.map(([to, label]) => <Link key={to} to={to} label={label} />)}{isAdmin && <Link to="/app/admin" label={openReports ? `Admin (${openReports} to review)` : 'Admin'} />}</nav>
        <div className="spacer" />
        <PlanMeter uid={session.user.uid} isAdmin={isAdmin} />
      </aside>}
      <main className="main">
        <Suspended uid={session.user.uid} />
        {page === 'Overview' ? <Overview uid={session.user.uid} />
          : page === 'Settings' ? <Settings session={session} account={path === '/app/settings/account'} />
          : caseId ? <CaseBuilder key={caseId} session={session} caseId={caseId} />
          : page === 'Case Library' ? <CaseLibrary session={session} />
          : portfolioId ? <PortfolioBuilder key={portfolioId} session={session} portfolioId={portfolioId} />
          : page === 'My Portfolios' ? <PortfolioList session={session} />
          : page === 'Analytics' ? <Analytics uid={session.user.uid} />
          : page === 'Templates' ? <Templates uid={session.user.uid} />
          : page === 'Admin' ? <Admin />
          : <NotBuilt title={page} />}
      </main>
      <LegalUpdate uid={session.user.uid} />
    </div>
  );
}

/** A suspended account sees why, and where to object (Terms §7). */
function Suspended({ uid }: { uid: string }) {
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => onSnapshot(doc(db, 'suspensions', uid), d => setReason(d.exists() ? String(d.get('reason') ?? '') : null), () => undefined), [uid]);
  if (reason === null) return null;
  return <p className="notice error" role="alert" style={{ marginBottom: 20 }}><strong>Your account is suspended.</strong> Reason: {reason || 'not given'}. Your portfolios are offline and you cannot make changes. {BRAND.supportEmail ? `If you disagree, write to ${BRAND.supportEmail}.` : ''} You can still download your data or delete your account in Settings.</p>;
}

/** Asks once to accept the Terms and Privacy Policy again after either changes (LEGAL versions). */
function LegalUpdate({ uid }: { uid: string }) {
  const [country, setCountry] = useState(''), [askCountry, setAskCountry] = useState(false);
  const [due, setDue] = useState(false), [agree, setAgree] = useState(false), [lawful, setLawful] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => {
    getDoc(doc(db, 'users', uid)).then(d => {
      const l = d.data()?.legal as { terms?: number; privacy?: number } | undefined;
      const noCountry = !d.data()?.country;
      setAskCountry(noCountry);
      setDue(noCountry || !l || (l.terms ?? 0) < LEGAL.terms.version || (l.privacy ?? 0) < LEGAL.privacy.version);
    }, () => undefined);
  }, [uid]);
  if (!due) return null;
  return (
    <div className="pe" role="dialog" aria-modal="true" aria-label="Updated terms">
      <div className="card stack" style={{ maxWidth: 460, margin: 'auto' }}>
        <h2 className="h3">Please review our terms</h2>
        <p className="small muted">Our Terms of Service and Privacy Policy were updated on {LEGAL.terms.updated}. Please read and accept them to keep using {BRAND.name}.</p>
        {askCountry && <CountryField value={country} onChange={setCountry} />}
        <LocalLawCheck checked={lawful} onChange={setLawful} />
        <LegalCheck checked={agree} onChange={setAgree} />
        {err && <p className="small error-text" role="alert">{err}</p>}
        <div className="row"><div className="spacer" /><button className="btn ghost" onClick={() => void signOutNow()}>Sign out</button>
          <button className="btn primary" disabled={!agree || !lawful || busy || (askCountry && !country)} onClick={async () => {
            setBusy(true); setErr('');
            try { await updateDoc(doc(db, 'users', uid), { legal: legalAcceptance(), ...(askCountry ? { country } : {}), updatedAt: serverTimestamp() }); setDue(false); } catch { setErr('Could not save. Check your connection and try again.'); } finally { setBusy(false); }
          }}>Accept</button></div>
      </div>
    </div>
  );
}

const PHASE: Record<string, string> = {
  Subscription: 'Plans and PayPal billing arrive in Phase 6.',
};
function NotBuilt({ title }: { title: string }) {
  return (<>
    <header className="page-head"><h1>{title}</h1></header>
    <div className="empty"><p>{PHASE[title] ?? 'Not built yet.'}</p><p className="small faint" style={{ marginTop: 6 }}>This section is not available in this build.</p></div>
  </>);
}

/** Two tabs: the professional profile (first, also at /app/profile) and the account. The profile stays open behind the other tab, so unsaved typing is kept. */
function Settings({ session, account }: { session: SignedIn; account: boolean }) {
  return (<>
    <header className="page-head settings-head"><h1>Settings</h1></header>
    <div className="tabs settings-tabs" role="tablist" aria-label="Settings">
      {([['/app/settings', 'Professional Profile', !account], ['/app/settings/account', 'Account and security', account]] as const).map(([to, name, on]) =>
        <button key={to} role="tab" aria-selected={on} className={on ? 'on' : ''} onClick={() => { if (!on) navigate(to); }}>{name}</button>)}
    </div>
    <div role="tabpanel" hidden={account}><ProfileEditor uid={session.user.uid} /></div>
    <div role="tabpanel" hidden={!account}><Account session={session} /></div>
  </>);
}

/** The right to a copy of one's data (Privacy Policy §6): made on this computer, since only it can decrypt the cases. */
function DownloadData({ session }: { session: SignedIn }) {
  const [state, setState] = useState<{ done: number; total: number } | null>(null), [note, setNote] = useState<string | null>(null);
  const run = async () => {
    setNote(null); setState({ done: 0, total: 0 });
    try {
      const missing = await exportMyData(session.user, (done, total) => setState({ done, total }));
      setNote(missing ? `Downloaded, but ${missing} photo${missing === 1 ? '' : 's'} could not be read. They are listed in data.json.` : 'Downloaded.');
    } catch { setNote('Could not finish the download. Check your connection and try again.'); }
    finally { setState(null); }
  };
  return (
    <div className="card stack">
      <h2 className="h3">Download my data</h2>
      <p className="small muted">A zip file with your account, profile, cases, portfolios and full-size photos. It is not encrypted and holds patient photographs, so keep it somewhere safe.</p>
      <div className="row"><button className="btn" disabled={!!state} onClick={() => void run()}>{state ? state.total ? `Photo ${state.done} of ${state.total}…` : 'Preparing…' : 'Download my data'}</button>
        {note && <span className="small muted" role="status">{note}</span>}</div>
    </div>
  );
}

function Account({ session }: { session: SignedIn }) {
  const [confirming, setConfirming] = useState(false), [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const isGoogle = session.user.providerData.some(p => p.providerId === 'google.com');
  return (<>
    <section className="stack" style={{ maxWidth: 520 }}>
      <div className="card stack">
        <h2 className="h3">Account</h2>
        <p className="small muted">Signed in as {session.user.email}</p>
        <div className="row"><button className="btn" onClick={() => signOutNow()}>Sign out</button>
          <button className="btn ghost" title="Use this after losing a device, or if someone else may have your password" onClick={async () => { try { await httpsCallable(functions, 'signOutEverywhere')({}); } finally { await signOutNow(); } }}>Sign out on all devices</button></div>
        <p className="small faint">After losing a computer or phone, or if someone may know your password: sign out on all devices, then reset your password from the sign-in page.</p>
      </div>
      <div className="card stack">
        <h2 className="h3">Encryption</h2>
        <p className="small muted">Your cases are unlocked on this computer. Lock them when you step away; you will need your passphrase or recovery key to unlock again.</p>
        <div><button className="btn" onClick={() => void lockVault(session.user.uid, true)}>Lock and forget this computer</button></div>
      </div>
      <DownloadData session={session} />
      <div className="card stack">
        <h2 className="h3">Delete account</h2>
        <p className="small muted">Permanently deletes your account: every case, photo, portfolio and shared link, your profile and your keys. Shared links stop working at once. This cannot be undone.</p>
        {!confirming ? <div><button className="btn danger" onClick={() => setConfirming(true)}>Delete my account…</button></div> : (
          <div className="stack">
            {!isGoogle && <label className="field"><span>Confirm with your password</span><input className="input" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></label>}
            {error && <p className="notice error">{error}</p>}
            <div className="row">
              <button className="btn danger" disabled={busy || (!isGoogle && !pw)} onClick={async () => {
                setBusy(true); setError(null);
                try { await deleteAccount(pw); navigate('/signin', true); } catch (e) { setError(authMessage((e as { code?: string }).code)); } finally { setBusy(false); }
              }}>Permanently delete</button>
              <button className="btn ghost" onClick={() => { setConfirming(false); setPw(''); }}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </section>
  </>);
}

import { useEffect, useState, type ReactNode } from 'react';
import { collection, doc, getCountFromServer, getDoc, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../shared/firebase';
import { BRAND, LEGAL } from '../../shared/config';
import { LegalCheck, legalAcceptance } from './onboarding';
import { navigate, usePath } from '../lib/router';
import { deleteAccount, signOutNow, type Session } from '../lib/auth';
import { lockVault } from '../lib/vault';
import { fnMessage } from '../lib/errors';
import { authMessage } from '../lib/validate';
import { ProfileEditor } from './profile';
import { CaseBuilder, CaseLibrary } from './cases';
import { PortfolioBuilder, PortfolioList } from './portfolios';
import { createCase } from '../lib/cases';
import { Analytics, totalOpens } from './analytics';
import { Templates } from './templates';
import { Admin } from './admin';

type SignedIn = Extract<Session, { status: 'signed-in' }>;
const NAV: [string, string][] = [
  ['/app', 'Overview'], ['/app/portfolios', 'My Portfolios'], ['/app/cases', 'Case Library'], ['/app/profile', 'Professional Profile'],
  ['/app/analytics', 'Analytics'], ['/app/templates', 'Templates'], ['/app/subscription', 'Subscription'], ['/app/settings', 'Settings'],
];

function Link({ to, children }: { to: string; children: ReactNode }) {
  const path = usePath();
  const current = path === to || (to !== '/app' && path.startsWith(to + '/'));
  return <a href={to} aria-current={current ? 'page' : undefined} onClick={e => { e.preventDefault(); navigate(to); }}>{children}</a>;
}

export function Shell({ session }: { session: SignedIn }) {
  const path = usePath();
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    const u = session.user;
    // roles/{uid} is the source of truth; adminSync brings the token claim in step with it.
    u.getIdTokenResult().then(t => setIsAdmin(t.claims.admin === true), () => undefined);
    httpsCallable<unknown, { admin: boolean; changed: boolean }>(functions, 'adminSync')()
      .then(r => r.data.changed ? u.getIdTokenResult(true).then(t => setIsAdmin(t.claims.admin === true)) : undefined, () => undefined);
  }, [session.user]);
  const caseId = path.match(/^\/app\/cases\/([A-Za-z0-9]{20})$/)?.[1];
  const portfolioId = path.match(/^\/app\/portfolios\/([A-Za-z0-9]{20})$/)?.[1];
  const page = caseId ? 'Case Library' : portfolioId ? 'My Portfolios' : path === '/app/admin' && isAdmin ? 'Admin' : NAV.find(([p]) => p === path)?.[1] ?? 'Overview';
  return (
    <div className="shell">
      <aside className="side" aria-label="Main menu">
        <div className="brand">{BRAND.name}</div>
        <nav className="nav" aria-label="Main">{NAV.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}{isAdmin && <Link to="/app/admin">Admin</Link>}</nav>
        <div className="spacer" />
        <div className="small faint" style={{ padding: '0 10px' }}>{session.user.email}</div>
      </aside>
      <main className="main">
        {page === 'Overview' ? <Overview session={session} />
          : page === 'Settings' ? <Settings session={session} />
          : page === 'Professional Profile' ? <ProfileEditor uid={session.user.uid} />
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

/** Asks once to accept the Terms and Privacy Policy again after either changes (LEGAL versions). */
function LegalUpdate({ uid }: { uid: string }) {
  const [due, setDue] = useState(false), [agree, setAgree] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(false);
  useEffect(() => {
    getDoc(doc(db, 'users', uid)).then(d => {
      const l = d.data()?.legal as { terms?: number; privacy?: number } | undefined;
      setDue(!l || (l.terms ?? 0) < LEGAL.terms.version || (l.privacy ?? 0) < LEGAL.privacy.version);
    }, () => undefined);
  }, [uid]);
  if (!due) return null;
  return (
    <div className="pe" role="dialog" aria-modal="true" aria-label="Updated terms">
      <div className="card stack" style={{ maxWidth: 460, margin: 'auto' }}>
        <h2 className="h3">Please review our terms</h2>
        <p className="small muted">Our Terms of Service and Privacy Policy were updated on {LEGAL.terms.updated}. Please read and accept them to keep using {BRAND.name}.</p>
        <LegalCheck checked={agree} onChange={setAgree} />
        {err && <p className="small error-text">Could not save. Check your connection and try again.</p>}
        <div className="row"><div className="spacer" /><button className="btn ghost" onClick={() => void signOutNow()}>Sign out</button>
          <button className="btn primary" disabled={!agree || busy} onClick={async () => {
            setBusy(true); setErr(false);
            try { await updateDoc(doc(db, 'users', uid), { legal: legalAcceptance(), updatedAt: serverTimestamp() }); setDue(false); } catch { setErr(true); } finally { setBusy(false); }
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

function Overview({ session }: { session: SignedIn }) {
  const uid = session.user.uid;
  const [stats, setStats] = useState<{ portfolios: number; cases: number; plan: string; storage: number } | null>(null);
  const [opens, setOpens] = useState<number | null>(null);
  useEffect(() => { let live = true; totalOpens(uid).then(n => live && setOpens(n), () => undefined); return () => { live = false; }; }, [uid]);
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false), [addError, setAddError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const [p, c, sub, usage, prof] = await Promise.all([
        getCountFromServer(query(collection(db, 'portfolios'), where('ownerId', '==', uid))).then(r => r.data().count).catch(() => 0),
        getCountFromServer(query(collection(db, 'cases'), where('ownerId', '==', uid))).then(r => r.data().count).catch(() => 0),
        getDoc(doc(db, 'subscriptions', uid)).then(d => (d.data()?.planId as string) ?? 'free').catch(() => 'free'),
        getDoc(doc(db, 'usage', uid)).then(d => (d.data()?.storageBytes as number) ?? 0).catch(() => 0),
        getDoc(doc(db, 'profiles', uid)).then(d => (d.data()?.fullName as string) ?? '').catch(() => ''),
      ]);
      if (live) { setStats({ portfolios: p, cases: c, plan: sub, storage: usage }); setName(prof); }
    })();
    return () => { live = false; };
  }, [uid]);
  const plan = stats ? stats.plan[0]!.toUpperCase() + stats.plan.slice(1) : '…';
  return (<>
    <header className="page-head">
      <div><p className="eyebrow">Overview</p><h1>{name ? `Welcome, ${name}` : 'Welcome'}</h1></div>
      <div className="spacer" />
      <button className="btn" disabled={adding} onClick={async () => {
        setAdding(true); setAddError(null);
        try { const { caseId } = await createCase(); navigate(`/app/cases/${caseId}`); }
        catch (e) { setAddError(fnMessage(e, 'Could not create a case.')); setAdding(false); }
      }}>{adding ? 'Creating…' : 'Add case'}</button>
      <button className="btn primary" onClick={() => navigate('/app/portfolios')}>Create portfolio</button>
    </header>
    <div className="grid-4 grid-5">
      <div className="card stat"><p className="eyebrow">Portfolios</p><p className="n">{stats?.portfolios ?? '–'}</p></div>
      <div className="card stat"><p className="eyebrow">Clinical cases</p><p className="n">{stats?.cases ?? '–'}</p></div>
      <div className="card stat"><p className="eyebrow">Storage used</p><p className="n">{stats ? (stats.storage / 1048576).toFixed(1) : '–'}<span className="small muted"> MB</span></p></div>
      <div className="card stat"><p className="eyebrow">Opens, 30 days</p><p className="n">{opens ?? '–'}</p></div>
      <div className="card stat"><p className="eyebrow">Plan</p><p className="n">{plan}</p></div>
    </div>
    {addError && <p className="notice error" role="alert" style={{ marginTop: 16 }}>{addError}</p>}
    {stats && stats.cases === 0 && <div className="empty" style={{ marginTop: 32 }}>
      <h2 className="h3">Start with your first case</h2>
      <p className="small" style={{ marginTop: 8 }}>Add a case, then drop or paste its photographs. They are encrypted on this computer and sorted by view.</p>
    </div>}
  </>);
}

function Settings({ session }: { session: SignedIn }) {
  const [confirming, setConfirming] = useState(false), [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const isGoogle = session.user.providerData.some(p => p.providerId === 'google.com');
  return (<>
    <header className="page-head"><h1>Settings</h1></header>
    <section className="stack" style={{ maxWidth: 520 }}>
      <div className="card stack">
        <h2 className="h3">Account</h2>
        <p className="small muted">Signed in as {session.user.email}</p>
        <div><button className="btn" onClick={() => signOutNow()}>Sign out</button></div>
      </div>
      <div className="card stack">
        <h2 className="h3">Encryption</h2>
        <p className="small muted">Your cases are unlocked on this computer. Lock them when you step away; you will need your passphrase or recovery key to unlock again.</p>
        <div><button className="btn" onClick={() => void lockVault(session.user.uid, true)}>Lock and forget this computer</button></div>
      </div>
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

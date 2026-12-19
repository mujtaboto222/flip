import { useEffect, useSyncExternalStore } from 'react';
import { useSession } from './lib/auth';
import { navigate, safeNext, usePath } from './lib/router';
import { SignIn, SignUp, VerifyEmail, ResetPassword } from './routes/auth';
import { Onboarding } from './routes/onboarding';
import { Shell } from './routes/shell';
import { VaultSetup, VaultUnlock } from './routes/vault';
import { loadVault, useVault } from './lib/vault';
import { BRAND } from '../shared/config';

const PUBLIC = ['/signin', '/signup', '/reset'];
const wide = matchMedia('(min-width: 1024px)');
const useDesktop = () => useSyncExternalStore(cb => { wide.addEventListener('change', cb); return () => wide.removeEventListener('change', cb); }, () => wide.matches);

function DesktopOnly() {
  return (
    <div className="desktop-only"><div className="stack">
      <div className="brand">{BRAND.name}</div>
      <h2>Made for a larger screen</h2>
      <p className="muted">Creating and editing portfolios is available on a desktop or laptop. Published portfolios open on any device.</p>
    </div></div>
  );
}

function LoadError() {
  return (
    <div className="desktop-only"><div className="stack">
      <div className="brand">{BRAND.name}</div>
      <h2>Could not load your account</h2>
      <p className="muted">Check your connection, then try again.</p>
      <div><button className="btn" onClick={() => location.reload()}>Try again</button></div>
    </div></div>
  );
}

export function App() {
  const session = useSession(), path = usePath(), desktop = useDesktop(), vault = useVault();
  const uid = session.status === 'signed-in' && session.onboarded ? session.user.uid : null;
  useEffect(() => { void loadVault(uid); }, [uid]);

  // Route guards: where each session state is allowed to be.
  useEffect(() => {
    if (session.status === 'loading') return;
    const next = new URLSearchParams(location.search).get('next');
    if (session.status === 'signed-out') { if (!PUBLIC.includes(path)) navigate('/signin' + (path.startsWith('/app') ? `?next=${encodeURIComponent(path)}` : ''), true); return; }
    if (!session.verified) { if (path !== '/verify') navigate('/verify', true); return; }
    if (!session.onboarded) { if (path !== '/onboarding') navigate('/onboarding', true); return; }
    if (!path.startsWith('/app')) navigate(safeNext(next), true);
  }, [session, path]);

  if (!desktop) return <DesktopOnly />;
  if (session.status === 'loading') return null;
  if (session.status === 'signed-out') return path === '/signup' ? <SignUp /> : path === '/reset' ? <ResetPassword /> : <SignIn />;
  if (!session.verified) return <VerifyEmail />;
  if (!session.onboarded) return <Onboarding session={session} />;
  if (vault.status === 'checking') return null;
  if (vault.status === 'error') return <LoadError />;
  if (vault.status === 'none') return <VaultSetup session={session} />;
  if (vault.status === 'locked') return <VaultUnlock session={session} hasPassphrase={!!vault.record.wrappedByPassphrase} />;
  return <Shell session={session} />;
}

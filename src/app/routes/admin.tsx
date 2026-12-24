// Administration: accounts, usage, reports and the audit log. Admins never see keys or private clinical content.
import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../../shared/firebase';
import { fnMessage } from '../lib/errors';

const call = <T,>(name: string, data: unknown = {}) => httpsCallable<unknown, T>(functions, name)(data).then(r => r.data);
type Overview = { users: number; cases: number; portfolios: number; published: number; openReports: number; suspended: number; storageBytes: number };
type User = { uid: string; email: string; verified: boolean; disabled: boolean; providers: string[]; admin: boolean; created: string | null; lastSignIn: string | null; cases: number; portfolios: number; storageBytes: number; plan: string; suspended: string | null };
type Portfolio = { id: string; title: string; status: string; slug: string | null; mode: string | null; takenDown: string | null; updated: number | null };
type Report = { id: string; pid: string; slug: string; reason: string; detail: string; email: string; at: number | null; note: string };
type Entry = { actor: string; action: string; target: string; reason: string; at: number | null };

const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;
/** How long a report has waited. Patient-privacy and no-consent reports are marked late after 3 days (Terms §7, docs/COMPLIANCE.md §6). */
const waiting = (t: number | null, reason: string) => {
  if (!t) return '–';
  const days = Math.floor((Date.now() - t) / 86400_000), late = days >= 3 && (reason === 'patient-privacy' || reason === 'no-consent' || reason === 'illegal');
  return late ? <span className="ad-flag">{days} days, late</span> : days < 1 ? 'today' : `${days} day${days === 1 ? '' : 's'}`;
};
const when = (t: number | string | null) => t ? new Date(t).toLocaleString() : '–';
const REASONS: Record<string, string> = { 'patient-privacy': 'Patient privacy', 'no-consent': 'No consent', copyright: 'Copyright', misleading: 'Misleading', illegal: 'Illegal or harmful', other: 'Other' };

// A reason is asked in a small dialog (rendered by Admin) rather than window.prompt.
let openAsk: ((label: string, done: (r: string | null) => void) => void) | null = null;
const ask = (label: string) => new Promise<string | null>(res => openAsk ? openAsk(label, res) : res(null));

function ReasonDialog() {
  const [q, setQ] = useState<{ label: string; done: (r: string | null) => void } | null>(null), [text, setText] = useState('');
  useEffect(() => { openAsk = (label, done) => { setText(''); setQ({ label, done }); }; return () => { openAsk = null; }; }, []);
  if (!q) return null;
  const close = (r: string | null) => { q.done(r); setQ(null); };
  return (
    <div className="pe" role="dialog" aria-modal="true" aria-label="Reason">
      <form className="card stack" style={{ width: 440 }} onSubmit={e => { e.preventDefault(); if (text.trim().length >= 3) close(text.trim()); }}>
        <label className="field"><span>{q.label}</span><textarea className="input" rows={3} maxLength={500} autoFocus value={text} onChange={e => setText(e.target.value)} /></label>
        <div className="row"><div className="spacer" /><button type="button" className="btn ghost" onClick={() => close(null)}>Cancel</button><button className="btn primary" disabled={text.trim().length < 3}>Confirm</button></div>
      </form>
    </div>
  );
}

function Portfolios({ uid, onDone }: { uid: string; onDone: (msg: string) => void }) {
  const [list, setList] = useState<Portfolio[] | null>(null), [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => { call<{ portfolios: Portfolio[] }>('adminPortfolios', { uid }).then(r => setList(r.portfolios), e => setErr(fnMessage(e, 'Could not load.'))); }, [uid]);
  useEffect(load, [load]);
  if (err) return <p className="small error-text">{err}</p>;
  if (!list) return <p className="small muted">Loading…</p>;
  if (!list.length) return <p className="small muted">No portfolios.</p>;
  return (
    <table className="ad-table"><thead><tr><th>Title</th><th>Status</th><th>Address</th><th>Sharing</th><th /></tr></thead><tbody>
      {list.map(p => <tr key={p.id}><td>{p.title || 'Untitled'}</td><td>{p.takenDown ? <span className="ad-flag">Taken down</span> : p.status}</td><td className="mono small">{p.slug ?? '–'}</td><td>{p.mode ?? '–'}</td>
        <td>{p.slug && <button className="btn small" onClick={async () => {
          const on = !p.takenDown, reason = on ? await ask('Reason for taking this portfolio down (the owner sees it):') : '';
          if (on && !reason) return;
          try { await call('adminTakeDown', { portfolioId: p.id, takeDown: on, reason }); load(); onDone(on ? 'Portfolio taken down.' : 'Portfolio restored.'); } catch (e) { onDone(fnMessage(e, 'Failed.')); }
        }}>{p.takenDown ? 'Restore' : 'Take down'}</button>}</td></tr>)}
    </tbody></table>
  );
}

export function Admin() {
  const [tab, setTab] = useState<'users' | 'reports' | 'audit'>('users');
  const [ov, setOv] = useState<Overview | null>(null);
  const [users, setUsers] = useState<User[]>([]), [next, setNext] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null);
  const [reports, setReports] = useState<Report[] | null>(null), [audit, setAudit] = useState<Entry[] | null>(null);
  const [note, setNote] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const fail = (e: unknown) => setErr(fnMessage(e, 'Could not load.'));
  const loadUsers = useCallback((token?: string) => call<{ users: User[]; nextPageToken: string | null }>('adminUsers', { pageToken: token })
    .then(r => { setUsers(u => token ? [...u, ...r.users] : r.users); setNext(r.nextPageToken); }, fail), []);
  const refresh = useCallback(() => {
    call<Overview>('adminOverview').then(setOv, fail);
    if (tab === 'users') void loadUsers();
    if (tab === 'reports') call<{ reports: Report[] }>('adminReports').then(r => setReports(r.reports), fail);
    if (tab === 'audit') call<{ entries: Entry[] }>('adminAudit').then(r => setAudit(r.entries), fail);
  }, [tab, loadUsers]);
  useEffect(refresh, [refresh]);
  const done = (msg: string) => { setNote(msg); refresh(); };

  return (<>
    <header className="page-head"><div><h1>Administration</h1><p className="small muted">Accounts, usage and reports. Clinical content is encrypted with each dentist's own keys and cannot be opened here.</p></div></header>
    <ReasonDialog />
    {err && <p className="notice error">{err}</p>}
    {note && <p className="notice" role="status">{note}</p>}
    <div className="grid-4 ad-stats">
      {([['Accounts', ov?.users], ['Cases', ov?.cases], ['Live portfolios', ov && `${ov.published} of ${ov.portfolios}`], ['Storage', ov && mb(ov.storageBytes)], ['Open reports', ov?.openReports], ['Suspended', ov?.suspended]] as const).map(([k, v]) =>
        <div key={k} className="card stat"><p className="eyebrow">{k}</p><p className="n">{v ?? '–'}</p></div>)}
    </div>
    <div className="seg" role="tablist" style={{ margin: '20px 0 12px' }}>
      {(['users', 'reports', 'audit'] as const).map(t => <button key={t} role="tab" className="btn" aria-pressed={tab === t} onClick={() => setTab(t)}>{t === 'users' ? 'Accounts' : t === 'reports' ? 'Reports' : 'Audit log'}</button>)}
    </div>

    {tab === 'users' && <div className="card">
      <table className="ad-table"><thead><tr><th>Email</th><th>Plan</th><th>Cases</th><th>Portfolios</th><th>Storage</th><th>Last sign-in</th><th>Status</th><th /></tr></thead><tbody>
        {users.map(u => [
          <tr key={u.uid}>
            <td><button className="ad-link" onClick={() => setOpen(open === u.uid ? null : u.uid)}>{u.email || u.uid}</button>{u.admin && <span className="ad-tag">admin</span>}{!u.verified && <span className="ad-tag">unverified</span>}</td>
            <td>{u.plan}</td><td>{u.cases}</td><td>{u.portfolios}</td><td>{mb(u.storageBytes)}</td><td className="small">{when(u.lastSignIn)}</td>
            <td>{u.suspended !== null ? <span className="ad-flag" title={u.suspended}>Suspended</span> : 'Active'}</td>
            <td><button className="btn small" disabled={u.admin} onClick={async () => {
              const on = u.suspended === null, reason = on ? await ask(`Reason for suspending ${u.email}:`) : '';
              if (on && !reason) return;
              try { await call('adminSuspend', { uid: u.uid, suspend: on, reason }); done(on ? 'Account suspended.' : 'Account restored.'); } catch (e) { setNote(fnMessage(e, 'Failed.')); }
            }}>{u.suspended !== null ? 'Restore' : 'Suspend'}</button></td>
          </tr>,
          open === u.uid && <tr key={u.uid + '-p'} className="ad-sub"><td colSpan={8}><Portfolios uid={u.uid} onDone={done} /></td></tr>,
        ])}
      </tbody></table>
      {next && <div style={{ marginTop: 12 }}><button className="btn" onClick={() => void loadUsers(next)}>Load more</button></div>}
    </div>}

    {tab === 'reports' && <div className="card">
      {!reports ? <p className="muted">Loading…</p> : !reports.length ? <p className="muted">No open reports.</p> : (
        <table className="ad-table"><thead><tr><th>Received</th><th>Waiting</th><th>Address</th><th>Reason</th><th>Details</th><th /></tr></thead><tbody>
          {reports.map(r => <tr key={r.id}><td className="small">{when(r.at)}</td><td className="small">{waiting(r.at, r.reason)}</td><td className="mono small">{r.slug}</td><td>{REASONS[r.reason] ?? r.reason}</td><td className="small">{r.detail || '–'}{r.email && <><br /><a href={`mailto:${r.email}`}>{r.email}</a></>}</td>
            <td className="row" style={{ gap: 6 }}>
              <button className="btn small" onClick={async () => { const reason = await ask('Reason for taking this portfolio down:'); if (!reason) return;
                try { await call('adminTakeDown', { portfolioId: r.pid, takeDown: true, reason }); await call('adminCloseReport', { reportId: r.id, note: `Taken down: ${reason}` }); done('Portfolio taken down and report closed.'); } catch (e) { setNote(fnMessage(e, 'Failed.')); } }}>Take down</button>
              <button className="btn small ghost" onClick={async () => { try { await call('adminCloseReport', { reportId: r.id, note: 'No action' }); done('Report closed.'); } catch (e) { setNote(fnMessage(e, 'Failed.')); } }}>Dismiss</button>
            </td></tr>)}
        </tbody></table>)}
      <p className="small faint" style={{ marginTop: 10 }}>Reports carry only the portfolio's address, never its key, so unlisted and password portfolios cannot be opened from here. Ask the reporter for the link if you must review the content.</p>
    </div>}

    {tab === 'audit' && <div className="card">
      <p className="small muted" style={{ marginBottom: 10 }}>Also write down what happens outside the app: an authority's request, an email or call from a patient, a decision to keep or remove something.
        <button className="btn small" style={{ marginLeft: 10 }} onClick={async () => { const text = await ask('What to record:'); if (!text) return;
          try { await call('adminNote', { text }); done('Note recorded.'); } catch (e) { setNote(fnMessage(e, 'Failed.')); } }}>Add a note</button></p>
      {!audit ? <p className="muted">Loading…</p> : !audit.length ? <p className="muted">Nothing recorded yet.</p> : (
        <table className="ad-table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead><tbody>
          {audit.map((a, i) => <tr key={i}><td className="small">{when(a.at)}</td><td className="small">{a.actor}</td><td>{a.action}</td><td className="mono small">{a.target}</td><td className="small">{a.reason || '–'}</td></tr>)}
        </tbody></table>)}
    </div>}
  </>);
}

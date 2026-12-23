// Analytics: daily counters per published portfolio. Counts only, nothing about who viewed.
import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { dayRange, duration, summarize, type DayStats, type Summary } from '../../shared/analytics';
import { listPortfolios, seenPortfolios, type PortfolioRow } from '../lib/portfolios';
import { navigate } from '../lib/router';

const RANGES = [7, 30, 90] as const;
type Range = typeof RANGES[number];

async function loadDays(pid: string, days: number): Promise<DayStats[]> {
  const from = dayRange(days)[0]!;
  const snap = await getDocs(query(collection(db, 'analytics', pid, 'days'), where('day', '>=', from)));
  return snap.docs.map(d => ({ ...(d.data() as DayStats), day: d.id }));
}

/** Opens across all portfolios in the last `days` days (Overview card). */
export async function totalOpens(uid: string, days = 30): Promise<number> {
  const rows = seenPortfolios(uid) ?? await listPortfolios(uid);
  const all = await Promise.all(rows.filter(r => r.activeVersion).map(r => loadDays(r.id, days).catch(() => [])));
  return all.reduce((a, d) => a + summarize(d, days).opens, 0);
}

function Bars({ daily }: { daily: Summary['daily'] }) {
  const max = Math.max(1, ...daily.map(d => d.opens)), w = 100 / daily.length;
  return (
    <svg className="an-bars" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label="Opens per day">
      {daily.map((d, i) => <rect key={d.day} x={i * w + w * 0.15} width={w * 0.7} y={32 - Math.max(d.opens ? 0.8 : 0.6, (d.opens / max) * 30)} height={Math.max(d.opens ? 0.8 : 0.6, (d.opens / max) * 30)} className={d.opens ? '' : 'zero'}>
        <title>{`${d.day.slice(6)}/${d.day.slice(4, 6)}: ${d.opens} open${d.opens === 1 ? '' : 's'}`}</title></rect>)}
    </svg>
  );
}

function PortfolioStats({ row, days }: { row: PortfolioRow; days: Range }) {
  const [s, setS] = useState<Summary | null>(null), [err, setErr] = useState(false);
  useEffect(() => {
    let live = true; setS(null); setErr(false);
    loadDays(row.id, days).then(d => live && setS(summarize(d, days)), () => live && setErr(true));
    return () => { live = false; };
  }, [row.id, days]);
  const dev = s ? s.devices.phone + s.devices.tablet + s.devices.desktop : 0;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <div className="card stack an-card">
      <div className="row">
        <h2 className="h3"><a href={`/app/portfolios/${row.id}`} onClick={e => { e.preventDefault(); navigate(`/app/portfolios/${row.id}`); }}>{row.title || 'Untitled portfolio'}</a></h2>
        <div className="spacer" />
        <span className="small faint">{row.sharingMode ? `${row.sharingMode[0]!.toUpperCase()}${row.sharingMode.slice(1)} link` : ''}</span>
      </div>
      {err ? <p className="small error-text">Could not load the numbers.</p> : !s ? <p className="small muted">Loading…</p> : (<>
        <div className="an-nums">
          <div><p className="n">{s.opens}</p><p className="eyebrow">Opens</p></div>
          <div><p className="n">{s.visitors}</p><p className="eyebrow">Visitors</p></div>
          <div><p className="n">{duration(s.avgSeconds)}</p><p className="eyebrow">Avg. time</p></div>
          <div><p className="n">{pct(s.finishedShare)}</p><p className="eyebrow">Read to the end</p></div>
        </div>
        <Bars daily={s.daily} />
        <p className="small muted">
          {dev ? `Phone ${pct(s.devices.phone / dev)} · Tablet ${pct(s.devices.tablet / dev)} · Computer ${pct(s.devices.desktop / dev)}` : 'No opens in this period yet.'}
          {s.embedded ? ` · ${s.embedded} opened inside another website` : ''}
        </p>
        {s.topPages.length > 0 && <p className="small muted">Most viewed pages: {s.topPages.map(p => p.page === 0 ? 'Cover' : `p. ${p.page}`).join(', ')}</p>}
      </>)}
    </div>
  );
}

export function Analytics({ uid }: { uid: string }) {
  const [rows, setRows] = useState<PortfolioRow[] | null>(() => seenPortfolios(uid));
  const [days, setDays] = useState<Range>(30);
  useEffect(() => { listPortfolios(uid).then(setRows, () => setRows(r => r ?? [])); }, [uid]);
  const published = rows?.filter(r => r.activeVersion) ?? [];
  return (<>
    <header className="page-head">
      <div><h1>Analytics</h1><p className="small muted">How often your published portfolios are opened and read. Only counts are kept: never who viewed, their address or the link they used.</p></div>
      <div className="spacer" />
      <div className="seg" role="group" aria-label="Period">
        {RANGES.map(r => <button key={r} className="btn" aria-pressed={days === r} onClick={() => setDays(r)}>{r} days</button>)}
      </div>
    </header>
    {!rows ? <p className="muted">Loading…</p> : published.length === 0 ? (
      <div className="empty"><h2 className="h3">Nothing published yet</h2><p className="small" style={{ marginTop: 8 }}>Publish a portfolio and share its link; opens show here the same day.</p></div>
    ) : <div className="stack">{published.map(r => <PortfolioStats key={r.id} row={r} days={days} />)}</div>}
    <p className="small faint" style={{ marginTop: 16 }}>Days are counted in UTC. Time and pages are reported when a reader leaves the book, so the latest visits can take a moment to appear.</p>
  </>);
}

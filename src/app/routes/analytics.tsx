// Analytics: daily counters per published portfolio. Counts only, nothing about who viewed.
import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { axisMarks, dayRange, duration, summarize, type DayStats, type Summary } from '../../shared/analytics';
import type { PortfolioDraft } from '../../shared/portfolio';
import { listPortfolios, loadPortfolio, seenPortfolios, type PortfolioRow } from '../lib/portfolios';
import { navigate } from '../lib/router';
import { BookCover } from './covers';

const RANGES = [7, 30, 90] as const;
type Range = typeof RANGES[number];

async function loadDays(pid: string, days: number): Promise<DayStats[]> {
  const from = dayRange(days)[0]!;
  const snap = await getDocs(query(collection(db, 'analytics', pid, 'days'), where('day', '>=', from)));
  return snap.docs.map(d => ({ ...(d.data() as DayStats), day: d.id }));
}

/** Opens of one portfolio in the last `days` days (Overview page). */
export const opensOf = async (pid: string, days = 30) => summarize(await loadDays(pid, days), days).opens;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayName = (key: string, short = false) => `${+key.slice(6)} ${MONTHS[+key.slice(4, 6) - 1]!.slice(0, short ? 3 : undefined)}`;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The day with the most opens (the latest one if equal); none while no day had more than one. */
function busiest(daily: Summary['daily']) {
  const max = Math.max(...daily.map(d => d.opens));
  return max > 1 ? daily.map(d => d.opens).lastIndexOf(max) : -1;
}

function Chart({ daily, loading }: { daily: Summary['daily']; loading: boolean }) {
  const marks = axisMarks(Math.max(...daily.map(d => d.opens))), top = marks.at(-1)!, peak = busiest(daily);
  const last = daily.length - 1, every = daily.length <= 7 ? 1 : daily.length <= 30 ? 8 : 21;
  return (
    <figure className="an-chart" aria-label="Opens per day" aria-busy={loading}>
      <div className="an-plot" aria-hidden="true">
        {marks.map(m => <div key={m} className="an-line" style={{ bottom: `${(m / top) * 100}%` }}><span>{m}</span></div>)}
        {daily.map((d, i) => (
          <div key={d.day} className={`an-day${i === peak ? ' top' : ''}`}>
            {d.opens > 0 && <i style={{ height: `${(d.opens / top) * 100}%` }} />}
            {i === peak && <b style={{ bottom: `${(d.opens / top) * 100}%` }}>{d.opens}</b>}
            {i === last ? <em>Today</em> : i % every === 0 && last - i >= every / 2 && <em>{dayName(d.day, true)}</em>}
            <span className="an-tip">{i === last ? 'Today' : dayName(d.day)}: {plural(d.opens, 'open')}</span>
          </div>
        ))}
      </div>
      <table className="sr-only"><caption>Opens per day</caption><tbody>{daily.filter(d => d.opens).map(d => <tr key={d.day}><th scope="row">{dayName(d.day)}</th><td>{d.opens}</td></tr>)}</tbody></table>
    </figure>
  );
}

const DEVICES = [['phone', 'Phone', '#1d6cc8'], ['desktop', 'Computer', '#0c2a52'], ['tablet', 'Tablet', '#8fb9ea']] as const;

export function Analytics({ uid }: { uid: string }) {
  const [rows, setRows] = useState<PortfolioRow[] | null>(() => seenPortfolios(uid)), [failed, setFailed] = useState(false);
  const [range, setRange] = useState<Range>(30), [only, setOnly] = useState<string | null>(null);
  const [stats, setStats] = useState<Map<string, DayStats[]>>(() => new Map()), [drafts, setDrafts] = useState<Map<string, PortfolioDraft>>(() => new Map());
  useEffect(() => { listPortfolios(uid).then(setRows, () => { setFailed(true); setRows(r => r ?? []); }); }, [uid]);
  const published = rows?.filter(r => r.activeVersion) ?? [], ids = published.map(r => r.id).join();
  // The longest period is read once, so changing the period is instant.
  useEffect(() => {
    let live = true;
    for (const { id } of published) {
      if (!stats.has(id)) void loadDays(id, 90).then(d => live && setStats(m => new Map(m).set(id, d)), () => live && setFailed(true));
      if (!drafts.has(id)) void loadPortfolio(id).then(o => live && setDrafts(m => new Map(m).set(id, o.draft)), () => undefined);
    }
    return () => { live = false; };
  }, [ids]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!rows) return <p className="muted" role="status">Loading…</p>;
  if (!published.length) return (<>
    <header className="page-head"><h1>Analytics</h1></header>
    {failed ? <p className="notice error" role="alert">Could not load the numbers.</p> : <div className="empty"><h2 className="h3">Nothing published yet</h2><p className="small" style={{ marginTop: 8 }}>Publish a portfolio and share its link; opens show here the same day.</p></div>}
  </>);

  const loading = !failed && published.some(r => !stats.has(r.id));
  const nameOf = (r: PortfolioRow) => r.title || 'Untitled portfolio';
  const books = published.map(r => ({ r, opens: summarize(stats.get(r.id) ?? [], range).opens })).sort((a, b) => b.opens - a.opens);
  const chosen = published.find(r => r.id === only);
  const s = summarize((chosen ? [chosen] : published).flatMap(r => stats.get(r.id) ?? []), range);
  const most = Math.max(1, ...books.map(b => b.opens)), dev = s.devices.phone + s.devices.tablet + s.devices.desktop, peak = s.daily[busiest(s.daily)];
  const subject = chosen ? nameOf(chosen) : published.length === 1 ? 'Your book' : 'Your books', be = chosen || published.length === 1 ? 'was' : 'were';
  const times = s.opens === 1 ? 'once' : s.opens === 2 ? 'twice' : `${s.opens} times`;
  return (
    <div className="an">
      <section className="an-band">
        <div className="an-top">
          <div>
            <h1>{loading ? 'Counting your opens…' : s.opens ? `${subject} ${be} opened ${times}` : `No opens in the last ${range} days`}</h1>
            <p>{s.opens ? `By ${plural(s.visitors, 'visitor')} in the last ${range} days.` : loading ? '\u00a0' : 'Send your link to a clinic, a university or a patient to get readers.'}</p>
          </div>
          <div className="an-range" role="group" aria-label="Period">{RANGES.map(r => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{r} days</button>)}</div>
        </div>
        <Chart daily={s.daily} loading={loading} />
      </section>
      {failed && <p className="notice error" role="alert" style={{ marginTop: 16 }}>Some numbers could not be loaded. Reload the page to try again.</p>}
      <dl className="an-nums">
        <div><dt>average time in a book</dt><dd>{s.avgSeconds ? duration(s.avgSeconds) : '–'}</dd></div>
        <div><dt>read to the last page</dt><dd>{s.avgSeconds ? pct(s.finishedShare) : '–'}</dd></div>
        {peak && <div><dt>busiest day, {plural(peak.opens, 'open')}</dt><dd>{dayName(peak.day)}</dd></div>}
      </dl>
      <div className="an-two">
        <section>
          <div className="ov-head"><h2 className="h3">Your books</h2>{chosen && <button type="button" className="linkish" onClick={() => setOnly(null)}>Show all books</button>}</div>
          <ul className="an-books">
            {books.map(({ r, opens }) => (
              <li key={r.id}><button type="button" aria-pressed={only === r.id} title={only === r.id ? 'Show all books' : 'Show only this book'} onClick={() => setOnly(o => o === r.id ? null : r.id)}>
                <span aria-hidden="true"><BookCover uid={uid} title="" draft={drafts.get(r.id)} /></span><strong>{nameOf(r)}</strong><span>{opens > 0 && <u style={{ width: `${(opens / most) * 100}%` }} />}</span><span>{plural(opens, 'open')}</span>
              </button></li>
            ))}
          </ul>
          {chosen && <p className="an-more">{s.topPages.length > 0 && <>Most viewed: {s.topPages.map(p => p.page === 0 ? 'cover' : `page ${p.page}`).join(', ')}. </>}<a href={`/app/portfolios/${chosen.id}`} onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); navigate(`/app/portfolios/${chosen.id}`); }}>Open this book</a></p>}
        </section>
        <section>
          <h2 className="h3">Read on</h2>
          {dev ? <>
            <div className="an-dev" aria-hidden="true">{DEVICES.map(([k, , c]) => s.devices[k] > 0 && <i key={k} style={{ flex: s.devices[k], background: c }} />)}</div>
            <ul className="an-key">{DEVICES.map(([k, name, c]) => <li key={k}><s style={{ background: c }} />{name}<b>{pct(s.devices[k] / dev)}</b></li>)}</ul>
            {s.embedded > 0 && <p className="small muted" style={{ marginTop: 10 }}>{s.embedded} of {plural(s.opens, 'open')} came from a book shown inside another website.</p>}
          </> : <p className="muted">Devices show here after the first open.</p>}
        </section>
      </div>
      <p className="small faint" style={{ marginTop: 32 }}>Only counts are kept: never who viewed, their address or the link they used. A visitor is counted once a day for each book. Days are counted in UTC, and the latest visits can take a moment to appear.</p>
    </div>
  );
}

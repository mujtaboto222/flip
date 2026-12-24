// My Portfolios: the wall of books, a new book, a book made from a PDF. The editor is portfolio-editor.tsx.
import { useEffect, useState } from 'react';
import { type Profile } from '../../shared/profile';
import { DRAFT_LIMITS as L, PORTFOLIO_TYPES, type PortfolioDraft, type PortfolioType } from '../../shared/portfolio';
import { CONSENT_DECLARATION } from '../../shared/config';
import { createPortfolio, deletePortfolio, listPortfolios, loadPortfolio, recordConsent, seenPortfolios, saveDraft, syncAutomatic, type PortfolioRow } from '../lib/portfolios';
import { navigate } from '../lib/router';
import { fnMessage } from '../lib/errors';
import type { Session } from '../lib/auth';
import { coverArtUrl, nextCover, type CoverArt } from '../../shared/covers';
import { BookCover, CoverArts } from './covers';
import { opensOf } from './analytics';
import { loadProfile, seenProfile } from '../lib/profile';

type SignedIn = Extract<Session, { status: 'signed-in' }>;

// ───────────────────────────── List ─────────────────────────────

export function PortfolioList({ session }: { session: SignedIn }) {
  const uid = session.user.uid;
  const [rows, setRows] = useState<PortfolioRow[] | null>(() => seenPortfolios(uid));
  const [creating, setCreating] = useState(() => new URLSearchParams(location.search).has('new')), [type, setType] = useState<PortfolioType>('clinical'), [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Map<string, PortfolioDraft>>(() => new Map());
  const [importing, setImporting] = useState(false);
  const reload = () => listPortfolios(uid).then(setRows, () => setError('Could not load your portfolios.'));
  // Read again after the sync: a case saved a moment ago may have joined a book since the first read.
  useEffect(() => { void reload().then(() => syncAutomatic(uid)).then(changed => { if (changed) setDrafts(new Map()); return reload(); }, () => undefined); }, [uid]);
  useEffect(() => { if (location.search) navigate(location.pathname, true); }, []);   // ?new=1 opened the form; keep the address clean
  // Each book on the shelf shows its own design: drafts are decrypted here, on this computer.
  useEffect(() => {
    let live = true;
    for (const r of rows ?? []) {
      if (drafts.has(r.id)) continue;
      void loadPortfolio(r.id).then(o => live && setDrafts(m => new Map(m).set(r.id, o.draft))).catch(() => {});
    }
    return () => { live = false; };
  }, [rows]);
  const [opens, setOpens] = useState<Map<string, number>>(() => new Map());   // last 30 days, published books only
  useEffect(() => {
    let live = true;
    for (const r of rows ?? []) if (r.activeVersion && !opens.has(r.id)) void opensOf(r.id).then(n => live && setOpens(m => new Map(m).set(r.id, n)), () => undefined);
    return () => { live = false; };
  }, [rows]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Books show whose they are, and a new one starts with a picture no other book has.
  const [me, setMe] = useState<Profile | null>(() => seenProfile(uid)), [picked, setPicked] = useState<CoverArt | null>(null), [show, setShow] = useState<'all' | 'live' | 'draft'>('all');
  useEffect(() => { let live = true; void loadProfile(uid).then(p => live && setMe(p)); return () => { live = false; }; }, [uid]);
  const doctor = me?.fullName || undefined;
  const cover = picked ?? nextCover([...drafts.values()].map(d => d.design.front && 'art' in d.design.front ? d.design.front.art : undefined), me?.specialty);

  const create = async () => {
    setBusy(true); setError(null);
    try { const { portfolioId } = await createPortfolio(type, title.trim() || PORTFOLIO_TYPES.find(t => t.id === type)!.name + ' portfolio', cover); navigate(`/app/portfolios/${portfolioId}`); }
    catch (e) { setError(fnMessage(e, 'Could not create the portfolio.')); setBusy(false); }
  };
  const remove = async (id: string) => {
    try { await deletePortfolio(id); setConfirmDelete(null); await reload(); } catch (e) { setError(fnMessage(e, 'Could not delete.')); setConfirmDelete(null); }
  };

  return (<>
    <header className="page-head">
      <h1>My Portfolios</h1>
      <div className="spacer" />
      {!creating && !importing && <button className="btn pop" onClick={() => setImporting(true)}>Import a PDF</button>}
      {!creating && !importing && <button className="btn primary" onClick={() => setCreating(true)}>New portfolio</button>}
    </header>
    {importing && <PdfImport uid={uid} onCancel={() => setImporting(false)} />}
    {error && <p className="notice error" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
    {creating && (
      <div className="card stack" style={{ marginBottom: 28 }}>
        <h2 className="h3">New portfolio</h2>
        <div className="type-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }} role="radiogroup" aria-label="Portfolio type">
          {PORTFOLIO_TYPES.map(t => (
            <button key={t.id} role="radio" aria-checked={type === t.id} className={`type-card${type === t.id ? ' on' : ''}`} onClick={() => setType(t.id)}>
              <strong>{t.name}</strong><span className="small muted">{t.about}</span>
            </button>
          ))}
        </div>
        <label className="field" style={{ maxWidth: 420 }}><span>Title</span><input className="input" maxLength={L.title} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Orthodontic cases 2026" /></label>
        <details className="cover-pick"><summary><img src={coverArtUrl(cover)} alt="" /><span><strong>Cover picture</strong><span className="small muted">Click to choose another. You can also change it later.</span></span></summary><CoverArts value={cover} onPick={setPicked} /></details>
        <div className="row"><button className="btn primary" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create'}</button><button className="btn ghost" onClick={() => setCreating(false)}>Cancel</button></div>
      </div>
    )}
    {rows && rows.length > 1 && <div className="wall-tabs" role="group" aria-label="Show">
      {FILTERS.map(([id, label, test]) => <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)}>{label} {rows.filter(test).length}</button>)}
    </div>}
    <div className="wall" aria-busy={rows === null}>
      {rows === null ? <p className="muted" role="status">Fetching your books…</p> : rows.filter(FILTERS.find(f => f[0] === show)![2]).sort((a, b) => Number(b.builtIn) - Number(a.builtIn)).map(r => {
        const d = drafts.get(r.id), name = r.title || 'Untitled portfolio', url = (tab?: string) => `/app/portfolios/${r.id}${tab ? `?tab=${tab}` : ''}`;
        const go = (tab?: string) => ({ href: url(tab), onClick: (e: React.MouseEvent) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); navigate(url(tab)); } });
        const empty = !!d && !d.sheets && !r.caseIds.length;
        const [state, label, act] = empty && !r.activeVersion ? ['draft', 'No cases yet', r.builtIn ? 'Add a case' : 'Add cases'] : !r.activeVersion ? ['draft', 'Draft', 'Publish'] : r.hasUnpublishedChanges ? ['stale', 'Changes to publish', 'Publish'] : ['live', 'Published', 'Share'];
        const n = opens.get(r.id);
        const about = [d?.sheets ? 'From a PDF' : empty && !r.activeVersion ? (r.builtIn ? 'Fills itself with your cases' : '') : `${r.caseIds.length} case${r.caseIds.length === 1 ? '' : 's'}${d?.auto ? ', automatic' : ''}`, n ? `opened ${n === 1 ? 'once' : `${n} times`} this month` : ''].filter(Boolean).join(', ');
        return (
          <article key={r.id} className="wall-book">
            <h2><a {...go()} title={name} aria-label={name}><BookCover uid={uid} title={name} draft={d} name={doctor} /></a></h2>
            <p className={`wall-state ${state}`}>{label}</p>
            <p className="small muted">{about || '\u00a0'}</p>
            {confirmDelete === r.id
              ? <div className="wall-acts"><span className="small">Delete it?</span><button className="linkish danger" onClick={() => remove(r.id)}>Delete</button><button className="linkish" onClick={() => setConfirmDelete(null)}>Keep</button></div>
              : <div className="wall-acts"><a className="linkish" {...(act === 'Add a case' ? { href: '/app/cases', onClick: (e: React.MouseEvent) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); navigate('/app/cases'); } } : go(act === 'Add cases' ? 'cases' : 'publish'))} aria-label={`${act}: ${name}`}>{act}</a>
                <details className="wall-more" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }} onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.open = false; }}>
                  <summary aria-label={`More for ${name}`} title="More">⋯</summary>
                  <div><a {...go()}>Edit</a><a {...go('design')}>{d?.sheets ? 'Change colour' : 'Change cover'}</a>{!r.builtIn && <button type="button" onClick={() => setConfirmDelete(r.id)}>Delete</button>}</div>
                </details></div>}
          </article>
        );
      })}
      {rows && show !== 'live' && <article className="wall-book">
        <button className="wall-new" onClick={() => { setImporting(false); setCreating(true); scrollTo({ top: 0, behavior: 'smooth' }); }}><i aria-hidden="true">+</i>{rows.length ? 'New book' : 'Your first book'}</button>
        {rows.length === 0 && <p className="small muted">Your profile and cases fill it in; you choose what to show.</p>}
      </article>}
    </div>
  </>);
}

const FILTERS: [id: 'all' | 'live' | 'draft', label: string, test: (r: PortfolioRow) => boolean][] = [['all', 'All', () => true], ['live', 'Published', r => !!r.activeVersion], ['draft', 'Drafts', r => !r.activeVersion]];

function PdfImport({ uid, onCancel }: { uid: string; onCancel: () => void }) {
  const [file, setFile] = useState<File | null>(null), [title, setTitle] = useState(''), [agree, setAgree] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null), [error, setError] = useState<string | null>(null);
  const run = async () => {
    if (!file) return;
    setError(null); setProgress({ done: 0, total: 0 });
    try {
      const { pdfToSheets } = await import('../lib/pdf-import');   // pdf.js loads only when needed
      // The portfolio first, so plan limits are checked before any page is uploaded.
      const { portfolioId } = await createPortfolio('flexible', (title.trim() || file.name.replace(/\.pdf$/i, '')).slice(0, L.title));
      try {
        const sheets = await pdfToSheets(uid, file, (done, total) => setProgress({ done, total }));
        const { row, pdk, draft } = await loadPortfolio(portfolioId);
        await recordConsent(uid, 'pdf', portfolioId, CONSENT_DECLARATION.version);
        await saveDraft(portfolioId, pdk, row.type, { ...draft, sheets });
      } catch (e) { await deletePortfolio(portfolioId).catch(() => {}); throw e; }   // uploaded pages are cleaned up later
      navigate(`/app/portfolios/${portfolioId}`);
    } catch (e) {
      setProgress(null);
      setError(e instanceof Error && e.message && !('code' in e) ? e.message : fnMessage(e, 'Could not make the book.'));
    }
  };
  return (
    <div className="card stack" style={{ marginBottom: 28 }}>
      <h2 className="h3">Make a flipbook from a PDF</h2>
      <p className="small muted">Each page is turned into an image on this computer, encrypted, then uploaded, like your photos. The PDF itself is not uploaded. Up to 120 pages.</p>
      <label className="field" style={{ maxWidth: 420 }}><span>PDF file</span><input type="file" accept="application/pdf,.pdf" disabled={!!progress} onChange={e => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !title) setTitle(f.name.replace(/\.pdf$/i, '')); }} /></label>
      <label className="field" style={{ maxWidth: 420 }}><span>Title</span><input className="input" maxLength={L.title} value={title} disabled={!!progress} onChange={e => setTitle(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={agree} disabled={!!progress} onChange={e => setAgree(e.target.checked)} /><span>{CONSENT_DECLARATION.text}</span></label>
      {error && <p className="notice error" role="alert">{error}</p>}
      {progress && <p className="small" role="status">{progress.total ? `Page ${progress.done} of ${progress.total} done…` : 'Opening the PDF…'}</p>}
      <div className="row"><button className="btn primary" disabled={!file || !agree || !!progress} onClick={run}>{progress ? 'Making the book…' : 'Make the book'}</button><button className="btn ghost" disabled={!!progress} onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db, viewerOrigin } from '../../shared/firebase';
import { cleanProfile, emptyProfile, type Profile } from '../../shared/profile';
import { composeBook, type BookCase, type BookPage } from '../../shared/book';
import { CASE_TEXT, casePairs, headTops, layoutCase, textHeight, LAYOUT_MODES, PAGE, type CaseTextKey } from '../../shared/layout';
import { arrangementFor, FONTS, TEMPLATES, templateById, templatesFor, withTemplate } from '../../shared/templates';
import { TemplateThumb } from './templates';
import { addSwap, isOverridden, photoKey, resetOverride, resolveCase, setPairs, setPhotoEdit, TEXT_FIELDS, type CaseOverride, type TextField } from '../../shared/overrides';
import { ACCENTS, PORTFOLIO_TYPES, SECTION_NAMES, DRAFT_LIMITS as L, BG_COLORS, MAX_BLUR, type Backdrop, type PortfolioDraft, type PortfolioType, type Section } from '../../shared/portfolio';
import type { CaseContent } from '../../shared/cases';
import { GROUP_NAMES, captionOf } from '../../organizer';
import { addCovered, addPhoto, imageBlob, listCases, seenCases, type CaseItem, type CaseRow } from '../lib/cases';
import { claimSlug, createPortfolio, libraryOf, deletePortfolio, listPortfolios, loadPortfolio, seenPortfolio, seenPortfolios, loadShare, myPlan, publish, saveDraft, syncAutomatic, unpublish, type MyPlan, type PortfolioRow } from '../lib/portfolios';
import { exportPdf } from '../lib/pdf';
import { openFlipPreview } from '../lib/flip-preview';
import { eyeTargets } from '../../shared/eyes';
import { BRAND } from '../../shared/config';
import QRCode from 'qrcode';
import { buildManifest, newShareState, SHARE_MODES, shareLink, type ShareMode, type ShareState } from '../../shared/publish';
import { navigate } from '../lib/router';
import { onLock } from '../lib/vault';
import { fnMessage } from '../lib/errors';
import type { Session } from '../lib/auth';
import { coverArtUrl, nextCover, type CoverArt } from '../../shared/covers';
import { BookCover, CoverArts, CoverField } from './covers';
import { opensOf } from './analytics';
import { Thumb } from './cases';
import { PhotoEditor } from './photo-editor';
import { FreeEditor, FreePageView } from './free-editor';
import { bookCasesOf, finishedOnly, waitingFor, withNewCases } from '../../shared/auto';
import { freeFrom, unplaced, type FreePage } from '../../shared/free';

type SignedIn = Extract<Session, { status: 'signed-in' }>;
const TEXT_NAMES: Record<TextField, string> = { title: 'Title', summary: 'Case overview', diagnosis: 'Diagnosis', treatment: 'Treatment', duration: 'Duration', outcome: 'Outcome' };

// ───────────────────────────── List ─────────────────────────────

export function PortfolioList({ session }: { session: SignedIn }) {
  const uid = session.user.uid;
  const [rows, setRows] = useState<PortfolioRow[] | null>(() => seenPortfolios(uid));
  const [creating, setCreating] = useState(() => new URLSearchParams(location.search).has('new')), [type, setType] = useState<PortfolioType>('clinical'), [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Map<string, PortfolioDraft>>(() => new Map());
  const [importing, setImporting] = useState(false);
  const reload = () => listPortfolios(uid).then(setRows, () => setError('Could not load your portfolios.'));
  useEffect(() => { void reload().then(() => syncAutomatic(uid)).then(changed => { if (changed) { setDrafts(new Map()); setRows(seenPortfolios(uid)); } }, () => undefined); }, [uid]);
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
  const [me, setMe] = useState<Profile | null>(() => profileMemo?.uid === uid ? profileMemo.p : null), [picked, setPicked] = useState<CoverArt | null>(null), [show, setShow] = useState<'all' | 'live' | 'draft'>('all');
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
      <label className="check"><input type="checkbox" checked={agree} disabled={!!progress} onChange={e => setAgree(e.target.checked)} /><span>I confirm that I have obtained all necessary patient consents, permissions, and rights to upload, store, display, and share this content for its intended purpose.</span></label>
      {error && <p className="notice error" role="alert">{error}</p>}
      {progress && <p className="small" role="status">{progress.total ? `Page ${progress.done} of ${progress.total} done…` : 'Opening the PDF…'}</p>}
      <div className="row"><button className="btn primary" disabled={!file || !agree || !!progress} onClick={run}>{progress ? 'Making the book…' : 'Make the book'}</button><button className="btn ghost" disabled={!!progress} onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

// ───────────────────────────── Builder ─────────────────────────────

type Library = Map<string, { row: CaseRow; content: CaseContent }>;
const toLibrary = (cases: CaseItem[] | null): Library | null =>
  cases && new Map(cases.filter(c => c.content).map(c => [c.row.id, { row: c.row, content: c.content! }]));
// The profile as last read in this session (shown at once; refreshed in the background).
let profileMemo: { uid: string; p: Profile } | null = null;
export const loadProfile = (uid: string) => getDoc(doc(db, 'profiles', uid)).then(s => cleanProfile(s.data() ?? {})).catch(() => emptyProfile())
  .then(p => { profileMemo = { uid, p }; return p; });
onLock.add(() => { profileMemo = null; });

export function PortfolioBuilder({ session, portfolioId }: { session: SignedIn; portfolioId: string }) {
  const uid = session.user.uid;
  // Open at once from what this session already decrypted; the server copy refreshes it quietly.
  const [base, setBase] = useState<{ row: PortfolioRow; pdk: CryptoKey } | null>(() => seenPortfolio(portfolioId));
  const [draft, setDraft] = useState<PortfolioDraft | null>(() => seenPortfolio(portfolioId)?.draft ?? null);
  const [library, setLibrary] = useState<Library | null>(() => toLibrary(seenCases(uid)));
  const [profile, setProfile] = useState<Profile>(() => profileMemo?.uid === uid ? profileMemo.p : emptyProfile());
  const [tab, setTab] = useState<'content' | 'cases' | 'design' | 'publish'>(() => { const t = new URLSearchParams(location.search).get('tab'); return t === 'cases' || t === 'design' || t === 'publish' ? t : 'content'; });
  const [saveState, setSaveState] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingPhoto, setEditingPhoto] = useState<{ caseId: string; master: string } | null>(null);
  const pending = useRef<PortfolioDraft | null>(null), timer = useRef<number | null>(null), saving = useRef(Promise.resolve());

  useEffect(() => {
    let live = true;
    const seen = seenCases(uid), memoProfile = profileMemo?.uid === uid ? profileMemo.p : null;
    if (seen) void listCases(uid).then(c => live && setLibrary(toLibrary(c)), () => undefined);
    Promise.all([loadPortfolio(portfolioId), seen ?? listCases(uid), memoProfile ?? loadProfile(uid)])
      .then(([p, cases, prof]) => {
        if (!live) return;
        setBase({ row: p.row, pdk: p.pdk }); setDraft(d => d ?? p.draft); setProfile(prof);
        if (!seen) setLibrary(toLibrary(cases));
        if (memoProfile) void loadProfile(uid).then(pr => live && setProfile(pr));
      }, e => live && setLoadError((e as Error).message === 'not-found' ? 'This portfolio does not exist or was deleted.' : 'This portfolio could not be opened.'));
    return () => { live = false; };
  }, [portfolioId, uid]);

  // Autosave: encrypted draft, 1.2 s after the last change; one save at a time.
  const flush = () => {
    if (!pending.current || !base) return;
    const d = pending.current; pending.current = null;
    setSaveState('saving');
    saving.current = saving.current.then(() => saveDraft(portfolioId, base.pdk, base.row.type, d))
      .then(() => {
        setSaveState(pending.current ? 'pending' : 'saved');
        // The saved draft now differs from the live version: the Share button and panel say so.
        setBase(b => b && !b.row.hasUnpublishedChanges ? { ...b, row: { ...b.row, hasUnpublishedChanges: true } } : b);
      }, () => { pending.current ??= d; setSaveState('error'); });
  };
  const change = (f: (d: PortfolioDraft) => PortfolioDraft) => setDraft(d => {
    if (!d) return d;
    const next = f(d);
    pending.current = next; setSaveState('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 1200);
    return next;
  });
  // Arriving from the Case Library's "Add to portfolio": add that case once, then show the Cases tab.
  const ready = !!draft && !!base;
  useEffect(() => {
    if (!ready) return;
    const add = new URLSearchParams(location.search).get('add');
    if (location.search) navigate(location.pathname, true);
    if (!add) return;
    if (!/^[A-Za-z0-9]{20}$/.test(add)) return;
    change(d => d.sheets || d.cases.some(c => c.caseId === add) ? d : { ...d, cases: [...d.cases, { caseId: add, override: {} }] });
    setTab('cases');
  }, [ready]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (pending.current || saveState === 'saving') e.preventDefault(); };
    addEventListener('beforeunload', h);
    return () => { removeEventListener('beforeunload', h); if (timer.current) { clearTimeout(timer.current); flush(); } };
  }, [saveState, base]);

  // An automatic portfolio takes in every case it does not hold yet.
  const all = useMemo(() => library ? libraryOf([...library.values()]) : [], [library]);
  useEffect(() => { if (draft && base && withNewCases(draft, all) !== draft) change(d => withNewCases(d, all)); }, [draft?.auto, all, !!base]);   // eslint-disable-line react-hooks/exhaustive-deps
  const bookCases: BookCase[] = useMemo(() => !draft || !library ? [] : bookCasesOf(draft, id => { const m = library.get(id); return m && { specialty: m.row.specialty, content: m.content }; }, profile), [draft, library, profile]);
  // What readers get: an automatic portfolio leaves out the cases that are not finished yet.
  const waiting = useMemo(() => draft?.auto ? all.filter(c => draft.cases.some(x => x.caseId === c.id)).flatMap(c => { const why = waitingFor(c); return why ? [{ id: c.id, title: c.content?.title || 'Untitled case', why }] : []; }) : [], [draft?.auto, draft?.cases, all]);
  const forReaders = () => {
    const d = finishedOnly(draft!, all);
    if (d === draft) return buildManifest(draft, profile, bookCases, pages);
    const cases = bookCasesOf(d, id => { const m = library!.get(id); return m && { specialty: m.row.specialty, content: m.content }; }, profile);
    return buildManifest(d, profile, cases, composeBook(d, cases, profile));
  };
  const [placing, setPlacing] = useState<string | null>(null);   // the case open in free placement
  const pages = useMemo(() => draft ? composeBook(draft, bookCases, profile) : [], [draft, bookCases, profile]);
  const plan = usePlan();

  // Eye blur: make a blurred copy of each extra-oral photo that does not have one, one at a time.
  const faces = useMemo(() => draft?.design.blurEyes ? eyeTargets(pages) : [], [draft?.design.blurEyes, pages]);
  const eyesTodo = faces.filter(f => draft?.eyeCopies?.[f.assetId] === undefined);
  const eyesBusy = useRef(false);
  const [eyesError, setEyesError] = useState(false);
  useEffect(() => {
    const next = eyesTodo[0];
    if (!next || eyesBusy.current || eyesError) return;
    eyesBusy.current = true;
    (async () => {
      const { findEyeMasks } = await import('../lib/eyes');
      const masks = await findEyeMasks(await imageBlob(uid, next.assetId, 'view'), next.edit, { profile: next.profile });
      const copy = masks.length ? await addCovered(uid, next.assetId, masks, true) : 0 as const;
      eyesBusy.current = false;
      change(d => ({ ...d, eyeCopies: { ...d.eyeCopies, [next.assetId]: copy } }));
    })().catch(() => { eyesBusy.current = false; setEyesError(true); });
  }, [eyesTodo[0]?.assetId, eyesError, draft?.eyeCopies]);   // eslint-disable-line react-hooks/exhaustive-deps
  const eyes: EyeState = { total: faces.length, todo: eyesTodo.length, missed: faces.filter(f => f.extraOral && draft?.eyeCopies?.[f.assetId] === 0).map(f => f.assetId), failed: eyesError, retry: () => setEyesError(false) };

  if (loadError) return (<><header className="page-head"><h1>Portfolio</h1></header><p className="notice error">{loadError}</p></>);
  if (!draft || !base || !library) return <p className="muted">Decrypting portfolio…</p>;
  const missing = draft.cases.filter(c => !library.has(c.caseId)).length;

  return (<>
    <header className="page-head">
      <div style={{ flex: 1 }}>
        <p className="eyebrow"><a href="/app/portfolios" onClick={e => { e.preventDefault(); navigate('/app/portfolios'); }}>← My Portfolios</a> · {PORTFOLIO_TYPES.find(t => t.id === base.row.type)?.name}</p>
        <input className="title-input" maxLength={L.title} value={draft.title} placeholder="Untitled portfolio" onChange={e => change(d => ({ ...d, title: e.target.value }))} aria-label="Portfolio title" />
      </div>
      <span className="small muted" role="status">{saveState === 'saved' ? 'Saved, encrypted' : saveState === 'saving' ? 'Saving…' : saveState === 'pending' ? 'Editing…' : 'Not saved: check your connection'}</span>
      <button className="btn" onClick={() => {
        const { body, assetIds } = buildManifest(draft, profile, bookCases, pages);
        openFlipPreview(uid, body, assetIds, plan && !plan.watermark ? null : BRAND.watermark);
      }} title="Turn the pages of this portfolio as visitors will, before publishing">Preview flipbook</button>
      <button className={`btn${base.row.activeVersion && !base.row.hasUnpublishedChanges ? '' : ' primary'}`} onClick={() => setTab('publish')}>{base.row.activeVersion ? 'Share' : 'Publish'}</button>
    </header>
    {missing > 0 && <p className="notice" style={{ marginBottom: 16 }}>{missing} case{missing === 1 ? ' was' : 's were'} deleted from your library and no longer appear here.</p>}
    <div className="pf-builder">
      <aside className="pf-panel" aria-label="Portfolio settings">
        <div className="tabs" role="tablist">
          {(draft.sheets ? ['content', 'design', 'publish'] as const : ['content', 'cases', 'design', 'publish'] as const).map(t => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'content' ? 'Content' : t === 'cases' ? `Cases (${draft.cases.length})` : t === 'design' ? 'Design' : 'Publish'}</button>)}
        </div>
        {tab === 'content' && (draft.sheets
          ? <div className="stack"><p className="notice">This book was made from a PDF ({draft.sheets.length} pages). Its pages are the PDF's pages; the first page is the cover. Change the title above, then Publish to share it.</p></div>
          : <ContentPanel draft={draft} change={change} />)}
        {tab === 'cases' && <CasesPanel uid={uid} builtIn={base.row.builtIn} waiting={waiting} draft={draft} library={library} change={change} eyes={eyes} order={bookCases.map(c => c.caseId)} onPlace={setPlacing} />}
        {tab === 'design' && <DesignPanel uid={uid} draft={draft} change={change} specialty={profile.specialty} />}
        {tab === 'publish' && <PublishPanel uid={uid} row={base.row} pdk={base.pdk} unsaved={saveState !== 'saved'}
          beforePublish={async () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } flush(); await saving.current; }}
          build={forReaders} waiting={waiting}
          eyes={eyes} onChange={row => setBase(b => b && { ...b, row: { ...b.row, ...row } })} />}
      </aside>
      {placing && (() => {
        const i = bookCases.findIndex(x => x.caseId === placing), bc = bookCases[i];
        if (!bc) return null;
        const { free, ...auto } = bc.resolved;
        const start = free ?? freeFrom(layoutCase(auto, arrangementFor(draft.design.template, bc.specialty), i, draft.design.layout, draft.design.together !== false), auto, textHeight);
        const setOv = (f: (o: CaseOverride) => CaseOverride) => change(d => ({ ...d, cases: d.cases.map(c => c.caseId === placing ? { ...c, override: f(c.override) } : c) }));
        return <FreeEditor key={placing} uid={uid} start={start} resolved={bc.resolved} caseIndex={i} draft={draft} stored={!!free} onClose={() => setPlacing(null)}
          onChange={(p: FreePage[]) => setOv(o => ({ ...o, free: p }))} onText={(k, v) => setOv(o => ({ ...o, text: { ...o.text, [k]: v } }))}
          onEditPhoto={master => setEditingPhoto({ caseId: placing, master })} onAutomatic={() => { setOv(({ free: _f, ...o }) => o); setPlacing(null); }} />;
      })()}
      {editingPhoto && (() => {
        const bc = bookCases.find(x => x.caseId === editingPhoto.caseId), m = library.get(editingPhoto.caseId);
        const ph = bc?.resolved.stages.flatMap(st => st.photos).find(p => p.masterAssetId === editingPhoto.master);
        if (!ph || !m) return null;
        return <PhotoEditor uid={uid} assetId={ph.assetId} edit={ph.edit} onClose={() => setEditingPhoto(null)}
          onSave={edit => { change(d => ({ ...d, cases: d.cases.map(c => c.caseId !== editingPhoto.caseId ? c : { ...c, override: setPhotoEdit(c.override, m.content, editingPhoto.master, edit) }) })); setEditingPhoto(null); }} />;
      })()}
      <section className="pf-preview" aria-label="Preview">
        <p className="small faint" style={{ marginBottom: 12 }}>Preview · {pages.length} pages.{draft.sheets ? ' Use Preview flipbook to turn the pages.' : <> Drag a photo onto any other place of the same case (or click one, then the other) to move it; empty places take photos too. Double-click a photo to edit it for this portfolio. Hover the case text to move it above or below the photos. Use Preview flipbook to turn the pages.</>}</p>
        <BookPreview uid={uid} pages={pages} draft={draft} profile={profile} cases={bookCases} library={library} onPlace={setPlacing}
          onEditPhoto={(caseId, master) => setEditingPhoto({ caseId, master })}
          onTextAt={(caseId, at) => change(d => ({ ...d, cases: d.cases.map(c => c.caseId !== caseId ? c : { ...c, override: (({ textAt: _t, ...rest }) => at === 'above' ? { ...rest, textAt: 'above' as const } : rest)(c.override) }) }))}
          onMove={(caseId, a, b) => change(d => ({ ...d, cases: d.cases.map(c => {
            if (c.caseId !== caseId) return c;
            if (a.master && b.master) return { ...c, override: addSwap(c.override, a.master, b.master) };
            const m = library.get(caseId);
            const rows = m && casePairs(resolveCase(m.content, c.override), arrangementFor(draft.design.template, m.row.specialty))?.map(r => r.map(p => p?.masterAssetId ?? null) as [string | null, string | null]);
            if (!rows || a.slot === undefined || b.slot === undefined) return c;
            const x = rows[a.slot]![a.side!], y = rows[b.slot]![b.side!];
            rows[a.slot]![a.side!] = y; rows[b.slot]![b.side!] = x;
            return { ...c, override: setPairs(c.override, rows) };
          }) }))} />
      </section>
    </div>
  </>);
}

type Change = (f: (d: PortfolioDraft) => PortfolioDraft) => void;

interface WaitingCase { id: string; title: string; why: string }
/** Cases of an automatic portfolio that readers do not get yet, and what each still needs. */
function Waiting({ cases }: { cases: WaitingCase[] }) {
  if (!cases.length) return null;
  return <div className="small"><strong>In your book, not in the shared link yet</strong><ul className="waiting">{cases.slice(0, 6).map(w => <li key={w.id}><a href={`/app/cases/${w.id}`} onClick={e => { e.preventDefault(); navigate(`/app/cases/${w.id}`); }}>{w.title}</a>: {w.why}</li>)}</ul>{cases.length > 6 && <p className="faint">and {cases.length - 6} more</p>}</div>;
}

function PublishPanel({ uid, row, pdk, unsaved, beforePublish, build, waiting, eyes, onChange }: {
  uid: string; row: PortfolioRow; pdk: CryptoKey; unsaved: boolean;
  beforePublish: () => Promise<void>; build: () => ReturnType<typeof buildManifest>; waiting: WaitingCase[]; eyes: EyeState; onChange: (r: Partial<PortfolioRow>) => void;
}) {
  const [share, setShare] = useState<ShareState | null | undefined>(undefined);
  const [mode, setMode] = useState<ShareMode>('unlisted'), [password, setPassword] = useState('');
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null), [copied, setCopied] = useState(false), [confirmOff, setConfirmOff] = useState(false);
  // Copy or Open while edits are unpublished asks first: the link shows the last published version.
  const [ask, setAsk] = useState<'copy' | 'open' | null>(null), [note, setNote] = useState<string | null>(null);
  const stale = !!row.activeVersion && (row.hasUnpublishedChanges || unsaved);
  useEffect(() => { loadShare(row, pdk).then(s => { setShare(s); if (s) setMode(s.mode); }, () => setShare(null)); }, [row.id, row.encShare]);
  const live = !!row.activeVersion;
  const link = live && row.slug && share ? shareLink(viewerOrigin(), row.slug, share) : '';
  const reuse = !!share && share.mode === mode && !(mode === 'password' && password);

  const run = async (label: string, next: ShareState | null) => {
    setBusy(label); setError(null);
    try {
      await beforePublish();
      const s = next ?? share!;
      const { body, assetIds, eyesPending } = build();
      if (eyesPending) throw new Error('Eyes are still being blurred. Publish again when that is done.');
      const r = await publish(uid, row.id, pdk, s, next !== null, body, assetIds);
      setShare(s); setEditing(false); setPassword('');
      onChange({ activeVersion: r.versionId, slug: r.slug, status: 'published', sharingMode: s.mode, hasUnpublishedChanges: false, ...(r.encShare ? { encShare: r.encShare } : {}) });
      return true;
    } catch (e) { setError(fnMessage(e, (e as Error).message || 'Could not publish. Your previous version is still live.')); return false; }
    finally { setBusy(null); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { setNote('Published. Press Copy to copy the link.'); }
  };
  const act = (what: 'copy' | 'open') => what === 'copy' ? void copy() : window.open(link, '_blank', 'noopener,noreferrer');
  const publishThen = async (what: 'copy' | 'open') => {
    setAsk(null);
    if (!(await run('update', null))) return;
    // The browser may refuse a copy or a new tab this long after the click; then the link is ready to use by hand.
    if (what === 'copy') await copy();
    else if (!window.open(link, '_blank', 'noopener,noreferrer')) setNote('Published. Press Open to see it.');
  };
  const fresh = async () => {
    try { return await newShareState(mode, mode === 'password' ? password : undefined); } catch (e) { setError((e as Error).message); return null; }
  };
  const off = async () => {
    setBusy('off'); setError(null);
    try { await unpublish(row.id); onChange({ activeVersion: null, status: 'draft' }); setConfirmOff(false); } catch (e) { setError(fnMessage(e, 'Could not unpublish.')); }
    finally { setBusy(null); }
  };
  if (share === undefined) return <p className="small muted">Loading…</p>;

  const chooser = (
    <div className="stack">
      <div className="stack" role="radiogroup" aria-label="Who can open it">
        {SHARE_MODES.map(m => (
          <label key={m.id} className={`choice${mode === m.id ? ' on' : ''}`}>
            <input type="radio" name="share-mode" checked={mode === m.id} onChange={() => setMode(m.id)} />
            <span><strong>{m.name}</strong><span className="small muted">{m.about}</span></span>
          </label>
        ))}
      </div>
      {mode === 'password' && <label className="field"><span>{reuse && !editing ? 'New password (optional)' : 'Password (at least 8 characters)'}</span>
        <input className="input" type="text" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} />
        <span className="small faint">We cannot show or recover this password later. Share it separately from the link.</span></label>}
      {mode === 'public' && <p className="notice small">Public portfolios are not confidential. Anyone with the address can view them, and they are not protected from the platform. Use only content your patients agreed to make public.</p>}
    </div>
  );

  return (
    <div className="stack">
      {error && <p className="notice error small" role="alert">{error}</p>}
      {(eyes.todo > 0 || eyes.missed.length > 0) && <EyeStatus uid={uid} eyes={eyes} />}
      <Waiting cases={waiting} />
      {!live ? (<>
        <p className="small muted">Publishing makes an encrypted copy of this portfolio as it is now. Later edits stay private until you publish them.</p>
        {chooser}
        <div><button className="btn primary" disabled={!!busy} onClick={async () => {
          if (reuse) return run('publish', null);
          const s = await fresh(); if (s) await run('publish', s);
        }}>{busy ? 'Publishing…' : 'Publish'}</button></div>
        {reuse && <p className="small faint">Your earlier link{mode === 'password' ? ' and password' : ''} for this portfolio will work again. {mode === 'password' ? 'Type a new password to change it.' : ''}</p>}
      </>) : (<>
        <p className="small"><strong>Published</strong> · {SHARE_MODES.find(m => m.id === share?.mode)?.name ?? row.sharingMode}</p>
        {stale && !ask && <div className="notice small"><strong>You have changes that are not published yet.</strong> Your link still shows the version you published before.
          <div style={{ marginTop: 8 }}><button className="btn primary" disabled={!!busy || !share} onClick={() => run('update', null)}>{busy === 'update' ? 'Publishing…' : 'Publish changes'}</button></div></div>}
        {link && <div className="stack">
          <div className="row"><input className="input" readOnly value={link} onFocus={e => e.target.select()} aria-label="Portfolio link" />
            <button className="btn" onClick={() => stale ? setAsk('copy') : act('copy')}>{copied ? 'Copied' : 'Copy'}</button>
            <a className="btn ghost" href={link} target="_blank" rel="noopener noreferrer" onClick={e => { if (stale) { e.preventDefault(); setAsk('open'); } }}>Open</a></div>
          {ask && stale && <div className="notice small" role="alertdialog" aria-label="Unpublished changes">
            <strong>Your latest changes are not published.</strong> This link still shows the version you published before. Publish them first?
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn primary" disabled={!!busy} onClick={() => publishThen(ask)}>{busy === 'update' ? 'Publishing…' : ask === 'copy' ? 'Publish and copy' : 'Publish and open'}</button>
              <button className="btn" onClick={() => { const w = ask; setAsk(null); act(w); }}>{ask === 'copy' ? 'Copy old version' : 'Open old version'}</button>
              <button className="btn ghost" onClick={() => setAsk(null)}>Cancel</button>
            </div></div>}
          {note && <p className="small muted" role="status">{note}</p>}
          {share?.mode !== 'public' && <p className="small faint">The key is the part after “#”. It never reaches our servers, so we cannot resend it: keep this page or your own copy of the link.</p>}
        </div>}
        {link && row.slug && <ShareExtras row={row} link={link} mode={share!.mode} onSlug={slug => onChange({ slug })} />}
        {!editing ? <div className="row">
          <button className="btn ghost" onClick={() => { setEditing(true); setMode(share?.mode ?? 'unlisted'); }}>Change sharing or replace link…</button>
          {confirmOff ? <><span className="small muted">Unpublish?</span><button className="btn danger" disabled={!!busy} onClick={off}>Unpublish</button><button className="btn ghost" onClick={() => setConfirmOff(false)}>Keep</button></>
            : <button className="btn ghost" onClick={() => setConfirmOff(true)}>Unpublish…</button>}
        </div> : (
          <div className="card stack">
            {chooser}
            <p className="small muted">This makes a new link. The current link stops working for new visits. People who already saved what they opened keep what they saved.</p>
            <div className="row"><button className="btn primary" disabled={!!busy} onClick={async () => { const s = await fresh(); if (s) await run('replace', s); }}>{busy === 'replace' ? 'Publishing…' : 'Publish with new link'}</button>
              <button className="btn ghost" onClick={() => setEditing(false)}>Cancel</button></div>
          </div>
        )}
      </>)}
      <PdfExport uid={uid} build={build} />
    </div>
  );
}

function usePlan() {
  const [plan, setPlan] = useState<MyPlan | null>(null);
  useEffect(() => { myPlan().then(setPlan, () => undefined); }, []);
  return plan;
}

function download(name: string, href: string) {
  const a = document.createElement('a'); a.href = href; a.download = name; a.click();
}

function ShareExtras({ row, link, mode, onSlug }: { row: PortfolioRow; link: string; mode: ShareMode; onSlug: (s: string) => void }) {
  const plan = usePlan();
  const [svg, setSvg] = useState(''), [slug, setSlug] = useState(row.slug ?? ''), [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [copied, setCopied] = useState(false);
  useEffect(() => { QRCode.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }).then(setSvg, () => setSvg('')); }, [link]);
  const embed = `<iframe src="${link}" width="100%" height="640" style="border:0" allow="fullscreen" referrerpolicy="no-referrer" title="${(row.title || 'Portfolio').replace(/[<>"&]/g, '')}"></iframe>`;
  const name = (row.title || 'portfolio').replace(/[^\w-]+/g, '-').slice(0, 40);
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const s = await claimSlug(row.id, slug); setSlug(s); onSlug(s); setMsg({ ok: true, text: 'Address saved. The old address no longer works.' }); }
    catch (e) { setMsg({ ok: false, text: fnMessage(e, 'Could not change the address.') }); }
    finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <details className="extras"><summary>QR code</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          {svg && <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} aria-label="QR code for the portfolio link" role="img" />}
          {mode !== 'public' && <p className="small faint">The code contains the full link, key included. Anyone who scans it can open the portfolio{mode === 'password' ? ' with the password' : ''}.</p>}
          <div className="row">
            <button className="btn" onClick={() => download(`${name}-qr.svg`, URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })))}>Download SVG</button>
            <button className="btn" onClick={async () => download(`${name}-qr.png`, await QRCode.toDataURL(link, { width: 1024, margin: 2, errorCorrectionLevel: 'M' }))}>Download PNG</button>
          </div>
        </div>
      </details>
      <details className="extras"><summary>Address</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          {plan && !plan.customSlug ? <p className="small muted">Your portfolio's address is <code>/p/{row.slug}</code>. Choosing your own address is part of the Pro and Premium plans.</p> : (<>
            <label className="field"><span>Address</span>
              <div className="row"><span className="small faint">/p/</span><input className="input" value={slug} maxLength={40} onChange={e => setSlug(e.target.value.toLowerCase())} aria-label="Address" />
                <button className="btn" disabled={busy || slug === row.slug} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></div></label>
            <p className="small faint">Letters, numbers and hyphens. Changing it breaks the old address, including printed QR codes.</p>
          </>)}
          {msg && <p className={`small ${msg.ok ? 'muted' : 'notice error'}`} role="status">{msg.text}</p>}
        </div>
      </details>
      <details className="extras"><summary>Embed on a website</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          {plan && !plan.embed ? <p className="small muted">Showing the portfolio inside your own website is part of the paid plans.</p> : (<>
            <textarea className="input mono small" rows={4} readOnly value={embed} onFocus={e => e.target.select()} aria-label="Embed code" />
            <div className="row"><button className="btn" onClick={async () => { await navigator.clipboard.writeText(embed); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy code'}</button></div>
            {mode !== 'public' && <p className="small faint">The code contains the full link, key included, so anyone who views your web page's source can open the portfolio.</p>}
          </>)}
        </div>
      </details>
    </div>
  );
}

function PdfExport({ uid, build }: { uid: string; build: () => ReturnType<typeof buildManifest> }) {
  const plan = usePlan();
  const [state, setState] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const run = async () => {
    setError(null);
    try {
      const { body, assetIds, eyesPending } = build();
      if (eyesPending) return setError('Eyes are still being blurred. Export again when that is done.');
      await exportPdf(uid, body, assetIds, (d, t) => setState(d < t ? `Preparing photos ${d}/${t}…` : 'Opening print dialog…'));
    } catch { setError('Could not prepare the PDF. Check your connection and try again.'); }
    finally { setState(null); }
  };
  return (
    <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 16, marginTop: 8 }}>
      <p className="small"><strong>PDF</strong> <span className="muted">· for your own use</span></p>
      {plan && !plan.pdfExport ? <p className="small muted">PDF export is part of the paid plans.</p> : (<>
        <p className="small muted">Made on this computer from your current draft. In the print dialog, choose “Save as PDF”. A PDF is not encrypted: store and send it with care.</p>
        <div><button className="btn" disabled={!!state || !plan} onClick={run}>{state ?? 'Export PDF'}</button></div>
      </>)}
      {error && <p className="notice error small" role="alert">{error}</p>}
    </div>
  );
}

function ContentPanel({ draft, change }: { draft: PortfolioDraft; change: Change }) {
  const setSection = (id: string, f: (s: Section) => Section) => change(d => ({ ...d, sections: d.sections.map(s => s.id === id ? f(s) : s) }));
  const move = (i: number, dir: -1 | 1) => change(d => { const s = [...d.sections], j = i + dir; if (j < 0 || j >= s.length) return d; [s[i], s[j]] = [s[j]!, s[i]!]; return { ...d, sections: s }; });
  return (
    <div className="stack">
      <label className="field"><span>Subtitle</span><input className="input" maxLength={L.subtitle} value={draft.subtitle} onChange={e => change(d => ({ ...d, subtitle: e.target.value }))} placeholder="e.g. Selected orthodontic cases" /></label>
      <p className="small muted">Sections use your <a href="/app/profile" onClick={e => { e.preventDefault(); navigate('/app/profile'); }}>Professional Profile</a>. Untick to leave a section out of this portfolio.</p>
      <ul className="section-list">
        {draft.sections.map((s, i) => (
          <li key={s.id} className={s.enabled ? '' : 'off'}>
            <div className="row">
              <label className="check"><input type="checkbox" checked={s.enabled} onChange={e => setSection(s.id, x => ({ ...x, enabled: e.target.checked }))} /><span>{s.title || SECTION_NAMES[s.kind]}</span></label>
              <div className="spacer" />
              <button className="btn ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
              <button className="btn ghost" disabled={i === draft.sections.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
              {s.kind === 'text' && <button className="btn ghost" onClick={() => change(d => ({ ...d, sections: d.sections.filter(x => x.id !== s.id) }))} aria-label="Remove page">✕</button>}
            </div>
            {s.kind === 'text' && s.enabled && (<div className="stack" style={{ marginTop: 8 }}>
              <input className="input" maxLength={L.sectionTitle} value={s.title ?? ''} placeholder="Page title" onChange={e => setSection(s.id, x => ({ ...x, title: e.target.value }))} />
              <textarea className="input" rows={4} maxLength={L.body} value={s.body ?? ''} placeholder="Text" onChange={e => setSection(s.id, x => ({ ...x, body: e.target.value }))} />
            </div>)}
          </li>
        ))}
      </ul>
      {draft.sections.length < L.sections && <div><button className="btn" onClick={() => change(d => ({ ...d, sections: [...d.sections, { id: crypto.randomUUID().slice(0, 10), kind: 'text', enabled: true, title: '', body: '' }] }))}>Add text page</button></div>}
    </div>
  );
}

function CasesPanel({ uid, builtIn, waiting, draft, library, change, eyes, order, onPlace }: { uid: string; builtIn: boolean; waiting: WaitingCase[]; draft: PortfolioDraft; library: Library; change: Change; eyes: EyeState; order: string[]; onPlace: (caseId: string) => void }) {
  const [picking, setPicking] = useState(false), [open, setOpen] = useState<string | null>(null);
  const included = new Set(draft.cases.map(c => c.caseId));
  const available = [...library.entries()].filter(([id]) => !included.has(id));
  const setOverride = (caseId: string, f: (o: CaseOverride) => CaseOverride) => change(d => ({ ...d, cases: d.cases.map(c => c.caseId === caseId ? { ...c, override: f(c.override) } : c) }));
  const move = (i: number, dir: -1 | 1) => change(d => { const c = [...d.cases], j = i + dir; if (j < 0 || j >= c.length) return d; [c[i], c[j]] = [c[j]!, c[i]!]; return { ...d, cases: c }; });
  const auto = draft.auto, sorted = auto?.by === 'specialty';
  const rows = sorted ? [...draft.cases].sort((a, b) => order.indexOf(a.caseId) - order.indexOf(b.caseId)) : draft.cases;
  // Leaving the automatic order keeps the cases where they stand now.
  const setAuto = (next: PortfolioDraft['auto']) => change(({ auto: _a, ...d }) => ({ ...d, cases: sorted ? [...d.cases].sort((a, b) => order.indexOf(a.caseId) - order.indexOf(b.caseId)) : d.cases, ...(next ? { auto: next } : {}) }));
  const casesOn = draft.sections.some(s => s.kind === 'cases' && s.enabled);
  return (
    <div className="stack">
      <div className="auto-box stack">
        {builtIn && auto ? <strong>Fills itself with your cases</strong> : <label className="check"><input type="checkbox" checked={!!auto} onChange={e => setAuto(e.target.checked ? { by: 'specialty' } : undefined)} /><span><strong>Add new cases automatically</strong></span></label>}
        <p className="small muted">Every case you add appears here at once, and follows every change you make to it. Your shared link changes only when you publish.</p>
        {auto && <label className="field"><span>Order</span><select className="input" value={auto.by} onChange={e => setAuto({ ...auto, by: e.target.value === 'newest' ? 'newest' : 'specialty' })}>
          <option value="specialty">By specialty, with an opening page for each</option><option value="newest">Newest first</option></select></label>}
        <Waiting cases={waiting} />
      </div>
      <div className="field"><label className="check"><input type="checkbox" checked={!!draft.design.blurEyes} onChange={e => change(x => ({ ...x, design: { ...x.design, blurEyes: e.target.checked },
          // Ticking it again takes another look at photos where nothing was found (a corrected view or turn).
          eyeCopies: Object.fromEntries(Object.entries(x.eyeCopies ?? {}).filter(([, v]) => v)) }))} /><span>Blur eyes in extra-oral photos</span></label>
        {draft.design.blurEyes && <><EyeStatus uid={uid} eyes={eyes} /><p className="small faint">Automatic detection can miss or misplace a cover, above all on profile views. Check every face in Preview flipbook before publishing.</p></>}
      </div>
      {!casesOn && <p className="notice small">The Cases section is switched off in Content, so these cases are not shown.</p>}
      {draft.cases.length === 0 && <p className="small muted">No cases yet. Add cases from your library; changes you make here apply to this portfolio only.</p>}
      <ul className="section-list">
        {rows.map((pc, i) => {
          const m = library.get(pc.caseId);
          if (!m) return null;
          const r = resolveCase(m.content, pc.override);
          return (
            <li key={pc.caseId}>
              <div className="row">
                <button className="link-btn" onClick={() => setOpen(open === pc.caseId ? null : pc.caseId)} aria-expanded={open === pc.caseId}>{r.text.title || 'Untitled case'}</button>
                {isOverridden(pc.override) && <span className="pill">Edited here</span>}
                <div className="spacer" />
                {!sorted && <><button className="btn ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                <button className="btn ghost" disabled={i === draft.cases.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button></>}
                <button className="btn ghost" onClick={() => change(d => ({ ...d, cases: d.cases.filter(c => c.caseId !== pc.caseId), ...(d.auto ? { auto: { ...d.auto, skip: [...(d.auto.skip ?? []), pc.caseId] } } : {}) }))} aria-label="Remove from portfolio">✕</button>
              </div>
              {r.notices.map(n => <p key={n} className="small notice" style={{ marginTop: 6 }}>{n}</p>)}
              {r.free && unplaced(r.free, r).length > 0 && <p className="small notice" style={{ marginTop: 6 }}>{unplaced(r.free, r).length} photo{unplaced(r.free, r).length === 1 ? ' is' : 's are'} not on a page. <button className="linkish" onClick={() => onPlace(pc.caseId)}>Place {unplaced(r.free, r).length === 1 ? 'it' : 'them'}</button></p>}
              {open === pc.caseId && <OverrideEditor onPlace={() => onPlace(pc.caseId)} uid={uid} master={m.content} override={pc.override} set={f => setOverride(pc.caseId, f)} />}
            </li>
          );
        })}
      </ul>
      {!picking ? <div><button className="btn" disabled={!available.length} onClick={() => setPicking(true)}>{available.length ? 'Add cases' : 'All cases added'}</button></div> : (
        <div className="card stack">
          <p className="small muted">Choose cases from your library.</p>
          <ul className="pick-list">
            {available.map(([id, c]) => (
              <li key={id}><button onClick={() => change(d => ({ ...d, cases: [...d.cases, { caseId: id, override: {} }], ...(d.auto ? { auto: { ...d.auto, skip: d.auto.skip?.filter(x => x !== id) } } : {}) }))}>
                <span>{c.content.title || 'Untitled case'}</span><span className="small faint">{c.row.specialty}</span><span className="small">Add</span>
              </button></li>
            ))}
          </ul>
          <div><button className="btn ghost" onClick={() => setPicking(false)}>Done</button></div>
        </div>
      )}
    </div>
  );
}

function OverrideEditor({ uid, master, override, set, onPlace }: { onPlace: () => void; uid: string; master: CaseContent; override: CaseOverride; set: (f: (o: CaseOverride) => CaseOverride) => void }) {
  const textField = (f: TextField) => {
    const overridden = override.text?.[f] !== undefined;
    return (
      <label className="field" key={f}><span>{TEXT_NAMES[f]}{overridden ? <> · <button className="link-btn small" onClick={e => { e.preventDefault(); set(o => resetOverride(o, { field: f })); }}>Reset to original</button></> : <em className="faint"> · from the case</em>}</span>
        {f === 'title' || f === 'duration'
          ? <input className="input" value={override.text?.[f] ?? master[f]} onChange={e => set(o => ({ ...o, text: { ...o.text, [f]: e.target.value } }))} />
          : <textarea className="input" rows={2} value={override.text?.[f] ?? master[f]} onChange={e => set(o => ({ ...o, text: { ...o.text, [f]: e.target.value } }))} />}
      </label>
    );
  };
  const toggleHidden = (stageId: string, assetId: string) => set(o => {
    const st = o.stages?.[stageId] ?? {}, hidden = new Set(st.hidden ?? []);
    if (hidden.has(assetId)) hidden.delete(assetId); else hidden.add(assetId);
    return { ...o, stages: { ...o.stages, [stageId]: { ...st, hidden: [...hidden] } } };
  });
  const toggleStage = (stageId: string) => set(o => {
    const h = new Set(o.hiddenStages ?? []);
    if (h.has(stageId)) h.delete(stageId); else h.add(stageId);
    return { ...o, hiddenStages: [...h] };
  });
  return (
    <div className="stack override">
      {TEXT_FIELDS.map(textField)}
      {master.stages.map(s => {
        const stageHidden = override.hiddenStages?.includes(s.id);
        const hidden = new Set(override.stages?.[s.id]?.hidden ?? []);
        return (
          <div key={s.id} className="stack" style={{ gap: 6 }}>
            <label className="check"><input type="checkbox" checked={!stageHidden} onChange={() => toggleStage(s.id)} /><span>{s.name} <span className="faint small">({s.photos.length})</span></span></label>
            {!stageHidden && s.photos.length > 0 && <div className="mini-grid">
              {s.photos.map(p => (
                <button key={p.assetId} className={`mini${hidden.has(photoKey(p)) ? ' hidden' : ''}`} onClick={() => toggleHidden(s.id, photoKey(p))} aria-pressed={!hidden.has(photoKey(p))} title={`${GROUP_NAMES[p.group] ?? 'Photo'}: ${hidden.has(photoKey(p)) ? 'hidden here (click to show)' : 'shown (click to hide here)'}`}>
                  <Thumb uid={uid} assetId={p.assetId} alt={GROUP_NAMES[p.group] ?? 'Photo'} edit={p.edit} />
                </button>
              ))}
            </div>}
          </div>
        );
      })}
      <div><button className="btn" onClick={onPlace}>{override.free ? 'Edit free placement' : 'Place photos and text freely'}</button>{override.free && <> <button className="btn ghost" onClick={() => set(({ free: _f, ...o }) => o)}>Back to automatic</button></>}</div>
      {!override.free && <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <label className="field" style={{ flex: '1 1 160px' }}><span>Before and After</span>
          <select className="input" value={override.spread ?? ''} onChange={e => set(({ spread: _s, ...o }) => e.target.value ? { ...o, spread: e.target.value as 'one' | 'two' } : o)}>
            <option value="">One page when they fit</option><option value="one">Always one page</option><option value="two">Two facing pages</option>
          </select></label>
        <label className="field" style={{ flex: '1 1 160px' }}><span>Layout for this case</span>
          <select className="input" value={override.layoutId ?? ''} onChange={e => set(o => { const { layoutId: _l, ...rest } = o; return e.target.value ? { ...rest, layoutId: e.target.value } : rest; })}>
            <option value="">Portfolio default</option>{LAYOUT_MODES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
        <label className="field" style={{ flex: '1 1 160px' }}><span>Case text</span>
          <select className="input" value={override.textAt ?? 'below'} onChange={e => set(o => { const { textAt: _t, ...rest } = o; return e.target.value === 'above' ? { ...rest, textAt: 'above' } : rest; })}>
            <option value="below">Below the photos</option><option value="above">Above the photos</option>
          </select></label>
      </div>}
      {!!(override.swaps?.length || override.pairs?.length) && <div><button className="btn" onClick={() => set(o => resetOverride(o, 'layout'))}>Reset photo places</button> <span className="small faint">Photos moved in the preview go back to the automatic arrangement.</span></div>}
      {isOverridden(override) && <div><button className="btn" onClick={() => set(() => resetOverride(override, 'all'))}>Reset this case to original</button></div>}
    </div>
  );
}

interface EyeState { total: number; todo: number; missed: string[]; failed: boolean; retry: () => void }

/** Where the blurring stands, and which photos the owner has to check by hand. */
function EyeStatus({ uid, eyes }: { uid: string; eyes: EyeState }) {
  return (<div className="stack" role="status">
    {eyes.failed ? <p className="notice error small">The eyes could not be blurred. Check your connection. <button className="btn" onClick={eyes.retry}>Try again</button></p>
      : eyes.todo ? <p className="small muted">Blurring eyes… {eyes.total - eyes.todo} of {eyes.total} photos done.</p>
      : <p className="small muted">{eyes.total ? `Checked ${eyes.total} photo${eyes.total === 1 ? '' : 's'} for faces.` : 'No face photos in this book yet.'}</p>}
    {eyes.missed.length > 0 && <div className="notice small"><strong>No eyes found in {eyes.missed.length} photo{eyes.missed.length === 1 ? '' : 's'}.</strong> {eyes.missed.length === 1 ? 'It is' : 'They are'} shown as is. If eyes are visible, open the case and cover them with Pixelate area, or set a side view to Profile and tick the box again.
      <div className="row eye-missed">{eyes.missed.slice(0, 12).map(id => <Thumb key={id} uid={uid} assetId={id} alt="Photo with no eyes found" />)}</div></div>}
  </div>);
}

function DesignPanel({ uid, draft, change, specialty }: { uid: string; draft: PortfolioDraft; change: Change; specialty: string }) {
  const d = draft.design;
  const current = templateById(d.template);
  const [spec, setSpec] = useState(current?.specialty ?? (templatesFor(specialty).length ? specialty : TEMPLATES[0]!.specialty));
  const specs = [...new Set(TEMPLATES.map(t => t.specialty))];
  if (draft.sheets) return (
    <div className="stack">
      <div className="field"><span>Book colour (the edge of the book and its place on your shelf)</span>
        <div className="row">{ACCENTS.map(a => <button key={a} className={`swatch${d.accent === a ? ' on' : ''}`} style={{ background: a }} aria-label={`Colour ${a}`} aria-pressed={d.accent === a} onClick={() => change(x => ({ ...x, design: { ...x.design, accent: a } }))} />)}</div>
      </div>
      <p className="small faint">The pages keep the PDF's own design.</p>
      <BackdropField uid={uid} bg={d.bg} change={change} />
    </div>
  );
  return (
    <div className="stack">
      <div className="field"><span>Template</span>
        <div className="row" style={{ gap: 8 }}>
          <select className="input" aria-label="Templates for" value={spec} onChange={e => setSpec(e.target.value)} style={{ maxWidth: 260 }}>
            {specs.map(x => <option key={x} value={x}>{x}{x === specialty ? ' (yours)' : ''}</option>)}
          </select>
          {current && <button className="btn ghost small" onClick={() => change(x => withTemplate(x, undefined))} title="Each case uses its own specialty's arrangement">Clear template</button>}
        </div>
        <div className="tpl-list">
          {templatesFor(spec).map(t => (
            <button key={t.id} className={`tpl-option${d.template === t.id ? ' on' : ''}`} aria-pressed={d.template === t.id} onClick={() => change(x => withTemplate(x, t))}>
              <TemplateThumb t={t} />
              <span><strong>{t.name}{t.tier === 'premium' && <em className="tpl-badge">Premium</em>}</strong><span className="small faint">{t.about}</span></span>
            </button>
          ))}
        </div>
        <span className="small faint">{current ? `Using ${current.name} (${current.specialty}). Its settings below can still be changed.` : 'No template: each case is arranged for its own specialty.'} Browse all templates on the Templates page.</span>
      </div>
      <div className="field"><span>Font</span>
        <div className="type-grid three">
          {FONTS.map(([id, name, hint]) => (
            <button key={id} className={`type-card font-card font-${id}${d.font === id ? ' on' : ''}`} aria-pressed={d.font === id} title={hint} onClick={() => change(x => ({ ...x, design: { ...x.design, font: id } }))}><strong>{name}</strong><span className="small faint">Aa</span></button>
          ))}
        </div>
      </div>
      <CoverField uid={uid} design={d} set={patch => change(x => ({ ...x, design: { ...x.design, ...patch } }))} />
      <div className="field"><span>Accent colour</span>
        <div className="row">{ACCENTS.map(a => <button key={a} className={`swatch${d.accent === a ? ' on' : ''}`} style={{ background: a }} aria-label={`Accent ${a}`} aria-pressed={d.accent === a} onClick={() => change(x => ({ ...x, design: { ...x.design, accent: a } }))} />)}</div>
      </div>
      <fieldset className="field layout-modes"><span>Page layout</span>
        {LAYOUT_MODES.map(([id, name, hint]) => (
          <label key={id} className={`type-card${d.layout === id ? ' on' : ''}`}>
            <input type="radio" name="layout-mode" checked={d.layout === id} onChange={() => change(x => ({ ...x, design: { ...x.design, layout: id } }))} />
            <strong>{name}</strong><span className="small faint">{hint}</span>
          </label>
        ))}
        <span className="small faint">Each case can choose its own in the Cases tab.</span>
      </fieldset>
      <label className="check"><input type="checkbox" checked={d.together !== false} onChange={e => change(x => { const { together: _t, ...design } = x.design; return { ...x, design: e.target.checked ? design : { ...design, together: false } }; })} /><span>Put Before and After on one page when a case has only a few photos</span></label>
      <label className="check"><input type="checkbox" checked={d.captions} onChange={e => change(x => ({ ...x, design: { ...x.design, captions: e.target.checked } }))} /><span>Show photo captions (Extra-oral, Intra-oral, Radiograph)</span></label>
      <BackdropField uid={uid} bg={d.bg} change={change} />
    </div>
  );
}

/** What surrounds the open book in the viewer: a colour or a photo of the dentist's choice, optionally blurred. */
function BackdropField({ uid, bg, change }: { uid: string; bg: Backdrop | undefined; change: Change }) {
  const [busy, setBusy] = useState<number | null>(null), [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const color = bg?.color ?? '#ffffff';
  const set = (patch: Partial<Backdrop>) => change(x => ({ ...x, design: { ...x.design, bg: { color: '#ffffff', blur: 0, ...x.design.bg, ...patch } } }));
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null); setBusy(0);
    try {
      const { assetId, photo } = await addPhoto(uid, file, f => setBusy(f));
      set({ image: { assetId, w: photo.view.w, h: photo.view.h }, blur: bg?.blur ?? 8 });
    } catch (e) { setError(fnMessage(e, (e as Error).message || 'This photo could not be added.')); }
    finally { setBusy(null); if (input.current) input.current.value = ''; }
  };
  const remove = () => change(x => ({ ...x, design: { ...x.design, bg: x.design.bg && { color: x.design.bg.color, blur: x.design.bg.blur } } }));
  return (
    <div className="field"><span>Background behind the book</span>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {BG_COLORS.map(c => <button key={c} type="button" className={`swatch${color === c ? ' on' : ''}`} style={{ background: c }} aria-label={`Background ${c}`} aria-pressed={color === c} onClick={() => set({ color: c })} />)}
        <label className="bg-custom" title="Choose any colour"><input type="color" value={color} onChange={e => set({ color: e.target.value })} aria-label="Custom background colour" /></label>
      </div>
      <div className="row" style={{ gap: 10, marginTop: 6 }}>
        {bg?.image && <span className="bg-thumb"><Thumb uid={uid} assetId={bg.image.assetId} alt="Background photo" /></span>}
        <button type="button" className="btn small" disabled={busy !== null} onClick={() => input.current?.click()}>{busy !== null ? `Adding… ${Math.round(busy * 100)}%` : bg?.image ? 'Change photo' : 'Add a photo'}</button>
        {bg?.image && <button type="button" className="btn ghost small" onClick={remove}>Remove photo</button>}
        <input ref={input} type="file" accept="image/*,.heic,.heif" hidden onChange={e => void pick(e.target.files?.[0])} />
      </div>
      {bg?.image && <label className="bg-blur"><span className="small">Blur</span>
        <input type="range" min={0} max={MAX_BLUR} value={bg.blur} onChange={e => set({ blur: Number(e.target.value) })} aria-label="Background blur" />
        <span className="small faint">{bg.blur === 0 ? 'Off' : bg.blur}</span></label>}
      {error && <p className="notice error small" role="alert">{error}</p>}
      <span className="small faint">{bg?.image ? 'The colour shows behind the photo while it loads. ' : ''}See it with Preview flipbook. Use only pictures you are allowed to share.</span>
    </div>
  );
}

// ───────────────────────────── Preview ─────────────────────────────

const PREVIEW_W = 250, SCALE = PREVIEW_W / PAGE.w;

// A place in the preview: a Before/After place (slot and side) or, on other pages, the photo in it.
type Place = { slot?: number; side?: 0 | 1; master?: string };
type Pick = { caseId: string; place: Place } | null;
const samePlace = (a: Place, b: Place) => a.master ? a.master === b.master : a.slot === b.slot && a.side === b.side;
const sameKind = (a: Place, b: Place) => (a.slot === undefined) === (b.slot === undefined);
interface SwapProps { picked: Pick; onPick: (caseId: string, place: Place, filled: boolean) => void; onTextAt: (caseId: string, at: 'above' | 'below') => void; onEditPhoto: (caseId: string, master: string) => void }

/** The page, when it is the first one of its case. */
const opensCase = (pages: BookPage[], p: BookPage) => (p.kind === 'photos' || p.kind === 'case-intro') && pages.find(x => (x.kind === 'photos' || x.kind === 'case-intro') && x.caseIndex === p.caseIndex) === p ? p : null;

function BookPreview({ uid, pages, draft, profile, cases, library, onMove, onTextAt, onEditPhoto, onPlace }: { onPlace: (caseId: string) => void; uid: string; pages: BookPage[]; draft: PortfolioDraft; profile: Profile; cases: BookCase[]; library: Library; onMove: (caseId: string, a: Place, b: Place) => void; onTextAt: SwapProps['onTextAt']; onEditPhoto: SwapProps['onEditPhoto'] }) {
  // Moving: pick a photo (click or drag), then click or drop on another place of the same case; the two swap.
  const [picked, setPicked] = useState<Pick>(null);
  const onPick = (caseId: string, place: Place, filled: boolean) => {
    if (picked && picked.caseId === caseId && sameKind(picked.place, place) && !samePlace(picked.place, place)) { onMove(caseId, picked.place, place); setPicked(null); }
    else if (filled && !(picked && samePlace(picked.place, place))) setPicked({ caseId, place });
    else setPicked(null);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicked(null); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const spreads: BookPage[][] = [[pages[0]!]];
  for (let i = 1; i < pages.length; i += 2) spreads.push(pages.slice(i, i + 2));
  return (
    <div className="spreads" data-font={draft.design.font} style={{ '--accent': draft.design.accent } as CSSProperties}>
      {spreads.map((s, i) => (
        <div key={i} className="spread-box"><div className={`spread${i === 0 ? ' first' : ''}`}>
          {s.map((p, j) => <PreviewPage onPlace={onPlace} key={j} uid={uid} page={p} draft={draft} profile={profile} cases={cases} library={library} picked={picked} onPick={onPick} onTextAt={onTextAt} onEditPhoto={(caseId, m) => { setPicked(null); onEditPhoto(caseId, m); }} />)}
        </div>
        {s.some(p => opensCase(pages, p)) && <div className="spread-tools">{s.map((p, j) => <div key={j}>{opensCase(pages, p) && cases[opensCase(pages, p)!.caseIndex] && <button className="linkish" onClick={() => onPlace(cases[opensCase(pages, p)!.caseIndex]!.caseId)}>{cases[opensCase(pages, p)!.caseIndex]!.resolved.free ? 'Edit free placement' : 'Place freely'}</button>}</div>)}</div>}
        </div>
      ))}
    </div>
  );
}

/** The case text as the book sets it (standfirst, treatment time, labelled paragraphs), at preview size. */
function CaseText({ text, fields }: { text: Record<TextField, string>; fields: readonly CaseTextKey[] }) {
  const has = fields.filter(k => text[k]?.trim());
  const body = has.filter(k => k !== 'summary' && k !== 'duration');
  return (<>
    {has.includes('summary') && <p className="pv-lead">{text.summary}</p>}
    {has.includes('duration') && <p className="pv-meta"><span>Treatment time</span> {text.duration}</p>}
    {body.length > 0 && <div className="pv-body">{body.map(k => <section key={k}><h6>{TEXT_NAMES[k]}</h6><p>{text[k]}</p></section>)}</div>}
  </>);
}

function PreviewPage({ uid, page, draft, profile, cases, picked, onPick, onTextAt, onEditPhoto, onPlace }: { onPlace: (caseId: string) => void; uid: string; page: BookPage; draft: PortfolioDraft; profile: Profile; cases: BookCase[]; library: Library } & SwapProps) {
  const style = { width: PREVIEW_W, height: PREVIEW_W * PAGE.h / PAGE.w };
  if (page.kind === 'cover' || page.kind === 'back') {
    return (
      <div className={`pv-page cover-${draft.design.cover}${draft.design.front ? ' art' : ''}`} style={style}>
        {page.kind === 'cover' ? <BookCover uid={uid} title={draft.title || 'Untitled portfolio'} draft={draft} name={profile.fullName} eyebrow={profile.title || profile.specialty} />
          : <div className="pv-cover back"><p className="pv-name">{profile.fullName}</p><p>{profile.email}</p></div>}
      </div>
    );
  }
  if (page.kind === 'blank') return <div className="pv-page" style={style} />;
  if (page.kind === 'sheet') return <div className="pv-page pv-sheet" style={style}><Thumb uid={uid} assetId={page.assetId} alt={`Page ${page.n}`} /></div>;
  if (page.kind === 'contents') return <div className="pv-page pv-text" style={style}><h5>Contents{page.part ? ' (continued)' : ''}</h5><ol style={{ listStyle: 'none', padding: 0 }}>{(page.rows ?? cases.map((_, i) => ({ case: i }))).map((r, i) => 'chapter' in r ? <li key={i} style={{ color: 'var(--accent)', fontWeight: 600, marginTop: 4 }}>{r.chapter}</li> : <li key={i}>{cases[r.case]?.resolved.text.title || 'Untitled case'}</li>)}</ol></div>;
  if (page.kind === 'chapter') {
    const list = <ol>{page.cases.slice(0, 12).map(i => <li key={i}>{cases[i]?.resolved.text.title || 'Untitled case'}</li>)}</ol>;
    return page.show === 'list' ? <div className="pv-page pv-text" style={style}>{list}</div>
      : <div className="pv-page pv-chapter" style={style}><p>{page.cases.length} case{page.cases.length === 1 ? '' : 's'}</p><h5>{page.title}</h5>{page.show === 'both' && list}</div>;
  }
  if (page.kind === 'section') {
    const s = page.section, title = s.title || SECTION_NAMES[s.kind];
    const entries = s.kind in profile && Array.isArray(profile[s.kind as keyof Profile]) ? profile[s.kind as keyof Profile] as Profile['qualifications'] : null;
    return (
      <div className="pv-page pv-text" style={style}>
        <h5>{title}{page.part ? ' (continued)' : ''}</h5>
        {s.kind === 'about' && <p>{(page.chars ? profile.bio.slice(...page.chars) : profile.bio) || <em className="faint">Add a biography in your Professional Profile.</em>}</p>}
        {s.kind === 'contact' && <p>{[profile.email, profile.phone, profile.website].filter(Boolean).join(' · ') || <em className="faint">Add contact details in your Professional Profile.</em>}</p>}
        {s.kind === 'text' && <p>{page.chars ? (s.body ?? '').slice(...page.chars) : s.body}</p>}
        {entries && (entries.length ? <ul>{(page.items ? entries.slice(...page.items) : entries).slice(0, 8).map(e => <li key={e.id}><strong>{e.title}</strong> {e.org}</li>)}</ul> : <p><em className="faint">Nothing in this section of your profile yet.</em></p>)}
      </div>
    );
  }
  const c = cases[page.caseIndex];
  if (page.kind === 'case-intro') {
    const t = c?.resolved.text;
    return (
      <div className="pv-page pv-text" style={style}>
        <p className="pv-eyebrow">Case {page.caseIndex + 1}</p><h5>{t?.title || 'Untitled case'}</h5>
        {t && <CaseText text={t} fields={page.fields ?? CASE_TEXT} />}
      </div>
    );
  }
  const free = page.free && c?.resolved.free?.[page.part - 1];
  if (free) return <div className="pv-page pv-free" style={style} onClick={() => onPlace(c.caseId)} title="Placed by hand. Click to change it"><FreePageView uid={uid} page={free} resolved={c.resolved} caseIndex={page.caseIndex} draft={draft} /></div>;
  return (
    <div className="pv-page" style={style}>
      {page.heading && page.pair !== 'after' && (
        <div className="pv-head" style={{ left: PAGE.marginX * SCALE, top: headTops(page).title * SCALE, right: (PAGE.marginX + 220) * SCALE }}>
          <p className="pv-eyebrow">Case {page.caseIndex + 1}</p><h5>{c?.resolved.text.title || 'Untitled case'}</h5>
        </div>
      )}
      {page.labels ? page.labels.map((l, i) => <p key={i} className="pv-side" style={{ left: l.x * SCALE, top: l.y * SCALE, width: l.w * SCALE }}>{l.text}</p>) : <p className={`pv-stage${page.heading ? ' right' : ''}`} style={page.heading ? { right: PAGE.marginX * SCALE, top: headTops(page).stage * SCALE } : { left: PAGE.marginX * SCALE, top: headTops(page).stage * SCALE }}>{page.title}{page.parts > 1 ? ` (${page.part}/${page.parts})` : ''}</p>}
      {page.text && c && (
        <div className={`pv-case-text cols-${page.text.cols}`} style={{ left: page.text.x * SCALE, top: page.text.y * SCALE, width: page.text.w * SCALE, height: page.text.h * SCALE }}>
          <button className="pv-move" onClick={() => onTextAt(c.caseId, page.text!.at === 'above' ? 'below' : 'above')} title="Move the case text">{page.text.at === 'above' ? '↓ Move text below photos' : '↑ Move text above photos'}</button>
          <CaseText text={c.resolved.text} fields={page.text.fields} />
        </div>
      )}
      {page.cells.map((cell, k) => {
        const master = cell.assetId ? c?.resolved.stages.flatMap(st => st.photos).find(ph => ph.assetId === cell.assetId)?.masterAssetId : undefined;
        const place: Place | null = (page.pair || cell.side !== undefined) && cell.slot !== undefined ? { slot: cell.slot, side: cell.side ?? (page.pair === 'before' ? 0 : 1) } : master ? { master } : null;
        if (!place || !c) return null;
        const filled = !!cell.assetId;
        const on = !!picked && picked.caseId === c.caseId && samePlace(picked.place, place);
        const target = !!picked && picked.caseId === c.caseId && sameKind(picked.place, place) && !on;
        const go = () => onPick(c.caseId, place, filled);
        return (
        <div key={k} className={`pv-cell${filled ? ' movable' : ' vacant'}${on ? ' picked' : ''}${target ? ' target' : ''}`} style={{ left: cell.x * SCALE, top: cell.y * SCALE, width: cell.w * SCALE, height: cell.h * SCALE }}
          role="button" tabIndex={filled || target ? 0 : -1} aria-pressed={on} aria-label={filled ? `${captionOf(cell)} photo` : 'Empty place'}
          title={on ? 'Now click or drop on another place of this case' : filled ? 'Drag, or click, to move this photo. Double-click to edit it' : 'Empty place: move a photo here'}
          draggable={filled}
          onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); if (!on) go(); }}
          onDragOver={e => { if (target) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } }}
          onDrop={e => { e.preventDefault(); if (target) go(); }}
          onClick={go} onDoubleClick={() => { if (filled && master) onEditPhoto(c.caseId, master); }} onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }}>
          {filled ? <Thumb uid={uid} assetId={(draft.design.blurEyes && draft.eyeCopies?.[cell.assetId!] || null)?.assetId ?? cell.assetId!} alt={captionOf(cell)} edit={cell.edit} /> : null}
          {filled && draft.design.captions && <span className="pv-cap">{captionOf(cell)}</span>}
        </div>
        );
      })}
    </div>
  );
}

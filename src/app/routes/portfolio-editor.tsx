// The portfolio editor (owner chose mockup C, 2026-12-23): the open book on blue, one tool menu, all pages along the bottom.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { viewerOrigin } from '../../shared/firebase';
import { emptyProfile, type Profile } from '../../shared/profile';
import { composeBook, type BookCase, type BookPage } from '../../shared/book';
import { CASE_TEXT, casePairs, headTops, layoutCase, textHeight, LAYOUT_MODES, PAGE, type CaseTextKey } from '../../shared/layout';
import { arrangementFor, FONTS, TEMPLATES, templateById, templatesFor, withTemplate } from '../../shared/templates';
import { TemplateThumb } from './templates';
import { addSwap, isOverridden, photoKey, resetOverride, resolveCase, setPairs, setPhotoEdit, TEXT_FIELDS, type CaseOverride, type TextField } from '../../shared/overrides';
import { ACCENTS, DRAFT_LIMITS as L, PORTFOLIO_TYPES, SECTION_NAMES, BG_COLORS, MAX_BLUR, type Backdrop, type PortfolioDraft, type Section } from '../../shared/portfolio';
import type { CaseContent } from '../../shared/cases';
import { GROUP_NAMES, captionOf } from '../../organizer';
import { addCovered, addPhoto, editedUrl, imageBlob, listCases, seenCases, type CaseItem, type CaseRow } from '../lib/cases';
import { claimSlug, libraryOf, loadPortfolio, seenPortfolio, loadShare, myPlan, publish, saveDraft, unpublish, type MyPlan, type PortfolioRow } from '../lib/portfolios';
import { exportPdf } from '../lib/pdf';
import { openFlipPreview } from '../lib/flip-preview';
import { eyeTargets } from '../../shared/eyes';
import { BRAND } from '../../shared/config';
import QRCode from 'qrcode';
import { buildManifest, newShareState, SHARE_MODES, shareLink, type ShareMode, type ShareState } from '../../shared/publish';
import { navigate } from '../lib/router';
import type { Session } from '../lib/auth';
import { Icon, type IconName } from '../icons';
import { fnMessage } from '../lib/errors';
import { BookCover, CoverField } from './covers';
import { Thumb } from './cases';
import { PhotoEditor } from './photo-editor';
import { FreeEditor, FreePageView } from './free-editor';
import { bookCasesOf, finishedOnly, waitingFor, withNewCases } from '../../shared/auto';
import { freeFrom, unplaced, type FreePage } from '../../shared/free';
import { loadProfile, seenProfile } from '../lib/profile';

type SignedIn = Extract<Session, { status: 'signed-in' }>;
const TEXT_NAMES: Record<TextField, string> = { title: 'Title', summary: 'Case overview', diagnosis: 'Diagnosis', treatment: 'Treatment', duration: 'Duration', outcome: 'Outcome' };

// ───────────────────────────── Builder ─────────────────────────────

type Library = Map<string, { row: CaseRow; content: CaseContent }>;
const toLibrary = (cases: CaseItem[] | null): Library | null =>
  cases && new Map(cases.filter(c => c.content).map(c => [c.row.id, { row: c.row, content: c.content! }]));
export function PortfolioBuilder({ session, portfolioId }: { session: SignedIn; portfolioId: string }) {
  const uid = session.user.uid;
  // Open at once from what this session already decrypted; the server copy refreshes it quietly.
  const [base, setBase] = useState<{ row: PortfolioRow; pdk: CryptoKey } | null>(() => seenPortfolio(portfolioId));
  const [draft, setDraft] = useState<PortfolioDraft | null>(() => seenPortfolio(portfolioId)?.draft ?? null);
  const [library, setLibrary] = useState<Library | null>(() => toLibrary(seenCases(uid)));
  const [profile, setProfile] = useState<Profile>(() => seenProfile(uid) ?? emptyProfile());
  const [tool, setTool] = useState<Tool | null>(() => TOOLS.find(t => t.id === new URLSearchParams(location.search).get('tab'))?.id ?? 'cases');
  const [at, setAt] = useState(0), [openCase, setOpenCase] = useState<string | null>(null);   // the open spread; the case whose settings are open
  const [saveState, setSaveState] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingPhoto, setEditingPhoto] = useState<{ caseId: string; master: string } | null>(null);
  const pending = useRef<PortfolioDraft | null>(null), timer = useRef<number | null>(null), saving = useRef(Promise.resolve());

  useEffect(() => {
    let live = true;
    const seen = seenCases(uid), memoProfile = seenProfile(uid);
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
  // Arriving from the Case Library's "Add to portfolio": add that case once, then show it.
  const [goCase, setGoCase] = useState<string | null>(null);   // turn to this case once its pages exist
  const ready = !!draft && !!base;
  useEffect(() => {
    if (!ready) return;
    const add = new URLSearchParams(location.search).get('add');
    if (location.search) navigate(location.pathname, true);
    if (!add) return;
    if (!/^[A-Za-z0-9]{20}$/.test(add)) return;
    change(d => d.sheets || d.cases.some(c => c.caseId === add) ? d : { ...d, cases: [...d.cases, { caseId: add, override: {} }] });
    setTool('cases'); setOpenCase(add); setGoCase(add);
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
  const spreads = useMemo(() => spreadsOf(pages), [pages]), here = Math.min(at, Math.max(0, spreads.length - 1));
  const spanOf = (caseId: string): [first: number, last: number] | null => {
    const i = bookCases.findIndex(c => c.caseId === caseId), on = pages.flatMap((p, n) => 'caseIndex' in p && p.caseIndex === i ? [n] : []);
    return i >= 0 && on.length ? [on[0]!, on.at(-1)!] : null;
  };
  const showPage = (test: (p: BookPage) => boolean) => { const n = pages.findIndex(test); if (n >= 0) setAt(spreadAt(n)); };
  useEffect(() => { const span = goCase && spanOf(goCase); if (span) { setAt(spreadAt(span[0])); setGoCase(null); } }, [goCase, pages]);   // eslint-disable-line react-hooks/exhaustive-deps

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

  if (loadError) return <div className="ed-wait"><h1>Portfolio</h1><p className="notice error">{loadError}</p><a className="linkish" href="/app/portfolios" onClick={go('/app/portfolios')}>Back to My Portfolios</a></div>;
  if (!draft || !base || !library) return <p className="muted ed-wait" role="status">Opening your book…</p>;
  const missing = draft.cases.filter(c => !library.has(c.caseId)).length;

  const isLive = !!base.row.activeVersion, tools = TOOLS.filter(t => !draft.sheets || !t.casesOnly);
  const settingsOf = (caseId: string) => { setTool('cases'); setOpenCase(caseId); };
  return (<>
    <header className="ed-bar">
      <a className="ed-back" href="/app/portfolios" onClick={go('/app/portfolios')} aria-label="Back to My Portfolios" title="Back to My Portfolios"><Icon name="back" /></a>
      <input className="ed-title" maxLength={L.title} value={draft.title} placeholder="Untitled portfolio" onChange={e => change(d => ({ ...d, title: e.target.value }))} aria-label="Portfolio title" title="Click to rename" />
      <span className={`small ${saveState === 'error' ? 'error-text' : 'muted'}`} role="status" title="Everything is encrypted on this computer before it is saved">{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : saveState === 'pending' ? 'Editing…' : 'Not saved: check your connection'}</span>
      <div className="spacer" />
      <button className="btn" onClick={() => {
        const { body, assetIds } = buildManifest(draft, profile, bookCases, pages);
        openFlipPreview(uid, body, assetIds, plan && !plan.watermark ? null : BRAND.watermark);
      }} title="Turn the pages of this book as visitors will, before publishing"><Icon name="play" />Preview flipbook</button>
      {tool !== 'publish' && <button className={`btn${isLive && !base.row.hasUnpublishedChanges ? '' : ' pop'}`} onClick={() => setTool('publish')}>{!isLive ? 'Publish' : base.row.hasUnpublishedChanges ? 'Publish changes' : 'Share'}</button>}
    </header>
    <div className={`ed-work${tool ? '' : ' wide'}`}>
      <div className="ed-dock" role="tablist" aria-label="Tools" aria-orientation="vertical">
        {tools.map(t => <button key={t.id} role="tab" aria-selected={tool === t.id} onClick={() => setTool(x => x === t.id ? null : t.id)}><Icon name={t.icon} /><span>{t.name}</span>{t.id === 'publish' && isLive && base.row.hasUnpublishedChanges && <i className="ed-dot" title="Changes to publish" />}</button>)}
      </div>
      {tool && <aside className="ed-draw pf-panel" aria-label={TOOLS.find(t => t.id === tool)!.name}>
        <header><h2 className="h3">{TOOLS.find(t => t.id === tool)!.name}</h2><button className="ed-x" onClick={() => setTool(null)} aria-label="Close this panel" title="Close, for a larger book"><Icon name="close" /></button></header>
        {missing > 0 && tool === 'cases' && <p className="notice small">{missing} case{missing === 1 ? ' was' : 's were'} deleted from your library and no longer appear here.</p>}
        {tool === 'content' && (draft.sheets
          ? <p className="notice small">This book was made from a PDF ({draft.sheets.length} pages). Its pages are the PDF's pages; the first page is the cover. Change the title above, then open Share to publish it.</p>
          : <ContentPanel draft={draft} change={change} onShow={s => showPage(p => s.kind === 'cases' ? 'caseIndex' in p : p.kind === 'section' && p.section.id === s.id)} />)}
        {tool === 'cases' && !draft.sheets && <CasesPanel uid={uid} builtIn={base.row.builtIn} waiting={waiting} draft={draft} library={library} change={change} order={bookCases.map(c => c.caseId)} spanOf={spanOf}
          open={openCase} setOpen={id => { setOpenCase(id); const span = id && spanOf(id); if (span) setAt(spreadAt(span[0])); }} onAdded={setGoCase} onPlace={setPlacing} />}
        {tool === 'design' && <DesignPanel uid={uid} draft={draft} change={change} />}
        {tool === 'layout' && !draft.sheets && <LayoutPanel draft={draft} change={change} specialty={profile.specialty} />}
        {tool === 'privacy' && !draft.sheets && <PrivacyPanel uid={uid} draft={draft} change={change} eyes={eyes} />}
        {tool === 'publish' && <PublishPanel uid={uid} row={base.row} pdk={base.pdk} unsaved={saveState !== 'saved'}
          beforePublish={async () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } flush(); await saving.current; }}
          build={forReaders} waiting={waiting}
          eyes={eyes} onChange={row => setBase(b => b && { ...b, row: { ...b.row, ...row } })} />}
      </aside>}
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
      <Stage uid={uid} pages={pages} spreads={spreads} at={here} onTurn={setAt} draft={draft} profile={profile} cases={bookCases} onPlace={setPlacing} onSettings={settingsOf}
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
    </div>
    <Film uid={uid} pages={pages} spreads={spreads} at={here} onTurn={setAt} draft={draft} profile={profile} cases={bookCases} />
  </>);
}

type Tool = 'content' | 'cases' | 'design' | 'layout' | 'privacy' | 'publish';
const TOOLS: { id: Tool; name: string; icon: IconName; casesOnly?: boolean }[] = [
  { id: 'content', name: 'Pages', icon: 'pages' }, { id: 'cases', name: 'Cases', icon: 'case', casesOnly: true }, { id: 'design', name: 'Cover and colours', icon: 'colours' },
  { id: 'layout', name: 'Layout', icon: 'layout', casesOnly: true }, { id: 'privacy', name: 'Privacy', icon: 'privacy', casesOnly: true }, { id: 'publish', name: 'Share', icon: 'share' },
];
const go = (to: string) => (e: React.MouseEvent) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); navigate(to); };

/** The cover alone, then two pages at a time, as the book opens. */
const spreadsOf = (pages: BookPage[]): BookPage[][] => {
  const out = pages.length ? [[pages[0]!]] : [];
  for (let i = 1; i < pages.length; i += 2) out.push(pages.slice(i, i + 2));
  return out;
};
const spreadAt = (page: number) => Math.ceil(page / 2);
const spreadName = (spreads: BookPage[][], i: number) => i === 0 ? 'Cover' : spreads[i]!.map((p, j) => p.kind === 'back' ? 'back' : String(i * 2 - 1 + j)).join('–').replace('–back', ', back').replace(/^back$/, 'Back');

/** Rows that move by dragging their handle, or with the arrow keys on it. */
function useOrder(move: (from: number, to: number) => void) {
  const [from, setFrom] = useState<number | null>(null), [over, setOver] = useState<number | null>(null);
  const end = () => { setFrom(null); setOver(null); };
  return {
    row: (i: number) => ({
      className: from !== null && over === i && from !== i ? (from < i ? 'drop-below' : 'drop-above') : '',
      onDragOver: (e: React.DragEvent) => { if (from !== null) { e.preventDefault(); setOver(i); } },
      onDrop: (e: React.DragEvent) => { if (from !== null) { e.preventDefault(); if (from !== i) move(from, i); end(); } },
    }),
    handle: (i: number, count: number, name: string) => <button type="button" className="ed-grip" draggable aria-label={`Move ${name}`} title="Drag to move, or press the up and down arrow keys"
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); const li = e.currentTarget.closest('li'); if (li) e.dataTransfer.setDragImage(li, 12, 20); setFrom(i); }} onDragEnd={end}
      onKeyDown={e => { const to = i + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0); if (to !== i) { e.preventDefault(); if (to >= 0 && to < count) move(i, to); } }}><Icon name="grip" /></button>,
  };
}
const moved = <T,>(list: T[], from: number, to: number) => { const l = [...list], [x] = l.splice(from, 1); l.splice(to, 0, x!); return l; };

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

function ContentPanel({ draft, change, onShow }: { draft: PortfolioDraft; change: Change; onShow: (s: Section) => void }) {
  const setSection = (id: string, f: (s: Section) => Section) => change(d => ({ ...d, sections: d.sections.map(s => s.id === id ? f(s) : s) }));
  const order = useOrder((from, to) => change(d => ({ ...d, sections: moved(d.sections, from, to) })));
  return (
    <div className="stack">
      <label className="field"><span>Line under the title on the cover</span><input className="input" maxLength={L.subtitle} value={draft.subtitle} onChange={e => change(d => ({ ...d, subtitle: e.target.value }))} placeholder="e.g. Selected orthodontic cases" /></label>
      <p className="small muted">Switch on what this book shows, and drag to reorder. The text comes from your <a href="/app/profile" onClick={go('/app/profile')}>Professional Profile</a>.</p>
      <ul className="ed-rows">
        {draft.sections.map((s, i) => {
          const name = s.title || SECTION_NAMES[s.kind];
          return (
            <li key={s.id} {...order.row(i)}>
              <div className="ed-row">
                {order.handle(i, draft.sections.length, name)}
                <button type="button" className={`ed-name${s.enabled ? '' : ' off'}`} disabled={!s.enabled} onClick={() => onShow(s)} title={s.enabled ? 'Show this page' : undefined}><b>{name}</b></button>
                {s.kind === 'text' && <button type="button" className="linkish small" onClick={() => change(d => ({ ...d, sections: d.sections.filter(x => x.id !== s.id) }))} aria-label={`Remove ${name}`}>Remove</button>}
                <input type="checkbox" checked={s.enabled} onChange={e => setSection(s.id, x => ({ ...x, enabled: e.target.checked }))} aria-label={`Show ${name}`} />
              </div>
              {s.kind === 'text' && s.enabled && (<div className="stack ed-sub">
                <input className="input" maxLength={L.sectionTitle} value={s.title ?? ''} placeholder="Page title" aria-label="Page title" onChange={e => setSection(s.id, x => ({ ...x, title: e.target.value }))} />
                <textarea className="input" rows={4} maxLength={L.body} value={s.body ?? ''} placeholder="Text" aria-label="Page text" onChange={e => setSection(s.id, x => ({ ...x, body: e.target.value }))} />
              </div>)}
            </li>
          );
        })}
      </ul>
      {draft.sections.length < L.sections && <div><button className="btn" onClick={() => change(d => ({ ...d, sections: [...d.sections, { id: crypto.randomUUID().slice(0, 10), kind: 'text', enabled: true, title: '', body: '' }] }))}><Icon name="plus" />Add text page</button></div>}
    </div>
  );
}

function CasesPanel({ uid, builtIn, waiting, draft, library, change, order, spanOf, open, setOpen, onAdded, onPlace }: {
  uid: string; builtIn: boolean; waiting: WaitingCase[]; draft: PortfolioDraft; library: Library; change: Change; order: string[]; spanOf: (caseId: string) => [number, number] | null;
  open: string | null; setOpen: (caseId: string | null) => void; onAdded: (caseId: string) => void; onPlace: (caseId: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const included = new Set(draft.cases.map(c => c.caseId));
  const available = [...library.entries()].filter(([id]) => !included.has(id));
  const setOverride = (caseId: string, f: (o: CaseOverride) => CaseOverride) => change(d => ({ ...d, cases: d.cases.map(c => c.caseId === caseId ? { ...c, override: f(c.override) } : c) }));
  const auto = draft.auto, sorted = auto?.by === 'specialty';
  const rows = sorted ? [...draft.cases].sort((a, b) => order.indexOf(a.caseId) - order.indexOf(b.caseId)) : draft.cases;
  const drag = useOrder((from, to) => change(d => ({ ...d, cases: moved(d.cases, from, to) })));
  // Leaving the automatic order keeps the cases where they stand now.
  const setAuto = (next: PortfolioDraft['auto']) => change(({ auto: _a, ...d }) => ({ ...d, cases: sorted ? [...d.cases].sort((a, b) => order.indexOf(a.caseId) - order.indexOf(b.caseId)) : d.cases, ...(next ? { auto: next } : {}) }));
  const casesOn = draft.sections.some(s => s.kind === 'cases' && s.enabled);
  const openRow = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) openRow.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [open]);
  return (
    <div className="stack">
      {builtIn && auto ? <p className="small muted">New cases join this book by themselves, and it follows every change you make to them.</p>
        : <label className="check ed-switch"><span><strong>Add new cases by themselves</strong><span className="small muted">It then follows every change you make to them.</span></span><input type="checkbox" checked={!!auto} onChange={e => setAuto(e.target.checked ? { by: 'specialty' } : undefined)} /></label>}
      {auto && <label className="field ed-inline"><span>Order</span><select className="input" value={auto.by} onChange={e => setAuto({ ...auto, by: e.target.value === 'newest' ? 'newest' : 'specialty' })}>
        <option value="specialty">By specialty</option><option value="newest">Newest first</option></select></label>}
      {!casesOn && <p className="notice small">Cases are switched off under Pages, so none of these are shown.</p>}
      {draft.cases.length === 0 && <p className="small muted">No cases yet. {available.length ? 'Add some from your library; changes you make here stay in this book.' : 'Add a case in the Case Library first.'}</p>}
      <ul className="ed-rows">
        {rows.map((pc, i) => {
          const m = library.get(pc.caseId);
          if (!m) return null;
          const r = resolveCase(m.content, pc.override), name = r.text.title || 'Untitled case', on = open === pc.caseId;
          const photos = r.stages.flatMap(s => s.photos), pic = photos.at(-1), span = spanOf(pc.caseId), why = waiting.find(w => w.id === pc.caseId)?.why;
          const off = r.free ? unplaced(r.free, r).length : 0;
          return (
            <li key={pc.caseId} {...drag.row(i)}>
              <div ref={on ? openRow : undefined} className={`ed-row${on ? ' on' : ''}`}>
                {!sorted && drag.handle(i, rows.length, name)}
                <button type="button" className="ed-name" onClick={() => setOpen(on ? null : pc.caseId)} aria-expanded={on}>
                  <span className="ed-pic">{pic && <Thumb uid={uid} assetId={(draft.design.blurEyes && draft.eyeCopies?.[pic.assetId] || null)?.assetId ?? pic.assetId} alt="" edit={pic.edit} />}</span>
                  <span><b>{name}</b><span className={`small ${why ? 'todo' : 'muted'}`}>{why ? `${why[0]!.toUpperCase()}${why.slice(1)}` : !span ? 'Not shown' : span[0] === span[1] ? `Page ${span[0]}` : `Pages ${span[0]} to ${span[1]}`}{isOverridden(pc.override) ? ', edited here' : ''}</span></span>
                  <Icon name={on ? 'up' : 'down'} />
                </button>
              </div>
              {r.notices.map(n => <p key={n} className="small notice ed-sub">{n}</p>)}
              {off > 0 && <p className="small notice ed-sub">{off} photo{off === 1 ? ' is' : 's are'} not on a page. <button className="linkish" onClick={() => onPlace(pc.caseId)}>Place {off === 1 ? 'it' : 'them'}</button></p>}
              {on && <div className="ed-sub">
                {why && <p className="small muted">This case is in your book, but readers of the shared link don't get it until it is finished. <a href={`/app/cases/${pc.caseId}`} onClick={go(`/app/cases/${pc.caseId}`)}>Finish the case</a></p>}
                <OverrideEditor onPlace={() => onPlace(pc.caseId)} uid={uid} master={m.content} override={pc.override} set={f => setOverride(pc.caseId, f)} />
                <button type="button" className="linkish small ed-remove" onClick={() => { setOpen(null); change(d => ({ ...d, cases: d.cases.filter(c => c.caseId !== pc.caseId), ...(d.auto ? { auto: { ...d.auto, skip: [...(d.auto.skip ?? []), pc.caseId] } } : {}) })); }}>Take this case out of the book</button>
              </div>}
            </li>
          );
        })}
      </ul>
      {!picking ? (available.length > 0 && <div><button className="btn" onClick={() => setPicking(true)}><Icon name="plus" />Add cases</button></div>) : (
        <div className="stack ed-pick">
          <p className="small muted">{available.length ? 'Choose cases from your library.' : 'All your cases are in this book.'}</p>
          <ul className="pick-list">
            {available.map(([id, c]) => (
              <li key={id}><button onClick={() => { onAdded(id); change(d => ({ ...d, cases: [...d.cases, { caseId: id, override: {} }], ...(d.auto ? { auto: { ...d.auto, skip: d.auto.skip?.filter(x => x !== id) } } : {}) })); }}>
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
      <label className="field" key={f}><span>{TEXT_NAMES[f]}{overridden ? <> · <button className="link-btn small" onClick={e => { e.preventDefault(); set(o => resetOverride(o, { field: f })); }}>Reset to original</button></> : <em className="faint small"> from the case</em>}</span>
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
      <h3 className="ed-h">Layout</h3>
      <div><button className="btn" onClick={onPlace}>{override.free ? 'Edit free placement' : 'Place photos and text freely'}</button>{override.free && <> <button className="btn ghost" onClick={() => set(({ free: _f, ...o }) => o)}>Back to automatic</button></>}</div>
      {!override.free && <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <label className="field" style={{ flex: '1 1 160px' }}><span>Before and After</span>
          <select className="input" value={override.spread ?? ''} onChange={e => set(({ spread: _s, ...o }) => e.target.value ? { ...o, spread: e.target.value as 'one' | 'two' } : o)}>
            <option value="">One page when they fit</option><option value="one">Always one page</option><option value="two">Two facing pages</option>
          </select></label>
        <label className="field" style={{ flex: '1 1 160px' }}><span>Layout for this case</span>
          <select className="input" value={override.layoutId ?? ''} onChange={e => set(o => { const { layoutId: _l, ...rest } = o; return e.target.value ? { ...rest, layoutId: e.target.value } : rest; })}>
            <option value="">Same as the book</option>{LAYOUT_MODES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
        <label className="field" style={{ flex: '1 1 160px' }}><span>Case text</span>
          <select className="input" value={override.textAt ?? 'below'} onChange={e => set(o => { const { textAt: _t, ...rest } = o; return e.target.value === 'above' ? { ...rest, textAt: 'above' } : rest; })}>
            <option value="below">Below the photos</option><option value="above">Above the photos</option>
          </select></label>
      </div>}
      {!!(override.swaps?.length || override.pairs?.length) && <div><button className="btn" onClick={() => set(o => resetOverride(o, 'layout'))}>Reset photo places</button> <span className="small faint">Photos moved in the preview go back to the automatic arrangement.</span></div>}
      <h3 className="ed-h">Photos shown</h3>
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
      <h3 className="ed-h">Text in this book</h3>
      {TEXT_FIELDS.map(textField)}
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

/** One colour out of the set. */
function Colours({ label, name, value, onPick }: { label: string; name: string; value: string; onPick: (c: string) => void }) {
  return <div className="field"><span>{label}</span><div className="row ed-swatches">{ACCENTS.map(a => <button key={a} type="button" className={`swatch${value === a ? ' on' : ''}`} style={{ background: a }} aria-label={`${name} ${a}`} aria-pressed={value === a} onClick={() => onPick(a)} />)}</div></div>;
}

function DesignPanel({ uid, draft, change }: { uid: string; draft: PortfolioDraft; change: Change }) {
  const d = draft.design, accent = (a: string) => change(x => ({ ...x, design: { ...x.design, accent: a } }));
  if (draft.sheets) return (
    <div className="stack">
      <Colours label="Book colour (the edge of the book and its cover on My Portfolios)" name="Colour" value={d.accent} onPick={accent} />
      <p className="small faint">The pages keep the PDF's own design.</p>
      <BackdropField uid={uid} bg={d.bg} change={change} />
    </div>
  );
  return (
    <div className="stack">
      <CoverField uid={uid} design={d} set={patch => change(x => ({ ...x, design: { ...x.design, ...patch } }))} />
      <Colours label="Accent colour" name="Accent" value={d.accent} onPick={accent} />
      <div className="field"><span>Font</span>
        <div className="type-grid three">
          {FONTS.map(([id, name, hint]) => (
            <button key={id} className={`type-card font-card font-${id}${d.font === id ? ' on' : ''}`} aria-pressed={d.font === id} title={hint} onClick={() => change(x => ({ ...x, design: { ...x.design, font: id } }))}><strong>{name}</strong><span className="small faint">Aa</span></button>
          ))}
        </div>
      </div>
      <BackdropField uid={uid} bg={d.bg} change={change} />
    </div>
  );
}

function LayoutPanel({ draft, change, specialty }: { draft: PortfolioDraft; change: Change; specialty: string }) {
  const d = draft.design;
  const current = templateById(d.template);
  const [spec, setSpec] = useState(current?.specialty ?? (templatesFor(specialty).length ? specialty : TEMPLATES[0]!.specialty));
  const specs = [...new Set(TEMPLATES.map(t => t.specialty))];
  return (
    <div className="stack">
      <fieldset className="field layout-modes"><span>Photos on the page</span>
        {LAYOUT_MODES.map(([id, name, hint]) => (
          <label key={id} className={`type-card${d.layout === id ? ' on' : ''}`}>
            <input type="radio" name="layout-mode" checked={d.layout === id} onChange={() => change(x => ({ ...x, design: { ...x.design, layout: id } }))} />
            <strong>{name}</strong><span className="small faint">{hint}</span>
          </label>
        ))}
        <span className="small faint">Each case can choose its own, under Cases.</span>
      </fieldset>
      <label className="check ed-switch"><span>Before and After on one page when a case has only a few photos</span><input type="checkbox" checked={d.together !== false} onChange={e => change(x => { const { together: _t, ...design } = x.design; return { ...x, design: e.target.checked ? design : { ...design, together: false } }; })} /></label>
      <label className="check ed-switch"><span>Photo captions (Extra-oral, Intra-oral, Radiograph)</span><input type="checkbox" checked={d.captions} onChange={e => change(x => ({ ...x, design: { ...x.design, captions: e.target.checked } }))} /></label>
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
        <span className="small faint">{current ? `Using ${current.name} (${current.specialty}). You can still change the settings above.` : 'No template: each case is arranged for its own specialty.'} Browse all templates on the Templates page.</span>
      </div>
    </div>
  );
}

function PrivacyPanel({ uid, draft, change, eyes }: { uid: string; draft: PortfolioDraft; change: Change; eyes: EyeState }) {
  return (
    <div className="stack">
      <label className="check ed-switch"><span><strong>Blur eyes in extra-oral photos</strong><span className="small muted">Only in this book. Your own photos stay as they are.</span></span>
        <input type="checkbox" checked={!!draft.design.blurEyes} onChange={e => change(x => ({ ...x, design: { ...x.design, blurEyes: e.target.checked },
          // Ticking it again takes another look at photos where nothing was found (a corrected view or turn).
          eyeCopies: Object.fromEntries(Object.entries(x.eyeCopies ?? {}).filter(([, v]) => v)) }))} /></label>
      {draft.design.blurEyes && <><EyeStatus uid={uid} eyes={eyes} /><p className="small muted">Automatic detection can miss or misplace a cover, above all on profile views. Check every face in Preview flipbook before publishing.</p></>}
      <p className="small muted">Who can open the book is set under Share.</p>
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

const PREVIEW_W = 250, FILM_W = 68, SCALE = PREVIEW_W / PAGE.w;

// A place in the preview: a Before/After place (slot and side) or, on other pages, the photo in it.
type Place = { slot?: number; side?: 0 | 1; master?: string };
type Pick = { caseId: string; place: Place } | null;
const samePlace = (a: Place, b: Place) => a.master ? a.master === b.master : a.slot === b.slot && a.side === b.side;
const sameKind = (a: Place, b: Place) => (a.slot === undefined) === (b.slot === undefined);
interface SwapProps { picked: Pick; onPick: (caseId: string, place: Place, filled: boolean) => void; onTextAt: (caseId: string, at: 'above' | 'below') => void; onEditPhoto: (caseId: string, master: string) => void }

interface BookProps { uid: string; pages: BookPage[]; spreads: BookPage[][]; at: number; onTurn: (spread: number) => void; draft: PortfolioDraft; profile: Profile; cases: BookCase[] }
const bookStyle = (draft: PortfolioDraft, zoom: number) => ({ '--accent': draft.design.accent, zoom }) as CSSProperties;
const nothing = () => undefined;

/** The open spread, as large as the room allows. */
function Stage({ uid, pages, spreads, at, onTurn, draft, profile, cases, onMove, onTextAt, onEditPhoto, onPlace, onSettings }: BookProps & {
  onPlace: (caseId: string) => void; onSettings: (caseId: string) => void; onMove: (caseId: string, a: Place, b: Place) => void; onTextAt: SwapProps['onTextAt']; onEditPhoto: SwapProps['onEditPhoto'];
}) {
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
  const room = useRef<HTMLDivElement>(null), [zoom, setZoom] = useState(0);
  useEffect(() => {
    const fit = () => { const r = room.current!; setZoom(Math.max(.4, Math.min(r.clientWidth / 2, r.clientHeight * PAGE.w / PAGE.h) / PREVIEW_W)); };
    const o = new ResizeObserver(fit); o.observe(room.current!); fit();
    return () => o.disconnect();
  }, []);
  // The neighbours' photos are opened ahead, so turning shows them at once.
  useEffect(() => {
    for (const p of [...(spreads[at + 1] ?? []), ...(spreads[at - 1] ?? [])]) if (p.kind === 'photos') for (const c of p.cells) if (c.assetId) void editedUrl(uid, c.assetId, 'view', c.edit).catch(nothing);
  }, [uid, at, spreads]);
  const spread = spreads[at] ?? [], last = spreads.length - 1;
  const turn = (to: number) => { if (to >= 0 && to <= last) onTurn(to); };
  const here = [...new Set(spread.flatMap(p => 'caseIndex' in p && cases[p.caseIndex] ? [p.caseIndex] : []))].map(i => cases[i]!);
  const movable = spread.some(p => p.kind === 'photos' && !p.free && p.cells.length);
  const photo = picked && (picked.place.master ?? spread.flatMap(p => p.kind === 'photos' ? p.cells.filter(c => c.slot === picked.place.slot && (c.side ?? (p.pair === 'before' ? 0 : 1)) === picked.place.side) : [])
    .map(c => cases.find(x => x.caseId === picked.caseId)?.resolved.stages.flatMap(s => s.photos).find(f => f.assetId === c.assetId)?.masterAssetId)[0]);
  return (
    <section className="ed-stage" aria-label="Your book" onKeyDown={e => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft') turn(at - 1); else if (e.key === 'ArrowRight') turn(at + 1);
    }}>
      <button className="ed-turn" onClick={() => turn(at - 1)} disabled={at === 0} aria-label="Previous pages"><Icon name="back" /></button>
      <div className="ed-room" ref={room}>
        {zoom > 0 && <div className="spreads" data-font={draft.design.font} style={bookStyle(draft, zoom)}>
          <div className={`spread${at === 0 ? ' first' : ''}`}>
            {spread.map((p, j) => <PreviewPage key={`${at}-${j}`} big onPlace={onPlace} uid={uid} page={p} draft={draft} profile={profile} cases={cases} picked={picked} onPick={onPick} onTextAt={onTextAt} onEditPhoto={(caseId, m) => { setPicked(null); onEditPhoto(caseId, m); }} />)}
          </div>
        </div>}
      </div>
      <button className="ed-turn" onClick={() => turn(at + 1)} disabled={at >= last} aria-label="Next pages"><Icon name="next" /></button>
      <div className="ed-under">
        {picked ? <><span>Now click the place this photo should go to.</span>{photo && <button onClick={() => { setPicked(null); onEditPhoto(picked.caseId, photo); }}>Edit photo</button>}<button onClick={() => setPicked(null)}>Cancel</button></> : <>
          <span className="ed-count">{at === 0 ? `Cover, ${pages.length} pages in all` : `${spread.length > 1 ? 'Pages' : 'Page'} ${spreadName(spreads, at).replace('–', ' and ').replace(', back', ' and the back cover')} of ${pages.length - 1}`}</span>
          {here.map(c => <span key={c.caseId} className="ed-acts">{here.length > 1 && <b>{c.resolved.text.title || 'Untitled case'}</b>}<button onClick={() => onSettings(c.caseId)}>Case settings</button><button onClick={() => onPlace(c.caseId)}>{c.resolved.free ? 'Edit free placement' : 'Place freely'}</button></span>)}
          {movable && <span className="ed-hint">Drag a photo to move it, double-click to edit it</span>}</>}
      </div>
    </section>
  );
}

/** Every spread of the book, small, along the bottom. */
function Film({ uid, spreads, at, onTurn, draft, profile, cases }: BookProps) {
  const now = useRef<HTMLLIElement>(null);
  useEffect(() => { now.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }, [at]);
  return (
    <nav className="ed-film" aria-label="All pages"><ol>
      {spreads.map((s, i) => (
        <li key={i} ref={i === at ? now : undefined} className={i === at ? 'on' : ''}>
          <div className="spreads" data-font={draft.design.font} style={bookStyle(draft, FILM_W / PREVIEW_W)} inert><div className={`spread${i === 0 ? ' first' : ''}`}>
            {s.map((p, j) => <PreviewPage key={j} onPlace={nothing} uid={uid} page={p} draft={draft} profile={profile} cases={cases} picked={null} onPick={nothing} onTextAt={nothing} onEditPhoto={nothing} />)}
          </div></div>
          <button onClick={() => onTurn(i)} aria-current={i === at ? 'true' : undefined} aria-label={i === 0 ? 'Go to the cover' : `Go to ${spreadName(spreads, i)}`}>{spreadName(spreads, i)}</button>
        </li>))}
    </ol></nav>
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

function PreviewPage({ uid, page, big, draft, profile, cases, picked, onPick, onTextAt, onEditPhoto, onPlace }: { big?: boolean; onPlace: (caseId: string) => void; uid: string; page: BookPage; draft: PortfolioDraft; profile: Profile; cases: BookCase[] } & SwapProps) {
  const size = big ? 'view' as const : 'thumb' as const;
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
  if (page.kind === 'sheet') return <div className="pv-page pv-sheet" style={style}><Thumb uid={uid} assetId={page.assetId} alt={`Page ${page.n}`} size={size} /></div>;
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
  if (free) return <div className="pv-page pv-free" style={style} onClick={() => onPlace(c.caseId)} title="Placed by hand. Click to change it"><FreePageView uid={uid} page={free} resolved={c.resolved} caseIndex={page.caseIndex} draft={draft} size={size} /></div>;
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
          {filled ? <Thumb uid={uid} assetId={(draft.design.blurEyes && draft.eyeCopies?.[cell.assetId!] || null)?.assetId ?? cell.assetId!} alt={captionOf(cell)} edit={cell.edit} size={size} /> : null}
          {filled && draft.design.captions && <span className="pv-cap">{captionOf(cell)}</span>}
        </div>
        );
      })}
    </div>
  );
}

// The portfolio editor (owner chose mockup C, 2026-12-23): the open book on blue, one tool menu, all pages along the bottom.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { viewerOrigin } from '../../shared/firebase';
import { emptyProfile, type Profile } from '../../shared/profile';
import { composeBook, type BookCase, type BookPage } from '../../shared/book';
import { aspectOf, CASE_TEXT, layoutCase, textHeight, LAYOUT_MODES, PAGE } from '../../shared/layout';
import { arrangementFor, FONTS, TEMPLATES, templateById, templatesFor, withTemplate } from '../../shared/templates';
import { TemplateThumb } from './templates';
import { isOverridden, photoKey, resetOverride, resolveCase, setPhotoEdit, TEXT_FIELDS, type CaseOverride, type TextField } from '../../shared/overrides';
import { ACCENTS, DRAFT_LIMITS as L, PORTFOLIO_TYPES, SECTION_NAMES, BG_COLORS, MAX_BLUR, MAX_HAND, type Backdrop, type PortfolioDraft, type Section } from '../../shared/portfolio';
import type { CaseContent } from '../../shared/cases';
import { GROUP_NAMES, captionOf } from '../../organizer';
import { addCovered, addPhoto, editedUrl, imageBlob, listCases, seenCases, type CaseItem, type CaseRow } from '../lib/cases';
import { claimSlug, libraryOf, loadPortfolio, seenPortfolio, loadShare, myPlan, publish, recordConsent, saveDraft, unpublish, type MyPlan, type PortfolioRow } from '../lib/portfolios';
import { exportPdf } from '../lib/pdf';
import { openFlipPreview } from '../lib/flip-preview';
import { PAGE_COLORS } from '../../shared/paper';
import { eyeTargets, type HandBlurs } from '../../shared/eyes';
import type { Mask } from '../../shared/privacy';
import type { PhotoEdit } from '../../shared/edit';
import { BRAND, PUBLIC_DECLARATION } from '../../shared/config';
import QRCode from 'qrcode';
import { buildManifest, newShareState, SHARE_MODES, shareLink, type ShareMode, type ShareState } from '../../shared/publish';
import { navigate } from '../lib/router';
import type { Session } from '../lib/auth';
import { Icon, type IconName } from '../icons';
import { fnMessage } from '../lib/errors';
import { BookCover, CoverField } from './covers';
import { Thumb } from './cases';
import { PhotoEditor } from './photo-editor';
import { bookColours, CasePageView, FIELD_NAMES, LiveSpread, shownId, type Sel, type Side } from './live-spread';
import { bookCasesOf, finishedOnly, waitingFor, withNewCases } from '../../shared/auto';
import { boxId, FREE, freeFrom, unplaced, type FreeBox, type FreePage } from '../../shared/free';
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
  const [tool, setTool] = useState<Tool | null>(() => TOOLS.find(t => t.id === new URLSearchParams(location.search).get('tab'))?.id ?? null);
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
  const cur = useRef(draft); cur.current = draft;
  const put = (next: PortfolioDraft) => {
    cur.current = next; setDraft(next);
    pending.current = next; setSaveState('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = window.setTimeout(flushNow.current, 1200);
  };
  const flushNow = useRef(flush); flushNow.current = flush;
  // Undo: the book as it was before each change, for this visit. Quick changes in a row (typing, a slider) are one step.
  const [past, setPast] = useState<PortfolioDraft[]>([]), [ahead, setAhead] = useState<PortfolioDraft[]>([]), lastChange = useRef(0);
  const change: Change = (f, quiet) => {
    const d = cur.current, next = d && f(d);
    if (!d || !next || next === d) return;
    if (!quiet) { const t = Date.now(); if (t - lastChange.current > 600) setPast(h => [...h.slice(-59), d]); lastChange.current = t; setAhead([]); }
    put(next);
  };
  const step = (from: PortfolioDraft[], setFrom: typeof setPast, setTo: typeof setPast) => {
    const to = from.at(-1), d = cur.current;
    if (!to || !d) return;
    lastChange.current = 0; setFrom(h => h.slice(0, -1)); setTo(h => [...h, d]);
    put({ ...to, ...(d.eyeCopies ? { eyeCopies: d.eyeCopies } : {}) });   // blurred copies already made stay known
  };
  const undo = () => step(past, setPast, setAhead), redo = () => step(ahead, setAhead, setPast);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || (k !== 'z' && k !== 'y') || (e.target as HTMLElement).closest('input:not([type=checkbox]):not([type=radio]), textarea') || document.querySelector('.pe, .flip-preview')) return;
      e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo();
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  // Arriving from the Case Library's "Add to portfolio": add that case once, then show it.
  const [goCase, setGoCase] = useState<{ id: string; last?: boolean } | null>(null);   // turn to this case once its pages exist
  const ready = !!draft && !!base;
  useEffect(() => {
    if (!ready) return;
    const add = new URLSearchParams(location.search).get('add');
    if (location.search) navigate(location.pathname, true);
    if (!add) return;
    if (!/^[A-Za-z0-9]{20}$/.test(add)) return;
    change(d => d.sheets || d.cases.some(c => c.caseId === add) ? d : { ...d, cases: [...d.cases, { caseId: add, override: {} }] });
    setTool('cases'); setOpenCase(add); setGoCase({ id: add });
  }, [ready]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (pending.current || saveState === 'saving') e.preventDefault(); };
    addEventListener('beforeunload', h);
    return () => { removeEventListener('beforeunload', h); if (timer.current) { clearTimeout(timer.current); flush(); } };
  }, [saveState, base]);

  // An automatic portfolio takes in every case it does not hold yet.
  const all = useMemo(() => library ? libraryOf([...library.values()]) : [], [library]);
  useEffect(() => { if (draft && base && withNewCases(draft, all) !== draft) change(d => withNewCases(d, all), true); }, [draft?.auto, all, !!base]);   // eslint-disable-line react-hooks/exhaustive-deps
  const bookCases: BookCase[] = useMemo(() => !draft || !library ? [] : bookCasesOf(draft, id => { const m = library.get(id); return m && { specialty: m.row.specialty, content: m.content }; }, profile), [draft, library, profile]);
  // What readers get: an automatic portfolio leaves out the cases that are not finished yet.
  const waiting = useMemo(() => draft?.auto ? all.filter(c => draft.cases.some(x => x.caseId === c.id)).flatMap(c => { const why = waitingFor(c); return why ? [{ id: c.id, title: c.content?.title || 'Untitled case', why }] : []; }) : [], [draft?.auto, draft?.cases, all]);
  const forReaders = () => {
    const d = finishedOnly(draft!, all);
    if (d === draft) return buildManifest(draft, profile, bookCases, pages);
    const cases = bookCasesOf(d, id => { const m = library!.get(id); return m && { specialty: m.row.specialty, content: m.content }; }, profile);
    return buildManifest(d, profile, cases, composeBook(d, cases, profile));
  };
  const pages = useMemo(() => draft ? composeBook(draft, bookCases, profile) : [], [draft, bookCases, profile]);
  const plan = usePlan();
  // Every case as pages of placed photos and texts: its own when moved by hand, else the automatic ones.
  const places = useMemo(() => new Map(bookCases.map((bc, i) => [bc.caseId, bc.resolved.free ?? freeFrom(layoutCase(bc.resolved, arrangementFor(draft!.design.template, bc.specialty), i, draft!.design.layout, draft!.design.together !== false), bc.resolved, textHeight)])), [bookCases, draft?.design.template, draft?.design.layout, draft?.design.together]);
  const [sel, setSel] = useState<Sel>(null);
  useEffect(() => { setSel(null); }, [at]);
  const spreads = useMemo(() => spreadsOf(pages), [pages]), here = Math.min(at, Math.max(0, spreads.length - 1));
  const spanOf = (caseId: string): [first: number, last: number] | null => {
    const i = bookCases.findIndex(c => c.caseId === caseId), on = pages.flatMap((p, n) => 'caseIndex' in p && p.caseIndex === i ? [n] : []);
    return i >= 0 && on.length ? [on[0]!, on.at(-1)!] : null;
  };
  const showPage = (test: (p: BookPage) => boolean) => { const n = pages.findIndex(test); if (n >= 0) setAt(spreadAt(n)); };
  useEffect(() => { const span = goCase && spanOf(goCase.id); if (goCase && span) { setAt(spreadAt(span[goCase.last ? 1 : 0])); setGoCase(null); } }, [goCase, pages]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Eye blur: make a blurred copy of each extra-oral photo that does not have one, one at a time.
  const faces = useMemo(() => draft?.design.blurEyes ? eyeTargets(pages) : [], [draft?.design.blurEyes, pages]);
  const eyesTodo = faces.filter(f => draft?.eyeCopies?.[f.assetId] === undefined && draft?.handBlurs?.[f.assetId] === undefined);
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
      change(d => ({ ...d, eyeCopies: { ...d.eyeCopies, [next.assetId]: copy } }), true);
    })().catch(() => { eyesBusy.current = false; setEyesError(true); });
  }, [eyesTodo[0]?.assetId, eyesError, draft?.eyeCopies]);   // eslint-disable-line react-hooks/exhaustive-deps
  const eyes: EyeState = { total: faces.length, todo: eyesTodo.length, missed: faces.filter(f => f.extraOral && draft?.eyeCopies?.[f.assetId] === 0 && draft?.handBlurs?.[f.assetId] === undefined).map(f => f.assetId), failed: eyesError, retry: () => setEyesError(false), open: id => void openBlur(id) };

  // Blurring by hand starts from the areas found automatically, so those can be moved out of the way too.
  const [blurring, setBlurring] = useState<{ assetId: string; edit: PhotoEdit | undefined; masks: Mask[]; face: boolean } | null>(null), [blurWait, setBlurWait] = useState<string | null>(null), [blurError, setBlurError] = useState<string | null>(null);
  async function openBlur(assetId: string) {
    const photo = pages.flatMap(p => p.kind === 'photos' ? p.cells : []).find(c => c.assetId === assetId), d = cur.current;
    if (!photo || !d || blurWait) return;
    setBlurError(null);
    const hand = d.handBlurs?.[assetId], face = faces.find(f => f.assetId === assetId);
    if (hand === undefined && Object.keys(d.handBlurs ?? {}).length >= MAX_HAND) { setTool('privacy'); setBlurError(`A book can hold ${MAX_HAND} photos blurred by hand.`); return; }
    let masks = hand ? hand.masks : [];
    if (hand === undefined && face && d.eyeCopies?.[assetId]) {
      setBlurWait(assetId);
      try { masks = await (await import('../lib/eyes')).findEyeMasks(await imageBlob(uid, assetId, 'view'), photo.edit, { profile: face.profile }); }
      catch { setTool('privacy'); setBlurError('This photo could not be opened. Check your connection and try again.'); return; }
      finally { setBlurWait(null); }
    }
    setBlurring({ assetId, edit: photo.edit, masks, face: !!face });
  }
  const setHand = (id: string, v: HandBlurs[string] | undefined) => change(d => { const { [id]: _was, ...rest } = d.handBlurs ?? {}, all = v === undefined ? rest : { ...rest, [id]: v }, { handBlurs: _all, ...book } = d; return Object.keys(all).length ? { ...book, handBlurs: all } : book; });
  const saveBlur = async (masks: Mask[]) => {
    const b = blurring!, was = draft?.handBlurs?.[b.assetId];
    if (JSON.stringify(masks) !== JSON.stringify(b.masks)) {
      if (masks.length) setHand(b.assetId, { ...await addCovered(uid, b.assetId, masks, true), masks });
      else setHand(b.assetId, b.face || was === 0 ? 0 : undefined);   // on a face photo, "none" is a choice; elsewhere it is simply the photo again
    }
    setBlurring(null);
  };

  if (loadError) return <div className="ed-wait"><h1>Portfolio</h1><p className="notice error">{loadError}</p><a className="linkish" href="/app/portfolios" onClick={go('/app/portfolios')}>Back to My Portfolios</a></div>;
  if (!draft || !base || !library) return <p className="muted ed-wait" role="status">Opening your book…</p>;
  const missing = draft.cases.filter(c => !library.has(c.caseId)).length;

  const isLive = !!base.row.activeVersion, tools = TOOLS.filter(t => !draft.sheets || !t.casesOnly);
  const settingsOf = (caseId: string) => { setTool('cases'); setOpenCase(caseId); };
  const setOverride = (caseId: string, f: (o: CaseOverride) => CaseOverride) => change(d => ({ ...d, cases: d.cases.map(c => c.caseId === caseId ? { ...c, override: f(c.override) } : c) }));
  const setPlaces = (caseId: string, free: FreePage[]) => setOverride(caseId, o => ({ ...o, free }));
  const sides = sidesOf(spreads[here] ?? [], here === 0 ? 0 : here * 2 - 1, pages, bookCases);
  const target = sides.find(s => 'caseId' in s && (!sel || (s.caseId === sel.caseId && s.n === sel.page))) as Extract<Side, { caseId: string }> | undefined;
  return (<>
    <header className="ed-bar">
      <a className="ed-back" href="/app/portfolios" onClick={go('/app/portfolios')} aria-label="My Portfolios" title="Back to My Portfolios"><Icon name="back" /></a>
      <input className="ed-title" maxLength={L.title} value={draft.title} placeholder="Untitled portfolio" onChange={e => change(d => ({ ...d, title: e.target.value }))} aria-label="Portfolio title" title="Click to rename" />
      <span className={`small ${saveState === 'error' ? 'error-text' : 'muted'}`} role="status" title="Everything is encrypted on this computer before it is saved">{saveState === 'saved' ? 'Saved' : saveState === 'saving' ? 'Saving…' : saveState === 'pending' ? 'Editing…' : 'Not saved: check your connection'}</span>
      <button className="ed-back" onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
      <button className="ed-back" onClick={redo} disabled={!ahead.length} aria-label="Redo" title="Redo (Ctrl+Y)"><Icon name="redo" /></button>
      <div className="spacer" />
      {target && <AddMenu key={`${target.caseId}-${target.n}`} uid={uid} draft={draft} side={target} pages={places.get(target.caseId)!} setSel={setSel}
        onChange={(p, last) => { setPlaces(target.caseId, p); if (last) setGoCase({ id: target.caseId, last }); }} />}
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
        <header>{tool === 'cases' && openCase && library.has(openCase) ? <button className="linkish ed-all" onClick={() => setOpenCase(null)}><Icon name="back" />All cases</button> : <h2 className="h3">{TOOLS.find(t => t.id === tool)!.name}</h2>}<button className="ed-x" onClick={() => setTool(null)} aria-label="Close this panel" title="Close, for a larger book"><Icon name="close" /></button></header>
        {missing > 0 && tool === 'cases' && <p className="notice small">{missing} case{missing === 1 ? ' was' : 's were'} deleted from your library and no longer appear here.</p>}
        {tool === 'content' && (draft.sheets
          ? <p className="notice small">This book was made from a PDF ({draft.sheets.length} pages). Its pages are the PDF's pages; the first page is the cover. Change the title above, then open Share to publish it.</p>
          : <ContentPanel draft={draft} change={change} onShow={s => showPage(p => s.kind === 'cases' ? 'caseIndex' in p : p.kind === 'section' && p.section.id === s.id)} />)}
        {tool === 'cases' && !draft.sheets && <CasesPanel uid={uid} builtIn={base.row.builtIn} waiting={waiting} draft={draft} library={library} change={change} order={bookCases.map(c => c.caseId)} spanOf={spanOf}
          open={openCase} setOpen={id => { setOpenCase(id); const span = id && spanOf(id); if (span) setAt(spreadAt(span[0])); }} onAdded={id => setGoCase({ id })} />}
        {tool === 'design' && <DesignPanel uid={uid} draft={draft} change={change} />}
        {tool === 'layout' && !draft.sheets && <LayoutPanel moved={draft.cases.filter(c => c.override.free).length} draft={draft} change={change} specialty={profile.specialty} />}
        {tool === 'privacy' && !draft.sheets && <PrivacyPanel uid={uid} draft={draft} change={change} eyes={eyes} here={spreads[here] ?? []} openBlur={id => void openBlur(id)} waiting={blurWait} error={blurError} />}
        {tool === 'publish' && <PublishPanel uid={uid} row={base.row} pdk={base.pdk} unsaved={saveState !== 'saved'}
          beforePublish={async () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } flush(); await saving.current; }}
          build={forReaders} waiting={waiting}
          eyes={eyes} onChange={row => setBase(b => b && { ...b, row: { ...b.row, ...row } })} />}
      </aside>}
      {editingPhoto && (() => {
        const bc = bookCases.find(x => x.caseId === editingPhoto.caseId), m = library.get(editingPhoto.caseId);
        const ph = bc?.resolved.stages.flatMap(st => st.photos).find(p => p.masterAssetId === editingPhoto.master);
        if (!ph || !m) return null;
        return <PhotoEditor uid={uid} assetId={ph.assetId} edit={ph.edit} onClose={() => setEditingPhoto(null)}
          onSave={edit => { change(d => ({ ...d, cases: d.cases.map(c => c.caseId !== editingPhoto.caseId ? c : { ...c, override: setPhotoEdit(c.override, m.content, editingPhoto.master, edit) }) })); setEditingPhoto(null); }} />;
      })()}
      {blurring && <PhotoEditor blur uid={uid} assetId={blurring.assetId} edit={blurring.edit} masked={{ from: blurring.assetId, masks: blurring.masks }} onClose={() => setBlurring(null)} onSave={(_e, masks) => saveBlur(masks)}
        onReset={blurring.face && draft.handBlurs?.[blurring.assetId] !== undefined ? () => { setHand(blurring.assetId, undefined); setBlurring(null); } : undefined} />}
      <Stage uid={uid} pages={pages} spreads={spreads} at={here} onTurn={setAt} draft={draft} profile={profile} cases={bookCases} sides={sides} pagesOf={id => places.get(id) ?? []} sel={sel} setSel={setSel}
        onChange={setPlaces} onText={(id, k, v) => setOverride(id, o => ({ ...o, text: { ...o.text, [k]: v } }))} onEditPhoto={(caseId, master) => setEditingPhoto({ caseId, master })}
        onBlurPhoto={(caseId, key) => { const p = bookCases.find(c => c.caseId === caseId)?.resolved.stages.flatMap(s => s.photos).find(x => x.masterAssetId === key); if (p) void openBlur(p.assetId); }} />
    </div>
    <Film uid={uid} pages={pages} spreads={spreads} at={here} onTurn={setAt} draft={draft} profile={profile} cases={bookCases} pagesOf={id => places.get(id) ?? []}
      onSettings={settingsOf} onReset={id => { setSel(null); setOverride(id, o => resetOverride(o, 'layout')); }} />
  </>);
}

type Tool = 'content' | 'cases' | 'design' | 'layout' | 'privacy' | 'publish';
const TOOLS: { id: Tool; name: string; icon: IconName; casesOnly?: boolean }[] = [
  { id: 'content', name: 'Pages', icon: 'pages' }, { id: 'cases', name: 'Cases', icon: 'case', casesOnly: true }, { id: 'design', name: 'Design', icon: 'colours' },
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

/** quiet: not something the dentist did, so not a step to undo. */
type Change = (f: (d: PortfolioDraft) => PortfolioDraft, quiet?: boolean) => void;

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
  const [publicOk, setPublicOk] = useState(false);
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
      if (s.mode === 'public' && publicOk) await recordConsent(uid, 'public', row.id, PUBLIC_DECLARATION.version);
      const r = await publish(uid, row.id, pdk, s, next !== null, body, assetIds);
      setShare(s); setEditing(false); setPassword(''); setPublicOk(false);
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
  const needsPublicOk = mode === 'public' && !publicOk;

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
      {mode === 'public' && <>
        <p className="notice small">Public portfolios are not confidential. Anyone with the address can view them, and so can we. Some countries, Saudi Arabia and Germany among them, restrict or forbid patient pictures or before and after pictures in advertising. A private link is safer.</p>
        <label className="check"><input type="checkbox" checked={publicOk} onChange={e => setPublicOk(e.target.checked)} /><span className="small">{PUBLIC_DECLARATION.text}</span></label>
      </>}
    </div>
  );

  return (
    <div className="stack">
      {row.takenDown && <p className="notice error small" role="alert"><strong>We took this portfolio offline.</strong> Reason: {row.takenDown}. Readers cannot open it, and it cannot be published until this is settled. {BRAND.supportEmail ? `If you disagree, write to ${BRAND.supportEmail}.` : 'If you disagree, write to us.'}</p>}
      {error && <p className="notice error small" role="alert">{error}</p>}
      {(eyes.todo > 0 || eyes.missed.length > 0) && <EyeStatus uid={uid} eyes={eyes} />}
      <Waiting cases={waiting} />
      {!live ? (<>
        <p className="small muted">Publishing makes an encrypted copy of this portfolio as it is now. Later edits stay private until you publish them.</p>
        {chooser}
        <div><button className="btn primary" disabled={!!busy || needsPublicOk || !!row.takenDown} onClick={async () => {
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
            <div className="row"><button className="btn primary" disabled={!!busy || needsPublicOk || !!row.takenDown} onClick={async () => { const s = await fresh(); if (s) await run('replace', s); }}>{busy === 'replace' ? 'Publishing…' : 'Publish with new link'}</button>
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

function CasesPanel({ uid, builtIn, waiting, draft, library, change, order, spanOf, open, setOpen, onAdded }: {
  uid: string; builtIn: boolean; waiting: WaitingCase[]; draft: PortfolioDraft; library: Library; change: Change; order: string[]; spanOf: (caseId: string) => [number, number] | null;
  open: string | null; setOpen: (caseId: string | null) => void; onAdded: (caseId: string) => void;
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
  const one = open ? draft.cases.find(c => c.caseId === open) : undefined, its = one && library.get(one.caseId);
  if (one && its) {
    const r = resolveCase(its.content, one.override), why = waiting.find(w => w.id === one.caseId)?.why;
    return (
      <div className="stack" key={one.caseId}>
        <h3 className="h3 ed-case">{r.text.title || 'Untitled case'}</h3>
        {why && <p className="notice small">{why[0]!.toUpperCase()}{why.slice(1)}. This case is in your book, but readers of the shared link don't get it until it is finished. <a href={`/app/cases/${one.caseId}`} onClick={go(`/app/cases/${one.caseId}`)}>Finish the case</a></p>}
        {r.notices.map(n => <p key={n} className="small notice">{n}</p>)}
        <OverrideEditor uid={uid} master={its.content} override={one.override} set={f => setOverride(one.caseId, f)} />
        <button type="button" className="linkish small ed-remove" onClick={() => { setOpen(null); change(d => ({ ...d, cases: d.cases.filter(c => c.caseId !== one.caseId), ...(d.auto ? { auto: { ...d.auto, skip: [...(d.auto.skip ?? []), one.caseId] } } : {}) })); }}>Take this case out of the book</button>
      </div>
    );
  }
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
          const r = resolveCase(m.content, pc.override), name = r.text.title || 'Untitled case';
          const pic = r.stages.flatMap(s => s.photos).at(-1), span = spanOf(pc.caseId), why = waiting.find(w => w.id === pc.caseId)?.why, off = r.free ? unplaced(r.free, r).length : 0;
          return (
            <li key={pc.caseId} {...drag.row(i)}>
              <div className="ed-row tall">
                {!sorted && drag.handle(i, rows.length, name)}
                <button type="button" className="ed-name" onClick={() => setOpen(pc.caseId)}>
                  <span className="ed-pic">{pic && <Thumb uid={uid} assetId={shownId(draft, pic.assetId)} alt="" edit={pic.edit} />}</span>
                  <span><b>{name}</b><span className={`small ${why || off ? 'todo' : 'muted'}`}>{why ? `${why[0]!.toUpperCase()}${why.slice(1)}` : off ? `${off} photo${off === 1 ? '' : 's'} not on a page` : !span ? 'Not shown' : span[0] === span[1] ? `Page ${span[0]}` : `Pages ${span[0]} to ${span[1]}`}</span></span>
                  <Icon name="next" />
                </button>
              </div>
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

function OverrideEditor({ uid, master, override, set }: { uid: string; master: CaseContent; override: CaseOverride; set: (f: (o: CaseOverride) => CaseOverride) => void }) {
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
  const placed = !!(override.free || override.swaps?.length || override.pairs?.length);
  // Choosing a layout arranges the case anew; what was moved by hand can come back with Undo.
  const arrange = (f: (o: CaseOverride) => CaseOverride) => set(o => f(resetOverride(o, 'layout')));
  return (
    <div className="stack override">
      <h3 className="ed-h">Layout</h3>
      <label className="field"><span>Before and After</span>
          <select className="input" value={override.spread ?? ''} onChange={e => arrange(({ spread: _s, ...o }) => e.target.value ? { ...o, spread: e.target.value as 'one' | 'two' } : o)}>
            <option value="">One page when they fit</option><option value="one">Always one page</option><option value="two">Two facing pages</option>
          </select></label>
      <label className="field"><span>Layout for this case</span>
          <select className="input" value={override.layoutId ?? ''} onChange={e => arrange(o => { const { layoutId: _l, ...rest } = o; return e.target.value ? { ...rest, layoutId: e.target.value } : rest; })}>
            <option value="">Same as the book</option>{LAYOUT_MODES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
      <label className="field"><span>Case text</span>
          <select className="input" value={override.textAt ?? 'below'} onChange={e => arrange(o => { const { textAt: _t, ...rest } = o; return e.target.value === 'above' ? { ...rest, textAt: 'above' } : rest; })}>
            <option value="below">Below the photos</option><option value="above">Above the photos</option>
          </select></label>
      {placed ? <p className="small muted">You moved things in this case by hand. Choosing another layout, or <button type="button" className="linkish" onClick={() => set(o => resetOverride(o, 'layout'))}>resetting it</button>, puts them back in order.</p>
        : <p className="small muted">Pick a layout, then drag anything on the page to adjust it.</p>}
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

interface EyeState { total: number; todo: number; missed: string[]; failed: boolean; retry: () => void; open: (assetId: string) => void }

/** Where the blurring stands, and which photos the owner has to check by hand. */
function EyeStatus({ uid, eyes }: { uid: string; eyes: EyeState }) {
  return (<div className="stack" role="status">
    {eyes.failed ? <p className="notice error small">The eyes could not be blurred. Check your connection. <button className="btn" onClick={eyes.retry}>Try again</button></p>
      : eyes.todo ? <p className="small muted">Blurring eyes… {eyes.total - eyes.todo} of {eyes.total} photos done.</p>
      : <p className="small muted">{eyes.total ? `Checked ${eyes.total} photo${eyes.total === 1 ? '' : 's'} for faces.` : 'No face photos in this book yet.'}</p>}
    {eyes.missed.length > 0 && <div className="notice small"><strong>No eyes found in {eyes.missed.length} photo{eyes.missed.length === 1 ? '' : 's'}.</strong> {eyes.missed.length === 1 ? 'It is' : 'They are'} shown as is. If eyes are visible, click the photo and blur them by hand.
      <div className="row eye-missed">{eyes.missed.slice(0, 24).map(id => <button key={id} onClick={() => eyes.open(id)} aria-label="Blur a photo with no eyes found"><Thumb uid={uid} assetId={id} alt="" /></button>)}</div></div>}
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
      <div className="field"><span>Page colour</span>
        <Swatches name="Page colour" colours={PAGE_COLORS} value={d.page ?? '#ffffff'} onPick={c => change(x => ({ ...x, design: { ...x.design, page: c === '#ffffff' ? undefined : c } }))} />
        <span className="small faint">The text turns white on dark pages. The cover keeps its own colours.</span></div>
      <BackdropField uid={uid} bg={d.bg} change={change} />
    </div>
  );
}

function LayoutPanel({ moved, draft, change, specialty }: { moved: number; draft: PortfolioDraft; change: Change; specialty: string }) {
  const d = draft.design;
  const current = templateById(d.template);
  const [spec, setSpec] = useState(current?.specialty ?? (templatesFor(specialty).length ? specialty : TEMPLATES[0]!.specialty));
  const specs = [...new Set(TEMPLATES.map(t => t.specialty))];
  return (
    <div className="stack">
      {moved > 0 && <p className="notice small">{moved === 1 ? 'One case has' : `${moved} cases have`} things you moved by hand, so {moved === 1 ? 'it keeps its' : 'they keep their'} own layout. <button type="button" className="linkish" onClick={() => change(x => ({ ...x, cases: x.cases.map(c => c.override.free ? { ...c, override: resetOverride(c.override, 'layout') } : c) }))}>Use the layout below for {moved === 1 ? 'it' : 'them'} too</button></p>}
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

function PrivacyPanel({ uid, draft, change, eyes, here, openBlur, waiting, error }: { uid: string; draft: PortfolioDraft; change: Change; eyes: EyeState; here: BookPage[]; openBlur: (assetId: string) => void; waiting: string | null; error: string | null }) {
  const photos = [...new Map(here.flatMap(p => p.kind === 'photos' ? p.cells : []).flatMap(c => c.assetId ? [[c.assetId, c] as const] : [])).values()], count = Object.values(draft.handBlurs ?? {}).filter(Boolean).length;
  return (
    <div className="stack">
      <label className="check ed-switch"><span><strong>Blur eyes in extra-oral photos</strong><span className="small muted">Only in this book. Your own photos stay as they are.</span></span>
        <input type="checkbox" checked={!!draft.design.blurEyes} onChange={e => change(x => ({ ...x, design: { ...x.design, blurEyes: e.target.checked },
          // Ticking it again takes another look at photos where nothing was found (a corrected view or turn).
          eyeCopies: Object.fromEntries(Object.entries(x.eyeCopies ?? {}).filter(([, v]) => v)) }))} /></label>
      {draft.design.blurEyes && <><EyeStatus uid={uid} eyes={eyes} /><p className="small muted">Automatic detection can miss or misplace a blur, above all on profile views. Check every face before publishing.</p></>}
      <section className="stack" aria-label="Blur by hand">
        <h3 className="ed-h">Blur by hand</h3>
        <p className="small muted">{photos.length ? 'Click a photo from the open pages, then drag over what to hide.' : 'Turn to a page with photos to blur part of one.'}</p>
        {error && <p className="notice error small" role="alert">{error}</p>}
        {photos.length > 0 && <div className="mini-grid blur-grid">{photos.map(c => { const hand = !!draft.handBlurs?.[c.assetId!], name = captionOf(c) || 'Photo'; return (
          <button key={c.assetId} className={`mini${hand ? ' on' : ''}`} disabled={!!waiting} onClick={() => openBlur(c.assetId!)} aria-label={`Blur ${name}${hand ? ', blurred by hand' : ''}`} title={hand ? 'Blurred by hand: click to change' : 'Click to blur part of this photo'}>
            <Thumb uid={uid} assetId={shownId(draft, c.assetId!)} alt="" edit={c.edit} />{waiting === c.assetId && <span className="blur-wait">Opening…</span>}</button>); })}</div>}
        {count > 0 && <p className="small muted">{count} photo{count === 1 ? '' : 's'} blurred by hand in this book.</p>}
      </section>
      <p className="small muted">Who can open the book is set under Share.</p>
    </div>
  );
}

/** What surrounds the open book in the viewer: a colour or a photo of the dentist's choice, optionally blurred. */
/** Ready colours, then any other. */
function Swatches({ name, colours, value, onPick }: { name: string; colours: readonly string[]; value: string | undefined; onPick: (c: string) => void }) {
  return (
    <div className="row ed-swatches">
      {colours.map(c => <button key={c} type="button" className={`swatch${value === c ? ' on' : ''}`} style={{ background: c }} aria-label={`${name} ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} />)}
      <label className={`bg-custom${value && !colours.includes(value) ? ' on' : ''}`} title="Choose any colour"><input type="color" value={value ?? '#ffffff'} onChange={e => onPick(e.target.value)} aria-label={`${name}: any other`} /></label>
    </div>
  );
}

function BackdropField({ uid, bg, change }: { uid: string; bg: Backdrop | undefined; change: Change }) {
  const [busy, setBusy] = useState<number | null>(null), [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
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
      <Swatches name="Background" colours={BG_COLORS} value={bg?.color} onPick={c => set({ color: c })} />
      <div className="row" style={{ gap: 10, marginTop: 6 }}>
        {bg?.image && <span className="bg-thumb"><Thumb uid={uid} assetId={bg.image.assetId} alt="Background photo" /></span>}
        <button type="button" className="btn small" disabled={busy !== null} onClick={() => input.current?.click()}>{busy !== null ? `Adding… ${Math.round(busy * 100)}%` : bg?.image ? 'Change' : 'Add a photo'}</button>
        {bg?.image && <button type="button" className="btn ghost small" onClick={remove}>Remove</button>}
        <input ref={input} type="file" accept="image/*,.heic,.heif" hidden onChange={e => void pick(e.target.files?.[0])} />
      </div>
      {bg?.image && <label className="bg-blur"><span className="small">Blur</span>
        <input type="range" min={0} max={MAX_BLUR} value={bg.blur} onChange={e => set({ blur: Number(e.target.value) })} aria-label="Background blur" />
        <span className="small faint">{bg.blur === 0 ? 'Off' : bg.blur}</span></label>}
      {error && <p className="notice error small" role="alert">{error}</p>}
      <span className="small faint">{bg ? 'This is what readers see around your book.' : 'Not chosen yet: readers see white. The blue is only here in the editor.'} Use only pictures you are allowed to share.</span>
    </div>
  );
}

// ───────────────────────────── Preview ─────────────────────────────

const PREVIEW_W = 250, FILM_W = 38;

interface BookProps { uid: string; pages: BookPage[]; spreads: BookPage[][]; at: number; onTurn: (spread: number) => void; draft: PortfolioDraft; profile: Profile; cases: BookCase[]; pagesOf: (caseId: string) => FreePage[] }

/** A page as it stands in the book, at any width. */
function StillPage({ page, width, ...p }: { page: BookPage; width: number } & Omit<Parameters<typeof PreviewPage>[0], 'page'>) {
  return <div className="spreads" data-font={p.draft.design.font} style={{ ...bookColours(p.draft), zoom: width / PREVIEW_W }}><PreviewPage page={page} {...p} /></div>;
}
const isCasePage = (p: BookPage): p is Extract<BookPage, { kind: 'photos' | 'case-intro' }> => p.kind === 'photos' || p.kind === 'case-intro';
/** Which page of which case stands on each side of a spread; first: the book page of its left side. */
const sidesOf = (spread: BookPage[], first: number, pages: BookPage[], cases: BookCase[]): (Extract<Side, { caseId: string }> | { page: BookPage })[] => spread.map((page, j) => {
  const c = isCasePage(page) ? cases[page.caseIndex] : undefined;
  return c && isCasePage(page) ? { caseId: c.caseId, caseIndex: page.caseIndex, resolved: c.resolved, n: pages.slice(0, first + j).filter(p => isCasePage(p) && p.caseIndex === page.caseIndex).length, number: first + j } : { page };
});

/** The open spread, as large as the room allows. Everything on a case's pages can be moved right there. */
function Stage({ uid, pages, spreads, at, onTurn, draft, profile, cases, sides, ...edit }: BookProps & { sides: ReturnType<typeof sidesOf> } & Pick<Parameters<typeof LiveSpread>[0], 'sel' | 'setSel' | 'pagesOf' | 'onChange' | 'onText' | 'onEditPhoto' | 'onBlurPhoto'>) {
  const room = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useEffect(() => {
    const fit = () => { const r = room.current!; setWidth(Math.max(120, Math.floor(Math.min(r.clientWidth / 2, r.clientHeight * PAGE.w / PAGE.h)))); };
    const o = new ResizeObserver(fit); o.observe(room.current!); fit();
    return () => o.disconnect();
  }, []);
  // The neighbours' photos are opened ahead, so turning shows them at once.
  useEffect(() => {
    for (const p of [...(spreads[at + 1] ?? []), ...(spreads[at - 1] ?? [])]) if (p.kind === 'photos') for (const c of p.cells) if (c.assetId) void editedUrl(uid, shownId(draft, c.assetId), 'view', c.edit).catch(() => undefined);
  }, [uid, at, spreads]);   // eslint-disable-line react-hooks/exhaustive-deps
  const last = spreads.length - 1, turn = (to: number) => { if (to >= 0 && to <= last) onTurn(to); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (!by || edit.sel || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('.pe, .flip-preview') || (e.target as HTMLElement).closest('input, textarea, select, [role="tablist"]')) return;
      e.preventDefault(); turn(at + by);
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  const still = { uid, draft, profile, cases }, bg = draft.design.bg;
  return (
    <section className="ed-stage" aria-label="Your book" onPointerDown={() => { edit.setSel(null); }}>
      {/* What readers will see around the book, once the dentist has chosen it; brand blue until then. */}
      {bg && <div className="ed-bg" aria-hidden="true" style={{ background: bg.color, '--blur': `${bg.blur}px` } as CSSProperties}>{bg.image && <Thumb key={bg.image.assetId} uid={uid} assetId={bg.image.assetId} alt="" size="view" />}</div>}
      <button className="ed-turn" onClick={() => turn(at - 1)} disabled={at === 0} aria-label="Previous pages"><Icon name="back" /></button>
      <div className="ed-room" ref={room}>
        {width > 0 && <LiveSpread key={at} uid={uid} draft={draft} width={width} {...edit}
          sides={sides.map((s): Side => 'page' in s ? { still: <StillPage page={s.page} width={width} big {...still} /> as ReactNode } : s)} />}
      </div>
      <button className="ed-turn" onClick={() => turn(at + 1)} disabled={at >= last} aria-label="Next pages"><Icon name="next" /></button>
    </section>
  );
}

/** One slim bar: where you are, every spread of the book small, and what can be done with the open case. */
function Film({ uid, pages, spreads, at, onTurn, draft, profile, cases, pagesOf, onSettings, onReset }: BookProps & { onSettings: (caseId: string) => void; onReset: (caseId: string) => void }) {
  const now = useRef<HTMLLIElement>(null);
  useEffect(() => { now.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }, [at]);
  const here = [...new Set((spreads[at] ?? []).flatMap(p => isCasePage(p) && cases[p.caseIndex] ? [cases[p.caseIndex]!] : []))], still = { uid, draft, profile, cases };
  const own = here.filter(c => c.resolved.free);
  return (
    <nav className="ed-film" aria-label="All pages">
      <p className="ed-count">{at === 0 ? `Cover, ${pages.length} pages in all` : `${(spreads[at]?.length ?? 0) > 1 ? 'Pages' : 'Page'} ${spreadName(spreads, at).replace('–', ' and ').replace(', back', ' and the back cover')} of ${pages.length - 1}`}</p>
      <ol>
        {spreads.map((s, i) => (
          <li key={i} ref={i === at ? now : undefined} className={i === at ? 'on' : ''}>
            <div className="ed-mini" inert>
              {sidesOf(s, i === 0 ? 0 : i * 2 - 1, pages, cases).map((x, j) => <div key={j} className={`bk-page${'page' in x ? '' : ' case'}`} style={{ width: FILM_W, ...bookColours(draft) }}>
                {'page' in x ? <StillPage page={x.page} width={FILM_W} {...still} /> : pagesOf(x.caseId)[x.n] && <CasePageView uid={uid} page={pagesOf(x.caseId)[x.n]!} resolved={x.resolved} caseIndex={x.caseIndex} draft={draft} />}</div>)}
            </div>
            <button onClick={() => onTurn(i)} aria-current={i === at ? 'true' : undefined} aria-label={i === 0 ? 'Go to the cover' : `Go to ${spreadName(spreads, i)}`} title={i === 0 ? 'Cover' : `Pages ${spreadName(spreads, i)}`} />
          </li>))}
      </ol>
      <div className="ed-acts">
        {own.length ? own.map(c => <button key={c.caseId} onClick={() => onReset(c.caseId)} title="Put everything you moved back in order">Reset layout</button>).slice(0, 1) : here.length > 0 && <span className="ed-hint">Drag anything on the page</span>}
        {here[0] && <button onClick={() => onSettings(here[0]!.caseId)}>Case settings</button>}
      </div>
    </nav>
  );
}

/** What can be put on the open page: a text, a case text or photo that is not on it, another page. */
function AddMenu({ uid, draft, side, pages, onChange, setSel }: { uid: string; draft: PortfolioDraft; side: Extract<Side, { caseId: string }>; pages: FreePage[]; onChange: (p: FreePage[], last?: boolean) => void; setSel: (s: Sel) => void }) {
  const menu = useRef<HTMLDetailsElement>(null), text = side.resolved.text;
  const have = new Set(pages.flatMap(p => p.boxes.map(b => b.kind === 'title' ? 'title' : b.field)));
  const missing = CASE_TEXT.filter(k => text[k]?.trim() && !have.has(k)), off = unplaced(pages, side.resolved);
  const done = () => { if (menu.current) menu.current.open = false; };
  const box = (b: Partial<FreeBox> & Pick<FreeBox, 'kind'>) => {
    const on = pages[side.n]!, low = Math.max(0, ...on.photos.map(p => p.y + p.h), ...on.boxes.map(q => q.y + 70));   // under everything on the page
    const x: FreeBox = { id: boxId(), x: 70, y: Math.min(1180, low + 30), w: 400, size: 28, color: 'ink', align: 'left', ...b };
    onChange(pages.map((p, i) => i === side.n ? { ...p, boxes: [...p.boxes, x] } : p)); setSel({ caseId: side.caseId, page: side.n, kind: 'box', id: x.id }); done();
  };
  const photo = (p: typeof off[number]) => {
    const a = aspectOf(p), w = a >= 1 ? 420 : 300;
    onChange(pages.map((x, i) => i === side.n ? { ...x, photos: [...x.photos, { key: p.masterAssetId, x: (PAGE.w - w) / 2, y: (PAGE.h - w / a) / 2, w, h: w / a }] } : x));
    setSel({ caseId: side.caseId, page: side.n, kind: 'photo', id: p.masterAssetId }); done();
  };
  return (
    <details className="ed-add" ref={menu} onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) done(); }} onKeyDown={e => { if (e.key === 'Escape') done(); }}>
      <summary className="btn"><Icon name="plus" />Add{off.length > 0 && <i className="ed-badge">{off.length}</i>}</summary>
      <div>
        <button onClick={() => box({ kind: 'note', text: '' })}>Text</button>
        {!have.has('title') && <button onClick={() => box({ kind: 'title', y: 70, w: 710, size: 30 })}>Case title</button>}
        {missing.map(k => <button key={k} onClick={() => box({ kind: 'field', field: k, size: k === 'summary' ? 26 : 23, color: k === 'summary' ? 'ink' : 'soft' })}>{FIELD_NAMES[k]}</button>)}
        {pages.length < FREE.pages && <button onClick={() => { onChange([...pages, { photos: [], boxes: [] }], true); done(); }}>Empty page for this case</button>}
        {pages.length > 1 && <button onClick={() => { onChange(pages.filter((_, i) => i !== side.n)); setSel(null); done(); }}>Remove page {side.number}</button>}
        {off.length > 0 && <><p className="small">Photos not on a page</p><div className="mini-grid">{off.map(p => <button key={p.masterAssetId} className="mini" onClick={() => photo(p)} aria-label={`Place ${captionOf(p) || 'photo'}`}><Thumb uid={uid} assetId={shownId(draft, p.assetId)} alt="" edit={p.edit} /></button>)}</div></>}
      </div>
    </details>
  );
}

function PreviewPage({ uid, page, big, draft, profile, cases }: { big?: boolean; uid: string; page: BookPage; draft: PortfolioDraft; profile: Profile; cases: BookCase[] }) {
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
  return null;   // the pages of a case are drawn by live-spread.tsx
}

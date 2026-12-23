// The Overview page: the one next step in a banner, the five-step path from profile to sharing, and short
// lists of portfolios and cases with what each still needs.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { composeBook, type BookPage } from '../../shared/book';
import { coverEyes } from '../../shared/eyes';
import { bookCasesOf } from '../../shared/auto';
import type { PortfolioDraft } from '../../shared/portfolio';
import type { Profile } from '../../shared/profile';
import type { PhotoEdit } from '../../shared/edit';
import { portrait, PORTRAIT } from '../../site/portraits';
import { createCase, listCases, seenCases, type CaseItem } from '../lib/cases';
import { listPortfolios, loadPortfolio, syncAutomatic, seenPortfolio, seenPortfolios, type PortfolioRow } from '../lib/portfolios';
import { caseStatus, hasContent, pathOf, type Path, type StepId } from '../lib/next-step';
import { navigate } from '../lib/router';
import { fnMessage } from '../lib/errors';
import { opensOf } from './analytics';
import { Thumb } from './cases';
import { loadProfile } from '../lib/profile';

const ROWS = 4;   // per list; the rest is one click away
const bookUrl = (id: string, tab?: 'cases' | 'publish') => `/app/portfolios/${id}${tab ? `?tab=${tab}` : ''}`;
const titleOf = (b: { title: string }) => b.title || 'Untitled portfolio';

function Go({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return <a href={to} className={className} onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); navigate(to); }}>{children}</a>;
}

export function Overview({ uid }: { uid: string }) {
  const [books, setBooks] = useState<PortfolioRow[] | null>(() => seenPortfolios(uid));
  const [cases, setCases] = useState<CaseItem[] | null>(() => seenCases(uid));
  const [profile, setProfile] = useState<Profile | null>(null);
  const [drafts, setDrafts] = useState<Map<string, PortfolioDraft>>(() => new Map((seenPortfolios(uid) ?? []).flatMap(b => { const o = seenPortfolio(b.id); return o ? [[b.id, o.draft] as const] : []; })));
  const [opens, setOpens] = useState<{ id: string; n: number } | null>(null);
  const [error, setError] = useState<string | null>(null), [adding, setAdding] = useState(false), [failed, setFailed] = useState(false);

  const load = () => {
    setFailed(false);
    const lists = [listPortfolios(uid).then(setBooks), listCases(uid).then(setCases)];
    Promise.all(lists).then(() => syncAutomatic(uid), () => { setFailed(true); return false; }).then(() => listPortfolios(uid)).then(setBooks, () => undefined);   // read again: a case saved a moment ago may have joined a book since
    void loadProfile(uid).then(setProfile);
  };
  useEffect(() => { load(); }, [uid]);   // eslint-disable-line react-hooks/exhaustive-deps

  // The covers' colours and the open book's pages come from the drafts, decrypted here on this computer.
  useEffect(() => {
    let live = true;
    for (const b of (books ?? []).slice(0, ROWS)) void loadPortfolio(b.id).then(o => live && setDrafts(m => new Map(m).set(b.id, o.draft)), () => undefined);
    return () => { live = false; };
  }, [books]);
  const first = books?.[0], firstLive = first?.activeVersion ? first.id : null;
  useEffect(() => {
    if (!firstLive) return;
    let live = true;
    opensOf(firstLive).then(n => live && setOpens({ id: firstLive, n }), () => undefined);
    return () => { live = false; };
  }, [firstLive]);

  const sorted = useMemo(() => [...(cases ?? [])].sort((a, b) => (b.row.updatedAt?.getTime() ?? 0) - (a.row.updatedAt?.getTime() ?? 0)), [cases]);
  const draft = first && drafts.get(first.id);
  const pages = useMemo(() => {
    if (!draft || !cases || !profile) return null;
    const made = composeBook(draft, bookCasesOf(draft, id => { const m = cases.find(c => c.row.id === id); return m?.content ? { specialty: m.row.specialty, content: m.content } : undefined; }, profile), profile);
    return draft.design.blurEyes ? coverEyes(made, draft.eyeCopies).pages : made;
  }, [draft, cases, profile]);

  const add = async () => {
    setAdding(true); setError(null);
    try { const { caseId } = await createCase(); navigate(`/app/cases/${caseId}`); }
    catch (e) { setError(fnMessage(e, 'Could not create a case.')); setAdding(false); }
  };

  const ready = books && cases && profile;
  const path = ready ? pathOf({
    hasProfile: !!profile.fullName, books, opens: firstLive ? (opens?.id === firstLive ? opens.n : null) : 0, pages: pages?.length ?? null,
    cases: cases.map(c => ({ photos: c.content?.stages.reduce((n, s) => n + s.photos.length, 0) ?? 0 })),
  }) : null;

  return (
    <div className="ov">
      <section className="ov-band">
        <div className="ov-say">
          {path ? <NextStep path={path} name={profile!.fullName} opens={opens?.n ?? 0} firstCase={sorted[0]?.row.id} adding={adding} onAdd={add} />
            : failed ? <><h1>Your work could not be loaded</h1><p>Check your connection, then try again.</p><div className="ov-btns"><button className="btn ov-main" onClick={load}>Try again</button></div></>
            : <><h1>Welcome back</h1><p role="status">Opening your work…</p></>}
        </div>
        <OpenBook uid={uid} pages={ready && first ? pages : ready ? [] : null} />
      </section>
      {error && <p className="notice error" role="alert" style={{ marginTop: 16 }}>{error}</p>}
      {path && <Steps path={path} />}
      {ready && <div className="ov-lists">
        <section>
          <div className="ov-head"><h2>Portfolios</h2><Go to="/app/portfolios?new=1">Create portfolio</Go></div>
          {books.length === 0 ? <p className="ov-none">No portfolios yet.</p> : <ul>
            {books.slice(0, ROWS).map(b => {
              const [text, ok] = !hasContent(b) ? ['No cases in it yet', false] : !b.activeVersion ? ['Draft', true] : b.hasUnpublishedChanges ? ['Changes waiting', false] : ['Published', true];
              return <li key={b.id}><Go to={bookUrl(b.id)}><i className="ov-spine" style={{ background: drafts.get(b.id)?.design.accent }} /><b>{titleOf(b)}</b><span className={ok ? '' : 'todo'}>{text}</span></Go></li>;
            })}
          </ul>}
          {books.length > ROWS && <Go to="/app/portfolios" className="ov-all">See all {books.length} portfolios</Go>}
        </section>
        <section>
          <div className="ov-head"><h2>Cases</h2><button className="linkish" disabled={adding} onClick={add}>{adding ? 'Creating…' : 'Add case'}</button></div>
          {sorted.length === 0 ? <p className="ov-none">No cases yet.</p> : <ul>
            {sorted.slice(0, ROWS).map(({ row, content }) => {
              const s = caseStatus(row, content), all = content?.stages.flatMap(x => x.photos) ?? [];
              const photo = content?.stages[content.stages.length - 1]?.photos[0] ?? all[0];
              return <li key={row.id}><Go to={`/app/cases/${row.id}`}><i className="ov-pic">{photo && <Thumb uid={uid} assetId={photo.assetId} alt="" edit={photo.edit} />}</i><b>{content?.title || 'Untitled case'}</b><span className={s.ok ? '' : 'todo'}>{s.text}</span></Go></li>;
            })}
          </ul>}
          {sorted.length > ROWS && <Go to="/app/cases" className="ov-all">See all {sorted.length} cases</Go>}
        </section>
      </div>}
    </div>
  );
}

function NextStep({ path: { next, book }, name, opens, firstCase, adding, onAdd }: { path: Path; name: string; opens: number; firstCase: string | undefined; adding: boolean; onAdd: () => void }) {
  const say = (title: string, text: string, main: ReactNode, second?: ReactNode) => <><h1>{title}</h1><p>{text}</p><div className="ov-btns">{main}{second}</div></>;
  const link = (to: string, label: string) => <Go to={to} className="btn ov-main">{label}</Go>;
  const also = (to: string, label: string) => <Go to={to} className="btn ov-also">{label}</Go>;
  const edit = book && also(bookUrl(book.id), 'Continue editing');
  switch (next) {
    case 'profile': return say('Welcome. Start with your profile', 'Your name, title and qualifications appear in every portfolio you make.', link('/app/profile', 'Fill in your profile'));
    case 'cases': return firstCase
      ? say('Add photos to your first case', 'Drop or paste the photographs. They are encrypted on this computer and sorted by view.', link(`/app/cases/${firstCase}`, 'Open the case'))
      : say(`Welcome${name ? `, ${name}` : ''}. Start with your first case`, 'Drop or paste its photographs. They are encrypted on this computer and sorted by view.',
        <button className="btn ov-main" disabled={adding} onClick={onAdd}>{adding ? 'Creating…' : 'Add your first case'}</button>, also('/app/portfolios', 'Use a PDF instead'));
    case 'portfolio': return book
      ? say('Put your cases in the book', `${titleOf(book)} is empty. Choose the cases it should show, and the pages are laid out for you.`, link(bookUrl(book.id, 'cases'), 'Choose cases'))
      : say('Turn your cases into a portfolio', 'Choose a type and a title. Your profile and cases fill the pages, and you decide what to show.', link('/app/portfolios?new=1', 'Make a portfolio'));
    case 'publish': return say('One step from a portfolio you can send',
      `Publish ${book!.activeVersion ? 'the latest changes to ' : ''}${titleOf(book!)}, then share it with a clinic, a university or a patient.`, link(bookUrl(book!.id, 'publish'), 'Review and publish'), edit);
    case 'share': return say('Your portfolio is ready to send', `${titleOf(book!)} is published and up to date. Share its link or QR code with a clinic, a university or a patient.`, link(bookUrl(book!.id, 'publish'), 'Share it'), edit);
    default: return say(`Opened ${opens === 1 ? 'once' : `${opens} times`} in the last 30 days`, `${titleOf(book!)} is published and up to date.`, link(bookUrl(book!.id, 'publish'), 'Share it again'), also('/app/analytics', 'See analytics'));
  }
}

function Steps({ path: { steps, book } }: { path: Path }) {
  const to: Record<StepId, string> = {
    profile: '/app/profile', cases: '/app/cases',
    portfolio: book ? bookUrl(book.id) : '/app/portfolios?new=1',
    publish: book ? bookUrl(book.id, 'publish') : '/app/portfolios', share: book ? bookUrl(book.id, 'publish') : '/app/portfolios',
  };
  return (
    <ol className="ov-path" aria-label="From profile to sharing">
      {steps.map((s, i) => (
        <li key={s.id} className={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
          <Go to={to[s.id]}><i aria-hidden="true">{s.state === 'done' ? <svg viewBox="0 0 16 16"><path d="M3.5 8.4l3 3 6-6.6" /></svg> : i + 1}</i><b>{s.name}</b><span>{s.note}</span></Go>
        </li>
      ))}
    </ol>
  );
}

type Shot = { assetId: string; edit?: PhotoEdit; name: string };
/** The two photos the banner's book lies open at: a facing Before and After (faces first), or a PDF's first pages. */
function spreadOf(pages: BookPage[]): [Shot, Shot] | null {
  const sheets = pages.filter(p => p.kind === 'sheet');
  if (sheets.length > 1) { const [a, b] = sheets.length > 2 ? [sheets[1]!, sheets[2]!] : [sheets[0]!, sheets[1]!]; return [{ assetId: a.assetId, name: '' }, { assetId: b.assetId, name: '' }]; }
  let found: [Shot, Shot] | null = null;
  for (const [i, l] of pages.entries()) {
    const r = pages[i + 1];
    if (l.kind !== 'photos') continue;
    const facing = l.pair === 'before' && r?.kind === 'photos' && r.pair === 'after' ? r : null;
    if (!facing && !l.labels) continue;
    const names = facing ? [l.title, facing.title] : l.labels!.map(x => x.text);
    for (const [k, a] of l.cells.entries()) {
      const b = facing ? facing.cells[k] : a.side === 0 ? l.cells.find(c => c.side === 1 && c.slot === a.slot) : undefined;
      if (!a.assetId || !b?.assetId) continue;
      const pair: [Shot, Shot] = [{ assetId: a.assetId, edit: a.edit, name: names[0]! }, { assetId: b.assetId, edit: b.edit, name: names[1]! }];
      if (a.group === 'extra-oral' && b.group === 'extra-oral') return pair;
      found ??= pair;
    }
  }
  return found;
}

/** pages: null while they are still being read (the pages stay blank); drawn portraits when the book has no pair to show. */
function OpenBook({ uid, pages }: { uid: string; pages: BookPage[] | null }) {
  const shots = useMemo(() => pages && spreadOf(pages), [pages]);
  const sheet = !!shots && !shots[0].name;
  return (
    <div className="ov-book" aria-hidden="true">
      {[0, 1].map(i => (
        <div key={i} className={`ov-page${sheet ? ' sheet' : ''}`}>
          {!sheet && <b>{shots?.[i]!.name ?? (i ? 'After' : 'Before')}</b>}
          <div className="ov-photo">{shots ? <Thumb uid={uid} assetId={shots[i]!.assetId} alt="" edit={shots[i]!.edit} /> : pages && <Drawn happy={i === 1} />}</div>
          {!sheet && <><u /><s /><s /></>}
        </div>
      ))}
      <em />
    </div>
  );
}

function Drawn({ happy }: { happy: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, x = c?.getContext('2d');
    if (!c || !x) return;
    const k = c.width / PORTRAIT.w;
    x.setTransform(k, 0, 0, k, 0, -PORTRAIT.h * k * .08);
    portrait(x, 'b', happy);
  }, [happy]);
  return <canvas ref={ref} width={450} height={552} />;
}

/** The plan at the foot of the side menu: cases used out of the plan's number, and storage. */
export function PlanMeter({ uid, isAdmin }: { uid: string; isAdmin: boolean }) {
  const [use, setUse] = useState<{ cases: number; mb: number } | null>(null), [plan, setPlan] = useState<{ id: string; max: number | null } | null>(null);
  useEffect(() => onSnapshot(doc(db, 'usage', uid), d => setUse({ cases: Number(d.get('cases') ?? 0), mb: Number(d.get('storageBytes') ?? 0) / 1048576 }), () => undefined), [uid]);
  useEffect(() => {
    let live = true;
    (async () => {
      const id = String((await getDoc(doc(db, 'subscriptions', uid)).catch(() => null))?.get('planId') ?? 'free');
      const max = Number((await getDoc(doc(db, 'plans', id)).catch(() => null))?.get('maxCases') ?? (id === 'free' ? 5 : 0));   // 5: the free plan's default in functions/src/plans.ts
      if (live) setPlan({ id, max: max || null });
    })();
    return () => { live = false; };
  }, [uid]);
  if (!use || !plan) return null;
  const max = isAdmin ? null : plan.max, size = use.mb >= 1024 ? `${(use.mb / 1024).toFixed(1)} GB` : use.mb > 0 && use.mb < 1 ? 'under 1 MB' : `${Math.round(use.mb)} MB`;
  return (
    <div className="plan-meter">
      <b>{isAdmin ? 'Admin, no limits' : `${plan.id[0]!.toUpperCase()}${plan.id.slice(1)} plan`}</b>
      <span>{max ? `${use.cases} of ${max} cases` : `${use.cases} case${use.cases === 1 ? '' : 's'}`}, {size} used</span>
      {max && <i><u style={{ width: `${Math.min(100, use.cases / max * 100)}%` }} /></i>}
    </div>
  );
}

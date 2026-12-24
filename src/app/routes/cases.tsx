import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { CONSENT_DECLARATION, SPECIALTIES } from '../../shared/config';
import { CASE_TEXT_LIMITS as L, caseAssetIds, newStageId, sealCase, type CaseContent, type CasePhoto } from '../../shared/cases';
import { GROUP_NAMES, LABEL_GROUP, OTHER, classifyUpright, type Group } from '../../organizer';
import { automaticIds, caseChanged, leaveAutomatic, listPortfolios, seenPortfolios, syncAutomatic, type PortfolioRow } from '../lib/portfolios';

/** What the dentist sees and sets. The organizer's detailed view stays hidden and drives layout and pairing. */
const GROUPS: [Group, string][] = [['extra-oral', 'Extra-oral'], ['intra-oral', 'Intra-oral'], ['x-ray', 'Radiograph']];
import { addCovered, addPhoto, createCase, deleteCase, duplicateCase, editedUrl, listCases, loadCase, rememberCase, seenCase, seenCases, watchOriginals, type CaseRow } from '../lib/cases';
import { navigate } from '../lib/router';
import { cleanEdit, editFilter, editKey, NO_EDIT, type PhotoEdit } from '../../shared/edit';
import { PhotoEditor, turnCrop } from './photo-editor';
import { cleanMasked, type Mask, type Masked } from '../../shared/privacy';
import { fnMessage } from '../lib/errors';
import type { Session } from '../lib/auth';

type SignedIn = Extract<Session, { status: 'signed-in' }>;
const LABEL_ORDER = [...Object.keys(LABEL_GROUP), OTHER];

export function Thumb({ uid, assetId, alt, edit, size = 'thumb' }: { uid: string; assetId: string; alt: string; edit?: PhotoEdit; size?: 'thumb' | 'view' }) {
  const [src, setSrc] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const ek = editKey(edit);
  useEffect(() => {
    let live = true;
    editedUrl(uid, assetId, size, edit).then(u => live && setSrc(u), () => live && setFailed(true));
    return () => { live = false; };
  }, [uid, assetId, ek, size]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (failed) return <div className="thumb missing" title="This photo could not be opened">!</div>;
  return src ? <img className="thumb" src={src} alt={alt} draggable={false} style={{ filter: editFilter(edit) || undefined }} /> : <div className="thumb loading" />;
}

// ───────────────────────────── Case Library ─────────────────────────────

export function CaseLibrary({ session }: { session: SignedIn }) {
  const uid = session.user.uid;
  const [items, setItems] = useState<{ row: CaseRow; content: CaseContent | null }[] | null>(() => seenCases(uid));
  const [q, setQ] = useState(''), [spec, setSpec] = useState(''), [sort, setSort] = useState<'new' | 'old' | 'title'>('new');
  const [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const reload = useCallback(() => listCases(uid).then(setItems, () => setError('Could not load your cases. Check your connection.')), [uid]);
  useEffect(() => {
    // Show what this session (or browser) already has at once, then quietly refresh from the server.
    let live = true;
    if (!seenCases(uid)) listCases(uid, true).then(r => { if (live && r.length) setItems(cur => cur ?? r); }, () => undefined);
    void reload();
    return () => { live = false; };
  }, [reload, uid]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (items ?? [])
      .filter(({ row, content }) => (!spec || row.specialty === spec)
        && (!needle || [content?.title, row.specialty, ...(content?.tags ?? [])].some(t => t?.toLowerCase().includes(needle))))
      .sort((a, b) => sort === 'title' ? (a.content?.title || '').localeCompare(b.content?.title || '')
        : ((b.row.updatedAt?.getTime() ?? 0) - (a.row.updatedAt?.getTime() ?? 0)) * (sort === 'new' ? 1 : -1));
  }, [items, q, spec, sort]);

  const add = async () => {
    setBusy(true); setError(null);
    try { const { caseId } = await createCase(); navigate(`/app/cases/${caseId}`); }
    catch (e) { setError(fnMessage(e, 'Could not create a case. Try again.')); setBusy(false); }
  };
  const [copying, setCopying] = useState<string | null>(null);
  const duplicate = async (id: string) => {
    setError(null); setCopying(id);
    try { await duplicateCase(id); await reload(); }
    catch (e) { setError(fnMessage(e, 'Could not duplicate this case.')); }
    finally { setCopying(null); }
  };
  const remove = async (id: string) => {
    setError(null);
    try { await leaveAutomatic(uid, id); await deleteCase(id); setConfirmDelete(null); await reload(); }
    catch (e) { setError(fnMessage(e, 'Could not delete this case.')); setConfirmDelete(null); }
  };

  // Which portfolios use each case, for the "Used in" column and the delete guard.
  const [books, setBooks] = useState<PortfolioRow[] | null>(() => seenPortfolios(uid));
  const [auto, setAuto] = useState<Set<string>>(() => new Set());   // portfolios that take new cases by themselves
  useEffect(() => { listPortfolios(uid).then(r => { setBooks(r); return automaticIds(uid); }).then(setAuto, () => undefined); }, [uid]);
  const usedIn = useMemo(() => {
    const m = new Map<string, PortfolioRow[]>();
    for (const b of books ?? []) for (const id of b.caseIds) m.set(id, [...(m.get(id) ?? []), b]);
    return m;
  }, [books]);
  const [selected, setSelected] = useState<string | null>(null);
  const current = shown.find(i => i.row.id === selected) ?? shown[0] ?? null;
  const open = (id: string) => navigate(`/app/cases/${id}`);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const at = shown.findIndex(i => i.row.id === current?.row.id), next = shown[at + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) { setSelected(next.row.id); document.getElementById(`cl-${next.row.id}`)?.focus(); }
  };

  return (<>
    <header className="page-head cl-head">
      <div><p className="eyebrow">Encrypted on this device</p><h1>Case Library</h1></div>
      <div className="spacer" />
      {items && items.length > 0 && <>
        <input className="input cl-search" type="search" placeholder="Search title, tag or specialty" value={q} onChange={e => setQ(e.target.value)} aria-label="Search cases" />
        <select className="input cl-filter" value={spec} onChange={e => setSpec(e.target.value)} aria-label="Specialty">
          <option value="">All specialties</option>{SPECIALTIES.map(s => <option key={s}>{s}</option>)}
        </select>
        <select className="input cl-filter" value={sort} onChange={e => setSort(e.target.value as typeof sort)} aria-label="Sort">
          <option value="new">Recently updated</option><option value="old">Oldest first</option><option value="title">Title A–Z</option>
        </select>
      </>}
      <button className="btn primary" onClick={add} disabled={busy}>{busy ? 'Creating…' : 'New case'}</button>
    </header>
    {error && <p className="notice error" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
    {items === null ? <p className="muted">Decrypting your cases…</p> : items.length === 0 ? (
      <div className="empty"><h2 className="h3">No cases yet</h2><p className="small" style={{ marginTop: 8 }}>Create a case, then drop or paste its photographs. They are encrypted before upload.</p></div>
    ) : (
      <div className="workbench">
        <section className="cl-list" aria-label="Cases">
          <div className="cl-cols" aria-hidden="true"><span>Before · After</span><span>Case</span><span>Photos</span><span>Used in</span><span>Ready to publish</span></div>
          {shown.length === 0 && <p className="small muted" style={{ padding: '16px 24px' }}>No case matches. <button className="linkish" onClick={() => { setQ(''); setSpec(''); }}>Clear the search</button></p>}
          <div role="listbox" aria-label="Cases" onKeyDown={onKey}>
            {shown.map(item => {
              const { row, content } = item;
              const r = readiness(item), sel = current?.row.id === row.id, uses = usedIn.get(row.id) ?? [];
              const photos = content?.stages.reduce((n, st) => n + st.photos.length, 0) ?? 0;
              const before = content?.stages[0]?.photos[0], after = content && content.stages.length > 1 ? content.stages[content.stages.length - 1]!.photos[0] : undefined;
              return (
                <div key={row.id} id={`cl-${row.id}`} role="option" aria-selected={sel} tabIndex={sel ? 0 : -1}
                  className={`cl-row${sel ? ' on' : ''}`} onClick={() => setSelected(row.id)} onDoubleClick={() => open(row.id)}
                  onKeyDown={e => { if (e.key === 'Enter') open(row.id); }}>
                  <div className="cl-pair">
                    {before ? <Thumb uid={uid} assetId={before.assetId} alt="" edit={before.edit} /> : <span className="cl-none" />}
                    {after ? <Thumb uid={uid} assetId={after.assetId} alt="" edit={after.edit} /> : <span className="cl-none" title="No After photos yet" />}
                  </div>
                  <div className="cl-title">
                    <h2 className="h3">{content ? content.title || 'Untitled case' : 'Cannot be decrypted'}</h2>
                    <p className="small muted">{[row.specialty, row.updatedAt && `updated ${row.updatedAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="small">{photos}</span>
                  <span className="small">{uses.length ? `${uses.length} book${uses.length === 1 ? '' : 's'}` : '–'}</span>
                  <div className="cl-ready" aria-label={`${r.pct}% ready to publish`}>
                    <div className="cl-bar"><div className={r.pct >= 80 ? 'good' : 'warn'} style={{ width: `${r.pct}%` }} /></div>
                    <span className="small">{r.pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        {current && <CasePreview key={current.row.id} uid={uid} item={current} uses={usedIn.get(current.row.id) ?? []} books={books ?? []} auto={auto}
          onOpen={() => open(current.row.id)} copying={copying === current.row.id} onDuplicate={() => duplicate(current.row.id)}
          confirming={confirmDelete === current.row.id} onAskDelete={() => setConfirmDelete(current.row.id)} onCancelDelete={() => setConfirmDelete(null)}
          onDelete={() => remove(current.row.id)} />}
      </div>
    )}
  </>);
}

/** How close a case is to a good published spread: title, consent, Before and After photos, matching types. */
export function readiness({ row, content }: { row: CaseRow; content: CaseContent | null }) {
  const todo: string[] = [];
  if (!content) return { pct: 0, todo: ['This case cannot be decrypted on this device.'] };
  const first = content.stages[0], last = content.stages.length > 1 ? content.stages[content.stages.length - 1] : undefined;
  if (!content.title.trim()) todo.push('Give the case a title.');
  if (!first?.photos.length) todo.push(`Add ${first?.name || 'Before'} photos.`);
  if (!last?.photos.length) todo.push(`Add ${last?.name || 'After'} photos.`);
  if (!row.consentId) todo.push('Confirm patient consent (save the case once).');
  if (first?.photos.length && last?.photos.length) {
    const gap = SET_ROWS.map(([g, name]) => [name, count(first.photos, g), count(last.photos, g)] as const).find(([, b, a]) => b !== a);
    if (gap) todo.push(`${gap[0]}: ${gap[1]} ${first.name || 'Before'}, ${gap[2]} ${last.name || 'After'}. Match them so every photo has a partner.`);
  }
  return { pct: Math.round(((5 - Math.min(5, todo.length)) / 5) * 100), todo };
}
const count = (photos: CasePhoto[], group: string) => photos.filter(p => p.group === group).length;
/** Photo types for the Photo set table, with photos the organizer could not sort shown on their own row. */
const SET_ROWS: [string, string][] = [...Object.entries(GROUP_NAMES), ['other', 'Not sorted']];

function CasePreview({ uid, item, uses, books, auto, onOpen, copying, onDuplicate, confirming, onAskDelete, onCancelDelete, onDelete }: {
  uid: string; item: { row: CaseRow; content: CaseContent | null }; uses: PortfolioRow[]; books: PortfolioRow[]; auto: Set<string>;
  onOpen: () => void; copying: boolean; onDuplicate: () => void; confirming: boolean; onAskDelete: () => void; onCancelDelete: () => void; onDelete: () => void;
}) {
  const { row, content } = item;
  const stages = content?.stages ?? [];
  const first = stages[0], last = stages.length > 1 ? stages[stages.length - 1] : undefined;
  const [show, setShow] = useState<'before' | 'after' | 'both'>('before');
  const [pick, setPick] = useState(0);
  const [adding, setAdding] = useState(false);
  const r = readiness(item);
  const stage = show === 'after' ? last : first;
  const big = stage?.photos[Math.min(pick, (stage?.photos.length ?? 1) - 1)];
  const pair = show === 'both' ? [first?.photos[pick] ?? first?.photos[0], last?.photos[pick] ?? last?.photos[0]] : null;
  const holding = uses.filter(b => !auto.has(b.id));   // an automatic portfolio lets go of a deleted case by itself
  const targets = books.filter(b => !b.caseIds.includes(row.id) && !b.fromPdf);
  return (
    <aside className="cl-preview" aria-label="Selected case">
      <div>
        <p className="eyebrow">{[row.specialty, content?.duration].filter(Boolean).join(' · ') || 'Case'}</p>
        <h2 className="cl-preview-title">{content ? content.title || 'Untitled case' : 'Cannot be decrypted'}</h2>
      </div>
      {content && <>
        <div className="seg" role="group" aria-label="Show">
          {([['before', first?.name || 'Before'], ['after', last?.name || 'After'], ['both', 'Side by side']] as const).map(([k, name]) => (
            <button key={k} type="button" aria-pressed={show === k} onClick={() => { setShow(k); setPick(0); }} disabled={k !== 'before' && !last}>{name}</button>
          ))}
        </div>
        <div className={`cl-stage${pair ? ' two' : ''}`}>
          {pair ? pair.map((p, i) => p ? <Thumb key={i} uid={uid} assetId={p.assetId} alt="" edit={p.edit} /> : <span key={i} className="cl-none">No photo</span>)
            : big ? <Thumb uid={uid} assetId={big.assetId} alt="" edit={big.edit} /> : <span className="cl-none">No photos yet</span>}
          {!pair && big && <span className="cl-cap">{GROUP_NAMES[big.group] ?? 'Not sorted'} · {stage?.name}</span>}
        </div>
        {!pair && stage && stage.photos.length > 1 && <div className="cl-strip" role="group" aria-label={`${stage.name} photos`}>
          {stage.photos.map((p, i) => <button key={i} type="button" className={i === pick ? 'on' : ''} aria-label={`Photo ${i + 1}`} aria-pressed={i === pick} onClick={() => setPick(i)}><Thumb uid={uid} assetId={p.assetId} alt="" edit={p.edit} /></button>)}
        </div>}
        <div>
          <p className="eyebrow">Photo set</p>
          <table className="cl-matrix">
            <thead><tr><th scope="col"><span className="sr-only">Type</span></th>{stages.map(st => <th key={st.id} scope="col">{st.name}</th>)}</tr></thead>
            <tbody>{SET_ROWS.map(([g, name]) => {
              const counts = stages.map(st => count(st.photos, g));
              if (counts.every(n => n === 0)) return null;
              const want = Math.max(count(first?.photos ?? [], g), count(last?.photos ?? [], g));
              return <tr key={g}><th scope="row">{name}</th>{counts.map((n, i) => {
                const pairStage = i === 0 || i === stages.length - 1;
                return <td key={i}><span className={n === 0 && pairStage ? 'miss' : pairStage && n < want ? 'short' : 'ok'}>{n === 0 ? (pairStage ? 'Add' : '–') : n}</span></td>;
              })}</tr>;
            })}</tbody>
          </table>
        </div>
        {r.todo.length > 0 ? <p className="cl-hint">{r.todo[0]}</p> : <p className="cl-ok">Ready to publish.</p>}
        <p className="small muted">{uses.length ? `In ${uses.map(b => b.title || 'Untitled portfolio').join(', ')}.` : 'Not in any portfolio yet.'}</p>
      </>}
      <div className="cl-actions">
        <button className="btn" onClick={onOpen}>Open case</button>
        {content && <button className="btn primary" onClick={() => setAdding(a => !a)} aria-expanded={adding} disabled={!targets.length && !books.length}>Add to portfolio</button>}
      </div>
      {adding && <div className="cl-add" role="group" aria-label="Add to which portfolio">
        {targets.length ? targets.map(b => <button key={b.id} className="btn ghost block" onClick={() => navigate(`/app/portfolios/${b.id}?add=${row.id}`)}>{b.title || 'Untitled portfolio'}</button>)
          : <p className="small muted">{books.length ? 'This case is already in all your portfolios.' : 'Create a portfolio first in My Portfolios.'}</p>}
      </div>}
      <div className="cl-more">
        {content && <button className="btn ghost small" onClick={onDuplicate} disabled={copying}>{copying ? 'Duplicating…' : 'Duplicate'}</button>}
        {confirming
          ? <><span className="small muted">{holding.length ? 'Remove it from its portfolios first.' : uses.length ? 'Delete this case? It also leaves your automatic portfolio.' : 'Delete this case?'}</span>{!holding.length && <button className="btn danger small" onClick={onDelete}>Delete</button>}<button className="btn ghost small" onClick={onCancelDelete}>{holding.length ? 'OK' : 'Keep'}</button></>
          : <button className="btn ghost small" onClick={onAskDelete}>Delete…</button>}
      </div>
    </aside>
  );
}

// ───────────────────────────── Case Builder ─────────────────────────────

interface Upload { key: number; name: string; stageId: string; progress: number; preview?: string; error?: string; file: File }

export function CaseBuilder({ session, caseId }: { session: SignedIn; caseId: string }) {
  const uid = session.user.uid;
  const [loaded, setLoaded] = useState<{ row: CaseRow; ck: CryptoKey } | null>(() => seenCase(caseId));
  const [c, setC] = useState<CaseContent | null>(() => seenCase(caseId)?.content ?? null);
  const [specialty, setSpecialty] = useState(() => seenCase(caseId)?.row.specialty ?? '');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'consent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [editing, setEditing] = useState<{ stageId: string; i: number } | null>(null);
  const [organizerNote, setOrganizerNote] = useState<string | null>(null);
  const [consentTicked, setConsentTicked] = useState(false);
  const activeStage = useRef<string | null>(null);
  const queue = useRef(Promise.resolve());
  const uploadSeq = useRef(0);

  useEffect(() => {
    let live = true;
    const seen = seenCase(caseId);
    if (seen) { setLoaded(seen); setC(seen.content); setSpecialty(seen.row.specialty); activeStage.current = seen.content.stages[0]?.id ?? null; return; }
    loadCase(caseId).then(r => {
      if (!live) return;
      setLoaded({ row: r.row, ck: r.ck }); setC(r.content); setSpecialty(r.row.specialty);
      activeStage.current = r.content.stages[0]?.id ?? null;
    }, e => live && setLoadError((e as Error).message === 'not-found' ? 'This case does not exist or was deleted.' : 'This case could not be opened.'));
    return () => { live = false; };
  }, [caseId]);

  const [originalsLeft, setOriginalsLeft] = useState(0);
  useEffect(() => watchOriginals(setOriginalsLeft), []);
  useEffect(() => {
    if (!dirty && !originalsLeft && !uploads.some(u => u.progress < 1 && !u.error)) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener('beforeunload', h); return () => removeEventListener('beforeunload', h);
  }, [dirty, uploads, originalsLeft]);

  // Save the editor: the edit applies at once; new or changed covers make a new covered copy first.
  const [covering, setCovering] = useState(0);
  const savePhotoEdit = async (stageId: string, was: string, ph: CasePhoto, e: PhotoEdit | undefined, masks: Mask[]) => {
    const put = (p: Partial<CasePhoto> & { masked?: Masked | undefined }) => editStage(stageId, s => ({ ...s, photos: s.photos.map(x => {
      if (x.assetId !== was) return x;
      const { edit: _e, masked: _m, ...rest } = { ...x, ...p };
      return { ...rest, ...(e ? { edit: e } : {}), ...(p.masked ? { masked: p.masked } : {}) };
    }) }));
    const from = ph.masked?.from ?? ph.assetId;
    if (!masks.length) return put({ assetId: from, masked: undefined });
    if (ph.masked && JSON.stringify(ph.masked.masks) === JSON.stringify(masks)) return put({ masked: ph.masked });
    setCovering(n => n + 1); setError(null);
    try {
      const made = await addCovered(uid, from, masks);
      put({ assetId: made.assetId, masked: cleanMasked({ from, masks }), w: made.w, h: made.h });
    } catch (err) {
      setError(fnMessage(err, 'The covered copy could not be saved: the connection dropped. Try again.'));
    } finally { setCovering(n => n - 1); }
  };

  const edit = (f: (x: CaseContent) => CaseContent) => { setC(x => x && f(x)); setDirty(true); setState('idle'); };
  const editStage = (id: string, f: (s: CaseContent['stages'][number]) => CaseContent['stages'][number]) =>
    edit(x => ({ ...x, stages: x.stages.map(s => s.id === id ? f(s) : s) }));

  // Photos: process (2 at a time) → preview → sort and turn upright → encrypt and upload (3 at a time).
  // Photos join the stage in the order they were added, whatever order they finish in.
  // replace: the photo (by asset id) that the first file takes the place of, keeping its place, type and view.
  const addFiles = useCallback((files: File[], stageId: string, replace?: string) => {
    const images = files.filter(f => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name)).slice(0, replace ? 1 : undefined);
    for (const file of images) {
      const key = ++uploadSeq.current;
      setUploads(u => [...u, { key, name: file.name || 'Pasted image', stageId, progress: 0, file }]);
      const set = (p: Partial<Upload>) => setUploads(u => u.map(x => x.key === key ? { ...x, ...p } : x));
      // The organizer sorts the photo and turns it upright (if clearly needed) before it is uploaded.
      let sorted: { label: string; sortedBy: CasePhoto['sortedBy'] } = { label: OTHER, sortedBy: 'none' };
      const work = addPhoto(uid, file, f => set({ progress: Math.min(0.99, f) }), (_photo, preview) => set({ preview }),
        photo => classifyUpright(new Blob([photo.thumb.bytes as BlobPart], { type: photo.thumb.mime })).then(r => {
          sorted = { label: r.decision.label, sortedBy: 'model' };
          return r.turn;
        }, e => {
          setOrganizerNote(`${(e as Error).message} Label photos by hand for now.`);
          return 0 as const;
        }));
      work.catch(() => undefined);
      queue.current = queue.current.then(async () => {
        try {
          const { assetId, photo } = await work;
          const { label, sortedBy } = sorted;
          const entry: CasePhoto = { assetId, label, group: LABEL_GROUP[label] ?? 'other', sortedBy, w: photo.view.w, h: photo.view.h };
          editStage(stageId, s => {
            const at = replace ? s.photos.findIndex(p => p.assetId === replace) : -1;
            if (at < 0) return { ...s, photos: [...s.photos, entry].slice(0, L.photosPerStage) };
            // A replacement keeps a type or view the dentist set by hand; edits and covers belonged to the old photo.
            const old = s.photos[at]!, kept = old.sortedBy === 'manual' ? { label: old.label, group: old.group, sortedBy: old.sortedBy } : {};
            return { ...s, photos: s.photos.map((p, k) => k === at ? { ...entry, ...kept } : p) };
          });
          setUploads(u => u.filter(x => x.key !== key));
        } catch (e) {
          set({ error: fnMessage(e, 'Upload failed: the connection dropped.') });
        }
      });
    }
  }, [uid]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter(f => f.type.startsWith('image/'));
      if (!files.length || !activeStage.current) return;
      e.preventDefault(); addFiles(files, activeStage.current);
    };
    addEventListener('paste', onPaste); return () => removeEventListener('paste', onPaste);
  }, [addFiles]);

  if (loadError) return (<><header className="page-head"><h1>Case</h1></header><p className="notice error">{loadError}</p><p style={{ marginTop: 16 }}><BackLink /></p></>);
  if (!c || !loaded) return <p className="muted">Decrypting case…</p>;

  const busyUploading = uploads.some(u => u.progress < 1 && !u.error) || covering > 0;
  // A covered copy is consented when the photo it was made from is.
  const coveredFrom = new Map(c.stages.flatMap(s => s.photos).flatMap(p => p.masked ? [[p.assetId, p.masked.from] as const] : []));
  const consented = (id: string): boolean => (loaded.row.assetIds.includes(id) && !!loaded.row.consentId) || (coveredFrom.has(id) && consented(coveredFrom.get(id)!));
  const addedSinceSave = caseAssetIds(c).filter(id => !loaded.row.assetIds.includes(id) && !consented(id));
  const needsConsent = addedSinceSave.length > 0 || (!loaded.row.consentId && caseAssetIds(c).length > 0);

  const save = async (withConsent: boolean) => {
    setError(null);
    if (needsConsent && !withConsent) { setConsentTicked(false); return setState('consent'); }
    setState('saving');
    try {
      const assetIds = caseAssetIds(c);
      let { contentVersion, consentId } = loaded.row;
      if (needsConsent) {
        contentVersion += 1;
        const ref = await addDoc(collection(db, 'consents'), { uid, kind: 'case', caseId, declarationVersion: CONSENT_DECLARATION.version, contentVersion, accepted: true, acceptedAt: serverTimestamp() });
        consentId = ref.id;
      }
      const enc = await sealCase(loaded.ck, caseId, c);
      await updateDoc(doc(db, 'cases', caseId), { enc, specialty, assetIds, contentVersion, consentId, updatedAt: serverTimestamp() });
      const row = { ...loaded.row, assetIds, contentVersion, consentId, specialty, enc, updatedAt: new Date() };
      setLoaded({ ...loaded, row }); rememberCase({ row, ck: loaded.ck, content: c });
      setDirty(false); setState('saved');
      void syncAutomatic(uid).then(() => caseChanged(uid, caseId)).catch(() => undefined);
    } catch { setError('Could not save. Check your connection and try again.'); setState('idle'); }
  };



  const movePhoto = (stageId: string, i: number, dir: -1 | 1) => editStage(stageId, s => {
    const p = [...s.photos], j = i + dir;
    if (j < 0 || j >= p.length) return s;
    [p[i], p[j]] = [p[j]!, p[i]!]; return { ...s, photos: p };
  });
  const toStage = (from: string, i: number, to: string) => edit(x => {
    const photo = x.stages.find(s => s.id === from)!.photos[i]!;
    return { ...x, stages: x.stages.map(s => s.id === from ? { ...s, photos: s.photos.filter((_, k) => k !== i) } : s.id === to ? { ...s, photos: [...s.photos, photo] } : s) };
  });
  const arrange = (stageId: string) => editStage(stageId, s => ({ ...s, photos: [...s.photos].sort((a, b) => LABEL_ORDER.indexOf(a.label) - LABEL_ORDER.indexOf(b.label)) }));
  const moveStage = (i: number, dir: -1 | 1) => edit(x => {
    const st = [...x.stages], j = i + dir;
    if (j < 0 || j >= st.length) return x;
    [st[i], st[j]] = [st[j]!, st[i]!]; return { ...x, stages: st };
  });
  const text = (k: 'summary' | 'diagnosis' | 'treatment' | 'outcome' | 'notes', label: string, hint?: string) => (
    <label className="field"><span>{label}{hint && <em className="faint"> · {hint}</em>}</span>
      <textarea className="input" rows={k === 'notes' ? 4 : 3} maxLength={L[k]} value={c[k]} onChange={e => edit(x => ({ ...x, [k]: e.target.value }))} /></label>
  );

  return (<>
    <header className="page-head">
      <div style={{ flex: 1 }}>
        <p className="eyebrow"><BackLink /></p>
        <h1 className="title-h1"><input className="title-input" placeholder="Untitled case" maxLength={L.title} value={c.title} onChange={e => edit(x => ({ ...x, title: e.target.value }))} aria-label="Case title" /></h1>
      </div>
      <span className="small muted" role="status">{state === 'saving' ? 'Saving…' : state === 'saved' && !dirty ? 'Saved' : dirty ? 'Unsaved changes' : ''}</span>
      <button className="btn primary" disabled={!dirty || state === 'saving' || busyUploading} onClick={() => save(false)} title={busyUploading ? 'Wait for uploads to finish' : undefined}>Save case</button>
    </header>
    <p className="small faint" style={{ margin: '-8px 0 14px' }}>One patient per case. Check every photograph, and the views that automatic sorting chose, before you save: it can get a view or a tooth wrong.</p>

    {state === 'consent' && (
      <div className="card stack consent" role="dialog" aria-label="Patient consent">
        <h2 className="h3">Confirm patient consent</h2>
        <p className="small muted">{addedSinceSave.length} new photo{addedSinceSave.length === 1 ? '' : 's'} in this case. Your confirmation is recorded with this version of the case.</p>
        <label className="check"><input type="checkbox" checked={consentTicked} onChange={e => setConsentTicked(e.target.checked)} /><span>{CONSENT_DECLARATION.text}</span></label>
        <p className="small muted">No form yet? Print the <a href="/patient-consent" target="_blank" rel="noopener">sample patient consent form</a>, in English and Arabic.</p>
        <div className="row"><button className="btn primary" disabled={!consentTicked} onClick={() => save(true)}>Confirm and save</button><button className="btn ghost" onClick={() => setState('idle')}>Cancel</button></div>
      </div>
    )}
    {error && <p className="notice error" role="alert" style={{ marginBottom: 16 }}>{error}</p>}
    {organizerNote && <p className="notice" style={{ marginBottom: 16 }}>{organizerNote}</p>}
    {editing && (() => {
      const ph = c.stages.find(x => x.id === editing.stageId)?.photos[editing.i];
      return ph && <PhotoEditor uid={uid} assetId={ph.assetId} edit={ph.edit} masked={ph.masked} covers onClose={() => setEditing(null)}
        onSave={(edit, masks) => { const at = editing; setEditing(null); void savePhotoEdit(at.stageId, ph.assetId, ph, edit, masks); }} />;
    })()}
    {originalsLeft > 0 && <p className="small faint originals-note" role="status">Saving full-size originals in the background ({originalsLeft} left). You can keep working; keep this tab open until it finishes.</p>}

    <div className="builder">
      <section className="stack">
        {c.stages.map((s, si) => (
          <StageCard key={s.id} uid={uid} stage={s} index={si} count={c.stages.length} stages={c.stages}
            uploads={uploads.filter(u => u.stageId === s.id)}
            onFocus={() => { activeStage.current = s.id; }}
            onFiles={files => addFiles(files, s.id)}
            onRetry={u => { setUploads(x => x.filter(y => y.key !== u.key)); addFiles([u.file], u.stageId); }}
            onDismiss={key => setUploads(x => x.filter(y => y.key !== key))}
            onRename={name => editStage(s.id, x => ({ ...x, name }))}
            onMoveStage={dir => moveStage(si, dir)}
            onRemoveStage={() => edit(x => ({ ...x, stages: x.stages.filter(y => y.id !== s.id) }))}
            onGroup={(i, group) => editStage(s.id, x => ({ ...x, photos: x.photos.map((p, k) => k !== i || p.group === group ? p
              // The detailed view (used for layout and Before/After pairing) stays when it fits the chosen group.
              : { ...p, group, label: LABEL_GROUP[p.label] === group ? p.label : OTHER, sortedBy: 'manual' }) }))}
            onMovePhoto={(i, dir) => movePhoto(s.id, i, dir)}
            onToStage={(i, to) => toStage(s.id, i, to)}
            onRemovePhoto={i => editStage(s.id, x => ({ ...x, photos: x.photos.filter((_, k) => k !== i) }))}
            onReplacePhoto={(i, file) => { const ph = s.photos[i]; if (ph) addFiles([file], s.id, ph.assetId); }}
            onArrange={() => arrange(s.id)}
            onEdit={(i, edit) => editStage(s.id, x => ({ ...x, photos: x.photos.map((p, k) => k !== i ? p : (({ edit: _old, ...rest }) => edit ? { ...rest, edit } : rest)(p)) }))}
            onOpenEditor={i => setEditing({ stageId: s.id, i })} />
        ))}
        {c.stages.length < L.stages && <div><button className="btn" onClick={() => edit(x => ({ ...x, stages: [...x.stages, { id: newStageId(), name: x.stages.length === 1 ? 'After' : 'Progress', photos: [] }] }))}>Add stage</button></div>}
      </section>

      <aside className="stack details" aria-label="Case details">
        <label className="field"><span>Specialty</span>
          <select className="input" value={specialty} onChange={e => { setSpecialty(e.target.value); setDirty(true); setState('idle'); }}>
            <option value="">Choose…</option>{SPECIALTIES.map(s => <option key={s}>{s}</option>)}
          </select></label>
        {text('summary', 'Case overview', 'chief concern, findings')}
        {text('diagnosis', 'Diagnosis')}
        {text('treatment', 'Treatment')}
        <label className="field"><span>Treatment duration</span><input className="input" maxLength={L.duration} value={c.duration} onChange={e => edit(x => ({ ...x, duration: e.target.value }))} placeholder="e.g. 18 months" /></label>
        {text('outcome', 'Outcome')}
        <label className="field"><span>Tags<em className="faint"> · comma separated</em></span>
          <input className="input" defaultValue={c.tags.join(', ')} onBlur={e => edit(x => ({ ...x, tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean).slice(0, L.tags) }))} /></label>
        {text('notes', 'Private notes', 'never published')}
        <p className="small faint">Do not enter patient names or other identifiers. Text and photos are encrypted on this device before saving.</p>
      </aside>
    </div>
  </>);
}

function BackLink() {
  return <a href="/app/cases" onClick={e => { e.preventDefault(); navigate('/app/cases'); }}>← Case Library</a>;
}

interface StageProps {
  uid: string; stage: CaseContent['stages'][number]; index: number; count: number; stages: CaseContent['stages']; uploads: Upload[];
  onFocus: () => void; onFiles: (f: File[]) => void; onRetry: (u: Upload) => void; onDismiss: (key: number) => void; onRename: (n: string) => void; onMoveStage: (d: -1 | 1) => void; onRemoveStage: () => void;
  onGroup: (i: number, g: Group) => void; onMovePhoto: (i: number, d: -1 | 1) => void; onToStage: (i: number, to: string) => void;
  onRemovePhoto: (i: number) => void; onReplacePhoto: (i: number, file: File) => void; onArrange: () => void;
  onEdit: (i: number, e: PhotoEdit | undefined) => void; onOpenEditor: (i: number) => void;
}

function StageCard(p: StageProps) {
  const [over, setOver] = useState(false), [confirmRemove, setConfirmRemove] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null), replaceAt = useRef<number | null>(null);
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); p.onFocus(); p.onFiles(Array.from(e.dataTransfer.files)); };
  return (
    <div className={`card stage${over ? ' over' : ''}`} onFocusCapture={p.onFocus} onMouseDown={p.onFocus}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <div className="row">
        <input className="stage-name" value={p.stage.name} maxLength={L.stageName} onChange={e => p.onRename(e.target.value)} aria-label="Stage name" />
        <span className="small faint">{p.stage.photos.length} photo{p.stage.photos.length === 1 ? '' : 's'}</span>
        <div className="spacer" />
        {p.stage.photos.length > 1 && <button className="btn ghost" onClick={p.onArrange} title="Order photos by view (extra-oral, intra-oral, X-ray)">Arrange by view</button>}
        <button className="btn ghost" disabled={p.index === 0} onClick={() => p.onMoveStage(-1)} aria-label="Move stage up">↑</button>
        <button className="btn ghost" disabled={p.index === p.count - 1} onClick={() => p.onMoveStage(1)} aria-label="Move stage down">↓</button>
        {p.count > 1 && (confirmRemove
          ? <><button className="btn danger" onClick={p.onRemoveStage}>Remove stage</button><button className="btn ghost" onClick={() => setConfirmRemove(false)}>Keep</button></>
          : <button className="btn ghost" onClick={() => p.stage.photos.length ? setConfirmRemove(true) : p.onRemoveStage()}>Remove</button>)}
      </div>
      <div className="photo-grid">
        {p.stage.photos.map((ph, i) => (
          <figure key={ph.assetId + i} className="photo">
            <div className="turn-wrap">
              <button className="thumb-btn" onClick={() => p.onOpenEditor(i)} aria-label="Edit photo" title="Edit: crop, turn, light">
                <Thumb uid={p.uid} assetId={ph.assetId} alt={GROUPS.find(g => g[0] === ph.group)?.[1] ?? 'Photo'} edit={ph.edit} />
              </button>
              <div className="turn">
                <button onClick={() => p.onEdit(i, cleanEdit({ ...NO_EDIT, ...ph.edit, turn: ((ph.edit?.turn ?? 0) + 270) % 360, crop: ph.edit?.crop && turnCrop(ph.edit.crop, false) }))} aria-label="Turn left" title="Turn left">⟲</button>
                <button onClick={() => p.onEdit(i, cleanEdit({ ...NO_EDIT, ...ph.edit, turn: ((ph.edit?.turn ?? 0) + 90) % 360, crop: ph.edit?.crop && turnCrop(ph.edit.crop, true) }))} aria-label="Turn right" title="Turn right">⟳</button>
                <button onClick={() => p.onOpenEditor(i)} aria-label="Edit photo" title="Crop, light, contrast">✎</button>
              </div>
            </div>
            {(() => {
              // One button that toggles through the three types; the organizer's detailed view stays hidden.
              const at = GROUPS.findIndex(g => g[0] === ph.group), next = GROUPS[(at + 1) % GROUPS.length]!;
              return (
                <button className={`group-toggle ${ph.sortedBy} ${ph.group}`} onClick={() => p.onGroup(i, next[0])}
                  aria-label={`${at >= 0 ? GROUPS[at]![1] : 'Choose type'}: photo type. Change to ${next[1]}`}
                  title={(ph.sortedBy === 'model' ? 'Sorted automatically. ' : ph.sortedBy === 'manual' ? 'Set by you. ' : 'Not sorted yet. ') + `Click for ${next[1]}`}>
                  <span>{at >= 0 ? GROUPS[at]![1] : 'Choose type'}</span><span className="cycle" aria-hidden="true">⇄</span>
                </button>
              );
            })()}
            <div className="photo-actions">
              <button className="btn ghost" disabled={i === 0} onClick={() => p.onMovePhoto(i, -1)} aria-label="Move left">←</button>
              <button className="btn ghost" disabled={i === p.stage.photos.length - 1} onClick={() => p.onMovePhoto(i, 1)} aria-label="Move right">→</button>
              {p.count > 1 && <select className="move" value="" onChange={e => e.target.value && p.onToStage(i, e.target.value)} aria-label="Move to stage">
                <option value="">Move…</option>{p.stages.filter(s => s.id !== p.stage.id).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>}
              <button className="btn ghost" onClick={() => { replaceAt.current = i; replaceInput.current?.click(); }} aria-label="Replace photo" title="Replace with another photo, keeping its place">↻</button>
              <button className="btn ghost" onClick={() => p.onRemovePhoto(i)} aria-label="Remove photo">✕</button>
            </div>
          </figure>
        ))}
        {p.uploads.map(u => (
          <figure key={u.key} className="photo pending">
            {u.preview && !u.error
              ? <div className="thumb uploading"><img src={u.preview} alt="" /><span className="progress">{u.progress > 0 ? `${Math.round(u.progress * 100)}%` : 'Waiting…'}</span></div>
              : <div className={`thumb ${u.error ? 'missing' : 'loading'}`}>{u.error ? '!' : 'Preparing…'}</div>}
            <figcaption className={`small ${u.error ? 'error-text' : 'faint'}`}>{u.error ?? u.name}</figcaption>
            {u.error && <div className="photo-actions">
              <button className="btn" onClick={() => p.onRetry(u)}>Try again</button>
              <button className="btn ghost" onClick={() => p.onDismiss(u.key)} aria-label="Dismiss">✕</button>
            </div>}
          </figure>
        ))}
        <button className="drop" onClick={() => input.current?.click()}>
          <span>Drop, paste or choose photos</span>
          <span className="faint small">JPEG, PNG, WebP or HEIC</span>
        </button>
        <input ref={input} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={e => { p.onFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
        <input ref={replaceInput} type="file" accept="image/*,.heic,.heif" hidden onChange={e => { const f = e.target.files?.[0]; if (f && replaceAt.current !== null) p.onReplacePhoto(replaceAt.current, f); replaceAt.current = null; e.target.value = ''; }} />
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { SPECIALTIES } from '../../shared/config';
import { cleanProfile, emptyProfile, LIMITS, LIST_SECTIONS, type ListKey, type Profile, type ProfileEntry } from '../../shared/profile';

const newId = () => crypto.getRandomValues(new Uint32Array(2)).join('').slice(0, 12);

function Text({ label, value, onChange, max = LIMITS.short, type = 'text', hint }: { label: string; value: string; onChange: (v: string) => void; max?: number; type?: string; hint?: string }) {
  return <label className="field"><span>{label}</span><input className="input" type={type} maxLength={max} value={value} onChange={e => onChange(e.target.value)} />{hint && <span className="faint small" style={{ marginTop: 6 }}>{hint}</span>}</label>;
}

function EntryList({ title, items, onChange }: { title: string; items: ProfileEntry[]; onChange: (v: ProfileEntry[]) => void }) {
  const update = (i: number, patch: Partial<ProfileEntry>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= items.length) return; const c = items.slice(); [c[i], c[j]] = [c[j]!, c[i]!]; onChange(c); };
  return (
    <section className="card stack">
      <div className="row"><h2 className="h3">{title}</h2><div className="spacer" />
        <button className="btn" type="button" disabled={items.length >= LIMITS.entries}
          onClick={() => onChange([...items, { id: newId(), title: '', org: '', start: '', end: '', detail: '' }])}>Add</button></div>
      {items.length === 0 && <p className="small faint">Nothing added yet.</p>}
      {items.map((x, i) => (
        <div key={x.id} className="stack" style={{ borderTop: i ? '1px solid var(--line)' : 'none', paddingTop: i ? 16 : 0, ['--gap' as string]: '10px' }}>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: 2 }}><Text label="Title" value={x.title} onChange={v => update(i, { title: v })} /></div>
            <div style={{ flex: 2 }}><Text label="Institution or organisation" value={x.org} onChange={v => update(i, { org: v })} /></div>
            <div style={{ flex: 1 }}><Text label="From" value={x.start} max={20} onChange={v => update(i, { start: v })} /></div>
            <div style={{ flex: 1 }}><Text label="To" value={x.end} max={20} onChange={v => update(i, { end: v })} /></div>
          </div>
          <label className="field"><span>Details (optional)</span><textarea className="input" maxLength={LIMITS.entryDetail} value={x.detail} onChange={e => update(i, { detail: e.target.value })} /></label>
          <div className="row">
            <button className="btn ghost" type="button" onClick={() => move(i, -1)} disabled={i === 0}>Move up</button>
            <button className="btn ghost" type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1}>Move down</button>
            <div className="spacer" />
            <button className="btn ghost" type="button" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function ProfileEditor({ uid }: { uid: string }) {
  const [p, setP] = useState<Profile | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [dirty, setDirty] = useState(false);
  useEffect(() => { getDoc(doc(db, 'profiles', uid)).then(d => setP(cleanProfile(d.data() ?? {}))).catch(() => setP(emptyProfile())); }, [uid]);
  useEffect(() => {   // warn before leaving with unsaved changes
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    addEventListener('beforeunload', h); return () => removeEventListener('beforeunload', h);
  }, [dirty]);
  if (!p) return <p className="muted">Loading…</p>;
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => { setP({ ...p, [k]: v }); setDirty(true); setState('idle'); };

  const save = async () => {
    setState('saving');
    const clean = cleanProfile(p);
    try { await setDoc(doc(db, 'profiles', uid), { ...clean, updatedAt: serverTimestamp() }); setP(clean); setDirty(false); setState('saved'); }
    catch { setState('error'); }
  };

  return (<>
    <header className="page-head">
      <div><p className="eyebrow">Used across all portfolios</p><h1>Professional Profile</h1></div>
      <div className="spacer" />
      <span className="small faint" aria-live="polite">{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Could not save' : dirty ? 'Unsaved changes' : ''}</span>
      <button className="btn primary" onClick={save} disabled={!dirty || state === 'saving'}>Save</button>
    </header>
    <p className="small muted" style={{ marginBottom: 24 }}>Changes appear in portfolio drafts. Published portfolios stay as they are until you publish again.</p>
    <div className="stack" style={{ maxWidth: 820, ['--gap' as string]: '20px' }}>
      <section className="card stack">
        <h2 className="h3">About you</h2>
        <div className="row"><div style={{ flex: 1 }}><Text label="Full name" value={p.fullName} onChange={v => set('fullName', v)} /></div>
          <div style={{ flex: 1 }}><Text label="Professional title" value={p.title} onChange={v => set('title', v)} /></div></div>
        <label className="field"><span>Specialty</span>
          <select className="input" value={p.specialty} onChange={e => set('specialty', e.target.value)}>
            <option value="">Choose…</option>{SPECIALTIES.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="field"><span>Biography</span><textarea className="input" style={{ minHeight: 160 }} maxLength={LIMITS.bio} value={p.bio} onChange={e => set('bio', e.target.value)} />
          <span className="faint small" style={{ marginTop: 6 }}>{p.bio.length} / {LIMITS.bio}</span></label>
        <Text label="Professional interests" value={p.interests} max={600} onChange={v => set('interests', v)} />
        <p className="small faint">Professional photograph: added with the image tools in Phase 3.</p>
      </section>
      {LIST_SECTIONS.map(([key, title]) => <EntryList key={key} title={title} items={p[key as ListKey]} onChange={v => set(key as ListKey, v)} />)}
      <section className="card stack">
        <h2 className="h3">Contact</h2>
        <p className="small muted">Choose which of these appear in each portfolio when you build it.</p>
        <div className="row"><div style={{ flex: 1 }}><Text label="Email" type="email" value={p.email} max={200} onChange={v => set('email', v)} /></div>
          <div style={{ flex: 1 }}><Text label="Phone" value={p.phone} max={40} onChange={v => set('phone', v)} hint="Include the country code, e.g. +966…" /></div></div>
        <div className="row"><div style={{ flex: 1 }}><Text label="WhatsApp" value={p.whatsapp} max={40} onChange={v => set('whatsapp', v)} /></div>
          <div style={{ flex: 1 }}><Text label="LinkedIn" value={p.linkedin} max={300} onChange={v => set('linkedin', v)} /></div></div>
        <Text label="Personal website" value={p.website} max={300} onChange={v => set('website', v)} />
        <label className="field"><span>Other social profiles (one link per line)</span>
          <textarea className="input" value={p.social.join('\n')} onChange={e => set('social', e.target.value.split('\n'))} /></label>
        <p className="small faint">Only web links starting with http or https are kept.</p>
      </section>
    </div>
  </>);
}

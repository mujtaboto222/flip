// Templates page (spec section 15): browse the book templates of every specialty, see a schematic preview
// of each, and use one for a new portfolio or apply it to an existing one.
import { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { cleanProfile } from '../../shared/profile';
import { layoutCase, LAYOUT_MODES, PAGE, type Page } from '../../shared/layout';
import { resolveCase } from '../../shared/overrides';
import { emptyCase, type CasePhoto } from '../../shared/cases';
import { LABEL_GROUP } from '../../organizer/model';
import { FONTS, TEMPLATES, withTemplate, type BookTemplate } from '../../shared/templates';
import { createPortfolio, listPortfolios, loadPortfolio, saveDraft, seenPortfolios, type PortfolioRow } from '../lib/portfolios';
import { navigate } from '../lib/router';
import { fnMessage } from '../lib/errors';

// ───────── Schematic preview: the template's Before/After spread for a sample orthodontic record ─────────

const SIZE: Record<string, [number, number]> = { profile: [3, 4], 'frontal-rest': [4, 3], 'frontal-smile': [4, 3], opg: [2.1, 1], 'lateral-ceph': [3, 4] };
const LABELS = ['profile', 'frontal-rest', 'frontal-smile', 'lateral-right', 'frontal', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'opg', 'lateral-ceph'];
const sample = (stage: string): CasePhoto[] => LABELS.map((label, i) => {
  const [w, h] = SIZE[label] ?? [4, 3];
  return { assetId: `${stage}${i}`.padEnd(20, 'x'), label, group: LABEL_GROUP[label] ?? 'other', sortedBy: 'model', w: w * 300, h: h * 300 };
});
const SAMPLE = resolveCase({
  ...emptyCase(), title: 'Sample case',
  summary: 'A sample case to show the arrangement.', diagnosis: 'Sample text.', treatment: 'Sample text.', duration: '12 months', outcome: 'Sample text.',
  stages: [{ id: 'b', name: 'Before', photos: sample('b') }, { id: 'a', name: 'After', photos: sample('a') }],
});
const FILL: Record<string, string> = { 'extra-oral': '#d9dee5', 'intra-oral': '#b9c3cf', 'x-ray': '#5b6470', other: '#e6e6e6' };

function PageSvg({ p, x, t }: { p: Page | undefined; x: number; t: BookTemplate }) {
  if (!p || p.kind !== 'photos') return <rect x={x} y={0} width={PAGE.w} height={PAGE.h} fill="#fff" />;
  return (
    <g transform={`translate(${x} 0)`}>
      <rect width={PAGE.w} height={PAGE.h} fill="#fff" />
      <rect x={PAGE.marginX} y={PAGE.head + 20} width={160} height={14} rx={3} fill={t.design.accent} />
      {p.cells.map((c, i) => <rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} rx={9} fill={FILL[c.group ?? LABEL_GROUP[c.label] ?? 'other']} />)}
      {p.text && Array.from({ length: Math.min(6, Math.max(2, Math.floor(p.text.h / 46))) }, (_, i) => (
        <rect key={i} x={p.text!.x} y={p.text!.y + 20 + i * 40} width={p.text!.w * (i % 3 === 2 ? 0.6 : 0.95)} height={12} rx={6} fill={i === 0 ? t.design.accent : '#e3e3e3'} />
      ))}
    </g>
  );
}

export function TemplateThumb({ t }: { t: BookTemplate }) {
  const pages = useMemo(() => layoutCase(SAMPLE, t.arrangement, 0, t.design.layout), [t]);
  const photo = pages.filter(p => p.kind === 'photos');
  return (
    <svg className="tpl-thumb" viewBox={`0 0 ${PAGE.w * 2 + 20} ${PAGE.h}`} role="img" aria-label={`${t.name}: sample spread`}>
      <PageSvg p={photo[0]} x={0} t={t} />
      <PageSvg p={photo[1]} x={PAGE.w + 20} t={t} />
    </svg>
  );
}

// ───────── Page ─────────

export function Templates({ uid }: { uid: string }) {
  const [specialty, setSpecialty] = useState('');
  const [filter, setFilter] = useState<string>('mine');
  const [rows, setRows] = useState<PortfolioRow[] | null>(() => seenPortfolios(uid));
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    void getDoc(doc(db, 'profiles', uid)).then(s => live && setSpecialty(cleanProfile(s.data() ?? {}).specialty)).catch(() => {});
    void listPortfolios(uid).then(r => live && setRows(r)).catch(() => live && setRows([]));
    return () => { live = false; };
  }, [uid]);

  const specs = [...new Set(TEMPLATES.map(t => t.specialty))];
  const mine = specialty && specs.includes(specialty) ? specialty : '';
  const show = filter === 'all' ? specs : [filter === 'mine' ? (mine || specs[0]!) : filter];

  const startNew = async (t: BookTemplate) => {
    setBusy(t.id); setNote(null);
    try {
      const { portfolioId } = await createPortfolio('clinical', `${t.name} portfolio`);
      const { row, pdk, draft } = await loadPortfolio(portfolioId);
      await saveDraft(portfolioId, pdk, row.type, withTemplate(draft, t));
      navigate(`/app/portfolios/${portfolioId}`);
    } catch (e) { setNote({ ok: false, text: fnMessage(e, 'Could not create the portfolio.') }); setBusy(null); }
  };
  const apply = async (t: BookTemplate, pid: string) => {
    setBusy(t.id); setNote(null);
    try {
      const { row, pdk, draft } = await loadPortfolio(pid);
      await saveDraft(pid, pdk, row.type, withTemplate(draft, t));
      setNote({ ok: true, text: `${t.name} applied to “${row.title || 'Untitled portfolio'}”. Publish it again to update its shared link.` });
    } catch (e) { setNote({ ok: false, text: fnMessage(e, 'Could not apply the template.') }); }
    setBusy(null);
  };

  return (<>
    <header className="page-head">
      <div><p className="eyebrow">Design</p><h1>Templates</h1></div>
      <div className="spacer" />
      <select className="input" style={{ width: 300, flex: "none" }} value={filter} onChange={e => setFilter(e.target.value)} aria-label="Specialty">
          <option value="mine">{mine ? `My specialty (${mine})` : 'My specialty'}</option>
          <option value="all">All specialties</option>
          {specs.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
    </header>
    <p className="muted" style={{ maxWidth: 720, marginBottom: 20 }}>
      A template sets how each case's photos are arranged and the book's starting look: page layout, cover, accent colour and font.
      You can use templates from any specialty, and change each setting afterwards in the portfolio's Design tab.
    </p>
    {note && <p className={`notice ${note.ok ? 'ok' : 'error'}`} role="status" style={{ marginBottom: 16 }}>{note.text}</p>}
    {show.map(s => (
      <section key={s} className="tpl-section">
        {show.length > 1 ? <h2>{s}</h2> : <h2 className="sr-only">{s}</h2>}
        <div className="tpl-grid">
          {TEMPLATES.filter(t => t.specialty === s).map(t => (
            <article key={t.id} className="card tpl-card">
              <TemplateThumb t={t} />
              <h3>{t.name}{t.tier === 'premium' && <em className="tpl-badge">Premium</em>}</h3>
              <p className="small muted">{t.about}</p>
              <p className="small faint">{[LAYOUT_MODES.find(m => m[0] === t.design.layout)?.[1], t.design.cover === 'noir' ? 'Noir cover' : 'White cover', `${FONTS.find(f => f[0] === t.design.font)?.[1]} font`].join(' · ')}
                <span className="swatch tiny" style={{ background: t.design.accent }} aria-hidden="true" /></p>
              <div className="row" style={{ gap: 8, marginTop: 'auto' }}>
                <button className="btn primary small" disabled={!!busy} onClick={() => startNew(t)}>{busy === t.id ? 'Working…' : 'New portfolio'}</button>
                {rows && rows.length > 0 && (
                  <select className="input small" disabled={!!busy} value="" aria-label={`Apply ${t.name} to a portfolio`} onChange={e => e.target.value && apply(t, e.target.value)}>
                    <option value="">Apply to…</option>
                    {rows.map(r => <option key={r.id} value={r.id}>{r.title || 'Untitled portfolio'}</option>)}
                  </select>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    ))}
  </>);
}

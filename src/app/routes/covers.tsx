// A book's front cover as the app shows it (My Portfolios, the preview, the picker), and the field that chooses it.
import { useRef, useState, type CSSProperties } from 'react';
import { ACCENTS, type Design, type PortfolioDraft } from '../../shared/portfolio';
import { COVER_GROUPS, coverArtUrl, type CoverArt, type CoverFront } from '../../shared/covers';
import { addPhoto } from '../lib/cases';
import { fnMessage } from '../lib/errors';
import { Thumb } from './cases';

/** Fills the width it is given; text is sized to the cover, as in the published book. */
export function BookCover({ uid, title, draft, name, eyebrow }: { uid: string; title: string; draft: PortfolioDraft | undefined; name?: string; eyebrow?: string }) {
  const d = draft?.design, first = draft?.sheets?.[0], front = d?.front;
  const text = <><b>{title}</b>{first ? <span>{draft!.sheets!.length} page{draft!.sheets!.length === 1 ? '' : 's'}</span> : <>{draft?.subtitle && <span>{draft.subtitle}</span>}{name && <span>{name}</span>}</>}</>;
  return (
    <div className={`bc cover-${d?.cover ?? 'plain'}${first ? ' pdf' : front ? ' art' : ' type'}`} style={{ '--accent': d?.accent ?? ACCENTS[0] } as CSSProperties} data-font={d?.font ?? 'modern'}>
      {first || front ? <>
        <div className="bc-pic">{first ? <Thumb uid={uid} assetId={first.assetId} alt="" size="view" /> : 'photo' in front! ? <Thumb uid={uid} assetId={front.photo.assetId} alt="" size="view" /> : <img src={coverArtUrl(front!.art)} alt="" draggable={false} />}</div>
        <div className="bc-band">{text}</div>
      </> : <div className="bc-type">{eyebrow && <i>{eyebrow}</i>}{text}</div>}
    </div>
  );
}

const PLAIN = [['plain', 'White'], ['noir', 'Black']] as const;

/** The illustrations to choose from, in groups. */
export function CoverArts({ value, onPick }: { value: CoverArt | undefined; onPick: (art: CoverArt) => void }) {
  return (<>
    {COVER_GROUPS.map(g => (
      <div key={g.name} className="cover-group"><span className="small muted">{g.name}</span>
        <div className="cover-arts">{g.arts.map(([id, name]) => (
          <button key={id} type="button" className={value === id ? 'on' : ''} aria-pressed={value === id} aria-label={name} title={name} onClick={() => onPick(id)}><img src={coverArtUrl(id)} alt="" loading="lazy" draggable={false} /></button>))}</div>
      </div>))}
  </>);
}

export function CoverField({ uid, design, set }: { uid: string; design: Design; set: (patch: Partial<Design>) => void }) {
  const [busy, setBusy] = useState<number | null>(null), [error, setError] = useState<string | null>(null), input = useRef<HTMLInputElement>(null);
  const front: CoverFront | undefined = design.front, photo = front && 'photo' in front ? front.photo : undefined;
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null); setBusy(0);
    try { const { assetId, photo: p } = await addPhoto(uid, file, f => setBusy(f)); set({ front: { photo: { assetId, w: p.view.w, h: p.view.h } }, cover: 'plain' }); }
    catch (e) { setError(fnMessage(e, (e as Error).message || 'This photo could not be added.')); }
    finally { setBusy(null); if (input.current) input.current.value = ''; }
  };
  return (
    <div className="field cover-field"><span>Cover</span>
      <CoverArts value={front && 'art' in front ? front.art : undefined} onPick={art => set({ front: { art }, cover: 'plain' })} />
      <div className="cover-group"><span className="small muted">Your photo, or no picture</span>
        <div className="cover-arts">
          <button type="button" className={`cover-own${photo ? ' on' : ''}`} aria-pressed={!!photo} disabled={busy !== null} onClick={() => input.current?.click()}>
            {photo && busy === null && <Thumb uid={uid} assetId={photo.assetId} alt="" />}<span>{busy !== null ? `Adding… ${Math.round(busy * 100)}%` : photo ? 'Change photo' : 'Add a photo'}</span></button>
          {PLAIN.map(([id, name]) => <button key={id} type="button" className={`cover-none ${id}${!front && design.cover === id ? ' on' : ''}`} aria-pressed={!front && design.cover === id} onClick={() => set({ front: undefined, cover: id })}>{name}</button>)}
        </div>
        <input ref={input} type="file" accept="image/*,.heic,.heif" hidden onChange={e => void pick(e.target.files?.[0])} />
      </div>
      {error && <p className="notice error small" role="alert">{error}</p>}
      <span className="small faint">The band under the picture takes the accent colour. {photo ? 'Everyone with the link sees the cover: use a patient’s photo only with their consent.' : ''}</span>
    </div>
  );
}

// The app's line icons (18 × 18, drawn for Folio Studio).
const PATHS = {
  overview: 'M3 3h5v5H3zM10 3h5v5h-5zM3 10h5v5H3zM10 10h5v5h-5z',
  book: 'M9 4.500C7.500 3.300 5 3 2.500 3v11c2.500 0 5 .3 6.500 1.500C10.500 14.300 13 14 15.500 14V3C13 3 10.500 3.300 9 4.500zM9 4.500v11',
  case: 'M2.500 5h13v10h-13zM6.500 5V3h5v2',
  analytics: 'M3 15V9M9 15V3M15 15V7',
  templates: 'M3 3h12v12H3zM3 7h12M8 7v8',
  plan: 'M2.500 4h13v10h-13zM2.500 7.500h13',
  settings: 'M9 6.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM9 2v2M9 14v2M2 9h2M14 9h2M4 4l1.500 1.500M12.500 12.500L14 14M14 4l-1.500 1.500M5.500 12.500L4 14',
  admin: 'M9 2l6 2.500V9c0 3.500-2.500 6-6 7-3.500-1-6-3.500-6-7V4.500z',
  pages: 'M5 2.500h9v11H5zM3 5v10.500h9',
  colours: 'M9 2.500a6.500 6.500 0 1 0 0 13c1.500 0 1.500-1.300 1-2.200-.7-1.300.2-2.300 1.500-2.300h2c1.200 0 2-.8 2-2 0-3.600-2.900-6.500-6.500-6.500zM6 8.500v.1M8 5.800v.1M11.500 6v.1',
  layout: 'M3 3h12v12H3zM9 3v12M9 9h6',
  privacy: 'M1.500 9S4 4.500 9 4.500 16.500 9 16.500 9 14 13.500 9 13.500 1.500 9 1.500 9zM3 15L15 3',
  share: 'M9 11V2.500M6 5l3-3 3 3M4 8.500H3V15h12V8.500h-1',
  play: 'M6 3.500l8 5.500-8 5.500z', plus: 'M9 3v12M3 9h12', close: 'M4 4l10 10M14 4L4 14',
  back: 'M11 3L5 9l6 6', next: 'M7 3l6 6-6 6', down: 'M4 7l5 5 5-5', up: 'M4 11l5-5 5 5',
  crop: 'M5 1.500V13h11.500M1.500 5H13v11.500', swap: 'M3 6h11l-3-3M15 12H4l3 3', front: 'M6 6h9v9H6zM12 3H3v9', trash: 'M3 5h12M7 5V3h4v2M4.500 5l.8 10h7.400l.8-10M7.500 8v4M10.500 8v4', pencil: 'M3 15l1-3.500L12.500 3 15 5.500 6.500 14z',
  'align-left': 'M3 4h12M3 9h7M3 14h10', 'align-center': 'M3 4h12M5.500 9h7M4 14h10', 'align-right': 'M3 4h12M8 9h7M5 14h10',
  undo: 'M6 3L2.500 6.500 6 10M3 6.500h7.500a4 4 0 0 1 0 8H7', redo: 'M12 3l3.500 3.500L12 10M15 6.500H7.500a4 4 0 0 0 0 8H11',
  grip: 'M7 4v.1M11 4v.1M7 9v.1M11 9v.1M7 14v.1M11 14v.1',
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => <svg className="icon" viewBox="0 0 18 18" aria-hidden="true"><path d={PATHS[name]} /></svg>;

// Central professional profile (spec §9). Not clinical: stored as plain Firestore data, copied into a
// portfolio's published manifest only when the owner publishes.
export interface ProfileEntry { id: string; title: string; org: string; start: string; end: string; detail: string }
export const LIST_SECTIONS = [
  ['qualifications', 'Qualifications'], ['education', 'Education'], ['experience', 'Work experience'],
  ['certifications', 'Certifications'], ['awards', 'Awards'], ['publications', 'Research and publications'],
] as const;
export type ListKey = (typeof LIST_SECTIONS)[number][0];

export interface Profile {
  fullName: string; title: string; specialty: string; bio: string; interests: string;
  email: string; phone: string; whatsapp: string; linkedin: string; website: string; social: string[];
  qualifications: ProfileEntry[]; education: ProfileEntry[]; experience: ProfileEntry[];
  certifications: ProfileEntry[]; awards: ProfileEntry[]; publications: ProfileEntry[];
}

export const LIMITS = { short: 120, bio: 3000, entryDetail: 600, entries: 40, social: 8 } as const;

export const emptyProfile = (): Profile => ({
  fullName: '', title: '', specialty: '', bio: '', interests: '', email: '', phone: '', whatsapp: '', linkedin: '', website: '', social: [],
  qualifications: [], education: [], experience: [], certifications: [], awards: [], publications: [],
});

/** Only http(s) links are kept; anything else (javascript:, data:, relative) becomes ''. Adds https:// to bare domains. */
export function safeUrl(input: string): string {
  const s = input.trim();
  if (!s) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    if (!u.hostname.includes('.')) return '';
    return u.toString();
  } catch { return ''; }
}

/** Phone numbers keep a leading + and digits only. */
export const cleanPhone = (s: string) => {
  const t = s.trim(); const digits = t.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 15 ? (t.startsWith('+') ? '+' : '') + digits : '';
};

const clip = (s: unknown, n: number) => (typeof s === 'string' ? s : '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);

/** Normalise untrusted profile input before saving (and again before rendering). */
export function cleanProfile(p: Partial<Profile>): Profile {
  const e = emptyProfile();
  const entries = (list: unknown): ProfileEntry[] => (Array.isArray(list) ? list : []).slice(0, LIMITS.entries).map((x: Partial<ProfileEntry>, i) => ({
    id: clip(x?.id, 40) || `e${i}`, title: clip(x?.title, LIMITS.short), org: clip(x?.org, LIMITS.short),
    start: clip(x?.start, 20), end: clip(x?.end, 20), detail: clip(x?.detail, LIMITS.entryDetail),
  })).filter(x => x.title || x.org || x.detail);
  return {
    ...e,
    fullName: clip(p.fullName, LIMITS.short), title: clip(p.title, LIMITS.short), specialty: clip(p.specialty, LIMITS.short),
    bio: clip(p.bio, LIMITS.bio), interests: clip(p.interests, 600),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clip(p.email, 200)) ? clip(p.email, 200) : '',
    phone: cleanPhone(clip(p.phone, 40)), whatsapp: cleanPhone(clip(p.whatsapp, 40)),
    linkedin: safeUrl(clip(p.linkedin, 300)), website: safeUrl(clip(p.website, 300)),
    social: (Array.isArray(p.social) ? p.social : []).map(s => safeUrl(clip(s, 300))).filter(Boolean).slice(0, LIMITS.social),
    qualifications: entries(p.qualifications), education: entries(p.education), experience: entries(p.experience),
    certifications: entries(p.certifications), awards: entries(p.awards), publications: entries(p.publications),
  };
}
export const PROFILE_KEYS = Object.keys(emptyProfile());

// Brand, legal and display settings that must stay configurable (spec §1, §28).
// Plan limits and prices are NOT here: they live in Firestore `plans/{id}` and are enforced by Functions.
export const BRAND = {
  name: 'Folio Studio',            // temporary name until the final brand is chosen
  watermark: 'Made with Folio Studio',
  supportEmail: '',
  operator: '',                    // legal name of the company that runs the service (legal pages); set before launch
  operatorAddress: '',             // registered address
  operatorRegistration: '',        // commercial registration (or freelance certificate) number, shown as the Saudi E-Commerce Law asks
  governingLaw: '',                // e.g. 'the Kingdom of Saudi Arabia'; set with the lawyer before launch
  euRepresentative: '',            // GDPR Art. 27 (and DSA Art. 13) representative: name, address, email
  ukRepresentative: '',            // UK GDPR Art. 27 representative
} as const;

/**
 * Countries where the service is not offered yet (ISO codes). A dentist who practises there cannot finish sign-up.
 * US: until a HIPAA Business Associate Agreement is offered to dentists and signed with Google (docs/COMPLIANCE.md).
 */
export const BLOCKED_COUNTRIES: readonly string[] = ['US'];

/** Legal texts (src/site/legal.ts). Raise a version when its text changes in substance: users accept it again. */
export const LEGAL = {
  terms: { version: 3, updated: '24 December 2026' },
  privacy: { version: 2, updated: '24 December 2026' },
} as const;

/** Confirmed at sign-up and with every new version of the Terms, so users/{uid}.legal.terms records it. Change it only together with that version. */
export const LOCAL_LAW_DECLARATION = 'I have checked that the laws and professional rules where I practise allow me to use this service and to store and show patient photos in it. Following them is my responsibility.';

/** What the dentist confirms, recorded in consents/ with its version. Raise the version when a text changes. */
export const CONSENT_DECLARATION = {
  version: 2,
  text: 'For every patient shown, I have written consent (from a parent or guardian for a child) to store these photos and details and to show them in a portfolio. I also have permission from the clinic, hospital or university they come from, where it is needed. If a patient withdraws consent, I will remove them.',
} as const;
export const PUBLIC_DECLARATION = {
  version: 1,
  text: 'The patients shown agreed to publication on the open internet, and I have checked the advertising rules for dentists where I practise.',
} as const;

export const ORIGINAL_QUALITY_WARNING =
  'Original-quality images may significantly increase storage usage and portfolio loading times. Optimized quality is recommended for the best viewing experience.';

export const SPECIALTIES = [
  'Orthodontics', 'Restorative dentistry', 'Cosmetic dentistry', 'Prosthodontics', 'Implant dentistry',
  'Endodontics', 'Periodontics', 'Oral and maxillofacial surgery', 'Pediatric dentistry', 'General dentistry',
] as const;
export type Specialty = (typeof SPECIALTIES)[number];

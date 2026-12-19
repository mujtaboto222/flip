// Brand, legal and display settings that must stay configurable (spec §1, §28).
// Plan limits and prices are NOT here: they live in Firestore `plans/{id}` and are enforced by Functions.
export const BRAND = {
  name: 'Folio Studio',            // temporary name until the final brand is chosen
  watermark: 'Made with Folio Studio',
  supportEmail: '',
  operator: '',                    // legal name of the company that runs the service (legal pages); set before launch
  governingLaw: '',                // e.g. 'the Kingdom of Saudi Arabia'; set with the lawyer before launch
} as const;

/** Legal texts (src/site/legal.ts). Raise a version when its text changes in substance: users accept it again. */
export const LEGAL = {
  terms: { version: 1, updated: '19 December 2026' },
  privacy: { version: 1, updated: '19 December 2026' },
} as const;

export const CONSENT_DECLARATION = {
  version: 1,
  text: 'I confirm that I have obtained all necessary patient consents, permissions, and rights to upload, store, display, and share this content for its intended purpose.',
} as const;

export const ORIGINAL_QUALITY_WARNING =
  'Original-quality images may significantly increase storage usage and portfolio loading times. Optimized quality is recommended for the best viewing experience.';

export const SPECIALTIES = [
  'Orthodontics', 'Restorative dentistry', 'Cosmetic dentistry', 'Prosthodontics', 'Implant dentistry',
  'Endodontics', 'Periodontics', 'Oral and maxillofacial surgery', 'Pediatric dentistry', 'General dentistry',
] as const;
export type Specialty = (typeof SPECIALTIES)[number];

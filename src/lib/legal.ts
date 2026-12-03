// The studio terms and the privacy policy.
// SAMPLE TEXT: the studio's own wording is not published in this repository.
// {contact} is filled on screen from the database, for signed-in users only.
// These are the texts until the owner edits them in the app (migration 034); after that the database holds them.
// An edit that members should approve again is a new version, chosen when she saves.
export const DEFAULT_LEGAL_VERSION = 1;

export const TERMS_TITLE = 'נהלים ותקנון הסטודיו';
export const PRIVACY_TITLE = 'נוהל פרטיות';

export type LegalSection = { title: string; items: string[] };

/** Shown if the contact details couldn't be loaded. */
export const NO_CONTACT = 'הנהלת הסטודיו';

export const TERMS: LegalSection[] = [
  {
    title: 'תקנון לדוגמה',
    items: ['טקסט לדוגמה. הנוסח של הסטודיו לא מפורסם כאן.'],
  },
];

export const PRIVACY: LegalSection[] = [
  {
    title: 'נוהל לדוגמה',
    items: ['טקסט לדוגמה. הנוסח של הסטודיו לא מפורסם כאן. לפניות בנושא פרטיות: {contact}.'],
  },
];

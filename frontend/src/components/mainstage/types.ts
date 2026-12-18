export interface StageGuest { _id: string; name: string; designation: string; organization: string; image: string; featured: boolean }

/** The published Main Stage as visitors receive it. The destination link is never part of it. */
export interface StageView {
  enabled: boolean;
  eyebrow: string;
  heading: string;
  background: string;
  screenTitle: string;
  screenSubtitle: string;
  autoRotate: boolean;
  intervalSec: number;
  direction: 'rtl' | 'ltr';
  open: boolean;
  buttonText: string;
  guests: StageGuest[];
}

/** Everything the Super Admin edits. */
export interface StageSettings extends Omit<StageView, 'guests'> {
  publishMode: 'auto' | 'manual';
  url: string;
}

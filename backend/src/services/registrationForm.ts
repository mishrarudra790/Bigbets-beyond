import { SiteConfig } from '../models';
import { AppError } from '../utils';
import { CATEGORIES, FORM_FIELDS, FormField } from '../validators';

export type FieldMode = 'required' | 'optional' | 'hidden';
export interface FormConfig {
  title: string; description: string; freeButton: string; paidButton: string; profileTitle: string; profileDescription: string;
  fields: { key: FormField; mode: FieldMode; profile: boolean }[];
}

/** What the sign-up form and the profile section look like until the Super Admin saves changes. */
export const FORM_DEFAULTS: FormConfig = {
  title: 'Register for the summit',
  description: 'Create your account and book your seat. It takes less than a minute.',
  freeButton: 'Register for Free',
  paidButton: 'Proceed to Payment',
  profileTitle: 'Complete your profile',
  profileDescription: 'Optional. A little more about you helps us tailor your summit experience.',
  // Only the mobile number is asked at sign-up; the rest move to the dashboard.
  fields: FORM_FIELDS.map((key) => ({ key, mode: key === 'mobile' ? 'optional' : 'hidden', profile: true })),
};

export const FIELD_LABELS: Record<FormField, string> = {
  mobile: 'Mobile number', country: 'Country', organization: 'Organization', designation: 'Current designation', linkedin: 'LinkedIn profile', category: 'Professional category',
};

function merge(saved: Partial<FormConfig> | undefined): FormConfig {
  const fields = [...(saved?.fields ?? [])];
  for (const d of FORM_DEFAULTS.fields) if (!fields.some((f) => f.key === d.key)) fields.push(d);
  return { ...FORM_DEFAULTS, ...(saved ?? {}), fields };
}

export async function formView() {
  const doc = await SiteConfig.findOne({ key: 'registration-form' });
  const published = merge(doc?.published);
  return { draft: doc?.draft ? merge(doc.draft) : published, published, publishedAt: doc?.publishedAt ?? null };
}
export const publishedForm = async () => (await formView()).published;

/** What visitors receive: the field list with labels, and the category choices. */
export const publicForm = (c: FormConfig) => ({ ...c, fields: c.fields.map((f) => ({ ...f, label: FIELD_LABELS[f.key] })), categories: CATEGORIES });

/**
 * Applies the Super Admin's rules to a sign-up: hidden fields are dropped, required ones must be filled.
 * The browser shows the same rules, but this is what actually enforces them.
 */
export function applyFormRules<T extends Record<string, any>>(body: T, config: FormConfig): T {
  const out: Record<string, any> = { ...body };
  for (const f of config.fields) {
    if (f.mode === 'hidden') out[f.key] = '';
    else if (f.mode === 'required' && !out[f.key]) throw new AppError(422, `${FIELD_LABELS[f.key]} is required`, 'VALIDATION_ERROR');
  }
  return out as T;
}

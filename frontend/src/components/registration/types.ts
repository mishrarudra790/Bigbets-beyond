export type FieldMode = 'required' | 'optional' | 'hidden';
export type FieldKey = 'mobile' | 'country' | 'organization' | 'designation' | 'linkedin' | 'category';
export interface FormField { key: FieldKey; mode: FieldMode; profile: boolean; label: string }
/** The sign-up form's settings as the server publishes them. */
export interface RegistrationFormConfig {
  title: string; description: string; freeButton: string; paidButton: string; profileTitle: string; profileDescription: string;
  fields: FormField[]; categories: string[];
}
export type Values = Record<string, string>;

/** Checks the values against the form's rules. The server checks the same rules again. */
export function validate(values: Values, fields: FormField[], paid: boolean, isValidMobile: (v: string) => boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if ((values.fullName ?? '').trim().length < 2) e.fullName = 'Enter your full name';
  if (!/^\S+@\S+\.\S+$/.test((values.email ?? '').trim())) e.email = 'Enter a valid email address';
  if ((values.password ?? '').length < 8) e.password = 'Use at least 8 characters';
  else if (values.password.length > 72) e.password = 'Use at most 72 characters';
  for (const f of fields) {
    if (f.mode === 'hidden') continue;
    const v = (values[f.key] ?? '').trim();
    const need = f.mode === 'required' || (f.key === 'mobile' && paid);
    if (!v) { if (need) e[f.key] = `${f.label} is required${f.key === 'mobile' && paid && f.mode !== 'required' ? ' for payment' : ''}`; continue; }
    if (f.key === 'mobile' && !isValidMobile(v)) e.mobile = 'Enter a valid mobile number for the selected country';
    if (f.key === 'linkedin' && !/^https?:\/\/([a-z0-9-]+\.)*linkedin\.com\//i.test(v)) e.linkedin = 'Enter a full LinkedIn URL, e.g. https://www.linkedin.com/in/you';
    if ((f.key === 'country') && v.length < 2) e.country = 'Enter your country';
  }
  return e;
}

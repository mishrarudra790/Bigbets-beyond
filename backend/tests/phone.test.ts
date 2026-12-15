import { describe, expect, it } from 'vitest';
import { registrationSchema } from '../src/validators';

const base = {
  fullName: 'Test Person', email: 'a@example.com', country: 'India', organization: 'Org', designation: 'Engineer', linkedin: '',
  category: 'Student', ticketId: '507f1f77bcf86cd799439011', password: 'participant-pass',
  acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false,
};
const parse = (mobile: string) => registrationSchema.safeParse({ ...base, mobile });

describe('mobile number', () => {
  it.each([
    ['India', '+91 98765 43210', '+919876543210'],
    ['India, E.164', '+919876543210', '+919876543210'],
    ['USA', '+1 (415) 555-2671', '+14155552671'],
    ['UK', '+44 7911 123456', '+447911123456'],
    ['UAE', '+971 50 123 4567', '+971501234567'],
  ])('accepts a valid %s number and stores it as E.164', (_n, input, e164) => {
    const r = parse(input);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.mobile).toBe(e164);
  });

  it.each([
    ['too short', '+91 98765'],
    ['no country code', '9876543210'],
    ['wrong length for the country', '+44 7911 12345'],
    ['letters', '+91 abcdefghij'],
    ['empty', ''],
    ['India landline-style start', '+91 1234567890'],
  ])('rejects %s', (_n, input) => {
    expect(parse(input).success).toBe(false);
  });
});

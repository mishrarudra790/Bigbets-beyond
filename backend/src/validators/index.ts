import { z } from 'zod';
import { isValidObjectId } from 'mongoose';

const text = (max: number, min = 1) => z.string().trim().min(min, 'Required').max(max);
const optionalText = (max: number) => z.string().trim().max(max).default('');
export const objectId = z.string().refine((v) => v.length === 24 && isValidObjectId(v), 'Invalid id');
const nullableId = z.union([objectId, z.literal(''), z.null()]).transform((v) => v || null);
const email = z.string().trim().toLowerCase().email().max(200);
const httpUrl = z.string().trim().max(500).url().refine((u) => /^https?:\/\//i.test(u), 'Must be an http(s) URL');
const optionalUrl = z.union([httpUrl, z.literal('')]).default('');
const isLinkedin = (u: string) => {
  try {
    return /(^|\.)linkedin\.com$/i.test(new URL(u).hostname);
  } catch {
    return false;
  }
};
const linkedin = z.union([httpUrl.refine(isLinkedin, 'Must be a linkedin.com URL'), z.literal('')]).default('');
const password = z.string().min(10, 'Use at least 10 characters').max(72);
const date = z.coerce.date();

export const CATEGORIES = ['Senior Professional', 'Founder / Entrepreneur', 'AI Expert / Researcher', 'Student', 'Other'] as const;

const version = z.coerce.number().int().min(1);
const mustAccept = (what: string) => z.literal(true, { error: `You must accept the ${what} to continue` });
const acceptance = {
  acceptTerms: mustAccept('Terms & Conditions'),
  acceptPrivacy: mustAccept('Privacy Policy'),
  termsVersion: version,
  privacyVersion: version,
  // Optional consents: never assumed.
  communicationConsent: z.boolean().default(false),
  recordingConsent: z.boolean().default(false),
};

export const registrationSchema = z.object({
  fullName: text(100, 2),
  email,
  mobile: z.string().trim().regex(/^\+[1-9]\d{0,3}[\s-]?\d[\d\s-]{5,14}$/, 'Include the country code, e.g. +91 9876543210'),
  country: text(80, 2),
  organization: text(150),
  designation: text(150),
  linkedin,
  category: z.enum(CATEGORIES),
  ticketId: objectId,
  password: z.string().min(8, 'Use at least 8 characters').max(72),
  ...acceptance,
});
export type RegistrationInput = z.infer<typeof registrationSchema>;

export const statusSchema = z.object({ status: z.enum(['approved', 'rejected']) });
export const registrationQuery = z.object({
  search: z.string().max(100).optional(),
  country: z.string().max(80).optional(),
  ticketId: objectId.optional(),
  status: z.string().max(30).optional(),
  unassigned: z.enum(['true']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export const accessLinkSchema = z.object({ email });
export const participantLoginSchema = z.object({ email, password: z.string().min(1).max(72) });

export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ token: z.string().length(64), password });

export const speakerSchema = z.object({
  name: text(100),
  designation: text(150),
  organization: text(150),
  country: text(80),
  image: z.union([httpUrl, z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/), z.literal('')]).default(''),
  biography: optionalText(3000),
  linkedin,
  order: z.coerce.number().int().default(0),
  sessionIds: z.array(objectId).max(30).optional(),
});

export const sessionSchema = z
  .object({
    title: text(200),
    description: optionalText(2000),
    category: text(60),
    speakerId: nullableId.default(null),
    roomId: nullableId.default(null),
    startTime: date,
    endTime: date,
  })
  .refine((s) => s.endTime > s.startTime, { message: 'End time must be after the start time', path: ['endTime'] });

export const roomSchema = z.object({
  name: text(100),
  description: optionalText(1500),
  qaInfo: optionalText(500),
  leaderId: nullableId.default(null),
  capacity: z.coerce.number().int().min(20, 'Minimum capacity is 20').max(25, 'Maximum capacity is 25'),
  sessionId: nullableId.default(null),
  meetingUrl: optionalUrl,
});
export const tableSchema = z.object({
  name: text(100),
  designation: text(100),
  organization: optionalText(150),
  description: optionalText(500),
  image: z.union([httpUrl, z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/), z.literal('')]).default(''),
  meetingUrl: optionalUrl,
  enabled: z.boolean().default(true),
  order: z.coerce.number().int().default(0),
});
export const assignSchema = z.object({ registrationId: objectId, remove: z.boolean().default(false) });

export const ticketSchema = z.object({
  name: text(80),
  benefits: z.array(text(200)).max(20).default([]),
  capacity: z.coerce.number().int().min(0).max(100000),
  bookingDeadline: date,
  enabled: z.boolean().default(true),
  order: z.coerce.number().int().default(0),
});

export const eventSchema = z
  .object({
    name: text(150),
    tagline: text(250),
    startTime: date,
    endTime: date,
    organizers: text(150),
    about: text(3000),
    contactEmail: z.union([email, z.literal('')]).default(''),
    published: z.boolean(),
  })
  .refine((s) => s.endTime > s.startTime, { message: 'End must be after start', path: ['endTime'] });

export const consentSchema = z.object(acceptance);
export const preferencesSchema = z.object({ communicationConsent: z.boolean(), recordingConsent: z.boolean() });
export const policySchema = z.object({
  baseVersion: version,
  title: text(150),
  content: text(40000, 50),
  paymentContent: optionalText(15000),
  requiresReacceptance: z.boolean().default(false),
});
export const paidRegistrationSchema = z.object({ enabled: z.boolean(), gatewayApproved: z.boolean().default(false) });
export const contactSchema = z.object({ name: text(100, 2), email, subject: text(150), message: text(3000, 10) });
export const adminUserSchema = z.object({ name: text(100), email, password, role: z.enum(['superadmin', 'manager', 'viewer']) });
export const broadcastSchema = z.object({ type: z.enum(['event_reminder', 'joining_instructions']) });

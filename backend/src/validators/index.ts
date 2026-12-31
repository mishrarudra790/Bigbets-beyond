import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { z } from 'zod';
import { isValidObjectId } from 'mongoose';
import { EVENT_PARTS, SITE_MODES, TEMP_EVENT_STATUS, TEMP_FEATURES, TEMP_FIELDS } from '../models';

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

// Checked against each country's numbering rules and stored in E.164 form (+919876543210).
const mobileNumber = z.string().trim()
  .refine((v) => { const p = parsePhoneNumberFromString(v); return p?.isValid() === true && !['FIXED_LINE', 'TOLL_FREE', 'PREMIUM_RATE', 'SHARED_COST', 'PAGER'].includes(p.getType() ?? ''); }, 'Enter a valid mobile number with its country code, e.g. +91 9876543210')
  .transform((v) => parsePhoneNumberFromString(v)!.number);

export const registrationSchema = z.object({
  fullName: text(100, 2),
  email,
  mobile: mobileNumber,
  country: text(80, 2),
  organization: text(150),
  designation: text(150),
  linkedin,
  category: z.enum(CATEGORIES),
  ticketId: objectId,
  password: z.string().min(8, 'Use at least 8 characters').max(72),
  ...acceptance,
  // The price the buyer was shown; the server refuses to continue if it has changed.
  expectedPrice: z.number().min(0).optional(),
});
export type RegistrationInput = z.infer<typeof registrationSchema>;

/** Fields the Super Admin can switch between Required, Optional and Hidden. */
export const FORM_FIELDS = ['mobile', 'country', 'organization', 'designation', 'linkedin', 'category'] as const;
export type FormField = (typeof FORM_FIELDS)[number];
const blank = <T extends z.ZodTypeAny>(s: T) => z.union([s, z.literal('')]).default('');
export const profileFields = {
  mobile: blank(mobileNumber),
  country: blank(text(80, 2)),
  organization: blank(text(150)),
  designation: blank(text(150)),
  linkedin: blank(httpUrl.refine(isLinkedin, 'Enter a full LinkedIn URL, e.g. https://www.linkedin.com/in/you')),
  category: blank(z.enum(CATEGORIES)),
};

/**
 * The public sign-up form: name, email, password, consent and a pass. The other details are optional here;
 * which of them are asked, and which are required, is decided by the Super Admin's Registration Form Settings.
 */
export const publicRegistrationSchema = z.object({
  fullName: text(100, 2),
  email,
  password: z.string().min(8, 'Use at least 8 characters').max(72),
  ...profileFields,
  ticketId: objectId,
  ...acceptance,
  expectedPrice: z.number().min(0).optional(),
});
export type PublicRegistrationInput = z.infer<typeof publicRegistrationSchema>;

/** "Complete your profile" in the dashboard. Every detail is optional and can be cleared. */
export const profileSchema = z.object(profileFields);

const formText = (max: number) => z.string().trim().min(1).max(max);
export const registrationFormSchema = z.object({
  title: formText(80),
  description: z.string().trim().max(300).default(''),
  freeButton: formText(40),
  paidButton: formText(40),
  profileTitle: formText(80),
  profileDescription: z.string().trim().max(300).default(''),
  fields: z.array(z.object({ key: z.enum(FORM_FIELDS), mode: z.enum(['required', 'optional', 'hidden']), profile: z.boolean() }))
    .length(FORM_FIELDS.length)
    .refine((f) => new Set(f.map((x) => x.key)).size === f.length, 'A field is listed twice'),
});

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
  email: z.union([email, z.literal('')]).optional(), // omitted = unchanged
  phone: z.string().trim().max(30).optional(),
  whatsapp: z.string().trim().max(30).optional(),
  category: z.enum(['Speaker', 'Investor', 'Founder', 'AI Expert']).default('Speaker'),
  industry: optionalText(100),
  networkPublished: z.coerce.boolean().default(true),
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
  price: z.coerce.number().min(0).max(1_000_000).multipleOf(0.01).optional(),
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
    // Timing is set on the Event Date & Time screen; it may be left out here.
    startTime: date.optional(),
    endTime: date.optional(),
    organizers: text(150),
    about: text(3000),
    contactEmail: z.union([email, z.literal('')]).default(''),
    published: z.boolean(),
  })
  .refine((s) => Boolean(s.startTime) === Boolean(s.endTime), { message: 'Give both the start and the end', path: ['endTime'] })
  .refine((s) => !s.startTime || !s.endTime || s.endTime > s.startTime, { message: 'End must be after start', path: ['endTime'] });

const isTimeZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

export const eventTimeSchema = z
  .object({
    startTime: date,
    endTime: date,
    timeZone: z.string().trim().max(60).refine(isTimeZone, 'Choose a valid time zone'),
    moveSessions: z.boolean().default(false),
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
export const contactRepliesSchema = z.object({ items: z.array(z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i), key: z.string().regex(/^[a-f0-9]{64}$/) })).max(20) });
export const contactReplySchema = z.object({ reply: text(3000) });
export const adminUserSchema = z.object({ name: text(100), email, password, role: z.enum(['superadmin', 'manager', 'viewer']) });
export const broadcastSchema = z.object({ type: z.enum(['event_reminder', 'joining_instructions']) });

// ---- Virtual summit hub ----
const timing = (o: { startTime: Date; endTime: Date }, ctx: z.RefinementCtx) => {
  if (o.endTime <= o.startTime) ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'End time must be after the start time' });
};
export const stageSessionSchema = z
  .object({
    title: text(200),
    description: optionalText(2000),
    speakerId: nullableId.default(null),
    moderatorName: optionalText(100),
    startTime: date,
    endTime: date,
    streamUrl: optionalUrl,
    recordingUrl: optionalUrl,
    recordingPublished: z.coerce.boolean().default(false),
  })
  .superRefine(timing);
export const virtualRoomSchema = z
  .object({
    category: z.enum(['qa', 'expert', 'startup']),
    tableNumber: optionalText(20),
    name: text(120),
    description: optionalText(1500),
    topic: optionalText(200),
    guestId: nullableId.default(null),
    moderatorName: optionalText(100),
    startTime: date,
    endTime: date,
    capacity: z.coerce.number().int().min(1).max(1000),
    provider: z.enum(['jitsi', 'external']).default('jitsi'),
    meetingUrl: optionalUrl,
    accessType: z.enum(['open', 'approval']).default('open'),
    chatEnabled: z.coerce.boolean().default(true),
    micEnabled: z.coerce.boolean().default(true),
    cameraEnabled: z.coerce.boolean().default(true),
    waitlistEnabled: z.coerce.boolean().default(false),
    status: z.enum(['draft', 'upcoming']).default('draft'),
  })
  .superRefine(timing)
  .superRefine((o, ctx) => {
    if (o.provider === 'external' && !o.meetingUrl) ctx.addIssue({ code: 'custom', path: ['meetingUrl'], message: 'Add the meeting link for an external provider' });
  });
export const roomActionSchema = z.object({ action: z.enum(['publish', 'unpublish', 'open', 'start', 'pause', 'resume', 'close', 'complete']) });
export const capacitySchema = z.object({ capacity: z.coerce.number().int().min(1).max(1000) });
export const announcementSchema = z.object({ text: text(500), scope: z.enum(['all', 'stage', 'room']).default('all'), roomId: nullableId.default(null) });
export const questionSchema = z.object({ text: text(400, 3) });
export const messageSchema = z.object({ text: text(500) });
export const questionStatusSchema = z.object({ status: z.enum(['new', 'answered', 'hidden']) });
export const requestDecisionSchema = z.object({ decision: z.enum(['approved', 'rejected']) });
export const guestQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(['Speaker', 'Investor', 'Founder', 'AI Expert']).optional(),
  country: z.string().trim().max(80).optional(),
  industry: z.string().trim().max(100).optional(),
});
export const stageActionSchema = z.object({ action: z.enum(['start', 'end']) });

const safeHttps = httpUrl.refine((u) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && !x.username && !x.password && !/^(localhost|127\.|10\.|192\.168\.|0\.0\.0\.0)/i.test(x.hostname);
  } catch {
    return false;
  }
}, 'Use a public https:// link');
export const bannerSchema = z.object({
  image: z.union([z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/), z.literal('')]).default(''),
  platform: z.enum(['youtube', 'zoom', 'riverside', 'meet', 'teams', 'other']).default('other'),
  linkUrl: z.union([safeHttps, z.literal('')]).default(''),
  linkEnabled: z.coerce.boolean().default(false),
  status: z.enum(['upcoming', 'live', 'completed']).default('upcoming'),
  bannerEnabled: z.coerce.boolean().default(true),
  playIcon: z.coerce.boolean().default(true),
  newTab: z.coerce.boolean().default(true),
  buttonText: z.string().trim().min(1).max(40).default('Join Live Session'),
  published: z.coerce.boolean().default(false),
}).superRefine((b, ctx) => {
  if (b.linkEnabled && !b.linkUrl) ctx.addIssue({ code: 'custom', path: ['linkUrl'], message: 'Add the streaming link before enabling it' });
  if (b.published && !b.image) ctx.addIssue({ code: 'custom', path: ['image'], message: 'Upload a banner image before publishing' });
});

export const partnersSchema = z.object({
  partners: z.array(z.object({
    name: text(100),
    category: text(60),
    description: optionalText(300),
    logo: z.union([httpUrl, z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/), z.literal('')]).default(''),
    website: optionalUrl,
  })).max(30),
});

// ---------- Homepage event lobby ----------
/** A page on this site ("/virtual-rooms") or an https address. Anything else (javascript:, //host) is refused. */
const lobbyLink = z.string().trim().max(500).refine(
  (u) => u === '' || /^\/(?![\/\\])[^\s\\]*$/.test(u) || /^https:\/\/[^\s/]+\S*$/i.test(u),
  'Use a page on this site, such as /virtual-rooms, or a full https:// address',
);
const uploadedImage = z.union([z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/), z.literal('')]).default('');

export const lobbySectionSchema = z.object({
  title: text(80),
  description: optionalText(400),
  image: uploadedImage,
  url: lobbyLink,
  buttonText: text(40),
  enabled: z.boolean(),
  attendeesOnly: z.boolean(),
  status: z.enum(['none', 'live', 'upcoming']).default('none'),
});

// ---------- Main Stage ----------
export const mainStageSchema = z.object({
  enabled: z.boolean(),
  eyebrow: text(60),
  heading: text(80),
  background: uploadedImage,
  screenTitle: text(40),
  screenSubtitle: optionalText(120),
  autoRotate: z.boolean(),
  intervalSec: z.coerce.number().min(1.5).max(15),
  direction: z.enum(['rtl', 'ltr']),
  publishMode: z.enum(['auto', 'manual']),
  url: lobbyLink,
  open: z.boolean(),
  buttonText: text(40),
});
export const stageGuestSchema = z.object({
  name: text(100).optional(),
  designation: text(120).optional(),
  organization: text(120).optional(),
  image: z.union([z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/), httpUrl, z.literal('')]).optional(),
  approved: z.boolean().optional(),
  hidden: z.boolean().optional(),
  featured: z.boolean().optional(),
});
export const newStageGuestSchema = z.object({
  name: text(100),
  designation: text(120),
  organization: text(120),
  country: text(80),
  image: z.union([z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/), httpUrl], { error: 'Upload a photograph' }),
});
export const stageOrderSchema = z.object({ ids: z.array(objectId).min(1).max(500) });

export const lobbyNewsSchema = z.object({
  title: text(40),
  enabled: z.boolean(),
  speed: z.coerce.number().int().min(20).max(200),
  items: z.array(
    z.object({
      text: text(200),
      url: lobbyLink.default(''),
      startAt: z.union([z.string().datetime({ offset: true }), z.literal('')]).default(''),
      endAt: z.union([z.string().datetime({ offset: true }), z.literal('')]).default(''),
    }).refine((i) => !i.startAt || !i.endAt || new Date(i.endAt) > new Date(i.startAt), { message: 'The end time must be after the start time', path: ['endAt'] }),
  ).max(30),
});

export const lobbyRoomSchema = z.object({
  name: text(100),
  description: optionalText(400),
  expert: optionalText(100),
  image: uploadedImage,
  link: lobbyLink,
  active: z.boolean().default(true),
  order: z.coerce.number().int().default(0),
});

// ---------- Guest self-registration ----------
const phoneNumber = (what: string) => z.string().trim()
  .refine((n) => parsePhoneNumberFromString(n)?.isValid() === true, `Enter a valid ${what} number with its country code`)
  .transform((n) => parsePhoneNumberFromString(n)!.number as string);

export const guestProfileSchema = z.object({
  name: text(100, 2),
  organization: text(150),
  designation: text(150),
  country: text(80, 2),
  biography: text(3000, 20),
  phone: phoneNumber('contact'),
  whatsapp: phoneNumber('WhatsApp'),
  linkedin,
  // Sent as a form field, so it arrives as text.
  confirm: z.literal('true', { error: 'Please tick the box to confirm your details and allow them to be shown on the website' }),
});

// ---------- Summit experience sections ----------
const moment = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.date().nullable());

export const experienceSchema = z
  .object({
    title: text(80, 2),
    description: text(300, 2),
    buttonText: text(40, 2),
    icon: z.enum(['screen', 'question', 'star', 'rocket', 'globe', 'trophy', 'mic', 'users']),
    image: z.string().trim().max(500).regex(/^($|https:\/\/|\/api\/uploads\/[a-f0-9]{24}$)/, 'Upload an image or give an https address'),
    // A page of this website ("/...") or an https address.
    url: z.string().trim().max(500).regex(/^($|\/(?![\/\\])|https:\/\/)/, 'Use an https address, or a page of this website starting with /'),
    access: z.enum(['public', 'registered', 'ticket', 'invite']),
    status: z.enum(['auto', 'upcoming', 'live', 'closed', 'disabled']),
    opensAt: moment,
    closesAt: moment,
    visible: z.boolean(),
    order: z.coerce.number().int().min(0).max(100),
  })
  .refine((s) => !s.opensAt || !s.closesAt || s.closesAt > s.opensAt, { message: 'Closing time must be after the opening time', path: ['closesAt'] });

export const inviteSchema = z.object({ email, name: optionalText(100), sendEmail: z.boolean().default(true) });
export const visitorSchema = z.object({ name: text(60, 2) });

// ---------- Passes ----------
const website = z.string().trim().max(300)
  .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
  .refine((v) => /^https?:\/\/[^\s/]+\.[^\s/]{2,}/i.test(v), 'Enter your company website');

/** The invitation form. Country, category and ticket are decided by the server. */
export const invitedRegistrationSchema = registrationSchema
  .omit({ country: true, category: true, ticketId: true, linkedin: true })
  .extend({ companyWebsite: website, linkedin: linkedin.refine(Boolean, 'Enter your LinkedIn profile') });

const money = z.coerce.number().min(0).max(1_000_000).multipleOf(0.01);
const optionalMoment = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.date().nullable());
export const passSchema = z
  .object({
    name: text(80),
    description: optionalText(500),
    price: money,
    benefits: z.array(text(200)).min(1).max(20),
    sections: z.array(z.enum(['stage', 'qa', 'experts', 'startups', 'networking', 'awards'])).max(6),
    status: z.enum(['open', 'coming-soon', 'paused', 'sold-out', 'closed']),
    opensAt: optionalMoment.default(null),
    bookingDeadline: date,
    capacity: z.coerce.number().int().min(0).max(100000),
    offer: z.object({
      type: z.enum(['none', 'percent', 'fixed', 'price']),
      value: money.default(0),
      label: optionalText(40),
      startsAt: optionalMoment.default(null),
      endsAt: optionalMoment.default(null),
    }),
  })
  .superRefine((p, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: path.split('.'), message });
    if (p.opensAt && p.opensAt >= p.bookingDeadline) bad('opensAt', 'Booking must open before it closes');
    const { type, value, startsAt, endsAt } = p.offer;
    if (type === 'none') return;
    if (startsAt && endsAt && endsAt <= startsAt) bad('offer.endsAt', 'The offer must end after it starts');
    if (type === 'percent' && !(value > 0 && value < 100)) bad('offer.value', 'Enter a percentage between 1 and 99');
    if (type === 'fixed' && !(value > 0 && value < p.price)) bad('offer.value', 'The amount off must be less than the price');
    if (type === 'price' && !(value > 0 && value < p.price)) bad('offer.value', 'The offer price must be below the regular price');
  });

const expiry = z.preprocess((v) => (v === '' ? null : v), z.coerce.date().nullable());
export const passInviteSchema = z.object({
  email: z.union([email, z.literal('')]).default(''),
  name: optionalText(100),
  phone: z.string().trim().max(30).default(''),
  expiresAt: expiry.default(null),
  price: z.preprocess((v) => (v === '' || v === undefined ? null : v), money.nullable()),
  sendEmail: z.boolean().default(false),
});
export const passInviteUpdateSchema = z.object({ active: z.boolean().optional(), expiresAt: expiry.optional() });
export const upgradeSchema = z.object({ tier: z.enum(['main-stage', 'exhibitor', 'platinum', 'diamond']), companyWebsite: website.optional(), expectedPrice: z.number().min(0).optional() });

// ---------- Sponsors, advertisements and homepage ----------
const uploadPath = z.string().regex(/^\/api\/uploads\/[a-f0-9]{24}$/);
const adMedia = z.union([uploadPath, z.literal('')]).default('');
const approvedVideoHost = /^https:\/\/(www\.)?(youtube\.com\/(watch\?v=|embed\/)|youtu\.be\/|vimeo\.com\/(video\/)?)[\w\-?=&%/.]+$/i;
const videoLink = z.union([uploadPath, z.string().trim().max(500).url().refine((u) => /^https:\/\/\S+\.(mp4|webm|ogg|mov)(\?\S*)?$/i.test(u) || approvedVideoHost.test(u), 'Use a direct https link to an .mp4 or .webm file, or a YouTube or Vimeo link'), z.literal('')]).default('');
const optionalDate = z.union([z.coerce.date(), z.null(), z.literal('')]).transform((v) => (v === '' || v === null ? null : v)).default(null);

export const adSchema = z.object({
  name: optionalText(120),
  format: z.enum(['image', 'gif', 'video', 'external-video', 'card', 'text', 'offer', 'ticker']).default('image'),
  placement: z.enum(['presenting', 'stage-left', 'stage-right', 'banner', 'rooms', 'startup-zone', 'ticker', 'partners', 'footer', 'startup-fair', 'small-room', 'guest-rooms', 'session-break', 'awards', 'agenda', 'booking']),
  sponsorId: nullableId.default(null),
  title: optionalText(150),
  description: optionalText(400),
  image: adMedia,
  mobileImage: adMedia,
  video: videoLink,
  thumbnail: adMedia,
  videoDurationSec: z.coerce.number().min(0).max(3600).default(0),
  autoplay: z.boolean().default(true),
  muted: z.boolean().default(true),
  approval: z.enum(['pending', 'approved', 'rejected']).default('approved'),
  linkUrl: z.union([safeHttps, z.literal('')]).default(''),
  buttonText: optionalText(30),
  durationSec: z.coerce.number().min(0).max(120).default(0),
  priority: z.coerce.number().int().min(0).max(100).default(0),
  order: z.coerce.number().int().min(0).max(9999).default(0),
  startsAt: optionalDate,
  endsAt: optionalDate,
  active: z.boolean().default(true),
  publishMode: z.enum(['auto', 'manual']).default('auto'),
  roomId: nullableId.default(null),
}).superRefine((a, ctx) => {
  if (a.startsAt && a.endsAt && a.endsAt <= a.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end must be after the start' });
});
export const adActionSchema = z.object({ action: z.enum(['publish', 'pause', 'resume']) });
export const adPlacementSchema = z.object({ rotationSec: z.coerce.number().min(0).max(120), enabled: z.boolean(), showBlank: z.boolean().default(true) });
export const adEventsSchema = z.object({
  viewer: z.string().regex(/^[a-f0-9]{16,32}$/),
  events: z.array(z.object({ adId: objectId, type: z.enum(['impression', 'click', 'video_start', 'video_complete']) })).min(1).max(60),
});

const homepageLink = z.string().trim().max(300).refine((u) => /^\/(?![\/\\])[^\s\\]*$/.test(u) || /^https:\/\/[^\s/]+\S*$/i.test(u), 'Use a page on this site, such as /register, or a full https:// address');
export const HOME_SECTIONS = ['presenting', 'stage', 'banner', 'lobby', 'ticker', 'partners', 'featured', 'about', 'speakers', 'agenda', 'rooms', 'faqs', 'contact'] as const;
/** The Super Admin's switch for the 3D venue on the homepage. */
export const venueSchema = z.object({ enabled: z.boolean() }).strict();
export const homepageSchema = z.object({
  hero: z.object({
    kicker: text(60),
    subKicker: optionalText(80),
    line1: text(60),
    line2: optionalText(60),
    description: optionalText(300),
    registerText: text(30),
    registerUrl: homepageLink,
    exploreText: text(30),
    exploreUrl: homepageLink,
    countdownLabel: text(60),
    animation: z.boolean(),
  }),
  sections: z.array(z.object({ key: z.enum(HOME_SECTIONS), visible: z.boolean() })).max(HOME_SECTIONS.length)
    .refine((s) => new Set(s.map((x) => x.key)).size === s.length, 'A section is listed twice'),
});

// ---------- Ticket security ----------
const registrationToken = z.string().regex(/^[a-f0-9]{64}$/, 'Invalid link');
export const participantResetSchema = z.object({ token: registrationToken, password: z.string().min(8, 'Use at least 8 characters').max(72) });
export const verifyEmailSchema = z.object({ token: registrationToken });
export const takeoverSchema = z.object({ password: z.string().min(1).max(72) });
export const sessionKeySchema = z.object({ key: z.string().max(80).optional(), sessionKey: z.string().max(80).optional() });
export const ticketCodeSchema = z.object({ code: z.string().trim().min(8).max(200) });
export const securityActionSchema = z.object({ action: z.enum(['suspend', 'revoke', 'restore', 'terminate-sessions', 'verify-email', 'regenerate-qr', 'sign-out-everywhere']), note: z.string().trim().max(300).default('') });
export const securitySettingsSchema = z.object({
  singleSession: z.object({ free: z.boolean(), 'main-stage': z.boolean(), exhibitor: z.boolean(), platinum: z.boolean(), diamond: z.boolean() }),
  requireEmailVerification: z.boolean(),
  heartbeatTtlSec: z.coerce.number().int().min(30).max(600),
});

const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour such as #174A89');
const plain = (max: number) => z.string().trim().max(max).regex(/^[\x20-\x7e]*$/, 'Use plain English letters, numbers and punctuation');
const tierStyle = z.object({ label: plain(60).min(1), colors: z.tuple([hexColour, hexColour, hexColour]), labelColor: hexColour, font: z.enum(['sans', 'serif', 'mono']) });
export const ticketDesignSchema = z.object({
  logo: z.string().regex(/^(|\/api\/uploads\/[a-f0-9]{24})$/, 'Upload the logo again'),
  dateText: plain(30),
  supportPhone: plain(30),
  website: plain(60).min(1),
  tiers: z.object({ free: tierStyle, 'main-stage': tierStyle, exhibitor: tierStyle, platinum: tierStyle, diamond: tierStyle }),
});

// ---------- Event Mode ----------
const flags = <K extends string>(keys: readonly K[]) => z.object(Object.fromEntries(keys.map((k) => [k, z.boolean()])) as Record<K, z.ZodBoolean>);
export const visibilitySchema = z.object({ version: z.number().int().min(0), visibility: flags(EVENT_PARTS) });
export const normalPageSchema = z.object({ version: z.number().int().min(0), title: text(60), text: optionalText(300) });
const modeTarget = { mode: z.enum(SITE_MODES), eventId: nullableId.default(null) };
const needsEvent = (t: { mode: string; eventId?: string | null }) => t.mode !== 'event' || Boolean(t.eventId);
// `confirm` is sent only after the administrator has read and accepted the notice, so no stray request can switch the website.
const confirmed = { version: z.number().int().min(0), confirm: z.literal(true, { error: 'Confirm the change first' }) };
export const switchModeSchema = z.object({ ...modeTarget, ...confirmed }).refine(needsEvent, { message: 'Choose a temporary event', path: ['eventId'] });
export const restoreModeSchema = z.object(confirmed);
export const scheduleSchema = z.object({
  ...modeTarget, ...confirmed,
  action: z.enum(['activate', 'deactivate']),
  restore: z.object({ mode: z.enum([...SITE_MODES, 'previous']), eventId: nullableId.default(null) }).refine(needsEvent, { message: 'Choose the event to show afterwards' }).nullable().default(null),
  at: date.refine((d) => d.getTime() > Date.now(), 'Choose a time in the future'),
  timeZone: z.string().trim().max(60).refine(isTimeZone, 'Choose a valid time zone'),
}).refine(needsEvent, { message: 'Choose a temporary event', path: ['eventId'] })
  .refine((s) => s.action === 'activate' || s.restore, { message: 'Choose what is shown afterwards', path: ['restore'] });

const emptyOrDate = z.union([z.literal(''), z.null(), date]).transform((v) => v || null).default(null);
const optionalLink = z.union([homepageLink, z.literal('')]).default('');
const feature = z.object({ title: optionalText(100), text: optionalText(500), buttonText: optionalText(40), url: optionalLink });
const byKey = <K extends string, T extends z.ZodTypeAny>(keys: readonly K[], schema: T) => z.object(Object.fromEntries(keys.map((k) => [k, schema])) as Record<K, T>);
export const GUEST_CATEGORIES = ['AI Leader', 'Investor', 'Founder / Co-Founder', 'Industry Expert', 'Government Official', 'Academic Leader', 'Special Guest', 'Moderator / Host', 'Other'] as const;
// A LinkedIn username on its own is turned into the profile's address.
const linkedinProfile = z.preprocess((v) => (typeof v === 'string' && /^@?[\w%-]{3,100}$/.test(v.trim()) ? `https://www.linkedin.com/in/${v.trim().replace(/^@/, '')}/` : v), linkedin);
/** One speaker or guest of a temporary event. */
const eventPerson = z.object({
  kind: z.enum(['speaker', 'guest']).default('speaker'), name: text(100), role: optionalText(120), organization: optionalText(120), biography: optionalText(1500), image: uploadedImage, linkedin: linkedinProfile,
  location: optionalText(120), website: z.union([safeHttps, z.literal('')]).default(''), category: z.union([z.enum(GUEST_CATEGORIES), z.literal('')]).default(''),
  published: z.boolean().default(true), featured: z.boolean().default(false),
});
export const tempGuestsSchema = z.object({
  guests: z.array(eventPerson).max(160), // the form asks for designation and company; entries from before may lack them
  guestsHeading: text(120), guestsLimit: z.number().int().min(1).max(60), updatedAt: z.string().max(40),
});
export const tempEventSchema = z.object({
  name: text(120), title: text(120), subtitle: optionalText(200), description: optionalText(5000), organizer: optionalText(120), audience: optionalText(300),
  startTime: date, endTime: date, timeZone: z.string().trim().max(60).refine(isTimeZone, 'Choose a valid time zone'),
  format: z.enum(['virtual', 'in-person', 'hybrid']), platform: optionalText(60), venue: optionalText(300), formatNote: optionalText(500),
  banner: uploadedImage, thumbnail: uploadedImage, agendaPdf: uploadedImage, screenImage: uploadedImage,
  speakers: z.array(eventPerson).max(200),
  agenda: z.array(z.object({ startTime: date, endTime: date, title: text(200), description: optionalText(1000), speaker: optionalText(200) }).refine((a) => a.endTime > a.startTime, { message: 'End must be after start', path: ['endTime'] })).max(60),
  sponsors: z.array(z.object({ name: text(100), category: optionalText(80), logo: uploadedImage, website: z.union([safeHttps, z.literal('')]).default('') })).max(40),
  ticker: z.array(z.object({ text: text(200), url: optionalLink })).max(20),
  features: byKey(TEMP_FEATURES, feature),
  fields: byKey(TEMP_FIELDS, z.enum(['required', 'optional', 'hidden'])),
  categories: z.array(text(60)).max(20),
  questions: z.array(z.object({ id: z.string().regex(/^[a-z0-9]{4,20}$/), label: text(200), type: z.enum(['text', 'choice']), options: z.array(text(100)).max(20).default([]), required: z.boolean() })
    .refine((q) => q.type === 'text' || q.options.length > 1, { message: 'Give at least two choices', path: ['options'] })).max(10)
    .refine((q) => new Set(q.map((x) => x.id)).size === q.length, 'A question is listed twice'),
  registrationOpensAt: emptyOrDate, registrationClosesAt: emptyOrDate, capacity: z.coerce.number().int().min(0).max(100_000),
  meetingUrl: z.union([safeHttps, z.literal('')]).default(''), meetingAccess: z.enum(['registered', 'approved', 'private']), joinOpensMinutes: z.coerce.number().int().min(0).max(10_080),
  ctaText: text(40), ctaUrl: optionalLink, visibility: flags(EVENT_PARTS),
  updatedAt: date.optional(), // what the administrator had open: a newer save by someone else is not overwritten
}).refine((e) => e.endTime > e.startTime, { message: 'The end must be after the start', path: ['endTime'] })
  .refine((e) => !e.registrationOpensAt || !e.registrationClosesAt || e.registrationClosesAt > e.registrationOpensAt, { message: 'Registration must close after it opens', path: ['registrationClosesAt'] })
  .refine((e) => e.fields.category === 'hidden' || e.categories.length > 0, { message: 'Add at least one choice for "I am a…"', path: ['categories'] })
  // The address would be public: visitors who are not registered would get into the meeting.
  .refine((e) => !e.meetingUrl || ![e.ctaUrl, ...Object.values(e.features).map((f) => f.url), ...e.ticker.map((t) => t.url)].includes(e.meetingUrl), { message: 'The private meeting link is also used as a public link. Remove it there.', path: ['meetingUrl'] });
export const tempStatusSchema = z.object({ status: z.enum(TEMP_EVENT_STATUS) });
export const tempRegistrationSchema = z.object({
  fullName: text(100, 2), email, mobile: z.union([mobileNumber, z.literal('')]).default(''), country: optionalText(80), organization: optionalText(150), designation: optionalText(150), category: optionalText(60),
  answers: z.record(z.string().max(20), z.string().trim().max(1000)).default({}),
  password: z.string().min(8, 'Use at least 8 characters').max(72),
  ...acceptance,
});
// Somebody with a booking takes their place with one click, so the form is not asked again. Without the acceptance it only looks up.
export const fromBookingSchema = z.object({ registrationId: z.string().max(40), ...z.object(acceptance).partial().shape });
export const tempRegistrationStatusSchema = z.object({ status: z.enum(['confirmed', 'cancelled']) });

// ---------- AI Startup Showcase ----------
const startupFields = {
  name: text(100, 2), founder: text(100, 2), logo: z.union([uploadPath, z.literal('')]), banner: uploadPath, website: httpUrl,
  videoUrl: z.string().trim().max(500).url().regex(approvedVideoHost, 'Use a YouTube or Vimeo video link'),
  category: text(60, 2), description: text(600, 10), duration: z.string().trim().max(20), priority: z.number().int().min(0).max(9999),
  status: z.enum(['draft', 'published']), active: z.boolean(), archived: z.boolean(),
};
export const startupSchema = z.object({ ...startupFields, logo: startupFields.logo.default(''), duration: startupFields.duration.default(''), priority: startupFields.priority.default(0), status: startupFields.status.default('draft'), active: startupFields.active.default(true), archived: startupFields.archived.default(false) });
export const startupPatchSchema = z.object(startupFields).partial();
export const startupOrderSchema = z.object({ ids: z.array(objectId).max(500) });
export const showcaseSettingsSchema = z.object({ enabled: z.boolean(), heading: text(80, 2), description: z.string().trim().max(300), showLikes: z.boolean(), likesEnabled: z.boolean(), hiddenEvents: z.array(objectId).max(200) });
const signedInAs = { code: z.string().max(40).optional(), registrationId: z.string().max(40).optional() };
export const startupLikeSchema = z.object({ liked: z.boolean(), ...signedInAs });
export const startupClickSchema = z.object({ kind: z.enum(['video', 'website']) });

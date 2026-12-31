import { siteFor } from '../services/eventMode';
import bcrypt from 'bcrypt';
import type { Request } from 'express';
import { Account, Registration, Room, Session, SiteConfig, TempRegistration, getEvent } from '../models';
import { audit, readAdmin } from '../middleware';
import { createRegistration, isConfirmed, setRegistrationStatus } from '../services/booking';
import { FIELD_LABELS, applyFormRules, formView, publicForm, publishedForm } from '../services/registrationForm';
import { profileSchema, registrationFormSchema } from '../validators';
import { BCRYPT_ROUNDS } from './auth';
import { livePass } from './tempEvents';
import { NO_ACCOUNT_HASH, checkPassword, requireSamePassword } from '../services/account';
import { queueMail, sendMail } from '../services/email';
import { assertConsent, needsAcceptance, requestMeta } from '../services/legal';
import { AppError, bookingUrl, clientUrls, escapeRegex, handler, notFound, ok, randomToken, sha256 } from '../utils';
import { endAll } from '../services/eventSession';
import { ALREADY_REGISTERED, categoryOf, ensureTicketCode, getSecurity, logSecurity, normalizeEmail, qrToken, sessionToken, verifyParticipant } from '../services/security';

/** Participants prove ownership with the private token from their link; admins use their session. */
async function authorise(req: Request, registrationId: string) {
  const token = req.get('x-access-token') ?? '';
  if (token && (await verifyParticipant(registrationId, token))) return 'participant';
  if (await readAdmin(req)) return 'admin';
  throw new AppError(401, 'This link is not valid. Request a new booking link by email.', 'UNAUTHENTICATED');
}

async function publicView(registrationId: string) {
  const reg = await Registration.findOne({ registrationId }).populate<{ ticketId: any }>('ticketId', 'name tier').populate<{ roomId: any }>('roomId', 'name');
  if (!reg) throw notFound('Registration');
  const event = await getEvent();
  const code = await ensureTicketCode(reg);
  const category = await categoryOf(reg);
  return {
    registrationId: reg.registrationId,
    fullName: reg.fullName,
    email: reg.email,
    ticket: reg.ticketId?.name ?? '',
    passTier: reg.ticketId?.tier ?? '',
    registrationStatus: reg.registrationStatus,
    confirmed: isConfirmed(reg),
    ticketStatus: reg.ticketStatus ?? 'active',
    emailVerified: Boolean(reg.emailVerifiedAt),
    // The ticket's own ID and a signed QR code. Neither carries personal details, and neither is enough to be admitted on its own.
    ticketPass: code ? { id: code, qr: qrToken(reg), category, status: reg.ticketStatus ?? 'active', registeredAt: reg.createdAt } : null,
    consent: {
      needsAcceptance: await needsAcceptance(reg),
      communication: Boolean(reg.consent?.communication),
      recording: Boolean(reg.consent?.recording),
    },
    payment: reg.payment && reg.payment.status !== 'not_required' ? { status: reg.payment.status, amount: reg.payment.amount } : null,
    room: reg.roomId ? { id: reg.roomId._id, name: reg.roomId.name } : null,
    // The participant's own optional details, for "Complete your profile".
    profile: { mobile: reg.mobile ?? '', country: reg.country ?? '', organization: reg.organization ?? '', designation: reg.designation ?? '', linkedin: reg.linkedin ?? '', category: reg.category ?? '' },
    eventName: event.name,
    eventDate: event.startTime,
  };
}

async function sendVerification(reg: { _id: unknown; email: string; fullName: string }) {
  const token = randomToken(32);
  await Registration.updateOne({ _id: reg._id }, { $set: { emailVerifyHash: sha256(token), emailVerifyExpires: new Date(Date.now() + 3 * 86400_000) } });
  return sendMail(reg.email, 'email_verification', 'Verify your email for BEYOND 2027', {
    title: 'Verify your email address',
    paragraphs: [`Hello ${reg.fullName},`, 'Please confirm that this is your email address. The link works once and expires in 3 days.'],
    button: { label: 'Verify my email', url: `${clientUrls[0]}/verify-email#token=${token}` },
  });
}

export const register = handler(async (req, res) => {
  const body = applyFormRules(req.body, await publishedForm());
  // One email, one ticket: a second registration is never created. The owner repeating their own request gets their existing ticket back.
  const existing = await Registration.findOne({ $or: [{ email: body.email }, { emailKey: normalizeEmail(body.email) }], active: true }).select('+passwordHash');
  if (existing) {
    if (await bcrypt.compare(body.password, existing.passwordHash ?? NO_ACCOUNT_HASH)) {
      return ok(res, { ...(await publicView(existing.registrationId)), accessToken: sessionToken(existing) }, 200);
    }
    await logSecurity('duplicate_registration', { req, reg: existing, email: body.email });
    throw new AppError(409, ALREADY_REGISTERED, 'ALREADY_REGISTERED');
  }
  // Someone who signed up for a temporary event already has a password; the booking uses the same one.
  if (await Account.exists({ email: body.email, passwordHash: { $ne: '' } })) await requireSamePassword(req, body.email, body.password);
  const reg = await createRegistration(body, requestMeta(req));
  if ((await getSecurity()).requireEmailVerification) await sendVerification(reg);
  ok(res, { ...(await publicView(reg.registrationId)), accessToken: sessionToken(reg) }, 201);
});

export const getRegistration = handler(async (req, res) => {
  const id = req.params.id;
  // Admins may use either the database id or the public registration id.
  if (/^[a-f0-9]{24}$/i.test(id)) {
    if (!(await readAdmin(req))) throw new AppError(401, 'Please sign in', 'UNAUTHENTICATED');
    const reg = await Registration.findById(id).populate('ticketId', 'name').populate('roomId', 'name');
    if (!reg) throw notFound('Registration');
    return ok(res, reg.toObject());
  }
  await authorise(req, id);
  ok(res, await publicView(id));
});

/** One login for the summit and for temporary events: the booking if there is one, and the registration for the live event. */
export const participantLogin = handler(async (req, res) => {
  const { reg } = await checkPassword(req, req.body.email, req.body.password);
  const eventPass = await livePass(req, req.body.email);
  ok(res, { ...(reg ? { registrationId: reg.registrationId, accessToken: sessionToken(reg) } : {}), ...(eventPass ? { eventPass } : {}) });
});

const GENERIC_RESET = 'If an account exists with this email address, you will receive a password reset link shortly. Please check your inbox and spam folder.';
const RESET_MINUTES = 30;
const INVALID_RESET = 'This password reset link is invalid or has expired. Please request a new link.';

/** Matches a record that has no link from the last minute, so one mailbox cannot be flooded with them. */
const noRecentLink = () => ({ $or: [{ resetExpires: null }, { resetExpires: { $lt: new Date(Date.now() + (RESET_MINUTES - 1) * 60_000) } }] });

function sendResetLink(to: string, name: string, token: string) {
  // Sent after the answer, so the time taken does not say whether the address is registered.
  queueMail(() => sendMail(to, 'password_reset', 'Reset Your ABTalksOnAI Password', {
    account: true,
    title: 'Reset your password',
    paragraphs: [`Dear ${name},`, 'We received a request to reset your ABTalksOnAI account password.', 'Click the button below to securely create a new password.'],
    button: { label: 'Reset My Password', url: `${clientUrls[0]}/reset-password#token=${token}` },
    closing: [`This link will expire in ${RESET_MINUTES} minutes and can only be used once.`, 'If you did not request a password reset, you can safely ignore this email.', 'Warm regards,\nTeam ABTalksOnAI'],
  }));
}

function sendChangedNotice(to: string, name: string) {
  queueMail(() => sendMail(to, 'password_reset', 'Your ABTalksOnAI password was changed', {
    account: true,
    title: 'Your password was changed',
    paragraphs: [`Dear ${name},`, 'The password of your ABTalksOnAI account has just been changed.'],
    button: { label: 'Back to Login', url: `${clientUrls[0]}/login` },
    closing: ['If you did not do this, reset your password straight away and contact the organisers.', 'Warm regards,\nTeam ABTalksOnAI'],
  }));
}

const nameFor = async (email: string) => (await TempRegistration.findOne({ email }).sort({ createdAt: -1 }).select('fullName').lean())?.fullName ?? 'Participant';

/** Sends a single-use link to the registered address. The answer is the same whether or not the account exists. */
export const forgotPassword = handler(async (req, res) => {
  const { email } = req.body;
  const reg = await Registration.findOne({ email }).sort({ active: -1, createdAt: -1 });
  const known = reg || (await Account.exists({ email })) || (await TempRegistration.exists({ email }));
  if (known) {
    const token = randomToken(32); // only its hash is kept
    const set = { $set: { resetHash: sha256(token), resetExpires: new Date(Date.now() + RESET_MINUTES * 60_000) } };
    if (!reg) await Account.updateOne({ email }, { $setOnInsert: { email } }, { upsert: true });
    const issued = reg ? await Registration.updateOne({ _id: reg._id, ...noRecentLink() }, set) : await Account.updateOne({ email, ...noRecentLink() }, set);
    if (issued.modifiedCount) sendResetLink(reg?.email ?? email, reg?.fullName ?? (await nameFor(email)), token);
  }
  ok(res, { message: GENERIC_RESET });
});

/** Lets the page say at once that a link is used up or too old, before anything is typed. */
export const checkResetLink = handler(async (req, res) => {
  const link = { resetHash: sha256(req.body.token), resetExpires: { $gt: new Date() } };
  ok(res, { valid: Boolean((await Registration.exists(link)) || (await Account.exists(link))) });
});

/** One use only: the update is atomic, so a second attempt with the same link finds nothing. Signing in again is then required everywhere. */
export const resetPassword = handler(async (req, res) => {
  const reg = await Registration.findOneAndUpdate(
    { resetHash: sha256(req.body.token), resetExpires: { $gt: new Date() } },
    { $set: { passwordHash: await bcrypt.hash(req.body.password, BCRYPT_ROUNDS), failedLogins: 0, lockedUntil: null }, $unset: { resetHash: 1, resetExpires: 1 }, $inc: { tokenEpoch: 1 } },
    { new: true },
  );
  if (!reg) {
    const passwordHash = await bcrypt.hash(req.body.password, BCRYPT_ROUNDS);
    const account = await Account.findOneAndUpdate(
      { resetHash: sha256(req.body.token), resetExpires: { $gt: new Date() } },
      { $set: { passwordHash, failedLogins: 0, lockedUntil: null }, $unset: { resetHash: 1, resetExpires: 1 } },
      { new: true },
    );
    if (!account) throw new AppError(400, INVALID_RESET, 'INVALID_RESET');
    // A booking made since the link was sent takes the new password too.
    await Registration.updateMany({ email: account.email }, { $set: { passwordHash }, $inc: { tokenEpoch: 1 } });
    await logSecurity('password_reset', { req, email: account.email });
    sendChangedNotice(account.email, await nameFor(account.email));
    return ok(res, { reset: true });
  }
  await endAll(reg, 'password-reset');
  // Any other link or sign-in for the same address ends too.
  await Account.updateOne({ email: reg.email }, { $unset: { resetHash: 1, resetExpires: 1 } });
  await Registration.updateMany({ email: reg.email, _id: { $ne: reg._id } }, { $unset: { resetHash: 1, resetExpires: 1 }, $inc: { tokenEpoch: 1 } });
  sendChangedNotice(reg.email, reg.fullName);
  await logSecurity('password_reset', { req, reg, email: reg.email });
  ok(res, { reset: true });
});

export const verifyEmail = handler(async (req, res) => {
  const reg = await Registration.findOneAndUpdate(
    { emailVerifyHash: sha256(req.body.token), emailVerifyExpires: { $gt: new Date() } },
    { $set: { emailVerifiedAt: new Date() }, $unset: { emailVerifyHash: 1, emailVerifyExpires: 1 } },
    { new: true },
  );
  if (!reg) throw new AppError(400, 'This verification link is not valid or has expired. Please ask for a new one.', 'INVALID_VERIFICATION');
  await logSecurity('email_verified', { req, reg, email: reg.email });
  ok(res, { verified: true });
});

export const resendVerification = handler(async (req, res) => {
  const id = req.params.id;
  if ((await authorise(req, id)) !== 'participant') throw new AppError(403, 'Only the participant can do this', 'FORBIDDEN');
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  if (reg.emailVerifiedAt) return ok(res, { verified: true });
  await sendVerification(reg);
  ok(res, { sent: true });
});

export function registrationFilter(q: { search?: string; country?: string; ticketId?: string; status?: string; unassigned?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }, { registrationId: rx }];
  }
  if (q.country) filter.country = q.country;
  if (q.ticketId) filter.ticketId = q.ticketId;
  if (q.status) filter.registrationStatus = q.status;
  if (q.unassigned) filter.roomId = null;
  return filter;
}

export const listRegistrations = handler(async (req, res) => {
  const q = req.query as any;
  const filter = registrationFilter(q);
  const [items, total, countries] = await Promise.all([
    Registration.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).populate('ticketId', 'name').populate('roomId', 'name'),
    Registration.countDocuments(filter),
    Registration.distinct('country'),
  ]);
  ok(res, items, 200, { total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), countries: countries.filter(Boolean).sort() });
});

export const updateStatus = handler(async (req, res) => {
  const reg = await setRegistrationStatus(req.params.id, req.body.status);
  await audit(req, `registration.${req.body.status}`, reg.registrationId);
  ok(res, reg);
});

export const accessLink = handler(async (req, res) => {
  const reg = await Registration.findOne({ email: req.body.email }).sort({ active: -1, createdAt: -1 });
  if (reg) {
    await sendMail(reg.email, 'access_link', 'Your private booking link', {
      title: 'Your booking link',
      paragraphs: [`Hello ${reg.fullName},`, 'Open your booking with the button below. Do not share this link.'],
      rows: [['Registration ID', reg.registrationId]],
      button: { label: 'Open my booking', url: bookingUrl(reg.registrationId, reg.tokenEpoch ?? 0) },
    });
  }
  ok(res, { message: 'If a registration exists for that email, we have sent the link.' });
});

export const joinRoom = handler(async (req, res) => {
  const id = req.params.id;
  if ((await authorise(req, id)) !== 'participant') throw new AppError(403, 'Only the participant can join', 'FORBIDDEN');
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  if (!isConfirmed(reg)) throw new AppError(403, 'Your booking is not confirmed yet', 'NOT_ELIGIBLE');
  await assertConsent(reg);
  const room = await Room.findOne({ _id: reg.roomId, assignedParticipants: reg._id }).populate('leaderId', 'name');
  if (!room) throw new AppError(403, 'You have not been assigned to a room yet', 'NO_ROOM');
  if (!room.meetingUrl) throw new AppError(409, 'The joining link has not been published yet. Please check back closer to the event.', 'NO_LINK');
  const schedule = await Session.find({ roomId: room._id }).sort({ startTime: 1 }).select('title startTime endTime');
  ok(res, { room: room.name, meetingUrl: room.meetingUrl, qaInfo: room.qaInfo, schedule });
});

// ---------- Registration form settings and "Complete your profile" ----------
/** The sign-up form's published settings. Public: the form needs them before anyone has an account. */
export const registrationForm = handler(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  ok(res, publicForm(await publishedForm()));
});

export const adminRegistrationForm = handler(async (_req, res) => {
  const { draft, published, publishedAt } = await formView();
  ok(res, { draft: publicForm(draft), published: publicForm(published), publishedAt });
});

export const adminSaveRegistrationForm = handler(async (req, res) => {
  const parsed = registrationFormSchema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError(422, `${issue.path.join('.')}: ${issue.message}`, 'VALIDATION_ERROR');
  }
  const publish = req.query.publish === 'true';
  await SiteConfig.updateOne({ key: 'registration-form' }, { draft: parsed.data, ...(publish ? { published: parsed.data, publishedAt: new Date() } : {}) }, { upsert: true });
  await audit(req, publish ? 'registration-form.publish' : 'registration-form.draft', 'registration-form');
  const { draft, published, publishedAt } = await formView();
  ok(res, { draft: publicForm(draft), published: publicForm(published), publishedAt });
});

/** A participant adds optional details to their own account. Only the fields the Super Admin has enabled for the profile are saved. */
export const updateProfile = handler(async (req, res) => {
  const id = req.params.id;
  if ((await authorise(req, id)) !== 'participant') throw new AppError(403, 'Only the participant can change their profile', 'FORBIDDEN');
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  const parsed = profileSchema.parse(req.body);
  const config = await publishedForm();
  const allowed = new Set(config.fields.filter((f) => f.profile || f.mode !== 'hidden').map((f) => f.key));
  const changes: Record<string, string> = {};
  for (const key of Object.keys(FIELD_LABELS) as (keyof typeof FIELD_LABELS)[]) if (allowed.has(key) && key in req.body) changes[key] = parsed[key];
  reg.set(changes);
  await reg.save();
  ok(res, await publicView(id));
});

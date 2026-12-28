import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { ExperienceInvite, ExperienceKey, ExperienceSection, EXPERIENCE_KEYS, Registration } from '../models';
import { AppError } from '../utils';
import { ACTIVE_ELSEWHERE, acquire, activeElsewhere, holdsSession, singleSessionApplies } from './eventSession';
import { getSecurity, logSecurity, tokenValid } from './security';
import { isConfirmed } from './booking';
import { needsAcceptance } from './legal';
import { passAllows } from './passes';
import { summitShows } from './eventMode';

const base = { image: '', status: 'auto', opensAt: null as Date | null, closesAt: null as Date | null, visible: true };

/** The six sections until the Super Admin saves changes. */
export const DEFAULT_SECTIONS = {
  stage: { ...base, order: 1, icon: 'screen', access: 'ticket', url: '/virtual-rooms?tab=main', title: 'Main Stage', buttonText: 'Access Main Stage', description: 'Experience live keynotes, panel discussions and exclusive conversations with global CEOs, AI pioneers and industry leaders.' },
  qa: { ...base, order: 2, icon: 'question', access: 'ticket', url: '/virtual-rooms?tab=qa', title: 'Live Expert Q&A', buttonText: 'Join Live Q&A', description: 'Participate in live discussions, ask questions and gain valuable insights directly from industry experts.' },
  experts: { ...base, order: 3, icon: 'star', access: 'ticket', url: '/virtual-rooms?tab=experts', title: 'Exclusive Guest & Investor Interaction', buttonText: 'Connect with Experts', description: 'Connect directly with distinguished speakers, investors, founders and senior leaders through exclusive virtual meeting rooms.' },
  startups: { ...base, order: 4, icon: 'rocket', access: 'public', url: '/virtual-rooms?tab=startups', title: 'Startup Fair', buttonText: 'Explore Startup Fair', description: 'Discover innovative startups, explore emerging technologies and connect with ambitious founders.' },
  networking: { ...base, order: 5, icon: 'globe', access: 'public', url: '/virtual-rooms?tab=networking', title: 'Global Networking', buttonText: 'Start Networking', description: 'Build meaningful connections with professionals, entrepreneurs, AI experts and students from around the world.' },
  // There is no ceremony link yet, so it starts as "Coming Soon".
  awards: { ...base, order: 6, icon: 'trophy', access: 'public', url: '', status: 'upcoming', title: 'Awards & Prize Distribution', buttonText: 'Join Awards Ceremony', description: 'Celebrate innovation, recognise exceptional talent and witness the achievements of outstanding participants.' },
};

export type Section = Omit<(typeof DEFAULT_SECTIONS)['stage'], 'access' | 'status'> & { key: ExperienceKey; access: string; status: string };

const FIELDS = Object.keys(DEFAULT_SECTIONS.stage) as (keyof (typeof DEFAULT_SECTIONS)['stage'])[];
const merge = (key: ExperienceKey, saved: any): Section => ({
  key,
  ...DEFAULT_SECTIONS[key],
  ...(saved ? Object.fromEntries(FIELDS.map((f) => [f, saved[f]])) : {}),
});

export async function allSections() {
  const saved = new Map((await ExperienceSection.find()).map((d) => [d.key, d]));
  return EXPERIENCE_KEYS.map((k) => merge(k, saved.get(k))).sort((a, b) => a.order - b.order);
}
export const getSection = async (key: ExperienceKey) => merge(key, await ExperienceSection.findOne({ key }));

/** A status the admin chose wins; "auto" follows the opening and closing times. */
export function sectionState(s: Section, now = Date.now()): 'upcoming' | 'live' | 'closed' | 'disabled' {
  if (s.status !== 'auto') return s.status as 'upcoming' | 'live' | 'closed' | 'disabled';
  if (s.closesAt && now >= s.closesAt.getTime()) return 'closed';
  return s.opensAt && now < s.opensAt.getTime() ? 'upcoming' : 'live';
}

// ---------- Who is asking ----------
export async function findAttendee(req: Request) {
  const id = req.get('x-registration-id') ?? '';
  const token = req.get('x-access-token') ?? '';
  if (!id || !token) return null;
  const reg = await Registration.findOne({ registrationId: id });
  // The token must belong to this very account, be unexpired and not have been cancelled by a sign-out-everywhere.
  return reg && tokenValid(id, token, reg.tokenEpoch ?? 0) ? reg : null;
}

export interface Identity { _id: any; fullName: string; registrationId: string }

// Not the admin session secret, so a visitor pass can never be mistaken for an admin session.
const visitorSecret = () => `${env.JWT_SECRET}:visitor`;
export const visitorPass = (name: string) => {
  const id = new Types.ObjectId().toString();
  return { token: jwt.sign({ sub: id, name }, visitorSecret(), { algorithm: 'HS256', expiresIn: '7d' }), id, name };
};
function visitor(req: Request): Identity | null {
  const token = req.get('x-visitor-token');
  if (!token) return null;
  try {
    const c = jwt.verify(token, visitorSecret(), { algorithms: ['HS256'] }) as { sub: string; name: string };
    return { _id: new Types.ObjectId(c.sub), fullName: c.name, registrationId: `visitor-${c.sub}` };
  } catch {
    return null;
  }
}

export type Refusal = 'hidden' | 'disabled' | 'closed' | 'upcoming' | 'sign-in' | 'ticket' | 'upgrade' | 'consent' | 'invite' | 'suspended' | 'verify-email' | 'session';
export interface Access { section: Section; allowed: boolean; reason: Refusal | 'ok'; identity: Identity | null; reg?: any; sessionKey?: string }

const GONE = ['cancelled', 'rejected'];

/**
 * The one place that decides whether this request may use a section.
 * On top of the section's own rules, a signed-in attendee must hold a valid ticket (not suspended or revoked), have a verified email when the
 * Super Admin requires it, and, for categories limited to one device, be the one device admitted. Visitors in public sections are not affected.
 */
export async function resolveAccess(key: ExperienceKey, req: Request, opts: { admit?: boolean } = {}): Promise<Access> {
  const base = await resolveBase(key, req);
  const reg = base.reg;
  if (!base.allowed || !reg || base.identity?._id !== reg._id) return base;
  const deny = (reason: Refusal): Access => ({ ...base, allowed: false, reason, identity: null });
  // A suspended or revoked ticket is refused everywhere, including sections anyone else may enter.
  if ((reg.ticketStatus ?? 'active') !== 'active') return deny('suspended');
  if ((await getSecurity()).requireEmailVerification && !reg.emailVerifiedAt) return deny('verify-email');
  if (!(await singleSessionApplies(reg))) return base;
  const header = req.get('x-event-session') ?? '';
  if (await holdsSession(reg, header)) return { ...base, sessionKey: header };
  if (!opts.admit) {
    // Reads from a device that is not the admitted one are refused too.
    await logSecurity('access_denied', { req, reg, detail: { section: key, reason: (await activeElsewhere(reg)) ? 'active-elsewhere' : 'no-session' } });
    return deny('session');
  }
  try {
    const { key: fresh } = await acquire(reg, req, header);
    return { ...base, sessionKey: fresh };
  } catch (err: any) {
    if (err?.code === 'ACTIVE_ELSEWHERE') return deny('session');
    throw err;
  }
}

async function resolveBase(key: ExperienceKey, req: Request): Promise<Access> {
  const section = await getSection(key);
  const reg = await findAttendee(req);
  const tokens = (req.get('x-invite-token') ?? '').split(',').filter(Boolean).slice(0, 10);
  const matches = [...(tokens.length ? [{ token: { $in: tokens } }] : []), ...(reg ? [{ registrationId: reg._id }] : [])];
  const invite = matches.length ? await ExperienceInvite.findOne({ section: key, $or: matches }) : null;

  const account: Identity | null = reg && !GONE.includes(reg.registrationStatus) ? (reg as unknown as Identity) : null;
  const invited: Identity | null = invite ? { _id: invite._id, fullName: invite.name || invite.email.split('@')[0], registrationId: `invite-${invite._id}` } : null;
  const identity = account ?? invited ?? (section.access === 'public' ? visitor(req) : null);
  const result = (reason: Access['reason']): Access => ({ section, reason, allowed: reason === 'ok', identity: reason === 'ok' ? identity : null, reg: account ? reg : null });

  // Hidden by Event Mode. The awards have no switch of their own and follow the summit.
  if (!section.visible || !(await (key === 'awards' ? summitShows(req) : summitShows(req, key)))) return result('hidden');
  const state = sectionState(section);
  if (state !== 'live') return result(state);
  if (invite || section.access === 'public') return result('ok');
  if (section.access === 'invite') return result('invite');
  if (reg && (reg.ticketStatus ?? 'active') !== 'active' && !GONE.includes(reg.registrationStatus)) return result('suspended');
  if (!account || !reg) return result('sign-in');
  if (section.access === 'ticket' && !isConfirmed(reg)) return result('ticket');
  if (section.access === 'ticket' && !(await passAllows(reg, key))) return result('upgrade');
  return result((await needsAcceptance(reg)) ? 'consent' : 'ok');
}

const ERRORS: Record<Refusal, [number, string, string]> = {
  hidden: [404, 'This section is not available', 'NOT_FOUND'],
  disabled: [409, 'This section is temporarily unavailable.', 'DISABLED'],
  closed: [409, 'This session has ended.', 'SESSION_ENDED'],
  upcoming: [409, 'This section has not opened yet.', 'NOT_OPEN'],
  'sign-in': [401, 'Please log in with your registration to join', 'UNAUTHENTICATED'],
  ticket: [403, 'Your booking is not confirmed yet', 'NOT_ELIGIBLE'],
  upgrade: [403, 'Your pass does not include this. Upgrade your pass to join.', 'NOT_ELIGIBLE'],
  consent: [403, 'Please accept the current Terms & Conditions and Privacy Policy on your booking page', 'CONSENT_REQUIRED'],
  invite: [403, 'This section is by invitation only', 'NOT_INVITED'],
  suspended: [403, 'Your ticket has been suspended or revoked. Please contact the organisers.', 'TICKET_SUSPENDED'],
  'verify-email': [403, 'Please verify your email address to continue. We can send you a new verification email.', 'EMAIL_NOT_VERIFIED'],
  session: [409, ACTIVE_ELSEWHERE, 'ACTIVE_ELSEWHERE'],
};

export function assertAllowed(access: Access) {
  if (access.reason !== 'ok') throw new AppError(...ERRORS[access.reason]);
}

/** For actions that need to know who is taking part (joining a room, asking a question). */
export async function requireEntry(key: ExperienceKey, req: Request): Promise<Identity> {
  const access = await resolveAccess(key, req);
  assertAllowed(access);
  if (!access.identity) throw new AppError(401, 'Enter your name, or log in, to join', 'UNAUTHENTICATED');
  return access.identity;
}

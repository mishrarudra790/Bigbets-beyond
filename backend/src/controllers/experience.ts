import { EXPERIENCE_KEYS, ExperienceInvite, ExperienceKey, ExperienceSection, Registration, getEvent } from '../models';
import { audit } from '../middleware';
import { allSections, getSection, resolveAccess, sectionState, visitorPass } from '../services/access';
import { sendMail } from '../services/email';
import { siteFor } from '../services/eventMode';
import { AppError, clientUrls, handler, notFound, ok, randomToken } from '../utils';

const keyOf = (value: string) => {
  if (!EXPERIENCE_KEYS.includes(value as ExperienceKey)) throw notFound('Section');
  return value as ExperienceKey;
};

/** The homepage cards. Destination links are deliberately not part of this answer. */
export const listCards = handler(async (req, res) => {
  const [event, site] = await Promise.all([getEvent(), siteFor(req)]);
  const sections = event.published && site.mode === 'summit' ? (await allSections()).filter((s) => s.key === 'awards' || site.visibility[s.key]) : [];
  ok(res, sections.filter((s) => s.visible).map(({ url: _url, visible: _visible, status: _status, ...s }) => ({ ...s, state: sectionState({ ...s, status: _status, url: '', visible: true }) })));
});

/** Checks the caller and, only when they pass, hands over the destination. */
export const openSection = handler(async (req, res) => {
  const key = keyOf(req.params.key);
  const { section, allowed, reason, identity, sessionKey } = await resolveAccess(key, req, { admit: true });
  const hidden = reason === 'hidden';
  res.set('Cache-Control', 'no-store');
  if (sessionKey) res.set('X-Event-Session', sessionKey);
  ok(res, {
    session: sessionKey ? { key: sessionKey } : null,
    allowed, reason,
    title: hidden ? '' : section.title,
    access: section.access,
    opensAt: reason === 'upcoming' ? section.opensAt : null,
    url: allowed ? section.url : '',
    identity: identity ? { id: identity.registrationId, name: identity.fullName } : null,
  });
});

export const visitor = handler(async (req, res) => ok(res, visitorPass(req.body.name), 201));

// ---------- Super Admin ----------
export const adminSections = handler(async (_req, res) => {
  ok(res, (await allSections()).map((s) => ({ ...s, state: sectionState(s) })));
});

export const saveSection = handler(async (req, res) => {
  const key = keyOf(req.params.key);
  await ExperienceSection.updateOne({ key }, { $set: req.body }, { upsert: true });
  await audit(req, 'experience.update', key, { access: req.body.access, status: req.body.status });
  const s = await getSection(key);
  ok(res, { ...s, state: sectionState(s) });
});

const inviteLink = (key: string, token: string) => `${clientUrls[0]}/experience/${key}#invite=${token}`;
const inviteView = (i: any) => ({ _id: i._id, email: i.email, name: i.name, hasAccount: Boolean(i.registrationId), link: inviteLink(i.section, i.token), createdAt: i.createdAt });

async function emailInvite(key: ExperienceKey, invite: { email: string; name: string; token: string }) {
  const [section, event] = await Promise.all([getSection(key), getEvent()]);
  return sendMail(invite.email, 'experience_invite', `Your invitation: ${section.title} – ${event.name}`, {
    title: 'You are invited',
    paragraphs: [`Hello ${invite.name || 'there'},`, `You have been invited to "${section.title}". Open the button below to enter. This link is personal, so please do not share it.`],
    rows: [['Experience', section.title]],
    button: { label: 'Open my invitation', url: inviteLink(key, invite.token) },
  });
}

export const listInvites = handler(async (req, res) => {
  const invites = await ExperienceInvite.find({ section: keyOf(req.params.key) }).select('+token').sort({ createdAt: -1 });
  ok(res, invites.map(inviteView));
});

export const createInvite = handler(async (req, res) => {
  const key = keyOf(req.params.key);
  const { email, name, sendEmail } = req.body;
  if (await ExperienceInvite.exists({ section: key, email })) throw new AppError(409, 'This email is already invited to this section', 'DUPLICATE');
  const account = await Registration.findOne({ email }).sort({ active: -1, createdAt: -1 });
  const invite = await ExperienceInvite.create({ section: key, email, name, registrationId: account?._id ?? null, token: randomToken(24) });
  const mail = sendEmail ? await emailInvite(key, invite) : null;
  await audit(req, 'experience.invite', key, { email });
  ok(res, { ...inviteView(invite), mail }, 201);
});

export const sendInvite = handler(async (req, res) => {
  const key = keyOf(req.params.key);
  const invite = await ExperienceInvite.findOne({ _id: req.params.id, section: key }).select('+token');
  if (!invite) throw notFound('Invitation');
  ok(res, { mail: await emailInvite(key, invite) });
});

export const deleteInvite = handler(async (req, res) => {
  const key = keyOf(req.params.key);
  const invite = await ExperienceInvite.findOneAndDelete({ _id: req.params.id, section: key });
  if (!invite) throw notFound('Invitation');
  await audit(req, 'experience.uninvite', key, { email: invite.email });
  ok(res, { deleted: true });
});

import type { Request } from 'express';
import { ConsentRecord, EventSettings, POLICY_TYPES, Policy, PolicyType, Registration, getEvent } from '../models';
import { audit } from '../middleware';
import { siteFor } from '../services/eventMode';
import { assertCurrentVersions, currentPolicy, needsAcceptance, recordConsent, requestMeta } from '../services/legal';
import { AppError, escapeRegex, handler, notFound, ok, transaction } from '../utils';
import { verifyParticipant } from '../services/security';

const view = (p: Awaited<ReturnType<typeof currentPolicy>>, paid: boolean) => ({
  type: p.type,
  version: p.version,
  title: p.title,
  content: p.content,
  // Payment terms stay unpublished until paid registration is switched on.
  paymentContent: paid ? p.paymentContent : '',
  publishedAt: p.createdAt,
});

// The stored policies are written for the summit. While another event is on the website, they are shown under that event's name.
const forEvent = (text: string, name: string) => text.replace(/(Virtual )?AI (Event )?Summit 2027/g, () => name).replace(/\bSummit\b/g, 'Event').replace(/\bsummit\b/g, 'event');

export const getLegal = handler(async (req, res) => {
  const site = await siteFor(req);
  const name = site.mode === 'event' ? site.event?.name : '';
  const paid = Boolean((await getEvent()).paidEntry);
  const policies = await Promise.all(POLICY_TYPES.map(currentPolicy));
  const shown = (p: (typeof policies)[number]) => {
    const v = view(p, paid);
    return name ? { ...v, content: forEvent(v.content ?? '', name), paymentContent: forEvent(v.paymentContent ?? '', name) } : v;
  };
  ok(res, { paidRegistrationEnabled: paid, policies: Object.fromEntries(policies.map((p) => [p.type, shown(p)])) });
});

/** Only the participant may give or change their own consent; admins cannot do it for them. */
async function participant(req: Request) {
  const id = req.params.id;
  if (!(await verifyParticipant(id, req.get('x-access-token') ?? ''))) {
    throw new AppError(401, 'Please log in to manage your consent', 'UNAUTHENTICATED');
  }
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  return reg;
}

export const acceptPolicies = handler(async (req, res) => {
  const reg = await participant(req);
  const { termsVersion, privacyVersion, communicationConsent, recordingConsent } = req.body;
  await assertCurrentVersions(termsVersion, privacyVersion);
  const choice = { termsVersion, privacyVersion, communication: communicationConsent, recording: recordingConsent };
  await transaction(async (session) => {
    await Registration.updateOne({ _id: reg._id }, { consent: { ...choice, acceptedAt: new Date() } }, { session });
    await recordConsent(reg, choice, 'reacceptance', requestMeta(req), session);
  });
  ok(res, { accepted: true });
});

export const updatePreferences = handler(async (req, res) => {
  const reg = await participant(req);
  if (!reg.consent?.termsVersion || (await needsAcceptance(reg))) {
    throw new AppError(409, 'Please accept the current policies first', 'CONSENT_REQUIRED');
  }
  const choice = {
    termsVersion: reg.consent.termsVersion,
    privacyVersion: reg.consent.privacyVersion!,
    communication: req.body.communicationConsent,
    recording: req.body.recordingConsent,
  };
  if (choice.communication !== reg.consent.communication || choice.recording !== reg.consent.recording) {
    await transaction(async (session) => {
      await Registration.updateOne({ _id: reg._id }, { 'consent.communication': choice.communication, 'consent.recording': choice.recording }, { session });
      await recordConsent(reg, choice, 'preferences_update', requestMeta(req), session);
    });
  }
  ok(res, { saved: true });
});

// ---------- Admin ----------
export const adminPolicies = handler(async (_req, res) => {
  await currentPolicy('terms'); // creates the defaults on first use
  const [event, versions] = await Promise.all([getEvent(), Policy.find().sort({ type: 1, version: -1 })]);
  ok(res, { paidRegistrationEnabled: Boolean(event.paidEntry), versions });
});

export const publishPolicy = handler(async (req, res) => {
  const type = req.params.type as PolicyType;
  if (!POLICY_TYPES.includes(type)) throw notFound('Policy');
  const { baseVersion, ...data } = req.body;
  const current = await currentPolicy(type);
  if (current.version !== baseVersion) throw new AppError(409, 'Someone published a newer version. Reload and try again.', 'STALE_VERSION');
  const policy = await Policy.create({ ...data, type, version: baseVersion + 1, publishedByEmail: req.admin!.email });
  await audit(req, 'policy.publish', type, { version: policy.version, requiresReacceptance: policy.requiresReacceptance });
  ok(res, policy, 201);
});

export const setPaidRegistration = handler(async (req, res) => {
  const { enabled, gatewayApproved } = req.body;
  if (enabled) {
    if (!gatewayApproved) throw new AppError(409, 'Confirm that the payment gateway has been approved', 'GATEWAY_NOT_APPROVED');
    const refund = await currentPolicy('refund');
    if (refund.isDefault || !refund.paymentContent.trim()) {
      throw new AppError(409, 'First publish your own refund policy, including its payment terms', 'REFUND_POLICY_REQUIRED');
    }
  }
  await getEvent();
  await EventSettings.updateOne({ key: 'main' }, { paidEntry: enabled });
  await audit(req, 'payments.paid_registration', 'main', { enabled });
  ok(res, { paidRegistrationEnabled: enabled });
});

export const listConsents = handler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 100) : '';
  const rx = new RegExp(escapeRegex(search), 'i');
  const filter = search ? { $or: [{ email: rx }, { registrationId: rx }] } : {};
  const [items, total] = await Promise.all([
    ConsentRecord.find(filter).sort({ acceptedAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20),
    ConsentRecord.countDocuments(filter),
  ]);
  ok(res, items, 200, { total, page, pages: Math.max(1, Math.ceil(total / 20)) });
});

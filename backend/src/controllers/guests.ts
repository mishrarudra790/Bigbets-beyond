import type { Request } from 'express';
import { isValidObjectId } from 'mongoose';
import { EventSettings, Speaker, getEvent } from '../models';
import { audit } from '../middleware';
import { AppError, clientUrls, handler, ok, randomToken, safeEqual } from '../utils';
import { guestProfileSchema } from '../validators';
import { storeImage } from './content';

const linkFor = (key: string) => `${clientUrls[0]}/guest/join#key=${key}`;
const editLinkFor = (key: string) => `${clientUrls[0]}/guest/join#edit=${key}`;

async function currentKey() {
  await getEvent();
  return (await EventSettings.findOne({ key: 'main' }).select('guestFormKey'))?.guestFormKey ?? '';
}

async function assertKey(req: Request) {
  const key = await currentKey();
  if (!key || !safeEqual(req.get('x-guest-key') ?? '', key)) {
    throw new AppError(403, 'This guest link is not valid any more. Ask the organisers for a new one.', 'INVALID_GUEST_LINK');
  }
}

export const guestForm = handler(async (req, res) => {
  await assertKey(req);
  ok(res, { eventName: (await getEvent()).name });
});

/** Validates the form and refuses a number or LinkedIn address that belongs to another profile. */
async function readProfile(req: Request, ownId?: string) {
  const parsed = guestProfileSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(422, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  const { confirm: _confirm, ...details } = parsed.data;
  const taken = [{ whatsapp: details.whatsapp }, ...(details.linkedin ? [{ linkedin: details.linkedin }] : [])];
  if (await Speaker.exists({ $or: taken, ...(ownId ? { _id: { $ne: ownId } } : {}) })) {
    throw new AppError(409, 'A profile with this WhatsApp number or LinkedIn address already exists. Use your personal edit link, or ask the organisers.', 'DUPLICATE_PROFILE');
  }
  return details;
}

/** A guest's own profile. It appears on the website as soon as it is saved. */
export const submitProfile = handler(async (req, res) => {
  await assertKey(req);
  const details = await readProfile(req);
  const image = req.file ? (await storeImage(req.file.buffer)).url : '';
  const editKey = randomToken(24);
  const speaker = await Speaker.create({ ...details, image, editKey, selfRegistered: true, consentAt: new Date(), order: await Speaker.countDocuments() });
  await audit(req, 'guest.self_register', speaker.id, { name: speaker.name });
  ok(res, { name: speaker.name, editLink: editLinkFor(editKey) }, 201);
});

/** The one profile a personal edit link opens. */
async function ownProfile(req: Request) {
  const key = req.get('x-edit-key') ?? '';
  const speaker = key ? await Speaker.findOne({ editKey: key }).select('+phone +whatsapp') : null;
  if (!speaker) throw new AppError(403, 'This edit link is not valid any more. Ask the organisers for a new one.', 'INVALID_EDIT_LINK');
  return speaker;
}

export const myProfile = handler(async (req, res) => {
  const { name, organization, designation, country, biography, linkedin, image, phone, whatsapp } = await ownProfile(req);
  ok(res, { name, organization, designation, country, biography, linkedin, image, phone, whatsapp });
});

export const updateProfile = handler(async (req, res) => {
  const speaker = await ownProfile(req);
  const details = await readProfile(req, speaker.id);
  // Without a new file the current photo stays.
  const image = req.file ? (await storeImage(req.file.buffer)).url : speaker.image;
  speaker.set({ ...details, image, consentAt: new Date() });
  await speaker.save();
  await audit(req, 'guest.self_update', speaker.id, { name: speaker.name });
  ok(res, { name: speaker.name, editLink: editLinkFor(req.get('x-edit-key')!) });
});

/** An admin fetches a guest's personal edit link, or replaces it so the old one stops working. */
export const guestEditLink = handler(async (req, res) => {
  const speaker = isValidObjectId(req.params.id) ? await Speaker.findById(req.params.id).select('+editKey') : null;
  if (!speaker) throw new AppError(404, 'Guest not found', 'NOT_FOUND');
  const replace = req.body?.replace === true;
  if (replace || !speaker.editKey) {
    speaker.editKey = randomToken(24);
    await speaker.save();
    await audit(req, 'guest.edit_link', speaker.id);
  }
  ok(res, { link: editLinkFor(speaker.editKey) });
});

export const getGuestLink = handler(async (req, res) => {
  let key = await currentKey();
  if (!key) {
    key = randomToken(24);
    await EventSettings.updateOne({ key: 'main' }, { guestFormKey: key });
  }
  ok(res, { link: linkFor(key) });
});

/** Issues a new link; the old one stops working at once. */
export const resetGuestLink = handler(async (req, res) => {
  await getEvent();
  const key = randomToken(24);
  await EventSettings.updateOne({ key: 'main' }, { guestFormKey: key });
  await audit(req, 'guest.link_reset', 'main');
  ok(res, { link: linkFor(key) });
});

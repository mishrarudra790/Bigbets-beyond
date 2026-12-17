import type { Request } from 'express';
import { EventSettings, Speaker, getEvent } from '../models';
import { audit } from '../middleware';
import { AppError, clientUrls, handler, ok, randomToken, safeEqual } from '../utils';
import { guestProfileSchema } from '../validators';
import { storeImage } from './content';

const linkFor = (key: string) => `${clientUrls[0]}/guest/join#key=${key}`;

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

/** A guest's own profile. It appears on the website as soon as it is saved. */
export const submitProfile = handler(async (req, res) => {
  await assertKey(req);
  const parsed = guestProfileSchema.safeParse(req.body);
  if (!parsed.success) throw new AppError(422, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  const { confirm: _confirm, ...details } = parsed.data;
  // One profile per person, and nobody can overwrite somebody else's.
  const taken = [{ whatsapp: details.whatsapp }, ...(details.linkedin ? [{ linkedin: details.linkedin }] : [])];
  if (await Speaker.exists({ $or: taken })) {
    throw new AppError(409, 'A profile with this WhatsApp number or LinkedIn address already exists. Ask the organisers to change it.', 'DUPLICATE_PROFILE');
  }
  const image = req.file ? (await storeImage(req.file.buffer)).url : '';
  const speaker = await Speaker.create({ ...details, image, selfRegistered: true, consentAt: new Date(), order: await Speaker.countDocuments() });
  await audit(req, 'guest.self_register', speaker.id, { name: speaker.name });
  ok(res, { name: speaker.name }, 201);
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

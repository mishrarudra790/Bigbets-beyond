import type { ClientSession } from 'mongoose';
import { Registration, Room, Ticket, Id, getEvent } from '../models';
import bcrypt from 'bcrypt';
import { BCRYPT_ROUNDS } from '../controllers/auth';
import { AppError, newRegistrationId, notFound, transaction } from '../utils';
import { notifyRegistration, notifyRoom, queueMail } from './email';
import { assertCurrentVersions, recordConsent } from './legal';
import { payuConfigured } from './payu';
import { ALREADY_REGISTERED, normalizeEmail } from './security';
import { PASSES, TIERS, Tier, assertPrice, assertStatus, claimInvite, priceNow, saleStatus } from './passes';
import type { RegistrationInput } from '../validators';

export const isConfirmed = (r: { registrationStatus: string; ticketStatus?: string }) => r.registrationStatus === 'approved' && (r.ticketStatus ?? 'active') === 'active';

/** Takes one seat. The condition and decrement are one operation, so it cannot oversell. */
export async function takeSeat(ticketId: Id, session: ClientSession) {
  return Ticket.findOneAndUpdate({ _id: ticketId, available: { $gt: 0 } }, { $inc: { available: -1 } }, { new: true, session });
}

export async function releaseSeat(reg: { seatAllocated: boolean; ticketId: Id }, session: ClientSession) {
  if (!reg.seatAllocated) return;
  await Ticket.updateOne({ _id: reg.ticketId }, { $inc: { available: 1 } }, { session });
  reg.seatAllocated = false;
}

type Loose = Omit<RegistrationInput, 'mobile' | 'country' | 'organization' | 'designation' | 'linkedin' | 'category'> & Partial<Pick<RegistrationInput, 'mobile' | 'country' | 'organization' | 'designation' | 'linkedin' | 'category'>>;
type Extra = { companyWebsite?: string; expectedPrice?: number; invite?: { _id: unknown; tier: string; price?: number | null; registrationId?: unknown } };

export async function createRegistration(input: Loose & Extra, meta: { ip?: string; userAgent?: string } = {}) {
  const event = await getEvent();
  if (!event.published) throw new AppError(403, 'Registration is not open yet', 'REGISTRATION_CLOSED');

  const { password, acceptTerms, acceptPrivacy, termsVersion, privacyVersion, communicationConsent, recordingConsent, invite, expectedPrice, ...details } = input;
  await assertCurrentVersions(termsVersion, privacyVersion);
  const consent = { termsVersion, privacyVersion, communication: communicationConsent, recording: recordingConsent };
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    const result = await transaction(async (session) => {
      const ticket = await Ticket.findById(input.ticketId).session(session);
      // Passes replace the older tickets once they exist. A private pass needs its own invitation.
      const sold = ticket?.tier
        ? !PASSES[ticket.tier as Tier].private || invite?.tier === ticket.tier
        : ticket?.enabled && !(await Ticket.exists({ tier: { $in: TIERS } }).session(session));
      if (!ticket || !sold) throw new AppError(400, 'This ticket is not available', 'TICKET_UNAVAILABLE');
      if (ticket.tier) assertStatus(saleStatus(ticket));
      else if (ticket.bookingDeadline < new Date()) throw new AppError(400, 'Booking for this ticket has closed', 'DEADLINE_PASSED');

      // Paid tickets stay pending, holding the seat, until PayU confirms the payment.
      // A pass is never given away just because payments are switched off.
      const price = ticket.tier ? priceNow(ticket, invite) : event.paidRegistrationEnabled ? ticket.price ?? 0 : 0;
      assertPrice(expectedPrice, price);
      const mustPay = price > 0;
      // The payment provider needs a phone number for the buyer; a free pass does not.
      if (mustPay && !details.mobile) throw new AppError(422, 'Add your mobile number to continue to payment.', 'MOBILE_REQUIRED');
      if (mustPay && (!payuConfigured() || !event.paidRegistrationEnabled)) throw new AppError(503, 'Payments are not available right now. Please try again later.', 'PAYMENTS_UNAVAILABLE');
      if (!(await takeSeat(ticket._id, session))) throw new AppError(409, 'This ticket is sold out', 'SOLD_OUT');

      const [reg] = await Registration.create(
        [{
          ...details,
          emailKey: normalizeEmail(details.email),
          passwordHash,
          inviteId: invite?._id,
          consent: { ...consent, acceptedAt: new Date() },
          registrationId: newRegistrationId(),
          registrationStatus: mustPay ? 'pending' : 'approved',
          payment: mustPay ? { status: 'pending', amount: price } : undefined,
          seatAllocated: true,
        }],
        { session },
      );
      await recordConsent(reg, consent, 'registration', meta, session);
      if (invite) await claimInvite(invite, reg._id, session);
      return reg;
    });
    if (isConfirmed(result)) {
      queueMail(async () => {
        await notifyRegistration('booking_confirmation', result);
      });
    }
    return result;
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new AppError(409, ALREADY_REGISTERED, 'ALREADY_REGISTERED');
    }
    throw err;
  }
}

export async function setRegistrationStatus(id: string, status: 'approved' | 'rejected') {
  const { reg, changed } = await transaction(async (session) => {
    const reg = await Registration.findById(id).session(session);
    if (!reg) throw notFound('Registration');
    if (reg.registrationStatus === status) return { reg, changed: false };
    if (reg.registrationStatus === 'cancelled') {
      throw new AppError(409, `Cannot change a registration that is ${reg.registrationStatus}`, 'INVALID_STATE');
    }
    if (status === 'approved') {
      if (!reg.seatAllocated) {
        if (!(await takeSeat(reg.ticketId, session))) throw new AppError(409, 'No seats remain for this ticket', 'SOLD_OUT');
        reg.seatAllocated = true;
      }
      reg.active = true;
    } else {
      await releaseSeat(reg, session);
      await Room.updateMany({ assignedParticipants: reg._id }, { $pull: { assignedParticipants: reg._id } }, { session });
      reg.roomId = null;
      reg.active = false;
    }
    reg.registrationStatus = status;
    try {
      await reg.save({ session });
    } catch (err: any) {
      if (err?.code === 11000) throw new AppError(409, 'This email already has another active registration', 'DUPLICATE_REGISTRATION');
      throw err;
    }
    return { reg, changed: true };
  });

  if (changed) {
    queueMail(async () => {
      await notifyRegistration(status === 'approved' ? 'registration_approved' : 'registration_rejected', reg);
      if (isConfirmed(reg)) await notifyRegistration('booking_confirmation', reg);
    });
  }
  return reg;
}

export async function assignRoom(roomId: string, registrationDbId: string, remove = false) {
  const { reg, room, changed } = await transaction(async (session) => {
    const reg = await Registration.findById(registrationDbId).session(session);
    if (!reg) throw notFound('Registration');
    const current = await Room.findById(roomId).session(session);
    if (!current) throw notFound('Room');
    const already = current.assignedParticipants.some((p) => p.equals(reg._id));

    if (remove) {
      await Room.updateOne({ _id: roomId }, { $pull: { assignedParticipants: reg._id } }, { session });
      if (reg.roomId?.toString() === roomId) reg.roomId = null;
      await reg.save({ session });
      return { reg, room: current, changed: false };
    }
    if (!isConfirmed(reg)) throw new AppError(409, 'Only approved and confirmed participants can be assigned to a room', 'NOT_ELIGIBLE');
    if (already) return { reg, room: current, changed: false };

    const room = await Room.findOneAndUpdate(
      { _id: roomId, $expr: { $lt: [{ $size: '$assignedParticipants' }, '$capacity'] } },
      { $push: { assignedParticipants: reg._id } },
      { new: true, session },
    );
    if (!room) throw new AppError(409, 'This room is full', 'ROOM_FULL');
    await Room.updateMany({ _id: { $ne: room._id }, assignedParticipants: reg._id }, { $pull: { assignedParticipants: reg._id } }, { session });
    reg.roomId = room._id;
    await reg.save({ session });
    return { reg, room, changed: true };
  });
  if (changed) queueMail(() => notifyRoom(reg, room.name));
  return reg;
}

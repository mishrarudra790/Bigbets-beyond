import type { ClientSession } from 'mongoose';
import { env } from '../config/env';
import { BookingHold, Registration, Room, Ticket, Id, getEvent } from '../models';
import { AppError, newRegistrationId, notFound, transaction } from '../utils';
import { notifyRegistration, notifyRoom, queueMail } from './email';
import type { RegistrationInput } from '../validators';

export const PAID_OK = ['paid', 'not_required', 'partially_refunded'];
export const isConfirmed = (r: { registrationStatus: string; paymentStatus: string }) =>
  r.registrationStatus === 'approved' && PAID_OK.includes(r.paymentStatus);

/** Takes one seat. The condition and decrement are one operation, so it cannot oversell. */
export async function takeSeat(ticketId: Id, session: ClientSession) {
  return Ticket.findOneAndUpdate({ _id: ticketId, available: { $gt: 0 } }, { $inc: { available: -1 } }, { new: true, session });
}

export async function releaseSeat(reg: { seatAllocated: boolean; ticketId: Id }, session: ClientSession) {
  if (!reg.seatAllocated) return;
  await Ticket.updateOne({ _id: reg.ticketId }, { $inc: { available: 1 } }, { session });
  reg.seatAllocated = false;
}

export async function createRegistration(input: RegistrationInput) {
  const event = await getEvent();
  if (!event.published) throw new AppError(403, 'Registration is not open yet', 'REGISTRATION_CLOSED');
  await expireHolds();

  try {
    const result = await transaction(async (session) => {
      const ticket = await Ticket.findById(input.ticketId).session(session);
      if (!ticket || !ticket.enabled) throw new AppError(400, 'This ticket is not available', 'TICKET_UNAVAILABLE');
      if (ticket.bookingDeadline < new Date()) throw new AppError(400, 'Booking for this ticket has closed', 'DEADLINE_PASSED');

      const paid = ticket.price > 0;
      if (paid) {
        if (!(await takeSeat(ticket._id, session))) throw new AppError(409, 'This ticket is sold out', 'SOLD_OUT');
      } else if (ticket.available <= 0) {
        // Free applications consume a seat only on approval.
        throw new AppError(409, 'This ticket is sold out', 'SOLD_OUT');
      }

      const [reg] = await Registration.create(
        [{
          ...input,
          registrationId: newRegistrationId(),
          registrationStatus: paid ? 'pending_payment' : 'pending',
          paymentStatus: paid ? 'pending' : 'not_required',
          amount: ticket.price,
          currency: ticket.currency,
          requiresApproval: paid ? ticket.requiresApproval : true,
          seatAllocated: paid,
        }],
        { session },
      );
      let holdExpiresAt: Date | null = null;
      if (paid) {
        holdExpiresAt = new Date(Date.now() + env.HOLD_MINUTES * 60_000);
        await BookingHold.create([{ registrationId: reg._id, ticketId: ticket._id, expiresAt: holdExpiresAt }], { session });
      }
      return { reg, holdExpiresAt };
    });
    queueMail(() => notifyRegistration('registration_received', result.reg));
    return result;
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new AppError(409, 'A registration already exists for this email address. Use "Email me my booking link" to open it.', 'DUPLICATE_REGISTRATION');
    }
    throw err;
  }
}

/** Releases inventory held by unpaid bookings whose hold has run out. Safe to run concurrently. */
export async function expireHolds(now = new Date()) {
  const due = await BookingHold.find({ status: 'active', expiresAt: { $lte: now } }).limit(200);
  let count = 0;
  for (const hold of due) {
    const expired = await transaction(async (session) => {
      const claimed = await BookingHold.findOneAndUpdate({ _id: hold._id, status: 'active' }, { status: 'expired' }, { session });
      if (!claimed) return false;
      const reg = await Registration.findById(hold.registrationId).session(session);
      if (!reg || reg.registrationStatus !== 'pending_payment') return false;
      await releaseSeat(reg, session);
      reg.registrationStatus = 'expired';
      reg.active = false;
      await reg.save({ session });
      return true;
    });
    if (expired) count++;
  }
  return count;
}

export async function setRegistrationStatus(id: string, status: 'approved' | 'rejected') {
  const { reg, changed } = await transaction(async (session) => {
    const reg = await Registration.findById(id).session(session);
    if (!reg) throw notFound('Registration');
    if (reg.registrationStatus === status) return { reg, changed: false };
    if (['expired', 'cancelled', 'pending_payment'].includes(reg.registrationStatus)) {
      throw new AppError(409, `Cannot change a registration that is ${reg.registrationStatus.replace(/_/g, ' ')}`, 'INVALID_STATE');
    }
    if (status === 'approved') {
      if (!PAID_OK.includes(reg.paymentStatus)) throw new AppError(409, 'Payment has not been verified', 'PAYMENT_REQUIRED');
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
      if (reg.paymentStatus === 'paid') reg.paymentStatus = 'refund_due';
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

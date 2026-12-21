import { isValidObjectId } from 'mongoose';
import { Registration } from '../models';
import { audit, readAdmin } from '../middleware';
import { notifyRegistration } from '../services/email';
import { TIERS } from '../services/passes';
import { TICKET_DEFAULTS, TICKET_H, TICKET_W, TicketSettings, saveTicketSettings, scanUrl, ticketDate, ticketFor, ticketLayout, ticketSettings } from '../services/ticketDesign';
import { verifyParticipant } from '../services/security';
import { AppError, handler, notFound, ok } from '../utils';

/** The ticket as drawing steps. A suspended or revoked ticket gives its status only. */
async function view(reg: any) {
  const status: string = reg.ticketStatus ?? 'active';
  const ticket = await ticketFor(reg);
  if (!ticket) throw new AppError(409, 'Your ticket is created once the booking is confirmed.', 'NO_TICKET');
  return {
    width: TICKET_W, height: TICKET_H, ticketId: ticket.ticketId, tier: ticket.tier, category: ticket.label,
    status, emailVerified: Boolean(reg.emailVerifiedAt), ops: status === 'active' ? ticket.ops : null,
  };
}

export const myTicket = handler(async (req, res) => {
  const id = req.params.id;
  if (!(await verifyParticipant(id, req.get('x-access-token') ?? '')) && !(await readAdmin(req))) {
    throw new AppError(401, 'This link is not valid. Request a new booking link by email.', 'UNAUTHENTICATED');
  }
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  res.set('Cache-Control', 'no-store');
  ok(res, await view(reg));
});

const byId = async (id: string) => {
  const reg = isValidObjectId(id) ? await Registration.findById(id) : null;
  if (!reg) throw notFound('Registration');
  return reg;
};

export const adminTicket = handler(async (req, res) => ok(res, await view(await byId(req.params.id))));

export const resendTicket = handler(async (req, res) => {
  const reg = await byId(req.params.id);
  if (reg.registrationStatus !== 'approved' || (reg.ticketStatus ?? 'active') !== 'active') {
    throw new AppError(409, 'Only a confirmed, active ticket can be sent.', 'NOT_ELIGIBLE');
  }
  await notifyRegistration('booking_confirmation', reg);
  await audit(req, 'ticket.resend', reg.registrationId);
  ok(res, { sent: true });
});

/** A preview of every category, drawn with placeholders in place of a person's details. */
async function previews(settings: TicketSettings) {
  const dateText = await ticketDate(settings);
  return TIERS.map((tier) => ({
    tier, width: TICKET_W, height: TICKET_H,
    ops: ticketLayout(settings, { tier, name: 'Attendee Name', ticketId: 'BYD27-XXXX-XXXXXXXX', qrUrl: scanUrl('preview'), dateText }),
  }));
}

export const getDesign = handler(async (_req, res) => {
  const settings = await ticketSettings();
  ok(res, { settings, defaults: TICKET_DEFAULTS, previews: await previews(settings) });
});

export const previewDesign = handler(async (req, res) => ok(res, { previews: await previews(req.body) }));

export const saveDesign = handler(async (req, res) => {
  await saveTicketSettings(req.body);
  await audit(req, 'ticket-design.save', 'ticket-templates', req.body);
  const settings = await ticketSettings();
  ok(res, { settings, defaults: TICKET_DEFAULTS, previews: await previews(settings) });
});

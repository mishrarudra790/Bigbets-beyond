import { Router } from 'express';
import multer from 'multer';
import * as auth from '../controllers/auth';
import * as admin from '../controllers/admin';
import * as booking from '../controllers/bookings';
import * as content from '../controllers/content';
import * as tables from '../controllers/tables';
import * as legal from '../controllers/legal';
import { limiter, objectIdParam as id, requireAdmin, validate } from '../middleware';
import * as v from '../validators';
import { env } from '../config/env';
import { sendDueReminder } from '../services/scheduler';
import { AppError } from '../utils';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

// Roles: superadmin passes every check.
const anyAdmin = requireAdmin();
const manager = requireAdmin('manager');
const owner = requireAdmin('superadmin');

export const api = Router();

api.get('/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));

// Vercel Cron calls this with "Authorization: Bearer <CRON_SECRET>".
api.get('/cron/reminder', async (req, res, next) => {
  if (!env.CRON_SECRET || req.get('authorization') !== `Bearer ${env.CRON_SECRET}`) return next(new AppError(401, 'Not authorised', 'UNAUTHORISED'));
  try {
    res.json({ success: true, data: { sent: await sendDueReminder() } });
  } catch (err) {
    next(err);
  }
});

api.post('/auth/login', limiter(10), validate(v.loginSchema), auth.login);
api.post('/auth/logout', anyAdmin, auth.logout);
api.get('/auth/me', auth.me);
api.post('/auth/forgot-password', limiter(5), validate(v.forgotSchema), auth.forgotPassword);
api.post('/auth/reset-password', limiter(10), validate(v.resetSchema), auth.resetPassword);

api.get('/event', content.getEventDetails);
api.put('/event', manager, validate(v.eventSchema), content.updateEvent);
api.post('/contact', limiter(5), validate(v.contactSchema), content.contact);

api.post('/registrations', limiter(20), validate(v.registrationSchema), booking.register);
api.post('/registrations/login', limiter(10), validate(v.participantLoginSchema), booking.participantLogin);
api.post('/registrations/access-link', limiter(5), validate(v.accessLinkSchema), booking.accessLink);
api.get('/registrations', anyAdmin, validate(v.registrationQuery, 'query'), booking.listRegistrations);
api.get('/registrations/:id', limiter(300), booking.getRegistration);
api.get('/registrations/:id/join', limiter(60), booking.joinRoom);
api.patch('/registrations/:id/status', manager, id, validate(v.statusSchema), booking.updateStatus);

api.get('/legal', legal.getLegal);
api.post('/registrations/:id/consent', limiter(30), validate(v.consentSchema), legal.acceptPolicies);
api.patch('/registrations/:id/consent', limiter(30), validate(v.preferencesSchema), legal.updatePreferences);
api.get('/admin/policies', anyAdmin, legal.adminPolicies);
api.post('/admin/policies/:type', manager, validate(v.policySchema), legal.publishPolicy);
api.put('/admin/paid-registration', owner, validate(v.paidRegistrationSchema), legal.setPaidRegistration);
api.get('/admin/consents', anyAdmin, legal.listConsents);

api.get('/speakers', content.listSpeakers);
api.get('/speakers/:id', id, content.getSpeaker);
api.post('/speakers', manager, validate(v.speakerSchema), content.createSpeaker);
api.put('/speakers/:id', manager, id, validate(v.speakerSchema), content.updateSpeaker);
api.delete('/speakers/:id', manager, id, content.deleteSpeaker);
api.post('/uploads', manager, upload.single('image'), content.uploadImage);
api.get('/uploads/:id', id, content.getUpload);

api.get('/agenda', content.listAgenda);
api.post('/agenda', manager, validate(v.sessionSchema), content.createSession);
api.put('/agenda/:id', manager, id, validate(v.sessionSchema), content.updateSession);
api.delete('/agenda/:id', manager, id, content.deleteSession);

api.get('/rooms', content.listRooms);
api.get('/rooms/:id', id, content.getRoom);
api.post('/rooms', manager, validate(v.roomSchema), content.createRoom);
api.put('/rooms/:id', manager, id, validate(v.roomSchema), content.updateRoom);
api.post('/rooms/:id/assign', manager, id, validate(v.assignSchema), content.assignToRoom);

api.get('/tables', limiter(300), tables.listTables);
api.get('/tables/:id/join', limiter(60), id, tables.joinTable);
api.get('/admin/tables', anyAdmin, tables.listAllTables);
api.post('/admin/tables', manager, validate(v.tableSchema), tables.createTable);
api.put('/admin/tables/:id', manager, id, validate(v.tableSchema), tables.updateTable);
api.delete('/admin/tables/:id', manager, id, tables.deleteTable);

api.get('/tickets', content.listTickets);
api.post('/tickets', manager, validate(v.ticketSchema), content.createTicket);
api.put('/tickets/:id', manager, id, validate(v.ticketSchema), content.updateTicket);
api.delete('/tickets/:id', manager, id, content.deleteTicket);

api.get('/admin/dashboard', anyAdmin, admin.dashboard);
api.get('/admin/reports', anyAdmin, admin.reports);
api.get('/admin/activity', anyAdmin, admin.activity);
api.post('/admin/broadcast', manager, validate(v.broadcastSchema), admin.sendBroadcast);
api.post('/admin/users', owner, validate(v.adminUserSchema), admin.createAdmin);

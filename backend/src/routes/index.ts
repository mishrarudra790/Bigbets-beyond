import { Router } from 'express';
import multer from 'multer';
import * as auth from '../controllers/auth';
import * as admin from '../controllers/admin';
import * as booking from '../controllers/bookings';
import * as content from '../controllers/content';
import { limiter, objectIdParam as id, requireAdmin, validate } from '../middleware';
import * as v from '../validators';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

// Roles: superadmin passes every check.
const anyAdmin = requireAdmin();
const manager = requireAdmin('manager');
const finance = requireAdmin('finance');
const owner = requireAdmin('superadmin');

export const api = Router();

api.get('/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));

api.post('/auth/login', limiter(10), validate(v.loginSchema), auth.login);
api.post('/auth/logout', anyAdmin, auth.logout);
api.get('/auth/me', auth.me);
api.post('/auth/forgot-password', limiter(5), validate(v.forgotSchema), auth.forgotPassword);
api.post('/auth/reset-password', limiter(10), validate(v.resetSchema), auth.resetPassword);

api.get('/event', content.getEventDetails);
api.put('/event', manager, validate(v.eventSchema), content.updateEvent);
api.post('/contact', limiter(5), validate(v.contactSchema), content.contact);

api.post('/registrations', limiter(20), validate(v.registrationSchema), booking.register);
api.post('/registrations/access-link', limiter(5), validate(v.accessLinkSchema), booking.accessLink);
api.get('/registrations', anyAdmin, validate(v.registrationQuery, 'query'), booking.listRegistrations);
api.get('/registrations/:id', limiter(300), booking.getRegistration);
api.get('/registrations/:id/join', limiter(60), booking.joinRoom);
api.patch('/registrations/:id/status', manager, id, validate(v.statusSchema), booking.updateStatus);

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

api.get('/tickets', content.listTickets);
api.post('/tickets', manager, validate(v.ticketSchema), content.createTicket);
api.put('/tickets/:id', manager, id, validate(v.ticketSchema), content.updateTicket);
api.delete('/tickets/:id', manager, id, content.deleteTicket);

// The webhook route is mounted in app.ts, ahead of the JSON body parser.
api.get('/payments/providers', booking.paymentProviders);
api.post('/payments/create-order', limiter(30), validate(v.createOrderSchema), booking.createPaymentOrder);
api.post('/payments/verify', limiter(30), validate(v.verifySchema), booking.verifyPayment);
api.post('/payments/sandbox', limiter(30), validate(v.sandboxSchema), booking.sandboxCheckout);
api.get('/payments', anyAdmin, booking.listPayments);
api.post('/payments/:id/refund', finance, id, validate(v.refundSchema), booking.refund);
api.get('/payments/:paymentId', limiter(100), booking.getPayment);

api.get('/admin/dashboard', anyAdmin, admin.dashboard);
api.get('/admin/reports', anyAdmin, admin.reports);
api.get('/admin/activity', anyAdmin, admin.activity);
api.post('/admin/broadcast', manager, validate(v.broadcastSchema), admin.sendBroadcast);
api.post('/admin/users', owner, validate(v.adminUserSchema), admin.createAdmin);

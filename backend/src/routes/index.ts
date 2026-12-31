import express, { Router } from 'express';
import multer from 'multer';
import * as auth from '../controllers/auth';
import * as admin from '../controllers/admin';
import * as booking from '../controllers/bookings';
import * as content from '../controllers/content';
import * as tables from '../controllers/tables';
import * as legal from '../controllers/legal';
import * as payments from '../controllers/payments';
import * as lobby from '../controllers/lobby';
import * as experience from '../controllers/experience';
import * as passes from '../controllers/passes';
import * as guests from '../controllers/guests';
import * as mainStage from '../controllers/mainStage';
import * as ads from '../controllers/ads';
import * as security from '../controllers/security';
import * as design from '../controllers/ticketDesign';
import * as homepage from '../controllers/homepage';
import * as mode from '../controllers/eventMode';
import * as small from '../controllers/tempEvents';
import * as startups from '../controllers/startups';
import { currentState, freeOnlyWhenHidden, roomPart, summitPart } from '../services/eventMode';
import * as virtual from '../controllers/virtual';
import * as vadmin from '../controllers/virtualAdmin';
import { limiter, objectIdParam as id, requireAdmin, validate } from '../middleware';
import * as v from '../validators';
import { env } from '../config/env';
import { sendDueReminder } from '../services/scheduler';
import { AppError } from '../utils';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
// A 1920x1080 banner can be larger than a profile photo.
const uploadBanner = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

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
    await currentState(); // applies scheduled Event Mode changes even when nobody is visiting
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
api.put('/admin/event-time', owner, validate(v.eventTimeSchema), content.updateEventTime);
api.put('/partners', manager, validate(v.partnersSchema), content.updatePartners);
api.post('/contact', limiter(5), validate(v.contactSchema), content.contact);
api.post('/contact/replies', limiter(300), validate(v.contactRepliesSchema), content.contactReplies);

api.get('/registration-form', limiter(600), summitPart('registration'), booking.registrationForm);
api.get('/admin/registration-form', owner, booking.adminRegistrationForm);
api.put('/admin/registration-form', owner, booking.adminSaveRegistrationForm);
api.post('/registrations', limiter(20), validate(v.publicRegistrationSchema), summitPart('registration'), freeOnlyWhenHidden, booking.register);
api.put('/registrations/:id/profile', limiter(60), booking.updateProfile);
api.post('/registrations/login', limiter(10), validate(v.participantLoginSchema), booking.participantLogin);
api.post('/registrations/forgot-password', limiter(5), validate(v.accessLinkSchema), booking.forgotPassword);
api.post('/registrations/reset-password', limiter(10), validate(v.participantResetSchema), booking.resetPassword);
api.post('/registrations/reset-password/check', limiter(30), validate(v.verifyEmailSchema), booking.checkResetLink);
api.post('/registrations/verify-email', limiter(20), validate(v.verifyEmailSchema), booking.verifyEmail);
api.post('/registrations/:id/verify-email/send', limiter(5), booking.resendVerification);

// Event admission sessions (one active device per ticket where enabled), and ticket checks.
api.post('/event/session', limiter(120), validate(v.sessionKeySchema), security.startSession);
api.post('/event/session/heartbeat', limiter(600), validate(v.sessionKeySchema), security.heartbeat);
api.post('/event/session/leave', limiter(120), validate(v.sessionKeySchema), security.leaveSession);
api.get('/event/session/status', limiter(300), security.sessionStatus);
api.post('/event/session/takeover', limiter(5), validate(v.takeoverSchema), security.takeover);
api.post('/tickets/check', limiter(30), validate(v.ticketCodeSchema), security.checkTicket);
api.get('/tickets/verify', limiter(60), security.publicVerify);
api.get('/tickets/invite', limiter(300), summitPart('registration'), security.inviteFromQr);

// Ticket security dashboard: administrators only.
api.post('/admin/tickets/verify', manager, validate(v.ticketCodeSchema), security.adminVerify);
api.get('/admin/security/overview', manager, security.overview);
api.get('/admin/security/attendees', manager, security.attendees);
api.post('/admin/security/attendees/:id/action', manager, id, validate(v.securityActionSchema), security.attendeeAction);
api.get('/admin/security/sessions', manager, security.sessions);
api.post('/admin/security/sessions/:id/terminate', manager, id, security.terminateSession);
api.get('/admin/security/events', manager, security.events);
api.get('/admin/security/settings', manager, security.getSettings);
api.put('/admin/security/settings', owner, validate(v.securitySettingsSchema), security.putSettings);
api.get('/admin/security/report', manager, security.attendanceReport);
api.post('/registrations/access-link', limiter(5), validate(v.accessLinkSchema), booking.accessLink);
api.get('/registrations', anyAdmin, validate(v.registrationQuery, 'query'), booking.listRegistrations);
api.get('/registrations/:id', limiter(300), booking.getRegistration);
// Personal tickets and the Ticket Design & Templates section.
api.get('/registrations/:id/ticket', limiter(300), design.myTicket);
api.get('/admin/ticket-design', owner, design.getDesign);
api.post('/admin/ticket-design/preview', owner, validate(v.ticketDesignSchema), design.previewDesign);
api.put('/admin/ticket-design', owner, validate(v.ticketDesignSchema), design.saveDesign);
api.get('/admin/tickets/:id/design', manager, id, design.adminTicket);
api.post('/admin/tickets/:id/resend', manager, limiter(60), id, design.resendTicket);
api.get('/registrations/:id/join', limiter(60), summitPart(), booking.joinRoom);
api.patch('/registrations/:id/status', manager, id, validate(v.statusSchema), booking.updateStatus);

// PayU posts a form here after payment; the response hash is verified in the handler.
api.post('/payments/payu/start/:id', limiter(20), summitPart('ticketing'), payments.startPayment);
api.post('/payments/payu/return', limiter(120), express.urlencoded({ extended: false, limit: '20kb' }), payments.payuReturn);

// Homepage event lobby. Every management route is for the Super Admin only.
api.get('/lobby', lobby.getLobby);
api.get('/lobby/rooms', summitPart('networking'), lobby.listRooms);
api.get('/admin/lobby/rooms', owner, lobby.adminRooms);
api.post('/admin/lobby/rooms', owner, validate(v.lobbyRoomSchema), lobby.createRoom);
api.put('/admin/lobby/rooms/:id', owner, id, validate(v.lobbyRoomSchema), lobby.updateRoom);
api.delete('/admin/lobby/rooms/:id', owner, id, lobby.deleteRoom);
api.post('/admin/lobby/image', owner, uploadBanner.single('image'), content.uploadImage);
api.get('/admin/lobby/:key', owner, lobby.getSection);
api.put('/admin/lobby/:key', owner, lobby.saveSection);

// Main Stage auditorium and Elite Guest gallery. The gallery is public; entering is checked on the server.
api.get('/main-stage', limiter(600), summitPart('stage'), mainStage.getMainStage);
api.post('/main-stage/enter', limiter(120), summitPart('stage'), mainStage.enterMainStage);
api.get('/admin/main-stage', owner, mainStage.adminGetStage);
api.put('/admin/main-stage', owner, mainStage.adminSaveStage);
api.post('/admin/main-stage/image', owner, uploadBanner.single('image'), content.uploadImage);
api.get('/admin/main-stage/guests', owner, mainStage.adminGuests);
api.post('/admin/main-stage/guests', owner, validate(v.newStageGuestSchema), mainStage.adminAddGuest);
api.put('/admin/main-stage/guests/order', owner, validate(v.stageOrderSchema), mainStage.adminOrderGuests);
api.patch('/admin/main-stage/guests/:id', owner, id, validate(v.stageGuestSchema), mainStage.adminUpdateGuest);

// Homepage wording and section order, and advertisements. Management is for the Super Admin only.
api.get('/homepage', limiter(600), homepage.getHomepage);
api.get('/admin/homepage', owner, homepage.adminGetHomepage);
api.put('/admin/homepage', owner, homepage.adminSaveHomepage);
api.get('/admin/venue', owner, homepage.adminGetVenue);
api.put('/admin/venue', owner, validate(v.venueSchema), homepage.adminSaveVenue);
// Event Mode: which event is public, and the temporary events. Every management route is for the Super Admin only.
api.get('/event-mode', limiter(900), mode.getEventMode);
api.get('/events/:slug', limiter(600), small.getTempEventPublic);
api.post('/events/:slug/view', limiter(60), small.countView);
api.get('/events/:slug/ticket-qr.png', limiter(600), small.ticketQr);
// AI Startup Showcase
api.get('/events/:slug/startups', limiter(600), startups.listPublic);
api.put('/events/:slug/startups/:id/like', limiter(120), id, validate(v.startupLikeSchema), startups.like);
api.post('/events/:slug/startups/:id/click', limiter(120), id, validate(v.startupClickSchema), startups.click);
api.get('/admin/startups', owner, startups.adminList);
api.post('/admin/startups', owner, validate(v.startupSchema), startups.create);
api.put('/admin/startups/order', owner, validate(v.startupOrderSchema), startups.reorder);
api.put('/admin/startups/settings', owner, validate(v.showcaseSettingsSchema), startups.saveSettings);
api.patch('/admin/startups/:id', owner, id, validate(v.startupPatchSchema), startups.update);
api.post('/events/:slug/registrations', limiter(20), validate(v.tempRegistrationSchema), small.registerForEvent);
api.post('/events/:slug/from-booking', limiter(30), validate(v.fromBookingSchema), small.registerFromBooking);
api.get('/events/:slug/registrations/:code', limiter(300), small.myRegistration);
api.post('/events/:slug/registrations/:code/join', limiter(60), small.joinMeeting);
api.get('/admin/event-mode', owner, mode.adminOverview);
api.post('/admin/event-mode/switch', owner, validate(v.switchModeSchema), mode.adminSwitch);
api.post('/admin/event-mode/restore', owner, validate(v.restoreModeSchema), mode.adminRestore);
api.put('/admin/event-mode/visibility', owner, validate(v.visibilitySchema), mode.adminVisibility);
api.put('/admin/event-mode/normal-page', owner, validate(v.normalPageSchema), mode.adminNormalPage);
api.post('/admin/event-mode/schedules', owner, validate(v.scheduleSchema), mode.adminSchedule);
api.delete('/admin/event-mode/schedules/:id', owner, id, mode.adminCancelSchedule);
api.post('/admin/event-mode/image', owner, uploadBanner.single('image'), content.uploadImage);
api.post('/admin/event-mode/pdf', owner, uploadBanner.single('file'), content.uploadPdf);
api.post('/admin/temp-events', owner, validate(v.tempEventSchema), mode.createTempEvent);
api.get('/admin/temp-events/:id', owner, id, mode.getTempEvent);
api.put('/admin/temp-events/:id', owner, id, validate(v.tempEventSchema), mode.updateTempEvent);
api.put('/admin/temp-events/:id/guests', owner, id, validate(v.tempGuestsSchema), mode.updateTempGuests);
api.post('/admin/temp-events/:id/status', owner, id, validate(v.tempStatusSchema), mode.setTempStatus);
api.get('/admin/temp-events/:id/registrations', owner, id, mode.listTempRegistrations);
api.patch('/admin/temp-registrations/:id', owner, id, validate(v.tempRegistrationStatusSchema), small.setTempRegistration);

api.get('/ads', limiter(600), ads.publicAds);
api.post('/ads/events', limiter(300), validate(v.adEventsSchema), ads.trackAds);
api.get('/admin/ads/meta', owner, ads.adMeta);
api.put('/admin/ads/placements/:key', owner, validate(v.adPlacementSchema), ads.savePlacement);
api.post('/admin/ads/media', owner, uploadBanner.single('file'), ads.uploadAdMedia);
api.get('/admin/ads/analytics', owner, ads.analytics);
api.get('/admin/ads/report', owner, ads.report);
api.get('/admin/ads', owner, ads.listAds);
api.post('/admin/ads', owner, validate(v.adSchema), ads.createAd);
api.put('/admin/ads/:id', owner, id, validate(v.adSchema), ads.updateAd);
api.post('/admin/ads/:id/action', owner, id, validate(v.adActionSchema), ads.adAction);
api.delete('/admin/ads/:id', owner, id, ads.deleteAd);
api.get('/admin/ads/history', owner, ads.adHistory);
api.post('/admin/ads/:id/duplicate', owner, id, ads.duplicateAd);

// Ticket passes. Private ones are reachable only with an invitation.
api.get('/passes', limiter(300), summitPart(), passes.publicPasses);
api.get('/passes/invite', limiter(60), summitPart('registration', 'ticketing'), passes.openInvite);
api.post('/passes/invite/register', limiter(20), validate(v.invitedRegistrationSchema), summitPart('registration', 'ticketing'), passes.registerInvited);
api.post('/passes/upgrade', limiter(20), validate(v.upgradeSchema), summitPart('ticketing'), passes.upgrade);
api.get('/admin/passes', anyAdmin, passes.adminPasses);
api.put('/admin/passes/:tier', owner, validate(v.passSchema), passes.savePass);
api.get('/admin/passes/:tier/history', owner, passes.passHistory);
api.get('/admin/passes/:tier/invites', owner, passes.listInvites);
api.post('/admin/passes/:tier/invites', owner, validate(v.passInviteSchema), passes.createInvite);
api.patch('/admin/passes/:tier/invites/:id', owner, id, validate(v.passInviteUpdateSchema), passes.updateInvite);
api.post('/admin/passes/:tier/invites/:id/send', owner, id, passes.sendInvite);

// Summit experience sections: the server checks access before handing out a destination.
api.get('/experience', experience.listCards);
api.post('/experience/visitor', limiter(20), validate(v.visitorSchema), summitPart(), experience.visitor);
api.post('/experience/:key/open', limiter(600), experience.openSection);
api.get('/admin/experience', owner, experience.adminSections);
api.put('/admin/experience/:key', owner, validate(v.experienceSchema), experience.saveSection);
api.get('/admin/experience/:key/invites', owner, experience.listInvites);
api.post('/admin/experience/:key/invites', owner, validate(v.inviteSchema), experience.createInvite);
api.post('/admin/experience/:key/invites/:id/send', owner, id, experience.sendInvite);
api.delete('/admin/experience/:key/invites/:id', owner, id, experience.deleteInvite);

// Guest self-registration: reachable only with the secret link an admin shares.
api.get('/guest-profile', limiter(60), guests.guestForm);
api.post('/guest-profile', limiter(10), upload.single('photo'), guests.submitProfile);
api.get('/guest-profile/mine', limiter(60), guests.myProfile);
api.put('/guest-profile/mine', limiter(20), upload.single('photo'), guests.updateProfile);
api.post('/admin/guests/:id/edit-link', manager, guests.guestEditLink);
api.get('/admin/guest-link', manager, guests.getGuestLink);
api.post('/admin/guest-link/reset', manager, guests.resetGuestLink);

api.get('/legal', legal.getLegal);
api.post('/registrations/:id/consent', limiter(30), validate(v.consentSchema), legal.acceptPolicies);
api.patch('/registrations/:id/consent', limiter(30), validate(v.preferencesSchema), legal.updatePreferences);
api.get('/admin/policies', anyAdmin, legal.adminPolicies);
api.post('/admin/policies/:type', manager, validate(v.policySchema), legal.publishPolicy);
api.put('/admin/paid-registration', owner, validate(v.paidRegistrationSchema), legal.setPaidRegistration);
api.get('/admin/consents', anyAdmin, legal.listConsents);

api.get('/speakers', summitPart('speakers'), content.listSpeakers);
api.get('/speakers/:id', id, summitPart('speakers'), content.getSpeaker);
api.post('/speakers', manager, validate(v.speakerSchema), content.createSpeaker);
api.put('/speakers/:id', manager, id, validate(v.speakerSchema), content.updateSpeaker);
api.delete('/speakers/:id', manager, id, content.deleteSpeaker);
api.post('/uploads', manager, upload.single('image'), content.uploadImage);
api.get('/uploads/:id', id, content.getUpload);

api.get('/agenda', summitPart('agenda'), content.listAgenda);
api.post('/agenda', manager, validate(v.sessionSchema), content.createSession);
api.put('/agenda/:id', manager, id, validate(v.sessionSchema), content.updateSession);
api.delete('/agenda/:id', manager, id, content.deleteSession);

api.get('/rooms', summitPart('networking'), content.listRooms);
api.get('/rooms/:id', id, summitPart('networking'), content.getRoom);
api.post('/rooms', manager, validate(v.roomSchema), content.createRoom);
api.put('/rooms/:id', manager, id, validate(v.roomSchema), content.updateRoom);
api.post('/rooms/:id/assign', manager, id, validate(v.assignSchema), content.assignToRoom);

api.get('/tables', limiter(300), summitPart('networking'), tables.listTables);
api.get('/tables/:id/join', limiter(60), id, summitPart('networking'), tables.joinTable);
api.get('/admin/tables', anyAdmin, tables.listAllTables);
api.post('/admin/tables', manager, validate(v.tableSchema), tables.createTable);
api.put('/admin/tables/:id', manager, id, validate(v.tableSchema), tables.updateTable);
api.delete('/admin/tables/:id', manager, id, tables.deleteTable);

api.get('/tickets', summitPart('ticketing'), content.listTickets);
api.post('/tickets', manager, validate(v.ticketSchema), content.createTicket);
api.put('/tickets/:id', manager, id, validate(v.ticketSchema), content.updateTicket);
api.delete('/tickets/:id', manager, id, content.deleteTicket);

api.get('/admin/dashboard', anyAdmin, admin.dashboard);
api.get('/admin/reports', anyAdmin, admin.reports);
api.get('/admin/activity', anyAdmin, admin.activity);
api.post('/admin/messages/:id/reply', manager, id, validate(v.contactReplySchema), admin.replyToMessage);
api.post('/admin/broadcast', manager, validate(v.broadcastSchema), admin.sendBroadcast);
api.post('/admin/users', owner, validate(v.adminUserSchema), admin.createAdmin);

// ---- Virtual summit hub: attendees (identity is re-checked on the server for every call) ----
api.get('/virtual/stage', limiter(900), summitPart('stage'), virtual.stageOverview);
api.post('/virtual/stage/enter', limiter(900), summitPart('stage'), virtual.stageEnter);
api.post('/virtual/stage/leave', limiter(300), virtual.stageLeave);
api.get('/virtual/stage/questions', limiter(300), summitPart('stage'), virtual.myQuestions);
api.post('/virtual/stage/questions', limiter(10, 5), validate(v.questionSchema), summitPart('stage'), virtual.askQuestion);
api.get('/virtual/rooms', limiter(900), roomPart, virtual.listRooms);
api.post('/virtual/rooms/:id/join', limiter(60), id, roomPart, virtual.joinRoom);
api.post('/virtual/rooms/:id/leave', limiter(120), id, virtual.leaveRoom);
api.get('/virtual/rooms/:id/session', limiter(1200), id, roomPart, virtual.roomSession);
api.post('/virtual/rooms/:id/hand', limiter(60), id, roomPart, virtual.raiseHand);
api.post('/virtual/rooms/:id/messages', limiter(40, 1), id, validate(v.messageSchema), roomPart, virtual.postMessage);
api.get('/virtual/guest-room/:id', limiter(300), id, roomPart, virtual.guestRoom);
api.get('/virtual/guests', limiter(300), validate(v.guestQuery, 'query'), summitPart('networking'), virtual.listGuests);
api.post('/virtual/guests/:id/view', limiter(120), id, summitPart('networking'), virtual.guestViewed);
api.post('/virtual/guests/:id/linkedin-click', limiter(120), id, summitPart('networking'), virtual.guestLinkedinClicked);

// ---- Virtual summit hub: organisers. Creating, editing, deleting and publishing is Super Admin only. ----
api.get('/admin/virtual/stage', anyAdmin, vadmin.listStage);
api.post('/admin/virtual/stage', manager, validate(v.stageSessionSchema), vadmin.createStage);
api.put('/admin/virtual/stage/:id', manager, id, validate(v.stageSessionSchema), vadmin.updateStage);
api.delete('/admin/virtual/stage/:id', manager, id, vadmin.deleteStage);
api.post('/admin/virtual/stage/:id/action', manager, id, validate(v.stageActionSchema), vadmin.stageAction);
api.get('/admin/virtual/questions', anyAdmin, vadmin.listQuestions);
api.patch('/admin/virtual/questions/:id', manager, id, validate(v.questionStatusSchema), vadmin.setQuestion);
api.get('/admin/virtual/announcements', anyAdmin, vadmin.listAnnouncements);
api.post('/admin/virtual/announcements', manager, validate(v.announcementSchema), vadmin.createAnnouncement);
api.delete('/admin/virtual/announcements/:id', manager, id, vadmin.deleteAnnouncement);
api.get('/admin/virtual/rooms', anyAdmin, vadmin.listAdminRooms);
api.post('/admin/virtual/rooms', owner, validate(v.virtualRoomSchema), vadmin.createRoom);
api.put('/admin/virtual/rooms/:id', owner, id, validate(v.virtualRoomSchema), vadmin.updateRoom);
api.delete('/admin/virtual/rooms/:id', owner, id, vadmin.deleteRoom);
api.post('/admin/virtual/rooms/:id/duplicate', owner, id, vadmin.duplicateRoom);
api.patch('/admin/virtual/rooms/:id/capacity', owner, id, validate(v.capacitySchema), vadmin.setCapacity);
api.post('/admin/virtual/rooms/:id/action', manager, id, validate(v.roomActionSchema), vadmin.roomAction);
api.get('/admin/virtual/rooms/:id/people', anyAdmin, id, vadmin.roomPeople);
api.delete('/admin/virtual/rooms/:id/participants/:pid', manager, id, vadmin.removeParticipant);
api.post('/admin/virtual/rooms/:id/requests/:rid', manager, id, validate(v.requestDecisionSchema), vadmin.decideRequest);
api.get('/admin/virtual/analytics', anyAdmin, vadmin.analytics);
api.get('/admin/virtual/banner', anyAdmin, vadmin.getStageBanner);
api.put('/admin/virtual/banner', manager, validate(v.bannerSchema), vadmin.saveStageBanner);
api.post('/admin/virtual/banner/image', manager, uploadBanner.single('image'), content.uploadImage);
api.post('/admin/virtual/rooms/:id/invite', manager, id, vadmin.resendInvitation);
api.get('/admin/virtual/rooms/:id/guest-link', manager, id, vadmin.guestLink);

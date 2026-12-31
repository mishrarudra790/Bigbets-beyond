import { Schema, model, Types } from 'mongoose';

const ref = (name: string) => ({ type: Schema.Types.ObjectId, ref: name, default: null });

export const ROLES = ['superadmin', 'manager', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const REG_STATUS = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export const POLICY_TYPES = ['terms', 'privacy', 'refund', 'disclaimer'] as const;
export type PolicyType = (typeof POLICY_TYPES)[number];

const adminSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ROLES, default: 'viewer' },
    tokenVersion: { type: Number, default: 0 },
    resetTokenHash: String,
    resetTokenExpires: Date,
  },
  { timestamps: true },
);

const registrationSchema = new Schema(
  {
    registrationId: { type: String, required: true, unique: true },
    fullName: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    mobile: { type: String, default: '' }, // optional on the public form
    // Never selected by default, so it cannot leak into API responses or exports.
    passwordHash: { type: String, select: false },
    // Collected later, in "Complete your profile", unless the Super Admin asks for them at sign-up.
    country: { type: String, default: '' },
    organization: { type: String, default: '' },
    designation: { type: String, default: '' },
    linkedin: { type: String, default: '' },
    companyWebsite: { type: String, default: '' },
    category: { type: String, default: '' },
    ticketId: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true },
    roomId: ref('Room'),
    registrationStatus: { type: String, enum: REG_STATUS, required: true },
    // The latest choices; the full history is in ConsentRecord.
    consent: {
      termsVersion: Number,
      privacyVersion: Number,
      communication: Boolean,
      recording: Boolean,
      acceptedAt: Date,
    },
    // PayU payment record. Never holds card or UPI details.
    payment: {
      status: { type: String, enum: ['not_required', 'pending', 'paid', 'failed'], default: 'not_required' },
      transactionId: { type: String, default: '' },
      amount: { type: Number, default: 0 },
      gatewayPaymentId: { type: String, default: '' },
      method: { type: String, default: '' },
      refundStatus: { type: String, enum: ['none', 'requested', 'processed', 'rejected'], default: 'none' },
      paidAt: Date,
    },
    // A higher pass waiting for payment. The current pass stays valid until PayU confirms.
    upgrade: {
      ticketId: { type: Schema.Types.ObjectId, ref: 'Ticket' },
      inviteId: { type: Schema.Types.ObjectId },
      transactionId: String,
    },
    inviteId: { type: Schema.Types.ObjectId },
    // ---- ticket identity and security ----
    ticketCode: { type: String }, // BYD27-FREE-A8K2X9P4: random, unique, set once the booking is confirmed (and paid)
    qrVersion: { type: Number, default: 0 }, // raising it makes every earlier QR code worthless
    ticketStatus: { type: String, enum: ['active', 'suspended', 'revoked'], default: 'active' },
    ticketStatusNote: { type: String, default: '' },
    ticketStatusAt: { type: Date, default: null },
    tokenEpoch: { type: Number, default: 0 }, // raising it signs out every device and cancels every earlier booking link
    emailKey: { type: String, index: true }, // the address with Gmail dots and +tags removed, so one mailbox cannot claim several free tickets
    emailVerifiedAt: { type: Date, default: null },
    emailVerifyHash: { type: String, select: false },
    emailVerifyExpires: { type: Date, select: false },
    resetHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, default: null, select: false },
    lastLoginAt: { type: Date, default: null },
    lastLoginIp: { type: String, default: '' },
    // Every amount sent to PayU, so a payment is checked against what was quoted and past payments are kept.
    quotes: [{ _id: false, txnid: String, amount: Number, ticketId: { type: Schema.Types.ObjectId, ref: 'Ticket' }, inviteId: Schema.Types.ObjectId, paidAt: Date, gatewayPaymentId: String }],
    // True while this registration occupies one unit of ticket inventory.
    seatAllocated: { type: Boolean, default: false },
    // Only one active registration per email address.
    active: { type: Boolean, default: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true },
);
registrationSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { active: true } });
registrationSchema.index({ registrationStatus: 1, createdAt: -1 });
registrationSchema.index({ ticketCode: 1 }, { unique: true, sparse: true }); // a ticket ID can exist only once, enforced by the database
registrationSchema.index({ ticketStatus: 1 });
registrationSchema.index({ country: 1 });
registrationSchema.index({ ticketId: 1 });

const speakerSchema = new Schema(
  {
    name: { type: String, required: true },
    designation: { type: String, required: true },
    organization: { type: String, required: true },
    country: { type: String, required: true },
    image: { type: String, default: '' },
    biography: { type: String, default: '' },
    linkedin: { type: String, default: '' },
    email: { type: String, default: '', select: false }, // private: used only to send room invitations, never public
    // Private contact details: only signed-in admins ever receive them.
    phone: { type: String, default: '', select: false },
    whatsapp: { type: String, default: '', select: false },
    selfRegistered: { type: Boolean, default: false, select: false },
    consentAt: { type: Date, select: false }, // when the guest confirmed the details and agreed to publication
    editKey: { type: String, default: '', select: false, index: true }, // secret in the guest's personal edit link
    category: { type: String, enum: ['Speaker', 'Investor', 'Founder', 'AI Expert'], default: 'Speaker' },
    industry: { type: String, default: '' },
    networkPublished: { type: Boolean, default: true },
    profileViews: { type: Number, default: 0 },
    linkedinClicks: { type: Number, default: 0 },
    sessionIds: [{ type: Schema.Types.ObjectId, ref: 'Session' }],
    order: { type: Number, default: 0 },
    isSample: { type: Boolean, default: false },
    // How the guest appears in the Main Stage gallery, set in Main Stage Management. Never sent to the public as is.
    stage: {
      approved: { type: Boolean, default: false }, // needed only when the gallery is on manual approval
      hidden: { type: Boolean, default: false },
      featured: { type: Boolean, default: false },
      order: { type: Number, default: () => Date.now() }, // new guests join at the end until the gallery is reordered
    },
  },
  { timestamps: true },
);

const sessionSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String, default: '' },
    category: { type: String, default: 'General' },
    speakerId: ref('Speaker'),
    roomId: ref('Room'),
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true },
);
sessionSchema.index({ startTime: 1 });

const roomSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    description: { type: String, default: '' },
    qaInfo: { type: String, default: '' },
    leaderId: ref('Speaker'),
    capacity: { type: Number, required: true, min: 20, max: 25 },
    assignedParticipants: [{ type: Schema.Types.ObjectId, ref: 'Registration' }],
    sessionId: ref('Session'),
    meetingUrl: { type: String, default: '' }, // private: only sent to assigned participants
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// A hosted table in the virtual rooms, shown to logged-in participants as a card.
const tableSchema = new Schema(
  {
    name: { type: String, required: true },
    designation: { type: String, required: true },
    organization: { type: String, default: '' },
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    meetingUrl: { type: String, default: '' }, // private: only sent when a participant joins
    enabled: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

const ticketSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    benefits: [String],
    // Price in INR. 0 means free.
    price: { type: Number, default: 0, min: 0 },
    capacity: { type: Number, required: true, min: 0 },
    available: { type: Number, required: true, min: 0 },
    bookingDeadline: { type: Date, required: true },
    enabled: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    isSample: { type: Boolean, default: false },
    // Set only on the five summit passes. They keep enabled=false and use `status` instead.
    tier: { type: String },
    description: { type: String, default: '' },
    status: { type: String, enum: ['open', 'coming-soon', 'paused', 'sold-out', 'closed'], default: 'open' },
    opensAt: { type: Date, default: null },
    // Areas of the site the pass unlocks. Not set = the pass's built-in list.
    sections: { type: [String], default: undefined },
    // One promotional offer. Outside its dates the regular price applies by itself.
    offer: {
      type: { type: String, enum: ['none', 'percent', 'fixed', 'price'], default: 'none' },
      value: { type: Number, default: 0 },
      label: { type: String, default: '' },
      startsAt: { type: Date, default: null },
      endsAt: { type: Date, default: null },
    },
  },
  { timestamps: true },
);
ticketSchema.index({ tier: 1 }, { unique: true, sparse: true });

const eventSchema = new Schema(
  {
    key: { type: String, default: 'main', unique: true },
    name: { type: String, default: 'Virtual AI Event Summit 2027' },
    tagline: { type: String, default: 'Where AI Leaders, Innovators and the Future Connect.' },
    // Stored in UTC. timeZone is the event's primary zone: the one admins type times in and emails quote.
    startTime: { type: Date, default: () => new Date('2027-01-30T10:00:00+05:30') },
    endTime: { type: Date, default: () => new Date('2027-01-30T18:00:00+05:30') },
    timeZone: { type: String, default: 'Asia/Kolkata' },
    organizers: { type: String, default: 'ABTalksOnAI × ABTech' },
    about: {
      type: String,
      default:
        'A global virtual summit bringing senior professionals, founders, AI experts and students together to explore Artificial Intelligence, the future of work, AI innovation, entrepreneurship, business transformation, leadership and global collaboration.',
    },
    contactEmail: { type: String, default: '' },
    guestFormKey: { type: String, default: '' }, // secret in the guest self-registration link
    // Homepage "Partners & Sponsors" cards, edited in the admin. The default keeps the original two.
    partners: {
      type: [{ _id: false, name: String, category: String, description: String, logo: String, website: String }],
      default: () => [
        { name: 'ABTalksOnAI', category: 'Co-organizer', description: 'Hosting conversations on artificial intelligence and its impact.', logo: '', website: '' },
        { name: 'ABTech', category: 'Co-organizer', description: 'Supporting the technology and delivery of the event.', logo: '', website: '' },
      ],
    },
    published: { type: Boolean, default: false },
    // Paid entry is stopped until the Super Admin turns it on. This replaces the earlier paidRegistrationEnabled, whose saved value is
    // deliberately not read, so paid entry stops everywhere this version runs.
    paidEntry: { type: Boolean, default: false },
    reminderSentAt: Date,
  },
  { timestamps: true },
);

// Published versions are immutable: editing a policy creates the next version.
const policySchema = new Schema(
  {
    type: { type: String, enum: POLICY_TYPES, required: true },
    version: { type: Number, required: true },
    title: { type: String, required: true },
    content: { type: String, required: true },
    paymentContent: { type: String, default: '' },
    requiresReacceptance: { type: Boolean, default: false },
    isDefault: { type: Boolean, default: false },
    publishedByEmail: { type: String, default: '' },
  },
  { timestamps: true },
);
policySchema.index({ type: 1, version: 1 }, { unique: true });

const consentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true, index: true },
    registrationId: { type: String, required: true },
    email: { type: String, required: true },
    termsVersion: { type: Number, required: true },
    privacyVersion: { type: Number, required: true },
    communicationConsent: { type: Boolean, required: true },
    recordingConsent: { type: Boolean, required: true },
    action: { type: String, enum: ['registration', 'reacceptance', 'preferences_update'], required: true },
    acceptedAt: { type: Date, required: true },
    ip: String,
    userAgent: String,
  },
  { versionKey: false },
);
consentSchema.index({ acceptedAt: -1 });

const auditSchema = new Schema(
  { adminId: ref('Admin'), adminEmail: String, action: String, target: String, detail: Schema.Types.Mixed, ip: String },
  { timestamps: true },
);
const emailLogSchema = new Schema({ to: String, subject: String, type: String, status: String, error: String }, { timestamps: true });
const uploadSchema = new Schema({ data: Buffer, contentType: String, name: String }, { timestamps: true });
const messageSchema = new Schema({
  name: String, email: String, subject: String, message: String,
  replyKey: { type: String, select: false }, // hash of the secret kept in the asker's browser; only its holder can read the reply
  reply: { type: String, default: '' },
  repliedAt: { type: Date, default: null },
}, { timestamps: true });

export const Admin = model('Admin', adminSchema);
export const Registration = model('Registration', registrationSchema);
export const Speaker = model('Speaker', speakerSchema);
export const Session = model('Session', sessionSchema);
export const Room = model('Room', roomSchema);
export const Table = model('Table', tableSchema);
export const Policy = model('Policy', policySchema);
export const ConsentRecord = model('ConsentRecord', consentSchema);
export const Ticket = model('Ticket', ticketSchema);
export const EventSettings = model('EventSettings', eventSchema);
export const AuditLog = model('AuditLog', auditSchema);
export const EmailLog = model('EmailLog', emailLogSchema);
export const Upload = model('Upload', uploadSchema);
export const ContactMessage = model('ContactMessage', messageSchema);

// ---- Virtual summit hub: main stage, small interactive rooms, networking -------------------------
export const ROOM_CATEGORIES = ['qa', 'expert', 'startup'] as const;
export const ROOM_STATUS = ['draft', 'upcoming', 'open', 'live', 'closed', 'completed'] as const;

const stageSessionSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String, default: '' },
    speakerId: ref('Speaker'),
    moderatorName: { type: String, default: '' },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    status: { type: String, enum: ['upcoming', 'live', 'completed'], default: 'upcoming' },
    streamUrl: { type: String, default: '' }, // private: only sent to confirmed participants
    recordingUrl: { type: String, default: '' },
    recordingPublished: { type: Boolean, default: false },
    startedAt: Date,
    endedAt: Date,
  },
  { timestamps: true },
);
stageSessionSchema.index({ startTime: 1 });

const virtualRoomSchema = new Schema(
  {
    category: { type: String, enum: ROOM_CATEGORIES, required: true },
    tableNumber: { type: String, default: '' },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    topic: { type: String, default: '' },
    guestId: ref('Speaker'),
    moderatorName: { type: String, default: '' },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 1, max: 1000 },
    participantCount: { type: Number, default: 0, min: 0 }, // kept in step by atomic updates
    status: { type: String, enum: ROOM_STATUS, default: 'draft' },
    paused: { type: Boolean, default: false }, // new admissions paused
    accessType: { type: String, enum: ['open', 'approval'], default: 'open' },
    provider: { type: String, enum: ['jitsi', 'external'], default: 'jitsi' },
    meetingUrl: { type: String, default: '' }, // private: only for joined participants
    jitsiRoom: { type: String, default: '' }, // unguessable, generated by the server
    chatEnabled: { type: Boolean, default: true },
    micEnabled: { type: Boolean, default: true },
    cameraEnabled: { type: Boolean, default: true },
    waitlistEnabled: { type: Boolean, default: false },
    guestInvitedAt: Date, // when the assigned guest was last emailed
    guestInvitedTo: { type: String, default: '' },
  },
  { timestamps: true },
);
virtualRoomSchema.index({ category: 1, startTime: 1 });

const roomParticipantSchema = new Schema(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'VirtualRoom', required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true },
    name: { type: String, default: '' },
    status: { type: String, enum: ['active', 'left', 'removed'], default: 'active' },
    handRaised: { type: Boolean, default: false },
    joinedAt: { type: Date, default: Date.now },
    lastSeen: { type: Date, default: Date.now },
    leftAt: Date,
  },
  { timestamps: true },
);
// One attendee can be in only one interactive room at a time.
roomParticipantSchema.index({ registrationId: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
roomParticipantSchema.index({ roomId: 1, status: 1 });

const roomRequestSchema = new Schema(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'VirtualRoom', required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true },
    name: { type: String, default: '' },
    kind: { type: String, enum: ['approval', 'waitlist'], required: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  },
  { timestamps: true },
);
roomRequestSchema.index({ roomId: 1, registrationId: 1, kind: 1 }, { unique: true });

const roomMessageSchema = new Schema(
  { roomId: { type: Schema.Types.ObjectId, ref: 'VirtualRoom', required: true, index: true }, registrationId: ref('Registration'), name: String, text: { type: String, required: true } },
  { timestamps: true },
);
const stageQuestionSchema = new Schema(
  {
    sessionId: ref('StageSession'),
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true },
    name: String,
    text: { type: String, required: true },
    status: { type: String, enum: ['new', 'answered', 'hidden'], default: 'new' },
  },
  { timestamps: true },
);
const announcementSchema = new Schema(
  { text: { type: String, required: true }, scope: { type: String, enum: ['all', 'stage', 'room'], default: 'all' }, roomId: ref('VirtualRoom'), createdBy: String },
  { timestamps: true },
);
const stagePresenceSchema = new Schema({ registrationId: { type: Schema.Types.ObjectId, required: true, unique: true }, lastSeen: { type: Date, default: Date.now } });
const statSchema = new Schema({ key: { type: String, unique: true }, value: { type: Number, default: 0 } });

// One document: the clickable Main Stage banner that sends attendees to an external live platform.
export const BANNER_PLATFORMS = ['youtube', 'zoom', 'riverside', 'meet', 'teams', 'other'] as const;
const stageBannerSchema = new Schema(
  {
    key: { type: String, default: 'main', unique: true },
    image: { type: String, default: '' },
    platform: { type: String, enum: BANNER_PLATFORMS, default: 'youtube' },
    linkUrl: { type: String, default: '' },
    linkEnabled: { type: Boolean, default: false }, // access is off until the Super Admin turns it on
    status: { type: String, enum: ['upcoming', 'live', 'completed'], default: 'upcoming' },
    bannerEnabled: { type: Boolean, default: true },
    playIcon: { type: Boolean, default: true },
    newTab: { type: Boolean, default: true },
    buttonText: { type: String, default: 'Join Live Session' },
    published: { type: Boolean, default: false },
  },
  { timestamps: true },
);
export const StageBanner = model('StageBanner', stageBannerSchema);
export const getBanner = async () => (await StageBanner.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, new: true }))!;

export const StageSession = model('StageSession', stageSessionSchema);
export const VirtualRoom = model('VirtualRoom', virtualRoomSchema);
export const RoomParticipant = model('RoomParticipant', roomParticipantSchema);
export const RoomRequest = model('RoomRequest', roomRequestSchema);
export const RoomMessage = model('RoomMessage', roomMessageSchema);
export const StageQuestion = model('StageQuestion', stageQuestionSchema);
export const Announcement = model('Announcement', announcementSchema);
export const StagePresence = model('StagePresence', stagePresenceSchema);
export const Stat = model('Stat', statSchema);

// ---------- Homepage event lobby ----------
export const LOBBY_KEYS = ['stage', 'rooms', 'startup', 'price', 'news'] as const;
export type LobbyKey = (typeof LOBBY_KEYS)[number];

// One document per lobby section. Attendees only ever see `published`; `draft` is the admin's work in progress.
const lobbySectionSchema = new Schema(
  { key: { type: String, enum: LOBBY_KEYS, required: true, unique: true }, draft: Schema.Types.Mixed, published: Schema.Types.Mixed, publishedAt: Date },
  { timestamps: true, minimize: false },
);
export const LobbySection = model('LobbySection', lobbySectionSchema);

const lobbyRoomSchema = new Schema(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    expert: { type: String, default: '' },
    image: { type: String, default: '' },
    link: { type: String, default: '' },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);
export const LobbyRoom = model('LobbyRoom', lobbyRoomSchema);

// ---------- Main Stage auditorium and Elite Guest gallery ----------
// One document. Visitors only see `published`; `draft` is the Super Admin's work in progress.
export const MainStage = model(
  'MainStage',
  new Schema({ key: { type: String, default: 'main', unique: true }, draft: Schema.Types.Mixed, published: Schema.Types.Mixed, publishedAt: Date }, { timestamps: true, minimize: false }),
);

export const all = { Admin, Registration, Speaker, Session, Room, Table, Policy, ConsentRecord, Ticket, EventSettings, AuditLog, EmailLog, Upload, ContactMessage, StageSession, VirtualRoom, RoomParticipant, RoomRequest, RoomMessage, StageQuestion, Announcement, StagePresence, Stat, StageBanner };
export type Id = Types.ObjectId | string;

// ---------- Private pass invitations ----------
const passInviteSchema = new Schema(
  {
    tier: { type: String, required: true },
    email: { type: String, default: '', lowercase: true, trim: true }, // when set, only this email may book
    name: { type: String, default: '' },
    phone: { type: String, default: '' },
    token: { type: String, required: true, unique: true, select: false },
    active: { type: Boolean, default: true },
    expiresAt: { type: Date, default: null },
    price: { type: Number, default: null }, // special price for this person; null = the pass price
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', default: null }, // the one booking made with it
    usedAt: Date,
  },
  { timestamps: true },
);
export const PassInvite = model('PassInvite', passInviteSchema);

// ---------- Summit experience sections ----------
export const EXPERIENCE_KEYS = ['stage', 'qa', 'experts', 'startups', 'networking', 'awards'] as const;
export type ExperienceKey = (typeof EXPERIENCE_KEYS)[number];
export const ACCESS_MODES = ['public', 'registered', 'ticket', 'invite'] as const;
export const SECTION_STATUSES = ['auto', 'upcoming', 'live', 'closed', 'disabled'] as const;

// Only sections the Super Admin has saved are stored; the others use the built-in defaults.
export const ExperienceSection = model(
  'ExperienceSection',
  new Schema(
    {
      key: { type: String, enum: EXPERIENCE_KEYS, required: true, unique: true },
      title: { type: String, required: true },
      description: { type: String, required: true },
      buttonText: { type: String, required: true },
      icon: { type: String, default: 'star' },
      image: { type: String, default: '' },
      url: { type: String, default: '' }, // only sent to visitors who pass the access check
      access: { type: String, enum: ACCESS_MODES, required: true },
      status: { type: String, enum: SECTION_STATUSES, default: 'auto' },
      opensAt: { type: Date, default: null },
      closesAt: { type: Date, default: null },
      visible: { type: Boolean, default: true },
      order: { type: Number, default: 0 },
    },
    { timestamps: true },
  ),
);

/** A personal invitation to one section. The token is the secret in the invitation link. */
const inviteSchema = new Schema(
  {
    section: { type: String, enum: EXPERIENCE_KEYS, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, default: '' },
    // Set when the email already had an account on the day it was invited, so signing in is enough.
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', default: null },
    token: { type: String, required: true, select: false, index: true },
  },
  { timestamps: true },
);
inviteSchema.index({ section: 1, email: 1 }, { unique: true });
export const ExperienceInvite = model('ExperienceInvite', inviteSchema);

const OLD_DEFAULT_START = new Date('2027-01-23T10:00:00+05:30').getTime();
let upgraded = false;

/**
 * Settings saved before the event had a time zone may still carry the old default date (23 January).
 * Runs once: that date moves to 30 January, together with the agenda sessions of that day.
 */
async function upgradeEventTiming() {
  const before = await EventSettings.findOneAndUpdate({ key: 'main', timeZone: { $exists: false } }, { $set: { timeZone: 'Asia/Kolkata' } }).lean();
  if (before?.startTime && new Date(before.startTime).getTime() === OLD_DEFAULT_START) {
    const week = 7 * 24 * 3600_000;
    const end = new Date(before.endTime!).getTime();
    await EventSettings.updateOne({ key: 'main' }, { $set: { startTime: new Date(OLD_DEFAULT_START + week), endTime: new Date(end + week) }, $unset: { reminderSentAt: 1 } });
    await shiftSessions(week, { startTime: { $gte: new Date(OLD_DEFAULT_START - 12 * 3600_000), $lte: new Date(end + 12 * 3600_000) } });
  }
  upgraded = true;
}

/** Moves agenda sessions by the same amount, keeping their lengths. */
export function shiftSessions(ms: number, filter: Record<string, unknown> = {}) {
  return Session.updateMany(filter, [{ $set: { startTime: { $add: ['$startTime', ms] }, endTime: { $add: ['$endTime', ms] } } }]);
}

export async function getEvent() {
  if (!upgraded) await upgradeEventTiming();
  return (await EventSettings.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, new: true, setDefaultsOnInsert: true }))!;
}

// ---------- Sponsors and advertisements ----------
export const AD_PLACEMENTS = [
  'presenting', 'stage-left', 'stage-right', 'banner', 'rooms', 'startup-zone', 'ticker', 'partners', 'footer',
  'startup-fair', 'small-room', 'guest-rooms', 'session-break', 'awards', 'agenda', 'booking',
] as const;
export const AD_FORMATS = ['image', 'gif', 'video', 'external-video', 'card', 'text', 'offer', 'ticker'] as const;
export const PAYMENT_STATUSES = ['pending', 'paid', 'complimentary', 'refunded'] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const AD_STATUSES = ['draft', 'published', 'paused'] as const;

const sponsorSchema = new Schema(
  {
    name: { type: String, required: true },
    company: { type: String, default: '' }, // company details shown to the admin and in reports
    logo: { type: String, default: '' },
    website: { type: String, default: '' },
    contactEmail: { type: String, default: '' },
    tier: { type: String, default: 'community-partner' }, // the sponsorship category's key
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    startsAt: { type: Date, default: null }, // the sponsorship period; outside it none of its ads show
    endsAt: { type: Date, default: null },
    // Advertising privileges start only once the sponsorship is paid (or marked complimentary by the organisers).
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'pending' },
    paymentAmount: { type: Number, default: 0 },
    paymentRef: { type: String, default: '' },
    paymentVerifiedAt: { type: Date, default: null },
    // The booking id of this sponsor's Sponsorship Pass. A paid, approved booking counts as verified payment.
    registrationRef: { type: String, default: '' },
    placements: { type: [String], default: [] }, // placements this sponsor may advertise in; empty = any
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);
export const Sponsor = model('Sponsor', sponsorSchema);

// Custom sponsorship categories. The built-in ones live in services/ads.ts.
export const SponsorCategory = model('SponsorCategory', new Schema({ key: { type: String, required: true, unique: true }, name: { type: String, required: true }, order: { type: Number, default: 0 } }, { timestamps: true }));

// One advertisement in one placement. Changing it never touches another placement's ads.
const adSchema = new Schema(
  {
    name: { type: String, default: '' }, // the admin's own label
    format: { type: String, enum: AD_FORMATS, default: 'image' },
    placement: { type: String, enum: AD_PLACEMENTS, required: true },
    sponsorId: { type: Schema.Types.ObjectId, ref: 'Sponsor', default: null }, // only set on ads made before sponsor management was removed
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    image: { type: String, default: '' }, // desktop creative (image or GIF)
    mobileImage: { type: String, default: '' },
    video: { type: String, default: '' },
    thumbnail: { type: String, default: '' }, // poster shown before a video plays
    videoDurationSec: { type: Number, default: 0 },
    autoplay: { type: Boolean, default: true },
    muted: { type: Boolean, default: true },
    approval: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved' }, // the promotional material, approved by the Super Admin
    approvedAt: { type: Date, default: null },
    linkUrl: { type: String, default: '' },
    buttonText: { type: String, default: '' },
    durationSec: { type: Number, default: 0 }, // 0 = the placement's rotation speed
    priority: { type: Number, default: 0 }, // higher first
    order: { type: Number, default: 0 },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    active: { type: Boolean, default: true },
    status: { type: String, enum: AD_STATUSES, default: 'draft' },
    publishMode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
    roomId: { type: Schema.Types.ObjectId, ref: 'VirtualRoom', default: null }, // small-room placement: only this room
  },
  { timestamps: true },
);
adSchema.index({ placement: 1, status: 1 });
adSchema.index({ sponsorId: 1 });
export const Ad = model('Ad', adSchema);

// Rotation speed and on/off per placement. Placements never saved use the built-in defaults.
export const AdSettings = model('AdSettings', new Schema({ key: { type: String, default: 'main', unique: true }, placements: Schema.Types.Mixed }, { timestamps: true, minimize: false }));

// Daily counters per ad: small however many people visit.
const adStatSchema = new Schema(
  { adId: { type: Schema.Types.ObjectId, ref: 'Ad', required: true }, day: { type: String, required: true }, impressions: { type: Number, default: 0 }, clicks: { type: Number, default: 0 }, videoStarts: { type: Number, default: 0 }, videoCompletes: { type: Number, default: 0 } },
  { versionKey: false },
);
adStatSchema.index({ adId: 1, day: 1 }, { unique: true });
adStatSchema.index({ day: 1 });
export const AdStat = model('AdStat', adStatSchema);

// One row per ad and anonymous browser, so unique viewers can be counted. Holds a random id, never personal data.
const adViewerSchema = new Schema({ adId: { type: Schema.Types.ObjectId, required: true }, viewer: { type: String, required: true }, lastAt: { type: Date, default: Date.now } }, { versionKey: false });
adViewerSchema.index({ adId: 1, viewer: 1 }, { unique: true });
// Anonymous viewer ids are forgotten after 90 days. The index has its own name so it can sit beside an older plain index on the same field.
adViewerSchema.index({ lastAt: 1 }, { name: 'lastAt_ttl_90d', expireAfterSeconds: 90 * 86400 });
export const AdViewer = model('AdViewer', adViewerSchema);

// Homepage wording and section order, with a draft and a published copy.
export const SiteConfig = model(
  'SiteConfig',
  new Schema({ key: { type: String, required: true, unique: true }, draft: Schema.Types.Mixed, published: Schema.Types.Mixed, publishedAt: Date }, { timestamps: true, minimize: false }),
);

// ---------- Event admission sessions and security log ----------
// One row per time an attendee is admitted. A partial unique index allows only one ACTIVE row per registration,
// so two devices asking at the same moment cannot both get in, on any server.
const eventSessionSchema = new Schema(
  {
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true },
    keyHash: { type: String, required: true, index: true }, // the device's secret is never stored, only its hash
    status: { type: String, enum: ['active', 'ended', 'expired'], default: 'active' },
    device: { type: String, default: '' }, // a short description of the browser, for the attendee and the organisers
    ip: { type: String, default: '' },
    startedAt: { type: Date, default: Date.now },
    lastSeen: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
    endReason: { type: String, default: '' }, // logout, timeout, takeover, admin, password-reset
  },
  { versionKey: false },
);
eventSessionSchema.index({ registrationId: 1 }, { name: 'one_active_session_per_ticket', unique: true, partialFilterExpression: { status: 'active' } });
eventSessionSchema.index({ registrationId: 1, startedAt: -1 });
eventSessionSchema.index({ status: 1, lastSeen: 1 });
export const EventSession = model('EventSession', eventSessionSchema);

export const SECURITY_EVENTS = [
  'duplicate_registration', 'duplicate_admission', 'session_takeover', 'copied_ticket', 'invalid_qr', 'login_failed', 'login_locked',
  'password_reset', 'ticket_suspended', 'ticket_revoked', 'ticket_restored', 'session_terminated', 'payment_invalid', 'access_denied', 'email_verified', 'settings_changed',
] as const;
const securityEventSchema = new Schema(
  {
    type: { type: String, enum: SECURITY_EVENTS, required: true },
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', default: null },
    email: { type: String, default: '' },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    detail: Schema.Types.Mixed,
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
securityEventSchema.index({ createdAt: -1 });
securityEventSchema.index({ type: 1, createdAt: -1 });
export const SecurityEvent = model('SecurityEvent', securityEventSchema);

// ---------- Event Mode ----------
// Which event the public website shows, and the smaller temporary events. These are new, separate collections:
// nothing about the BEYOND summit (its registrations, tickets, payments, speakers, settings) is stored here or changed by them.
export const SITE_MODES = ['normal', 'summit', 'event'] as const;
export type SiteMode = (typeof SITE_MODES)[number];
/** The parts of an event page the Super Admin can show or hide. */
export const EVENT_PARTS = ['homepage', 'hero', 'speakers', 'agenda', 'registration', 'ticketing', 'stage', 'qa', 'experts', 'startups', 'networking', 'sponsorships', 'ads', 'ticker', 'countdown', 'nav'] as const;
export type EventPart = (typeof EVENT_PARTS)[number];
export type Visibility = Record<EventPart, boolean>;

const target = { mode: { type: String, enum: SITE_MODES, required: true }, eventId: { type: Schema.Types.ObjectId, ref: 'TempEvent', default: null } };
/** One document. `version` goes up with every change, so two administrators can never overwrite each other. */
const eventModeSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    version: { type: Number, default: 0 },
    mode: { type: String, enum: SITE_MODES, default: 'summit' },
    eventId: { type: Schema.Types.ObjectId, ref: 'TempEvent', default: null },
    previous: { type: new Schema(target, { _id: false }), default: null },
    changedAt: { type: Date, default: null },
    changedBy: { type: String, default: '' },
    visibility: { type: Schema.Types.Mixed, default: () => ({}) }, // the BEYOND summit's parts; missing means shown
    normalPage: { type: Schema.Types.Mixed, default: () => ({}) },
    seeded: { type: Boolean, default: false },
    schedules: [
      new Schema({
        ...target, // what goes live, or for "deactivate" what is to be taken down
        action: { type: String, enum: ['activate', 'deactivate'], required: true },
        restore: { type: new Schema({ mode: { type: String, enum: [...SITE_MODES, 'previous'], required: true }, eventId: { type: Schema.Types.ObjectId, default: null } }, { _id: false }), default: null },
        at: { type: Date, required: true },
        timeZone: { type: String, default: 'Asia/Kolkata' },
        status: { type: String, enum: ['pending', 'done', 'skipped', 'cancelled'], default: 'pending' },
        note: { type: String, default: '' },
        createdBy: { type: String, default: '' },
        doneAt: { type: Date, default: null },
      }),
    ],
  },
  { timestamps: true, minimize: false },
);
export const EventMode = model('EventMode', eventModeSchema);

export const TEMP_EVENT_STATUS = ['draft', 'published', 'completed', 'archived'] as const;
export const TEMP_FIELDS = ['mobile', 'country', 'organization', 'designation', 'category'] as const;
export const TEMP_FEATURES = ['stage', 'qa', 'experts', 'startups', 'networking'] as const;
const tempEventSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, immutable: true }, // in emailed links, so it never changes
    status: { type: String, enum: TEMP_EVENT_STATUS, default: 'draft' },
    name: { type: String, required: true },
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    description: { type: String, default: '' },
    organizer: { type: String, default: '' },
    audience: { type: String, default: '' },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    timeZone: { type: String, default: 'Asia/Kolkata' },
    format: { type: String, enum: ['virtual', 'in-person', 'hybrid'], default: 'virtual' },
    platform: { type: String, default: '' },
    venue: { type: String, default: '' },
    formatNote: { type: String, default: '' },
    banner: { type: String, default: '' },
    thumbnail: { type: String, default: '' },
    speakers: [{
      _id: false, kind: { type: String, default: 'speaker' }, name: String, role: String, organization: String, biography: String, image: String, linkedin: String,
      // Guest Management. Entries saved before these existed stay published.
      location: { type: String, default: '' }, website: { type: String, default: '' }, category: { type: String, default: '' },
      published: { type: Boolean, default: true }, featured: { type: Boolean, default: false },
    }],
    guestsHeading: { type: String, default: 'Distinguished Guests & AI Leaders' },
    guestsLimit: { type: Number, default: 6 }, // how many guest cards show before "View All Guests",
    agenda: [{ _id: false, startTime: Date, endTime: Date, title: String, description: String, speaker: String }],
    agendaPdf: { type: String, default: '' }, // the printable agenda, offered to view or download
    screenImage: { type: String, default: '' }, // shown on the stage screen, which takes registered visitors into the meeting
    sponsors: [{ _id: false, name: String, category: String, logo: String, website: String }],
    ticker: [{ _id: false, text: String, url: String }],
    features: { type: Schema.Types.Mixed, default: () => ({}) }, // Main Stage, Q&A, ... : title, text and link
    fields: { type: Schema.Types.Mixed, default: () => ({}) }, // mobile, country, ... : required, optional or hidden
    categories: { type: [String], default: [] },
    questions: [{ _id: false, id: String, label: String, type: { type: String }, options: [String], required: Boolean }],
    registrationOpensAt: { type: Date, default: null },
    registrationClosesAt: { type: Date, default: null },
    capacity: { type: Number, default: 0 }, // 0: no limit
    seats: { type: Number, default: 0 }, // taken
    meetingUrl: { type: String, default: '', select: false }, // never part of an ordinary answer
    meetingAccess: { type: String, enum: ['registered', 'approved', 'private'], default: 'registered' },
    joinOpensMinutes: { type: Number, default: 30 },
    ctaText: { type: String, default: 'Register now' },
    ctaUrl: { type: String, default: '' }, // empty: this event's own registration form
    visibility: { type: Schema.Types.Mixed, default: () => ({}) },
    stats: { views: { type: Number, default: 0 }, joins: { type: Number, default: 0 } },
  },
  { timestamps: true, minimize: false },
);
export const TempEvent = model('TempEvent', tempEventSchema);

/** Attendees of temporary events. Kept apart from Registration, which belongs to the summit. */
const tempRegistrationSchema = new Schema(
  {
    eventId: { type: Schema.Types.ObjectId, ref: 'TempEvent', required: true, immutable: true },
    code: { type: String, required: true, unique: true },
    fullName: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    mobile: { type: String, default: '' },
    country: { type: String, default: '' },
    organization: { type: String, default: '' },
    designation: { type: String, default: '' },
    category: { type: String, default: '' },
    answers: [{ _id: false, label: String, value: String }],
    status: { type: String, enum: ['pending', 'confirmed', 'cancelled'], default: 'confirmed' },
    consent: { termsVersion: Number, privacyVersion: Number, communication: { type: Boolean, default: false }, acceptedAt: Date, ip: String, userAgent: String },
    joinedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
tempRegistrationSchema.index({ eventId: 1, email: 1 }, { unique: true });
tempRegistrationSchema.index({ eventId: 1, createdAt: -1 });
export const TempRegistration = model('TempRegistration', tempRegistrationSchema);

/**
 * The password of someone who has no summit booking yet (they registered for a temporary event).
 * A summit booking keeps its own password, and from then on that one is used everywhere.
 */
export const Account = model('Account', new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, default: '', select: false },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, default: null, select: false },
    resetHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    lastLoginAt: Date,
  },
  { timestamps: true },
));

// ---------- AI Startup Showcase ----------
// New collections only: nothing above is changed by them.
export const Startup = model('Startup', new Schema(
  {
    name: { type: String, required: true },
    founder: { type: String, required: true },
    logo: { type: String, default: '' },
    banner: { type: String, required: true },
    website: { type: String, required: true },
    videoUrl: { type: String, required: true },
    category: { type: String, required: true },
    description: { type: String, required: true },
    duration: { type: String, default: '' },
    priority: { type: Number, default: 0 },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    active: { type: Boolean, default: true },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true },
));
const startupLikeSchema = new Schema(
  {
    startupId: { type: Schema.Types.ObjectId, ref: 'Startup', required: true },
    userKey: { type: String, required: true }, // the signed-in person's email, which is one account everywhere
  },
  { timestamps: true },
);
startupLikeSchema.index({ startupId: 1, userKey: 1 }, { unique: true });
export const StartupLike = model('StartupLike', startupLikeSchema);
export const StartupStat = model('StartupStat', new Schema({
  startupId: { type: Schema.Types.ObjectId, ref: 'Startup', required: true, unique: true },
  videoClicks: { type: Number, default: 0 },
  websiteClicks: { type: Number, default: 0 },
}));
export const ShowcaseSettings = model('ShowcaseSettings', new Schema(
  {
    key: { type: String, default: 'main', unique: true },
    enabled: { type: Boolean, default: true },
    heading: { type: String, default: 'AI Startup Showcase' },
    description: { type: String, default: 'Discover innovative AI startups, watch founder pitches and explore the technologies shaping our future.' },
    showLikes: { type: Boolean, default: true },
    likesEnabled: { type: Boolean, default: true },
    hiddenEvents: [{ type: Schema.Types.ObjectId, ref: 'TempEvent' }],
  },
  { timestamps: true },
));

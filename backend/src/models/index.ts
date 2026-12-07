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
    mobile: { type: String, required: true },
    // Never selected by default, so it cannot leak into API responses or exports.
    passwordHash: { type: String, select: false },
    country: { type: String, required: true },
    organization: { type: String, required: true },
    designation: { type: String, required: true },
    linkedin: { type: String, default: '' },
    category: { type: String, required: true },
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
    // Reserved for a future payment gateway. Never holds card or UPI details.
    payment: {
      status: { type: String, enum: ['not_required', 'pending', 'paid', 'failed'], default: 'not_required' },
      transactionId: { type: String, default: '' },
      refundStatus: { type: String, enum: ['none', 'requested', 'processed', 'rejected'], default: 'none' },
      paidAt: Date,
    },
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
    sessionIds: [{ type: Schema.Types.ObjectId, ref: 'Session' }],
    order: { type: Number, default: 0 },
    isSample: { type: Boolean, default: false },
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
    capacity: { type: Number, required: true, min: 0 },
    available: { type: Number, required: true, min: 0 },
    bookingDeadline: { type: Date, required: true },
    enabled: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const eventSchema = new Schema(
  {
    key: { type: String, default: 'main', unique: true },
    name: { type: String, default: 'Virtual AI Event Summit 2027' },
    tagline: { type: String, default: 'Where AI Leaders, Innovators and the Future Connect.' },
    startTime: { type: Date, default: () => new Date('2027-01-23T10:00:00+05:30') },
    endTime: { type: Date, default: () => new Date('2027-01-23T18:00:00+05:30') },
    organizers: { type: String, default: 'ABTalksOnAI × ABTech' },
    about: {
      type: String,
      default:
        'A global virtual summit bringing senior professionals, founders, AI experts and students together to explore Artificial Intelligence, the future of work, AI innovation, entrepreneurship, business transformation, leadership and global collaboration.',
    },
    contactEmail: { type: String, default: '' },
    published: { type: Boolean, default: false },
    paidRegistrationEnabled: { type: Boolean, default: false },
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
const uploadSchema = new Schema({ data: Buffer, contentType: String }, { timestamps: true });
const messageSchema = new Schema({ name: String, email: String, subject: String, message: String }, { timestamps: true });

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

export const all = { Admin, Registration, Speaker, Session, Room, Table, Policy, ConsentRecord, Ticket, EventSettings, AuditLog, EmailLog, Upload, ContactMessage };
export type Id = Types.ObjectId | string;

export async function getEvent() {
  return (await EventSettings.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, new: true, setDefaultsOnInsert: true }))!;
}

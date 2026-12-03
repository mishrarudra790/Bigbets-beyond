import { Schema, model, Types } from 'mongoose';

const ref = (name: string) => ({ type: Schema.Types.ObjectId, ref: name, default: null });

export const ROLES = ['superadmin', 'manager', 'finance', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const REG_STATUS = ['pending_payment', 'pending', 'approved', 'rejected', 'expired', 'cancelled'] as const;
export const PAY_STATUS = ['not_required', 'pending', 'paid', 'failed', 'refund_due', 'partially_refunded', 'refunded'] as const;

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
    country: { type: String, required: true },
    organization: { type: String, required: true },
    designation: { type: String, required: true },
    linkedin: { type: String, default: '' },
    category: { type: String, required: true },
    ticketId: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true },
    roomId: ref('Room'),
    registrationStatus: { type: String, enum: REG_STATUS, required: true },
    paymentStatus: { type: String, enum: PAY_STATUS, required: true },
    // Price snapshot taken from the database at booking time.
    amount: { type: Number, required: true },
    currency: { type: String, required: true },
    requiresApproval: { type: Boolean, required: true },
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

const ticketSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    benefits: [String],
    capacity: { type: Number, required: true, min: 0 },
    available: { type: Number, required: true, min: 0 },
    bookingDeadline: { type: Date, required: true },
    enabled: { type: Boolean, default: true },
    requiresApproval: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true },
);

const paymentSchema = new Schema(
  {
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true, index: true },
    provider: { type: String, enum: ['razorpay', 'stripe'], required: true },
    orderId: { type: String, required: true, unique: true },
    paymentId: { type: String },
    amount: { type: Number, required: true },
    currency: { type: String, required: true },
    status: { type: String, enum: ['created', 'successful', 'failed', 'refund_due', 'partially_refunded', 'refunded'], default: 'created' },
    signatureVerified: { type: Boolean, default: false },
    refundedAmount: { type: Number, default: 0 },
    refundPending: { type: Boolean, default: false },
    checkoutUrl: String,
    logs: [{ at: { type: Date, default: Date.now }, event: String, detail: String, _id: false }],
  },
  { timestamps: true },
);
paymentSchema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } } });

const holdSchema = new Schema(
  {
    registrationId: { type: Schema.Types.ObjectId, ref: 'Registration', required: true, unique: true },
    ticketId: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true },
    expiresAt: { type: Date, required: true },
    // No TTL index on purpose: expiry must also release inventory, which the sweeper does.
    status: { type: String, enum: ['active', 'converted', 'expired'], default: 'active' },
  },
  { timestamps: true },
);
holdSchema.index({ status: 1, expiresAt: 1 });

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
    reminderSentAt: Date,
  },
  { timestamps: true },
);

const auditSchema = new Schema(
  { adminId: ref('Admin'), adminEmail: String, action: String, target: String, detail: Schema.Types.Mixed, ip: String },
  { timestamps: true },
);
const webhookSchema = new Schema({ eventId: { type: String, required: true, unique: true }, provider: String, type: String }, { timestamps: true });
const emailLogSchema = new Schema({ to: String, subject: String, type: String, status: String, error: String }, { timestamps: true });
const uploadSchema = new Schema({ data: Buffer, contentType: String }, { timestamps: true });
const messageSchema = new Schema({ name: String, email: String, subject: String, message: String }, { timestamps: true });

export const Admin = model('Admin', adminSchema);
export const Registration = model('Registration', registrationSchema);
export const Speaker = model('Speaker', speakerSchema);
export const Session = model('Session', sessionSchema);
export const Room = model('Room', roomSchema);
export const Ticket = model('Ticket', ticketSchema);
export const Payment = model('Payment', paymentSchema);
export const BookingHold = model('BookingHold', holdSchema);
export const EventSettings = model('EventSettings', eventSchema);
export const AuditLog = model('AuditLog', auditSchema);
export const WebhookEvent = model('WebhookEvent', webhookSchema);
export const EmailLog = model('EmailLog', emailLogSchema);
export const Upload = model('Upload', uploadSchema);
export const ContactMessage = model('ContactMessage', messageSchema);

export const all = { Admin, Registration, Speaker, Session, Room, Ticket, Payment, BookingHold, EventSettings, AuditLog, WebhookEvent, EmailLog, Upload, ContactMessage };
export type Id = Types.ObjectId | string;

export async function getEvent() {
  return (await EventSettings.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, new: true, setDefaultsOnInsert: true }))!;
}

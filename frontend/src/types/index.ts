export interface Partner {
  name: string;
  category: string; // e.g. Co-organizer, Title Sponsor, Community Partner
  description: string;
  logo?: string;
  website?: string;
}
export interface EventDetails {
  name: string; tagline: string; startTime: string; endTime: string; timeZone?: string; serverTime?: string; organizers: string; about: string;
  contactEmail: string; published: boolean; partners?: Partner[]; partnersHidden?: boolean;
}
export interface SessionRef { _id: string; title: string; description?: string; startTime: string; endTime: string; category?: string }
export interface Speaker {
  _id: string; name: string; designation: string; organization: string; country: string; image: string;
  biography: string; linkedin: string; sessionIds: SessionRef[]; order: number; isSample?: boolean;
  email?: string; phone?: string; whatsapp?: string; selfRegistered?: boolean; consentAt?: string; category?: string; industry?: string; networkPublished?: boolean; profileViews?: number; linkedinClicks?: number;
}
export interface Session {
  _id: string; title: string; description: string; category: string; startTime: string; endTime: string;
  speakerId: { _id: string; name: string; designation: string; organization: string } | null;
  roomId: { _id: string; name: string } | null;
}
export interface Room {
  _id: string; name: string; description: string; qaInfo: string; capacity: number; occupancy: number; availableSeats: number;
  leaderId: { _id: string; name: string; designation: string; organization: string; image: string } | null;
  sessionId: SessionRef | null; schedule: SessionRef[]; meetingUrl?: string; assignedParticipants?: string[];
}
export interface Ticket {
  _id: string; name: string; price?: number; benefits: string[]; capacity: number; available: number;
  bookingDeadline: string; enabled: boolean; order: number; tier?: string;
}
export interface Booking {
  registrationId: string; fullName: string; email: string; ticket: string; passTier?: string;
  registrationStatus: string; confirmed: boolean; room: { id: string; name: string } | null;
  eventName: string; eventDate: string;
  profile?: Record<string, string>;
  ticketStatus?: 'active' | 'suspended' | 'revoked';
  emailVerified?: boolean;
  ticketPass?: { id: string; qr: string; category: string; status: string; registeredAt: string } | null;
  payment?: { status: 'pending' | 'paid' | 'failed'; amount: number } | null;
  consent: { needsAcceptance: boolean; communication: boolean; recording: boolean };
}
export interface AdminUser { name: string; email: string; role: 'superadmin' | 'manager' | 'viewer'; csrfToken: string }
export type PolicyType = 'terms' | 'privacy' | 'refund' | 'disclaimer';
export interface Policy { type: PolicyType; version: number; title: string; content: string; paymentContent: string; publishedAt: string }
export interface Legal { paidRegistrationEnabled: boolean; policies: Record<PolicyType, Policy> }

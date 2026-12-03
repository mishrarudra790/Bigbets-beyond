export interface EventDetails {
  name: string; tagline: string; startTime: string; endTime: string; organizers: string; about: string;
  contactEmail: string; published: boolean;
  payments: { razorpay: boolean; stripe: boolean; sandbox: boolean; holdMinutes: number };
}
export interface SessionRef { _id: string; title: string; description?: string; startTime: string; endTime: string; category?: string }
export interface Speaker {
  _id: string; name: string; designation: string; organization: string; country: string; image: string;
  biography: string; linkedin: string; sessionIds: SessionRef[]; order: number; isSample?: boolean;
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
  _id: string; name: string; price: number; currency: string; benefits: string[]; capacity: number; available: number;
  bookingDeadline: string; enabled: boolean; requiresApproval: boolean; order: number;
}
export interface Booking {
  registrationId: string; fullName: string; email: string; ticket: string; amount: number; currency: string;
  registrationStatus: string; paymentStatus: string; confirmed: boolean; room: { id: string; name: string } | null;
  holdExpiresAt: string | null; eventName: string; eventDate: string; processing?: boolean;
}
export interface Order {
  provider: 'razorpay' | 'stripe'; orderId: string; amount: number; currency: string; keyId?: string; checkoutUrl?: string;
  sandbox: boolean; holdExpiresAt: string; prefill: { name: string; email: string; contact: string };
}
export interface AdminUser { name: string; email: string; role: 'superadmin' | 'manager' | 'finance' | 'viewer'; csrfToken: string }

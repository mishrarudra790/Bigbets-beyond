// Starting text for version 1 of each policy. It is a working draft: the organizers should have it
// reviewed and publish their own version from Admin → Legal.
// Format: "## " starts a heading, "- " a bullet, a blank line separates paragraphs.

export const DEFAULT_POLICIES = {
  terms: {
    title: 'Terms & Conditions',
    content: `## 1. Introduction and acceptance
These terms apply to registration for and participation in AI Summit 2027 (the "Summit"), organized by ABTalksOnAI × ABTech (the "Organizers"). By registering you agree to these terms. If you do not agree, please do not register.

## 2. Eligibility
The Summit is open to students and working professionals, including founders and AI practitioners. If you are under 18, you may register only with the consent of a parent or guardian.

## 3. Registration and accurate information
You must give accurate, current and complete information and register only for yourself. One active registration is allowed per email address.

## 4. Approval and confirmation
A registration is currently confirmed when it is submitted successfully and a seat is available. The Organizers may reject or cancel a registration that is inaccurate, duplicated or in breach of these terms.

## 5. Schedule and program changes
Sessions, speakers, timings, rooms and formats may change.

## 6. Modification or cancellation of the event
The Organizers may modify, postpone or cancel the Summit, in whole or in part. See the Cancellation and Refund Policy.

## 7. Code of conduct
Treat speakers, hosts and participants with respect, follow the instructions of hosts and moderators, and keep discussions relevant.

## 8. Prohibited behaviour
- Harassment, discrimination, threats or abusive behaviour.
- Spam, unsolicited selling or collecting other participants' details.
- Sharing your access or meeting links with people who are not registered.
- Attempting to disrupt, probe or gain unauthorized access to the website or meetings.

## 9. Intellectual property
Presentations, recordings, materials, names and logos belong to the Organizers, the speakers or their licensors. Registration gives you a personal, non-transferable right to attend and view them.

## 10. Recording and distribution
Do not record, screenshot for publication, download or distribute event content without written permission.

## 11. Account security
Keep your password and private booking link confidential. Anyone who has your private booking link can view your booking. Tell the Organizers if you believe someone else has used it.

## 12. Limitation of liability
To the extent permitted by law, the Summit is provided "as is" and the Organizers are not liable for indirect or consequential loss, or for loss of opportunity, data or profit arising from your participation. Nothing here limits liability that cannot be limited by law.

## 13. Technical issues
You are responsible for your device and internet connection. The Organizers do not guarantee uninterrupted access to the website or third-party meeting services.

## 14. Suspension and termination
The Organizers may suspend or remove a participant who breaches these terms, without prior notice where necessary to protect others.

## 15. Governing law and jurisdiction
These terms are governed by the laws of India, and the courts of India have jurisdiction.

## 16. Legal queries
Contact the Organizers through the contact form on this website.`,
  },
  privacy: {
    title: 'Privacy Policy',
    content: `## 1. Who is responsible
ABTalksOnAI × ABTech (the "Organizers") collect and use your information to run AI Summit 2027.

## 2. Information we collect
- Registration details: name, email address, mobile number, country, organization, designation, professional category and, if you give it, your LinkedIn profile.
- Account details: your password, stored only as a one-way hash.
- Booking details: registration ID, ticket, status and room assignment.
- Consent details: the policy versions you accepted, your choices, the time, your IP address and browser identification.
- Messages you send through the contact form, and a log of emails sent to you.

## 3. Why we use it
- To register you, confirm your seat and let you log in.
- To run sessions, virtual rooms and tables.
- To send messages about your registration and, if you agree, event updates and announcements.
- To keep the website secure, answer queries and keep evidence of consent.

## 4. Storage and protection
Information is stored in a cloud-hosted database. Passwords are hashed, and administrator access requires a login with role-based permissions. No method of storage or transmission is completely secure.

## 5. Sharing
We share information only as needed with providers that run the event, such as database and website hosting, email delivery and online meeting services, or where the law requires it. When you join a meeting, that service's own privacy policy applies. We do not sell your information.

## 6. Communication
Messages needed for your registration, such as confirmations and access links, are sent whatever your communication choice. Event updates, reminders and announcements are sent according to your communication choice, which you can change on your booking page.

## 7. Recording
Sessions may be recorded. Use of your name, voice or video in promotional material relies on your optional recording consent, which you can change on your booking page. A change applies from then on.

## 8. Retention and deletion
We keep registration and consent records for as long as needed to run the event and meet legal obligations. Records are not deleted automatically. You can ask us to delete your information.

## 9. Your rights
Subject to applicable law, including India's Digital Personal Data Protection Act, 2023, you may ask to access, correct or erase your information, withdraw consent, or raise a grievance. Withdrawing consent does not affect earlier use.

## 10. Cookies, local storage and analytics
This website does not use analytics or advertising cookies. It stores your booking access in your browser so that you stay logged in, and uses a cookie for administrator sign-in. Fonts are loaded from Google Fonts, which receives your IP address.

## 11. Data breaches
If a personal data breach occurs, we will investigate, act to contain it, and notify affected people and authorities as required by law.

## 12. Privacy queries
Contact the Organizers through the contact form on this website.`,
  },
  refund: {
    title: 'Cancellation and Refund Policy',
    content: `## 1. Cancelling your registration
To cancel, contact the Organizers through the contact form with your Registration ID.

## 2. Cancellation by the Organizers
If the Organizers cancel the Summit, registered participants will be informed using their registration email.

## 3. Postponement and rescheduling
If the Summit is postponed or rescheduled, the new date will be announced. You may cancel your registration if you cannot attend.

## 4. Refund eligibility and processing
No payments are being collected. Refund eligibility and processing rules have not been set, and will be published before any paid registration opens.

## 5. Failed or duplicate payments
No payments are being collected. Handling of failed or duplicate payments will be described before paid registration opens.

## 6. Refund timelines
No refund timeline has been approved.

## 7. Queries
Contact the Organizers through the contact form on this website.`,
  },
  disclaimer: {
    title: 'Disclaimer',
    content: `## Information may change
Event information, including speakers, schedule and format, is subject to change.

## Speakers' views
Views expressed by speakers, hosts and participants are their own and not necessarily those of the Organizers.

## Educational purpose
The Summit is for education and information. It is not legal, financial, investment or other professional advice.

## No guaranteed outcomes
Participation does not guarantee employment, investment, business results or any professional outcome.

## Responsibility
To the extent permitted by law, the Organizers are not responsible for decisions you make based on content from the Summit, or for dealings between participants.

## Third-party platforms
The Summit depends on third-party platforms and technology, which may be unavailable or change without notice.`,
  },
} as const;

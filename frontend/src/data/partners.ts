// Partners and sponsors shown in "Featured at BEYOND".
// There is no partners API yet, so edit this list, or replace it with a fetch when one exists.
// Add only confirmed organisations, with logos they have supplied (place files in /public/partners).

export interface Partner {
  name: string;
  category: string; // e.g. Organizer, Title Sponsor, Community Partner
  description: string;
  logo?: string; // e.g. '/partners/example.png'
  website?: string; // full https:// address
}

export const PARTNERS: Partner[] = [
  { name: 'ABTalksOnAI', category: 'Co-organizer', description: 'Hosting conversations on artificial intelligence and its impact.' },
  { name: 'ABTech', category: 'Co-organizer', description: 'Supporting the technology and delivery of the event.' },
];

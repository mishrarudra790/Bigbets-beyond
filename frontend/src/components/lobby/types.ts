export type LobbyKey = 'stage' | 'rooms' | 'startup' | 'price';

export interface SectionContent {
  title: string;
  description: string;
  image: string;
  url: string;
  buttonText: string;
  enabled: boolean;
  attendeesOnly: boolean;
  status: 'none' | 'live' | 'upcoming';
}
export type PublicSection = Omit<SectionContent, 'attendeesOnly' | 'enabled'> & { locked?: boolean };
export interface NewsItem { text: string; url: string; startAt?: string; endAt?: string; sponsored?: boolean; sponsor?: string; adId?: string }
export interface News { title: string; enabled: boolean; speed: number; items: NewsItem[] }
export interface LobbyData {
  stage: PublicSection | null;
  rooms: PublicSection | null;
  startup: PublicSection | null;
  price: PublicSection | null;
  news: { title: string; speed: number; items: NewsItem[] } | null;
}

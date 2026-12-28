/** The stops of the virtual venue, in scroll order. Shared by the page overlay and the 3D engine; holds no 3D code. */
export const SCENES = [
  { id: 'skyline', label: 'Skyline' },
  { id: 'atrium', label: 'Atrium' },
  { id: 'speakers', label: 'Speakers' },
  { id: 'stage', label: 'Main stage' },
  { id: 'networking', label: 'Networking' },
  { id: 'founders', label: 'Founders' },
  { id: 'investors', label: 'Investors' },
  { id: 'leaders', label: 'AI tech leaders' },
] as const;
export type SceneId = (typeof SCENES)[number]['id'];
export const LAST = SCENES.length - 1;
/** The last stops are stages inside the networking hall, so the route shows them as one stop with its own choices. */
export const HUB = 4;
export const indexOf = (id: SceneId) => SCENES.findIndex((s) => s.id === id);

/**
 * What a clickable object in the 3D world asks the page to do. The engine never opens anything itself:
 * the page answers with the same handlers its own buttons use, so access stays with the server.
 */
export type VenueAction =
  | { type: 'scene'; id: SceneId }
  | { type: 'experience'; key: 'qa' | 'experts' | 'startups' | 'networking' }
  | { type: 'stage' }
  | { type: 'speaker'; id: string };

/** Public details shown on the venue's screens. */
export interface VenueData {
  dateLine: string;
  stageTitle: string;
  stageSubtitle: string;
  speakers: { id: string; name: string; role: string; organization: string; image: string }[];
  partners: string[];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Scroll position (in scenes) to camera position: slows near each stop so it settles, without ever snapping or reversing. */
export function dwell(raw: number) {
  const i = Math.floor(raw);
  const f = raw - i;
  return i + f * 0.22 + f * f * (3 - 2 * f) * 0.78;
}

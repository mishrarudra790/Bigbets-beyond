/**
 * The camera's route through the venue. Each station has a position on the scroll scale (u, in scenes), a place to stand and a
 * point to look at. Phones and other tall screens have their own compositions, not a crop of the desktop view.
 */
interface Station { u: number; pos: [number, number, number]; look: [number, number, number]; fov?: number }

const WIDE: Station[] = [
  { u: 0, pos: [-31, 15, 92], look: [2, 14, 0], fov: 44 },
  { u: 0.3, pos: [-9, 8, 56], look: [0, 9, 0], fov: 46 },
  { u: 0.52, pos: [0, 3.1, 24], look: [0, 5.6, 0], fov: 50 },
  { u: 0.7, pos: [0, 2.7, 6], look: [0, 4, -24], fov: 54 },
  { u: 1, pos: [0, 3.6, -9.5], look: [0, 5, -28], fov: 58 },
  { u: 1.42, pos: [-8.6, 3, -27], look: [-4, 3.2, -46], fov: 56 },
  { u: 1.72, pos: [-1.6, 2.8, -47], look: [0.6, 3, -66], fov: 54 },
  { u: 2, pos: [-7.2, 3.1, -59.6], look: [8.3, 3.7, -70.6], fov: 53 },
  { u: 2.5, pos: [0, 2.7, -84], look: [0, 2.6, -110], fov: 52 },
  { u: 3, pos: [0, 0.9, -113], look: [0, 1.7, -158], fov: 47 },
  { u: 3.4, pos: [0, -0.6, -127], look: [3, 1.2, -156], fov: 52 },
  { u: 3.62, pos: [11, -2.4, -138], look: [34, -2.4, -138], fov: 56 },
  { u: 3.8, pos: [27, -1.6, -138], look: [56, -1.8, -138], fov: 58 },
  { u: 4, pos: [32.6, 2, -137], look: [66, -1.4, -142.5], fov: 66 },
  { u: 4.5, pos: [45, 0.6, -141.5], look: [68, -1.4, -155], fov: 54 },
  { u: 5, pos: [52.4, -0.7, -145.7], look: [70, -0.9, -161.8], fov: 46 },
  { u: 5.5, pos: [54, 0.8, -142], look: [84, -1, -143], fov: 50 },
  { u: 6, pos: [62.6, -0.7, -138], look: [86, -0.9, -138], fov: 46 },
  { u: 6.5, pos: [54, 0.8, -134], look: [84, -1, -125], fov: 50 },
  { u: 7, pos: [52.4, -0.7, -130.3], look: [70, -0.9, -114.2], fov: 46 },
];

const TALL: Station[] = WIDE.map((s) => {
  const own: Record<string, Partial<Station>> = {
    0: { pos: [-20, 24, 122], look: [-1, 9, 0], fov: 52 },
    0.3: { pos: [-6, 9, 66], look: [0, 8, 0], fov: 58 },
    0.52: { pos: [0, 3.2, 31], look: [0, 4.6, 0], fov: 62 },
    1: { pos: [0, 3.8, -8], look: [0, 3.8, -28], fov: 72 },
    2: { pos: [-6.9, 2.9, -58.5], look: [7.6, 3.1, -68.5], fov: 72 },
    3: { pos: [0, 1.4, -110], look: [0, 0.6, -158], fov: 68 },
    4: { pos: [32.6, 1.8, -138], look: [68, -2, -138], fov: 78 },
    5: { pos: [50, 0, -143.6], look: [70, -1.4, -161.8], fov: 70 },
    6: { pos: [59.5, 0, -138], look: [86, -1.4, -138], fov: 70 },
    7: { pos: [50, 0, -132.4], look: [70, -1.4, -114.2], fov: 70 },
  };
  return { ...s, fov: (s.fov ?? 55) + 12, ...own[String(s.u)] };
});

export interface View { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }

/** Monotone cubic interpolation: smooth in both directions and never overshoots a station, so the camera cannot swing through a wall. */
function track(us: number[], vs: number[]) {
  const n = us.length;
  const d = us.slice(1).map((u, i) => (vs[i + 1] - vs[i]) / (u - us[i]));
  const g = vs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (u: number) => {
    let i = 0;
    while (i < n - 2 && u > us[i + 1]) i++;
    const h = us[i + 1] - us[i];
    const t = Math.min(1, Math.max(0, (u - us[i]) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * vs[i] + (t3 - 2 * t2 + t) * h * g[i] + (3 * t2 - 2 * t3) * vs[i + 1] + (t3 - t2) * h * g[i + 1];
  };
}

function build(stations: Station[]) {
  const us = stations.map((s) => s.u);
  const dir = stations.map((s) => {
    const [x, y, z] = s.look.map((v, i) => v - s.pos[i]);
    return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) };
  });
  const x = track(us, stations.map((s) => s.pos[0]));
  const y = track(us, stations.map((s) => s.pos[1]));
  const z = track(us, stations.map((s) => s.pos[2]));
  const yaw = track(us, dir.map((d) => d.yaw));
  const pitch = track(us, dir.map((d) => d.pitch));
  const fov = track(us, stations.map((s) => s.fov ?? 55));
  return (u: number): View => ({ x: x(u), y: y(u), z: z(u), yaw: yaw(u), pitch: pitch(u), fov: fov(u) });
}
const wide = build(WIDE);
const tall = build(TALL);

/** Blends the two compositions by the shape of the screen, so turning a phone or resizing a window never jumps. */
export function viewAt(u: number, aspect: number): View {
  const k = Math.min(1, Math.max(0, (1.25 - aspect) / 0.5));
  if (k === 0) return wide(u);
  if (k === 1) return tall(u);
  const a = wide(u);
  const b = tall(u);
  const mix = (p: number, q: number) => p + (q - p) * k;
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), yaw: mix(a.yaw, b.yaw), pitch: mix(a.pitch, b.pitch), fov: mix(a.fov, b.fov) };
}

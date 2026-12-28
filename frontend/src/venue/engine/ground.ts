/**
 * Where a visitor can walk when they steer for themselves: the floors, doorways, steps and furniture of every room, seen from above.
 * Pure geometry with no 3D code. The numbers mirror the room builders in ./scenes, so move furniture in both places.
 */
export interface Spot { x: number; z: number }
const LOW = -5;
const BODY = 0.4; // how close the visitor may come to anything

/** The networking hall and the three stages in it. `ry` is the way each stage faces: towards its audience and the entrance. */
export const HALL = { x: 62, z: -138, r: 32.5 };
export const STAGES = [
  { id: 'founders', key: 'startups', x: 68, z: -160, ry: -0.83 },
  { id: 'investors', key: 'experts', x: 84, z: -138, ry: -Math.PI / 2 },
  { id: 'leaders', key: 'qa', x: 68, z: -116, ry: -Math.PI + 0.83 },
] as const;
/** Portrait displays in the guest gallery: [side, z]. */
export const PORTRAITS = [[-1, -79.6], [1, -83], [-1, -85.2], [1, -88.4]] as const;

/** Rooms in route order: 0 outside, 1 atrium, 2 gallery, 3 auditorium, 4 networking hall. */
export function roomOf(x: number, z: number) {
  if (x > 28.2) return 4;
  if (z <= -93.6) return 3;
  if (z <= -50.4) return 2;
  return Math.hypot(x, z + 28) < 22 ? 1 : 0;
}

/** Floor height, including the auditorium's steps and the stage. */
export function height(x: number, z: number) {
  if (x > 27) return LOW;
  if (z > -102) return 0;
  const stage = Math.hypot(x, (z + 158.6) / 0.46);
  if (stage < 20.2) return LOW + 1.35;
  if (stage < 21.6) return LOW + 0.9;
  if (stage < 23) return LOW + 0.45;
  const row = Math.floor((-102 - z) / 1.95);
  return row < 13 ? LOW + 4.62 * (1 - row / 13) : LOW;
}

const within = (v: number, a: number, b: number) => v > a && v < b;
/** Doorways between rooms: [x from, x to, z from, z to]. */
const DOORWAYS = [[-3.5, 3.5, -9, -3], [-3.5, 3.5, -53, -46], [-3.4, 3.4, -96, -91], [25, 33, -141.4, -134.6]];

/** Is there floor here, furniture aside? */
export function floorAt(x: number, z: number) {
  if (DOORWAYS.some(([a, b, c, d]) => within(x, a, b) && within(z, c, d))) return true;
  if (x > 28.2) return Math.hypot(x - HALL.x, z - HALL.z) < 31.6;
  if (z < -94.6) return Math.abs(x) < 26.2 && z > -157.4;
  if (within(z, -92.4, -51.6)) return Math.abs(x) < 7.9;
  if (Math.hypot(x, z + 28) < 21.1) return true;
  if (Math.abs(x) < 4.7 && within(z, -3.6, 97)) return true;
  const out = Math.hypot(x, z + 30);
  return z > -44 && out > 28 && out < 36.4 && !(Math.abs(x) < 8.7 && z < 3.9);
}

// ---------- Furniture ----------
const round: Record<number, [number, number, number][]> = {};
const boxes: Record<number, [number, number, number, number, number][]> = {};
const disc = (room: number, x: number, z: number, r: number) => (round[room] ??= []).push([x, z, r]);
const box = (room: number, x: number, z: number, w: number, d: number, ry = 0) => (boxes[room] ??= []).push([x, z, w / 2, d / 2, ry]);
for (const s of [-1, 1]) {
  disc(0, s * 7.4, 6.6, 0.6);
  box(0, s * 9.2, 9, 2.7, 0.4, -s * 0.34);
}
disc(1, 0, -28, 5.2);
for (const a of [-2.5, 2.5, -1.95, 1.95]) disc(1, Math.sin(a) * 14.6, -28 + Math.cos(a) * 14.6, 1);
box(1, 10.6, -19, 5.8, 1.3, -0.72);
box(1, 12, -20.62, 5.2, 0.4, -0.72);
for (const [x, z] of [[-17, -20], [17, -34], [-17, -36], [6.6, -46], [-6.6, -46], [6.4, -9.8], [-6.4, -9.8]]) disc(1, x, z, 0.65);
for (const [x, z] of [[9.6, -17.4], [-7.8, -31.6], [8.2, -34.8], [-13.2, -24], [3.2, -43], [12.8, -27]]) disc(1, x, z, 0.4);
for (const [side, z] of PORTRAITS) box(2, side * 5.5, z, 3.6, 1.1, -side * 0.86);
for (const z of [-54, -91]) for (const x of [-6.9, 6.9]) disc(2, x, z, 0.55);
for (const [x, z] of [[3.1, -74.4], [-1.8, -80.6]]) disc(2, x, z, 0.55);
for (const s of [-1, 1]) {
  box(3, s * 10.9, -114.8, 17.2, 25.2); // seating, with aisles in the middle and at both sides
  box(3, s * 23.4, -156.6, 6.4, 4.4);
  disc(3, s * 24.5, -130.5, 0.75);
}
box(3, -8, -152.9, 1.3, 1.5);
box(3, 6.4, -153.1, 8, 1.1);
disc(4, 54, -138, 2.3);
for (const s of STAGES) {
  const [sin, cos] = [Math.sin(s.ry), Math.cos(s.ry)];
  disc(4, s.x, s.z, 6.6);
  box(4, s.x - sin * 3.1, s.z - cos * 3.1, 15.4, 1.6, s.ry);
  for (const e of [-1, 1]) box(4, s.x + cos * e * 2.5 + sin * 10.1, s.z - sin * e * 2.5 + cos * 10.1, 3.1, 4.1, s.ry);
}
for (const [x, z] of [[44.5, -145.6], [48.5, -127.7], [36, -131], [51, -157.5], [40.5, -142.5]]) disc(4, x, z, 0.65);
for (const [x, z] of [[33.5, -146.5], [33.5, -129.5], [47, -163.5], [47, -112.5]]) disc(4, x, z, 0.75);

export function walkable(x: number, z: number) {
  if (!floorAt(x, z)) return false;
  const room = roomOf(x, z);
  if (round[room]?.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + BODY)) return false;
  return !boxes[room]?.some(([cx, cz, w, d, ry]) => {
    const [dx, dz, c, s] = [x - cx, z - cz, Math.cos(ry), Math.sin(ry)];
    return Math.abs(dx * c - dz * s) < w + BODY && Math.abs(dx * s + dz * c) < d + BODY;
  });
}

/** The closest place to stand, or null when there is none within reach. */
export function nearest(x: number, z: number, reach = 40): Spot | null {
  if (walkable(x, z)) return { x, z };
  for (let r = 0.3; r <= reach; r += r < 4 ? 0.3 : 1) {
    const n = Math.max(12, Math.round(r * 6));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (walkable(x + Math.sin(a) * r, z + Math.cos(a) * r)) return { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r };
    }
  }
  return null;
}

function open(a: Spot, b: Spot) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  for (let t = 0; t < d; t += 0.2) if (!walkable(a.x + ((b.x - a.x) * t) / d, a.z + ((b.z - a.z) * t) / d)) return false;
  return true;
}

/** A walk from one place to another around everything in between (A* on a half-metre grid, then straightened). */
export function route(from: Spot, to: Spot): Spot[] {
  if (open(from, to)) return [to];
  const STEP = 0.5;
  const MARGIN = 14;
  const x0 = Math.min(from.x, to.x) - MARGIN;
  const z0 = Math.min(from.z, to.z) - MARGIN;
  const w = Math.ceil((Math.abs(from.x - to.x) + MARGIN * 2) / STEP);
  const h = Math.ceil((Math.abs(from.z - to.z) + MARGIN * 2) / STEP);
  const at = (i: number): Spot => ({ x: x0 + (i % w) * STEP, z: z0 + Math.floor(i / w) * STEP });
  const cell = (p: Spot) => Math.round((p.x - x0) / STEP) + Math.round((p.z - z0) / STEP) * w;
  const goal = cell(to);
  const left = (i: number) => Math.hypot((i % w) - (goal % w), Math.floor(i / w) - Math.floor(goal / w));
  const cost = new Float32Array(w * h).fill(Infinity);
  const came = new Int32Array(w * h).fill(-1);
  const done = new Uint8Array(w * h);
  const heap: [number, number][] = [];
  const push = (f: number, i: number) => {
    let k = heap.push([f, i]) - 1;
    while (k > 0) { const up = (k - 1) >> 1; if (heap[up][0] <= heap[k][0]) break; [heap[up], heap[k]] = [heap[k], heap[up]]; k = up; }
  };
  const pop = () => {
    const top = heap[0];
    const end = heap.pop()!;
    if (heap.length) {
      heap[0] = end;
      for (let k = 0; ; ) {
        let m = k;
        for (const c of [k * 2 + 1, k * 2 + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top[1];
  };
  const start = cell(from);
  cost[start] = 0;
  push(left(start), start);
  let best = start;
  while (heap.length) {
    const i = pop();
    if (done[i]) continue;
    done[i] = 1;
    if (left(i) < left(best)) best = i;
    if (i === goal) break;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = (i % w) + dx;
      const z = Math.floor(i / w) + dz;
      const j = x + z * w;
      if ((!dx && !dz) || x < 0 || z < 0 || x >= w || z >= h || done[j]) continue;
      const c = cost[i] + (dx && dz ? 1.414 : 1);
      if (c >= cost[j]) continue;
      const p = at(j);
      if (!walkable(p.x, p.z)) { done[j] = 1; continue; }
      cost[j] = c;
      came[j] = i;
      push(c + left(j), j);
    }
  }
  const cells: Spot[] = best === goal ? [to] : [];
  for (let i = best; i !== start && i >= 0; i = came[i]) cells.unshift(at(i));
  // Pull the path straight wherever the way is clear
  const path: Spot[] = [];
  let here = from;
  for (let i = 0; i < cells.length; ) {
    let far = i;
    for (let k = Math.min(cells.length - 1, i + 60); k > i; k--) if (open(here, cells[k])) { far = k; break; }
    path.push((here = cells[far]));
    i = far + 1;
  }
  return path;
}

/** The point on the floor under the cursor. Inside, looking at a wall gives a place in front of it, far enough back to see it. */
export function pointAt(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }): Spot | null {
  const inside = roomOf(eye.x, eye.z) > 0;
  const flat = Math.hypot(dir.x, dir.z) || 1;
  const [ux, uz] = [dir.x / flat, dir.z / flat];
  const clear = (x: number, z: number) => {
    const room = inside ? (roomOf(x, z) === 3 && z < -140 && Math.abs(x) < 19 ? 6 : 2.2) : 0; // the stage screen needs more distance
    const reach = Math.hypot(x - eye.x, z - eye.z);
    let back = 0;
    while (room && back < room && back < reach - 0.5 && !floorAt(x + ux * (room - back), z + uz * (room - back))) back += 0.2;
    return nearest(x - ux * back, z - uz * back, x > 28.2 ? 9 : inside ? 3 : 5);
  };
  let last: Spot | null = null;
  for (let t = 0.5; t < 75; t += t < 20 ? 0.25 : 0.6) {
    const x = eye.x + dir.x * t;
    const z = eye.z + dir.z * t;
    if (inside && !floorAt(x, z)) return last && clear(last.x, last.z);
    last = { x, z };
    if (eye.y + dir.y * t <= height(x, z)) return clear(x, z);
  }
  return null;
}

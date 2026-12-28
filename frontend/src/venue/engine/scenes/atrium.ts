import { AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Points, PointsMaterial } from 'three';
import { createGlobe } from '../globe';
import { Hot, Kit, random, Building } from '../kit';
import type { VenueAction, VenueData } from '../../scenes';

/** Slow dust in the light. Only on capable devices. */
export function dust(kit: Kit, w: number, h: number, d: number, x: number, y: number, z: number, n = 260) {
  const r = random(77);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, (_, i) => (r() - 0.5) * [w, h, d][i % 3])), 3));
  const p = new Points(g, new PointsMaterial({ map: kit.glowTexture, color: '#9fd8ff', size: 0.09, transparent: true, opacity: 0.6, depthWrite: false, blending: AdditiveBlending }));
  p.position.set(x, y, z);
  p.userData.min = 1;
  return p;
}

const DOORS: { angle: number; title: string; caption: string; action: VenueAction; label: string }[] = [
  { angle: -2.5, title: 'Main Stage', caption: 'KEYNOTES AND PANELS', action: { type: 'scene', id: 'stage' }, label: 'Go to the Main Stage' },
  { angle: 2.5, title: 'Networking', caption: 'THREE LIVE STAGES', action: { type: 'scene', id: 'networking' }, label: 'Go to the networking stages' },
  { angle: -1.95, title: 'Founders', caption: 'STARTUPS AND GROWTH', action: { type: 'scene', id: 'founders' }, label: 'Go to the founder stage' },
  { angle: 1.95, title: 'Investors', caption: 'CAPITAL AND STRATEGY', action: { type: 'scene', id: 'investors' }, label: 'Go to the investor stage' },
];

export function* atrium(kit: Kit): Building {
  const { m, tier } = kit;
  yield;
  const group = new Group();
  yield;
  const b = new kit.Batch();
  yield;
  const hot: Hot[] = [];
  yield;
  const cz = -28;
  yield;
  const R = 22;
  yield;
  const H = 15;
  yield;
  kit.floor(group, new CircleGeometry(R + 0.4, 96), 0, 0.01, cz, { color: '#1d2c4f', tile: 3.2, size: 46 });

  // Curved wall with openings towards the entrance and the speaker gallery
  yield;
  const gap = 0.2;
  yield;
  for (const start of [gap, Math.PI + gap]) b.add(m.washCoolIn, new CylinderGeometry(R, R, H, 80, 1, true, start, Math.PI - gap * 2), 0, H / 2, cz);
  yield;
  for (const [z, s] of [[cz + R - 0.3, 1], [cz - R + 0.3, -1]]) {
    b.box(m.panel, 9, H - 6, 0.5, 0, 6 + (H - 6) / 2, z);
    b.box(m.warm, 8.2, 0.06, 0.06, 0, 5.96, z - s * 0.3);
    for (const x of [-4.2, 4.2]) {
      b.box(m.bronze, 0.3, 6, 0.9, x, 3, z);
      b.box(m.warm, 0.05, 5.8, 0.05, x - Math.sign(x) * 0.2, 2.9, z - s * 0.42);
    }
  }
  yield;
  const n = tier === 0 ? 44 : 100;
  yield;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.24) continue;
    const feature = i % 10 === 0;
    b.box(feature ? m.bronze : m.fin, feature ? 0.3 : 0.12, H, feature ? 0.7 : 0.34, Math.sin(a) * (R - 0.25), H / 2, cz + Math.cos(a) * (R - 0.25), a);
  }
  // Gallery level, balustrade and ceiling rings
  yield;
  b.add(m.glossBoth, new CylinderGeometry(R - 2.6, R - 2.6, 0.5, 80, 1, true), 0, 8.4, cz);
  yield;
  b.ring(m.warm, R - 2.62, 0.045, 0, 8.14, cz);
  yield;
  b.ring(m.cyan, R - 2.62, 0.035, 0, 8.66, cz);
  yield;
  b.add(m.glass, new CylinderGeometry(R - 2.7, R - 2.7, 1.1, 80, 1, true), 0, 9.25, cz);
  yield;
  b.add(m.wall, new CircleGeometry(R, 64), 0, H, cz, 0, Math.PI / 2);
  yield;
  const rings = [[19, 14.2, m.ledWhite], [15.4, 13.7, m.warm], [11.8, 13.2, m.cyan], [8.2, 12.7, m.warm], [4.8, 12.2, m.ledWhite]] as const;
  rings.slice(0, tier === 0 ? 3 : 5).forEach(([r, y, mat], i) => {
    b.ring(mat, r, 0.055, i % 2 ? 0.7 : -0.5, y, cz);
    b.add(m.glossBoth, new CylinderGeometry(r + 0.3, r + 0.3, 0.5, 72, 1, true), i % 2 ? 0.7 : -0.5, y + 0.3, cz);
  });

  // Digital centrepiece
  yield;
  b.cyl(m.gloss, 4.6, 5.2, 0.5, 0, 0.25, cz, 72);
  yield;
  b.ring(m.cyan, 4.65, 0.05, 0, 0.5, cz);
  yield;
  b.ring(m.warm, 5.3, 0.04, 0, 0.06, cz);
  yield;
  b.cyl(m.metal, 1.3, 2.1, 0.7, 0, 0.8, cz, 48);
  yield;
  const globe = createGlobe(2.75, tier);
  globe.group.position.set(0, 5.1, cz);
  yield;
  const beam = new Mesh(new CylinderGeometry(3.3, 1.2, 4.6, 48, 1, true), new MeshBasicMaterial({ color: '#3f9dff', transparent: true, opacity: 0.07, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending }));
  beam.position.set(0, 3.2, cz);
  yield;
  group.add(globe.group, beam, kit.glow('#4aa8ff', 15, 0, 5.1, cz - 1.2, 0.4), kit.glow('#3f8cff', 17, 0, 0.55, cz, 0.35, true));

  // Destination displays: each one is a way into another part of the venue
  yield;
  for (const d of DOORS) {
    const x = Math.sin(d.angle) * 14.6;
    const z = cz + Math.cos(d.angle) * 14.6;
    const ry = Math.atan2(-x * 0.55, -8 - z);
    b.box(m.gloss, 5.1, 3.1, 0.28, x, 3.5, z, ry);
    b.box(m.bronze, 5.2, 0.08, 0.34, x, 5.08, z, ry);
    b.box(m.metal, 0.16, 2.1, 0.16, x, 1, z, ry);
    b.cyl(m.gloss, 0.9, 1, 0.1, x, 0.05, z, 32);
    const s = kit.screen(kit.sign(d.title, d.caption, 1024, 600), 4.8, 2.8, x + Math.sin(ry) * 0.16, 3.5, z + Math.cos(ry) * 0.16, ry, 1.15);
    const edge = new Mesh(new PlaneGeometry(5.5, 3.5), new MeshBasicMaterial({ color: '#6fd8ff', transparent: true, opacity: 0, depthWrite: false }));
    edge.position.set(x - Math.sin(ry) * 0.2, 3.5, z - Math.cos(ry) * 0.2);
    edge.rotation.y = ry;
    group.add(s, edge, kit.shadow(3, 2, x, 0, z));
    hot.push({ mesh: s, action: d.action, label: d.label, glow: edge });
  }

  // Reception desk with the event details
  yield;
  const dx = 10.6;
  yield;
  const dz = cz + 9;
  yield;
  b.box(m.gloss, 5.6, 1.12, 1.1, dx, 0.56, dz, -0.72);
  yield;
  b.box(m.white, 5.8, 0.08, 1.3, dx, 1.16, dz, -0.72);
  yield;
  b.box(m.cyan, 5.4, 0.04, 1.14, dx, 0.12, dz, -0.72);
  yield;
  b.box(m.gloss, 5.2, 2.7, 0.16, dx + 1.4, 3.35, dz - 1.62, -0.72);
  yield;
  group.add(kit.shadow(8, 4, dx, 0, dz));
  yield;
  const info = kit.screen(kit.sign('BEYOND 2027', 'EVENT INFORMATION', 1024, 512), 5, 2.5, dx + 1.33, 3.35, dz - 1.54, -0.72, 1.1);
  yield;
  group.add(info);

  yield;
  for (const [x, z] of [[-17, -20], [17, -34], [-17, -36], [6.6, -46], [-6.6, -46], [6.4, -9.8], [-6.4, -9.8]]) kit.plant(b, x, 0, z, 1.4);
  yield;
  group.add(kit.people([
    { x: 9.6, y: 0, z: dz + 1.6, ry: 2.5 }, { x: -7.4, y: 0, z: -32, ry: 1 }, { x: -8.3, y: 0, z: -31.2, ry: 2.4 }, { x: 7.6, y: 0, z: -35, ry: -0.8 }, { x: 8.7, y: 0, z: -34.6, ry: -1.9 },
    { x: -13.2, y: 0, z: -24, ry: 0.3 }, { x: 3.2, y: 0, z: -43, ry: 3 }, { x: 12.8, y: 0, z: -27, ry: 0.6 },
  ]), dust(kit, 36, 12, 36, 0, 7, cz));
  yield;
  yield* b.build(group);
  return {
    group, hot,
    update(t, dt) {
      globe.update(t, dt);
      globe.group.position.y = 5.1 + Math.sin(t * 0.6) * 0.08;
    },
    setData(d: VenueData) {
      const mat = info.material as MeshBasicMaterial;
      mat.map?.dispose();
      mat.map = kit.sign('BEYOND 2027', d.dateLine.toUpperCase() || 'EVENT INFORMATION', 1024, 512);
    },
  };
}

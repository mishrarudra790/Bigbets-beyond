import { AdditiveBlending, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Kit, random, Building } from '../kit';
import type { VenueData } from '../../scenes';
import { dust } from './atrium';

/** Floor level of every room after the auditorium: its seating steps down to the stage. */
export const LOW = -5;

export function* auditorium(kit: Kit): Building {
  const { m, tier } = kit;
  yield;
  const group = new Group();
  yield;
  const b = new kit.Batch();
  yield;
  const [W, H] = [54, 19];
  yield;
  const back = -94;
  yield;
  const front = -160;
  yield;
  const cz = (back + front) / 2;
  yield;
  const D = back - front;

  yield;
  kit.room(b, { x: 0, y: LOW, z: cz, w: W, d: D, h: H, wash: m.washViolet, open: ['e'], without: ['s'], gap: 8, at: { e: -138 - cz }, trim: m.blue });
  yield;
  kit.floor(group, new PlaneGeometry(W, 34), 0, LOW + 0.01, -143, { color: '#151f3b', tile: 3, strength: 0.7, size: 44 });

  // Rear wall, with the way in from the gallery on the upper level
  yield;
  for (const s of [-1, 1]) b.box(m.wall, (W - 8.4) / 2, H, 0.4, s * (4.2 + (W - 8.4) / 4), LOW + H / 2, back);
  yield;
  b.box(m.wall, 8.4, H - 10.4, 0.4, 0, LOW + 10.4 + (H - 10.4) / 2, back);
  // Rear foyer, then the seating bowl stepping down
  yield;
  b.box(m.panel, W, 5, 8, 0, LOW + 2.5, -98);
  yield;
  const rows = 13;
  yield;
  const seats: { x: number; y: number; z: number; ry: number }[] = [];
  yield;
  const crowd: typeof seats = [];
  yield;
  const r = random(21);
  yield;
  for (let i = 0; i < rows; i++) {
    const z = -103 - i * 1.95;
    const y = LOW + 4.62 * (1 - i / rows);
    b.box(m.wall, W, y - LOW + 0.02, 1.96, 0, LOW + (y - LOW) / 2, z);
    for (const x of [-1.75, 1.75]) b.box(m.cyan, 0.05, 0.03, 1.9, x, y + 0.03, z);
    b.box(m.blue, 3.4, 0.025, 0.05, 0, y + 0.03, z - 0.95);
    for (let k = 0; k < (tier === 0 ? 11 : 15); k++) {
      for (const s of [-1, 1]) {
        const x = s * (2.9 + k * (tier === 0 ? 1.55 : 1.12));
        const curve = (Math.abs(x) / 22) ** 2 * 0.4;
        const ry = -Math.atan2(x, 54) * 0.9;
        seats.push({ x, y, z: z - curve, ry: -ry });
        if (r() < 0.78) crowd.push({ x, y: y + 0.06, z: z - curve - 0.02, ry: Math.PI - ry });
      }
    }
  }
  yield;
  const soft = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0): BufferGeometry => {
    const g = tier === 0 ? kit.boxAt(w, h, d, 0, 0, 0).toNonIndexed() : new RoundedBoxGeometry(w, h, d, 2, 0.06);
    return g.rotateX(rx).translate(x, y, z);
  };
  yield;
  kit.instances([
    [m.seat, kit.merge(soft(0.66, 0.18, 0.6, 0, 0.46, 0), soft(0.66, 0.78, 0.16, 0, 0.86, 0.34, 0.12))],
    [m.leather, kit.merge(kit.boxAt(0.08, 0.5, 0.52, 0.4, 0.36, 0.06), kit.boxAt(0.08, 0.5, 0.52, -0.4, 0.36, 0.06), kit.boxAt(0.5, 0.36, 0.1, 0, 0.18, 0.1))],
  ], seats, group);
  yield;
  group.add(kit.people(crowd, true));

  // ---------- Stage ----------
  yield;
  const half = (radius: number, h: number, y: number, mat: typeof m.gloss | typeof m.warm, open = false) =>
    b.add(mat, new CylinderGeometry(radius, radius, h, 96, 1, open, -Math.PI / 2, Math.PI).scale(1, 1, 0.46), 0, y, -158.6);
  half(23, 0.45, LOW + 0.22, m.panel);
  half(21.6, 0.45, LOW + 0.67, m.panel);
  half(20.2, 0.45, LOW + 1.12, m.gloss);
  half(23.08, 0.06, LOW + 0.08, m.warm, true);
  half(21.68, 0.06, LOW + 0.52, m.cyan, true);
  half(20.28, 0.06, LOW + 0.98, m.warm, true);

  yield;
  const sz = -158.8;
  yield;
  const cy = LOW + 8.1;
  yield;
  b.box(m.gloss, 36.6, 12, 0.5, 0, cy, sz - 0.35);
  yield;
  b.box(m.bronze, 36.9, 0.14, 0.7, 0, cy + 6, sz - 0.1);
  yield;
  b.box(m.bronze, 36.9, 0.14, 0.7, 0, cy - 6, sz - 0.1);
  yield;
  const led = (title: string, sub: string) => kit.canvas(2048, 660, (c, w, h) => {
    kit.backdrop(c, w, h, '#2f6bf0', '#0a1240');
    kit.wave(c, w, h, true);
    // The horizon of the Earth
    c.save();
    c.beginPath();
    c.arc(w * 0.94, h * 1.34, h * 0.95, 0, 7);
    c.strokeStyle = '#8fdcff'; c.shadowColor = '#4fb4ff'; c.shadowBlur = 60; c.lineWidth = 6;
    c.stroke();
    c.fillStyle = 'rgba(4,14,44,.85)';
    c.fill();
    c.restore();
    c.beginPath();
    c.arc(w / 2, h * 0.86, h * 0.68, Math.PI * 1.3, Math.PI * 1.7);
    c.strokeStyle = 'rgba(150,215,255,.9)'; c.lineWidth = 5;
    c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.shadowColor = 'rgba(110,190,255,.7)'; c.shadowBlur = 40;
    kit.fit(c, title, w / 2, h * 0.45, w * 0.8, 190, 700, true, 0.05);
    c.shadowBlur = 0; c.fillStyle = '#cbe6ff';
    if (sub) kit.fit(c, sub.toUpperCase(), w / 2, h * 0.67, w * 0.74, 50, 500, false, 0.2);
  });
  yield;
  const main = kit.screen(led('BEYOND 2027', 'One Global Stage. Infinite Possibilities.'), 36, 11.6, 0, cy, sz, 0, 1.12);
  yield;
  const rim = new Mesh(new PlaneGeometry(37.6, 13), new MeshBasicMaterial({ color: '#6fd8ff', transparent: true, opacity: 0, depthWrite: false }));
  rim.position.set(0, cy, sz - 0.05);
  yield;
  group.add(main, rim, kit.glow('#3f8cff', 62, 0, cy, sz + 0.6, 0.16), kit.glow('#4f9dff', 34, 0, LOW + 1.4, -152, 0.3, true));

  // Side pillars framing the stage
  yield;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = s * (20.6 + i * 1.75);
      b.box(i % 2 ? m.fin : m.bronze, 0.7, H - 1, 0.7, x, LOW + H / 2, sz + 0.6 + i * 0.7);
      if (i % 2) b.box(m.warm, 0.08, H - 1.6, 0.06, x, LOW + H / 2, sz + 1.0 + i * 0.7);
    }
  }
  // Lectern, moderator and panel chairs
  yield;
  b.box(m.gloss, 1.1, 1.2, 0.6, -8, LOW + 1.95, -152.6);
  yield;
  b.box(m.cyan, 1.0, 0.04, 0.02, -8, LOW + 2.3, -152.28);
  yield;
  b.box(m.metal, 1.3, 0.06, 0.8, -8, LOW + 2.58, -152.6, 0, 0.18);
  yield;
  kit.instances(kit.armchair(), [3.4, 5.4, 7.4, 9.4].map((x, i) => ({ x, y: LOW + 1.35, z: -153.2 + Math.abs(i - 1.5) * 0.3, ry: Math.PI + (1.5 - i) * 0.14, s: 1.1 })), group);
  yield;
  group.add(kit.people([{ x: -8, y: LOW + 1.35, z: -153.4, ry: 0 }]));

  // ---------- Ceiling canopy: curved panels with hidden light ----------
  yield;
  for (let i = 0; i < 7; i++) {
    const z = -104 - i * 6.4;
    const y = LOW + H - 0.5 - i * 0.34;
    const arc = new Shape();
    arc.moveTo(-W / 2, 0);
    arc.quadraticCurveTo(0, 4.6, W / 2, 0);
    arc.lineTo(W / 2, 2.6);
    arc.quadraticCurveTo(0, 7.2, -W / 2, 2.6);
    b.add(m.panel, new ShapeGeometry(arc, 32), 0, y, z, 0, Math.PI / 2);
    const mat = i % 2 ? m.cyan : m.warm;
    for (let k = 0; k < 18; k++) {
      const a = k / 18;
      const c = (k + 1) / 18;
      const at = (t: number) => [-W / 2 + W * t, 2 * (1 - t) * t * 4.6];
      const [x0, z0] = at(a);
      const [x1, z1] = at(c);
      b.box(mat, Math.hypot(x1 - x0, z1 - z0) + 0.02, 0.05, 0.05, (x0 + x1) / 2, y - 0.04, z + (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0));
    }
  }
  // Truss and moving lights
  yield;
  const ty = LOW + 15.4;
  yield;
  for (const z of [-149, -141]) {
    for (const [dy, dz] of [[0, 0], [0.7, 0], [0, 0.7], [0.7, 0.7]]) b.box(m.metal, 40, 0.07, 0.07, 0, ty + dy, z + dz);
    for (let x = -20; x < 20; x += 1.6) {
      b.box(m.metal, 0.05, 1, 0.05, x, ty + 0.35, z + 0.35, 0, 0.78);
      b.box(m.metal, 0.05, 0.7, 0.05, x, ty + 0.35, z);
    }
  }
  yield;
  const beams: Mesh[] = [];
  yield;
  const count = [5, 8, 12][tier];
  yield;
  for (let i = 0; i < count; i++) {
    const x = -17 + (34 / (count - 1)) * i;
    const z = i % 2 ? -148.6 : -140.6;
    const len = 15;
    const color = new Color(['#4f9dff', '#8a7bff', '#6fd8ff'][i % 3]);
    b.box(m.gloss, 0.5, 0.62, 0.5, x, ty - 0.45, z);
    const beam = new Mesh(new CylinderGeometry(0.16, 1.9, len, 20, 1, true).translate(0, -len / 2, 0), new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending, uniforms: { c: { value: color } },
      vertexShader: 'varying float y; varying float e; void main(){ y = uv.y; vec4 p = modelViewMatrix * vec4(position,1.); e = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 c; varying float y; varying float e; void main(){ gl_FragColor = vec4(c * pow(clamp(y, 0., 1.), 1.7) * e * e * .42, 1.); }',
    }));
    beam.position.set(x, ty - 0.7, z);
    beam.renderOrder = 7;
    beams.push(beam);
    group.add(beam, kit.glow(color, 2.2, x, ty - 0.75, z + 0.1, 0.9));
  }
  yield;
  group.add(dust(kit, 44, 14, 40, 0, LOW + 8, -138, 420));
  yield;
  for (const x of [-24.5, 24.5]) kit.plant(b, x, LOW, -130.5, 1.7);
  yield;
  yield* b.build(group);

  return {
    group,
    hot: [{ mesh: main, action: { type: 'stage' }, label: 'Enter the Main Stage', glow: rim }],
    update(t) {
      beams.forEach((beam, i) => {
        beam.rotation.z = Math.sin(t * 0.32 + i * 0.9) * 0.32;
        beam.rotation.x = -0.2 + Math.sin(t * 0.26 + i * 1.7) * 0.2;
      });
    },
    setData(d: VenueData) {
      const mat = main.material as MeshBasicMaterial;
      mat.map?.dispose();
      mat.map = led(d.stageTitle, d.stageSubtitle);
    },
  };
}

import { BackSide, CircleGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { createGlobe } from '../globe';
import { Building, Hot, Kit, random } from '../kit';
import { HALL, STAGES } from '../ground';
import { dust } from './atrium';
import { LOW } from './auditorium';

const LOOK = {
  founders: { no: '01', title: 'FOUNDERS', caption: 'PRODUCT  /  GROWTH', a: '#d2622c', b: '#5c1d0c', led: '#ffb87a', label: 'Startups and founders' },
  investors: { no: '02', title: 'INVESTORS', caption: 'CAPITAL  /  STRATEGY', a: '#6a3fd0', b: '#1d0f4c', led: '#b49aff', label: 'Expert and investor meetings' },
  leaders: { no: '03', title: 'AI TECH LEADERS', caption: 'APPLIED  /  AI', a: '#128a8c', b: '#062f3c', led: '#7ff0ec', label: 'Live Expert Q&A' },
} as const;

/** The networking hall: three small stages, each with its own colour, under one glass roof at dusk. */
export function* stagesHall(kit: Kit): Building {
  const { m, tier } = kit;
  const group = new Group();
  const b = new kit.Batch();
  const hot: Hot[] = [];
  const { x: cx, z: cz, r: R } = HALL;
  const H = 15;
  kit.floor(group, new CircleGeometry(R + 0.3, 96), cx, LOW + 0.01, cz, { color: '#18233f', tile: 3, size: 66 });
  yield;

  // Entrance wall on the west side, panoramic windows everywhere else
  const west = -Math.PI / 2;
  const gap = 0.135;
  const solid = 0.62;
  for (const start of [west + gap, west - gap - solid]) b.add(m.washCoolIn, new CylinderGeometry(R, R, H, 24, 1, true, start, solid), cx, LOW + H / 2, cz);
  b.box(m.panel, 0.5, H - 5.4, 9.4, cx - R + 0.4, LOW + 5.4 + (H - 5.4) / 2, cz);
  const from = west + gap + solid;
  const span = Math.PI * 2 - (gap + solid) * 2;
  yield;
  const skyline = kit.canvas(2048, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1a1a45'); g.addColorStop(0.38, '#5b3f7c'); g.addColorStop(0.62, '#b9708d'); g.addColorStop(0.8, '#d99a92'); g.addColorStop(1, '#4b4770');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const r = random(19);
    for (let layer = 0; layer < 3; layer++) {
      for (let x = -20; x < w; ) {
        const bw = 26 + r() * 60;
        const bh = h * (0.26 + r() * (0.5 - layer * 0.08));
        c.fillStyle = ['#54507f', '#2c3766', '#141f45'][layer];
        c.fillRect(x, h - bh, bw, bh);
        for (let yy = h - bh + 8; yy < h; yy += 9) for (let xx = x + 5; xx < x + bw - 5; xx += 8) if (r() > 0.72 - layer * 0.03) { c.fillStyle = r() > 0.45 ? 'rgba(255,205,150,.75)' : 'rgba(150,205,255,.7)'; c.fillRect(xx, yy, 3.4, 4.4); }
        x += bw + 3 + r() * 14;
      }
    }
  });
  const view = new Mesh(new CylinderGeometry(R + 9, R + 9, H + 12, 72, 1, true, from - 0.15, span + 0.3), new MeshBasicMaterial({ map: skyline, side: BackSide, fog: false }));
  view.position.set(cx, LOW + H / 2 + 2, cz);
  group.add(view);
  b.add(m.glass, new CylinderGeometry(R, R, H, 72, 1, true, from, span), cx, LOW + H / 2, cz);
  yield;
  const posts = tier === 0 ? 22 : 44;
  for (let i = 0; i <= posts; i++) {
    const a = from + (span * i) / posts;
    b.box(i % 4 ? m.metal : m.bronze, i % 4 ? 0.12 : 0.36, H, 0.34, cx + Math.sin(a) * (R - 0.1), LOW + H / 2, cz + Math.cos(a) * (R - 0.1), a);
  }
  for (const y of [0.1, 5, 10]) b.add(m.metal, new CylinderGeometry(R - 0.05, R - 0.05, 0.12, 72, 1, true, from, span), cx, LOW + y, cz);
  b.add(m.wall, new CircleGeometry(R + 0.2, 64), cx, LOW + H, cz, 0, Math.PI / 2);
  for (const [r, y, mat] of [[28, 14.3, m.warm], [22, 13.8, m.ledWhite], [16, 13.3, m.warm], [10, 12.8, m.cyan]] as const) {
    b.ring(mat, r, 0.06, cx, LOW + y, cz);
    b.add(m.glossBoth, new CylinderGeometry(r + 0.4, r + 0.4, 0.5, 80, 1, true), cx, LOW + y + 0.3, cz);
  }
  yield;

  // The meeting point in the middle: opens the networking area
  const globe = createGlobe(1.15, tier);
  globe.group.position.set(54, LOW + 2.4, cz);
  b.cyl(m.gloss, 2, 2.2, 0.34, 54, LOW + 0.17, cz, 56);
  b.ring(m.cyan, 2.03, 0.035, 54, LOW + 0.34, cz, 72);
  b.cyl(m.metal, 0.35, 0.8, 0.7, 54, LOW + 0.65, cz, 32);
  const hit = new Mesh(new CylinderGeometry(1.7, 1.7, 3.8, 14), new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  hit.position.set(54, LOW + 2.1, cz);
  group.add(globe.group, hit, kit.glow('#5aa0ff', 6.5, 54, LOW + 0.4, cz, 0.35, true));
  hot.push({ mesh: hit, action: { type: 'experience', key: 'networking' }, label: 'Start networking' });
  yield;

  const chairs: { x: number; y: number; z: number; ry: number }[] = [];
  const audience: typeof chairs = [];
  const hosts: typeof chairs = [];
  const r = random(33);
  for (const s of STAGES) {
    const look = LOOK[s.id];
    const led = new MeshBasicMaterial({ color: new Color(look.led).multiplyScalar(1.7) });
    // Local directions: right along the screen, forward to the audience
    const [fx, fz, rx, rz] = [Math.sin(s.ry), Math.cos(s.ry), Math.cos(s.ry), -Math.sin(s.ry)];
    const at = (right: number, front: number) => [s.x + rx * right + fx * front, s.z + rz * right + fz * front] as const;
    const put = (mat: Parameters<typeof b.box>[0], w: number, h: number, d: number, right: number, y: number, front: number) => { const [x, z] = at(right, front); b.box(mat, w, h, d, x, LOW + y, z, s.ry); };

    // Round platform in three lit steps
    [[6.6, 0.22], [6.1, 0.5], [5.6, 0.78]].forEach(([radius, top]) => {
      b.cyl(m.gloss, radius, radius, 0.28, s.x, LOW + top - 0.14, s.z, 72);
      b.ring(led, radius + 0.02, 0.035, s.x, LOW + top - 0.06, s.z, 80);
    });
    // Screen in a lit frame, fins at its sides and a canopy with lamps
    const W = 11.4;
    const T = 6.3;
    const cy = 5;
    put(m.gloss, W + 0.7, T + 0.7, 0.4, 0, cy, -3.3);
    for (const e of [-1, 1]) {
      put(led, 0.09, T + 0.9, 0.09, e * (W / 2 + 0.4), cy, -3.05);
      for (let k = 0; k < 3; k++) put(m.fin, 0.16, 8.3, 0.7, e * (W / 2 + 0.85 + k * 0.42), 4.15, -3.1 + k * 0.28);
    }
    put(led, W + 0.9, 0.09, 0.09, 0, cy + T / 2 + 0.4, -3.05);
    put(m.gloss, W + 3.4, 0.45, 4.6, 0, 8.75, -1.7);
    put(led, W + 3.4, 0.07, 0.07, 0, 8.56, 0.62);
    for (let k = -2; k <= 2; k++) {
      put(m.metal, 0.5, 0.36, 0.5, k * 2.5, 8.36, 0);
      const [x, z] = at(k * 2.5, 0.05);
      group.add(kit.glow(look.led, 1.7, x, LOW + 8.1, z, 0.75).rotateY(s.ry));
    }
    const face = kit.canvas(1280, 708, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, look.a); g.addColorStop(1, look.b);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {
        c.beginPath();
        for (let x = 0; x <= w; x += 32) c.lineTo(x, h * 0.78 + Math.sin(x / 230 + i * 0.07) * 70 + i * 5 - x * 0.07);
        c.strokeStyle = `rgba(255,255,255,${0.2 - i * 0.006})`;
        c.lineWidth = 1.4;
        c.stroke();
      }
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      kit.fit(c, `STAGE  ${look.no}`, w / 2, h * 0.22, w * 0.6, 46, 600, false, 0.16);
      kit.fit(c, look.title, w / 2, h * 0.43, w * 0.86, 150, 700, false, 0);
      kit.fit(c, look.caption, w / 2, h * 0.63, w * 0.7, 38, 600, false, 0.04);
    });
    const [sx, sz] = at(0, -3.07);
    const screen = kit.screen(face, W, T, sx, LOW + cy, sz, s.ry, 1.02);
    group.add(screen);
    const [gx, gz] = at(0, -2.6);
    group.add(kit.glow(look.led, 21, gx, LOW + 5, gz, 0.16).rotateY(s.ry), kit.glow(look.led, 17, s.x, LOW + 0.82, s.z, 0.26, true), kit.shadow(17, 17, s.x, LOW, s.z));
    hot.push({ mesh: screen, action: { type: 'experience', key: s.key }, label: look.label });

    // Speaker at the lectern
    put(m.gloss, 1.15, 1.15, 0.6, -2.4, 1.36, 0.5);
    put(m.metal, 1.35, 0.07, 0.8, -2.4, 1.96, 0.5);
    put(led, 1.1, 0.04, 0.03, -2.4, 1.72, 0.82);
    const [px, pz] = at(-2.4, -0.25);
    hosts.push({ x: px, y: LOW + 0.78, z: pz, ry: s.ry });
    // Audience: rows on both sides of a centre aisle
    for (let row = 0; row < 3; row++) for (const e of [-1, 1]) for (let k = 0; k < 3; k++) {
      const [x, z] = at(e * (1.35 + k * 1.15), 8.5 + row * 1.6);
      chairs.push({ x, y: LOW, z, ry: s.ry });
      if (r() < 0.84) audience.push({ x, y: LOW + 0.2, z, ry: s.ry + Math.PI });
    }
    yield;
  }
  kit.instances(kit.chair().map(([mat, geo], i) => [i ? mat : m.seat, geo]), chairs, group);
  group.add(kit.people(audience, true), kit.people(hosts));
  group.add(kit.people([[44, -146, 2], [45, -145.2, -1.2], [48, -128, 0.6], [49, -127.4, -2.2], [36, -131, 1.4], [51, -157.5, 2.4], [40.5, -142.5, 1.7]].map(([x, z, ry]) => ({ x, y: LOW, z, ry }))), dust(kit, 58, 12, 58, cx, LOW + 7, cz, 260));
  for (const [x, z] of [[33.5, -146.5], [33.5, -129.5], [47, -163.5], [47, -112.5]]) kit.plant(b, x, LOW, z, 1.6);
  yield* b.build(group);
  return { group, hot, update(t, dt) { globe.update(t, dt); } };
}

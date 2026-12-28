import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { font, Hot, Kit, Building } from '../kit';
import { PORTRAITS } from '../ground';
import type { VenueData } from '../../scenes';
import { initials } from '../../../utils/format';

type Guest = VenueData['speakers'][number];

export function* gallery(kit: Kit): Building {
  const { m } = kit;
  const group = new Group();
  const b = new kit.Batch();
  const [cz, W, D, H] = [-72, 17, 42, 8.5];
  kit.room(b, { x: 0, y: 0, z: cz, w: W, d: D, h: H, wash: m.washWarm, open: ['n', 's'], gap: 8, trim: m.warm });
  kit.floor(group, new PlaneGeometry(W, D), 0, 0.01, cz, { color: '#1b2946', tile: 2.8, size: 34 });
  // Ceiling: ribs with light between them
  for (let z = cz - D / 2 + 2; z < cz + D / 2; z += 4) {
    b.box(m.gloss, W, 0.5, 0.5, 0, H - 0.25, z);
    b.box(m.warm, W - 1.4, 0.05, 0.07, 0, H - 0.52, z + 0.28);
  }
  for (const x of [-3.4, 3.4]) b.box(m.ledWhite, 0.07, 0.05, D - 2, x, H - 0.55, cz);

  const hot: Hot[] = [];
  const cards: { screen: Mesh; glow: Mesh }[] = [];
  const blank = kit.sign('BEYOND 2027', 'ELITE GUESTS', 640, 966, '#1a4bb4');
  // The big screen: one guest at a time, chosen on the page
  const [sw, sh, wz] = [15, 6.4, -70];
  b.box(m.gloss, 0.5, sh + 0.7, sw + 0.7, 8.25, 3.95, wz);
  for (const e of [-1, 1]) {
    b.box(m.blue, 0.07, sh + 0.8, 0.08, 7.97, 3.95, wz + e * (sw / 2 + 0.4));
    b.box(m.blue, 0.07, 0.08, sw + 0.8, 7.97, 3.95 + e * (sh / 2 + 0.38), wz);
  }
  const wall = kit.screen(billboard(null, null), sw, sh, 7.98, 3.95, wz, -Math.PI / 2, 1.05);
  group.add(wall, kit.glow('#5a8dff', 17, 7.6, 3.9, wz, 0.13).rotateY(-Math.PI / 2), kit.glow('#5a8dff', 13, 5.6, 0.05, wz, 0.3, true));
  yield;
  for (const [side, z] of PORTRAITS) {
    const x = side * 5.5;
    const ry = -side * 0.86;
    b.box(m.gloss, 3.3, 4.9, 0.2, x, 2.75, z, ry);
    b.box(m.bronze, 3.4, 0.07, 0.26, x, 5.22, z, ry);
    b.box(m.bronze, 3.4, 0.07, 0.26, x, 0.28, z, ry);
    b.box(m.gloss, 3.6, 0.22, 1.2, x, 0.11, z, ry);
    b.box(m.cyan, 3.4, 0.035, 0.03, x + Math.sin(ry) * 0.62, 0.12, z + Math.cos(ry) * 0.62, ry);
    const s = new Mesh(new PlaneGeometry(3.05, 4.6), new MeshBasicMaterial({ map: blank, fog: false }));
    s.position.set(x + Math.sin(ry) * 0.115, 2.75, z + Math.cos(ry) * 0.115);
    s.rotation.y = ry;
    const glow = new Mesh(new PlaneGeometry(3.6, 5.2), new MeshBasicMaterial({ color: '#6fd8ff', transparent: true, opacity: 0, depthWrite: false }));
    glow.position.set(x - Math.sin(ry) * 0.14, 2.75, z - Math.cos(ry) * 0.14);
    glow.rotation.y = ry;
    group.add(s, glow, kit.shadow(4.6, 3, x, 0, z), kit.glow('#ffcf9a', 5, x + Math.sin(ry) * 0.9, 0.04, z + Math.cos(ry) * 0.9, 0.2, true));
    cards.push({ screen: s, glow });
  }
  for (const z of [-54, -91]) for (const x of [-6.9, 6.9]) kit.plant(b, x, 0, z, 1.2);
  group.add(kit.people([{ x: 3.4, y: 0, z: -74, ry: 1.3 }, { x: 2.8, y: 0, z: -74.9, ry: 1.2 }, { x: -1.4, y: 0, z: -80.8, ry: 2.6 }, { x: -2.2, y: 0, z: -80.4, ry: 2.2 }]));
  yield* b.build(group);

  /** One guest across the whole wall: portrait on the right, words on the left. */
  function billboard(g: Guest | null, img: HTMLImageElement | null) {
    return kit.canvas(2048, 874, (c, w, h) => {
      const bg = c.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#0a1a44'); bg.addColorStop(0.55, '#1b418f'); bg.addColorStop(1, '#2f5fc0');
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
      kit.wave(c, w, h, true);
      c.textBaseline = 'middle';
      if (g) {
        const pw = w * 0.42;
        if (img) {
          const k = Math.max(pw / img.naturalWidth, h / img.naturalHeight);
          const [iw, ih] = [img.naturalWidth * k, img.naturalHeight * k];
          c.save();
          c.beginPath();
          c.rect(w - pw, 0, pw, h);
          c.clip();
          c.drawImage(img, w - pw + (pw - iw) / 2, Math.min(0, (h - ih) * 0.2), iw, ih);
          c.restore();
          const f = c.createLinearGradient(w - pw, 0, w - pw * 0.6, 0);
          f.addColorStop(0, '#1c49a8'); f.addColorStop(1, 'rgba(28,73,168,0)');
          c.fillStyle = f;
          c.fillRect(w - pw - 1, 0, pw * 0.42, h);
        } else {
          c.fillStyle = 'rgba(190,220,255,.2)';
          c.beginPath();
          c.arc(w - pw * 0.52, h * 0.5, 270, 0, 7);
          c.fill();
          c.textAlign = 'center';
          c.fillStyle = '#eef6ff';
          c.font = font(210);
          c.fillText(initials(g.name), w - pw * 0.52, h * 0.52);
        }
      }
      if (!g) {
        // Nobody announced yet: an empty portrait, never an invented guest
        const [x, y, r] = [w * 0.77, h * 0.5, h * 0.37];
        c.strokeStyle = 'rgba(180,215,255,.65)';
        c.lineWidth = 4;
        c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
        c.save();
        c.beginPath(); c.arc(x, y, r - 10, 0, 7); c.clip();
        const f = c.createLinearGradient(x, y - r, x, y + r);
        f.addColorStop(0, '#c9defa'); f.addColorStop(1, '#4f7fd8');
        c.fillStyle = f;
        c.beginPath(); c.arc(x, y - r * 0.22, r * 0.32, 0, 7); c.fill();
        c.beginPath(); c.ellipse(x, y + r * 0.86, r * 0.64, r * 0.66, 0, 0, 7); c.fill();
        c.restore();
      }
      c.textAlign = 'left';
      c.fillStyle = '#bcd8ff';
      kit.fit(c, 'BEYOND 2027', 100, h * 0.17, w * 0.4, 44, 600, false, 0.2);
      c.fillStyle = '#fff';
      const room = w * 0.52;
      const words = (g?.name ?? 'Our guests').split(' ');
      const cut = Math.ceil(words.length / 2);
      const lines = words.length > 1 ? [words.slice(0, cut).join(' '), words.slice(cut).join(' ')] : words;
      lines.forEach((line, i) => kit.fit(c, line, 96, h * (0.42 + i * 0.2) + (lines.length === 1 ? h * 0.08 : 0), room, 170, 600, false, -0.03));
      c.fillStyle = '#dbe9ff';
      kit.fit(c, g ? [g.role, g.organization].filter(Boolean).join(', ') : 'Virtual Global AI Summit', 100, h * 0.84, room, 52, 500, false);
    });
  }
  /** Portrait display drawn from the guest's published profile. */
  function draw(g: Guest, img: HTMLImageElement | null) {
    return kit.canvas(640, 966, (c, w, h) => {
      kit.backdrop(c, w, h, '#1b51c0', '#07112c');
      const ph = h * 0.7;
      if (img) {
        const k = Math.max(w / img.naturalWidth, ph / img.naturalHeight);
        const iw = img.naturalWidth * k;
        const ih = img.naturalHeight * k;
        c.save();
        c.beginPath();
        c.rect(0, 0, w, ph);
        c.clip();
        c.drawImage(img, (w - iw) / 2, Math.min(0, (ph - ih) * 0.2), iw, ih);
        c.restore();
      } else {
        kit.wave(c, w, h);
        c.fillStyle = 'rgba(120,190,255,.16)';
        c.beginPath();
        c.arc(w / 2, ph * 0.52, 165, 0, 7);
        c.fill();
        c.fillStyle = '#dff0ff';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = font(130);
        c.fillText(initials(g.name), w / 2, ph * 0.53);
      }
      const f = c.createLinearGradient(0, ph * 0.62, 0, ph);
      f.addColorStop(0, 'rgba(6,14,36,0)');
      f.addColorStop(1, '#060e24');
      c.fillStyle = f;
      c.fillRect(0, ph * 0.62, w, ph * 0.38 + 1);
      c.fillStyle = '#060e24';
      c.fillRect(0, ph, w, h - ph);
      c.fillStyle = '#5cd6ff';
      c.fillRect(44, h * 0.735, 74, 5);
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      kit.fit(c, g.name, 44, h * 0.795, w - 88, 56);
      c.fillStyle = '#bcd0ec';
      kit.fit(c, g.role, 44, h * 0.865, w - 88, 33, 500, false);
      c.fillStyle = '#74d4ff';
      kit.fit(c, g.organization, 44, h * 0.92, w - 88, 33, 600, false);
    });
  }
  let gone = false;
  function show(slot: (typeof cards)[number], texture: CanvasTexture) {
    if (gone) return texture.dispose();
    const mat = slot.screen.material as MeshBasicMaterial;
    if (mat.map && mat.map !== blank) mat.map.dispose();
    mat.map = texture;
  }
  group.addEventListener('removed', () => { gone = true; });
  let guests: Guest[] = [];
  let current = 0;
  const onWall: Hot = { mesh: wall, action: { type: 'speaker', id: '' }, label: '' };
  const put = (texture: CanvasTexture) => { if (gone) return texture.dispose(); const mat = wall.material as MeshBasicMaterial; mat.map?.dispose(); mat.map = texture; };
  function present() {
    const g = guests[current % (guests.length || 1)];
    if (!g) return;
    onWall.action = { type: 'speaker', id: g.id };
    onWall.label = `View ${g.name}`;
    if (!hot.includes(onWall)) hot.push(onWall);
    if (!g.image) return put(billboard(g, null));
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (guests[current % guests.length] === g) put(billboard(g, img)); };
    img.onerror = () => { if (guests[current % guests.length] === g) put(billboard(g, null)); };
    img.src = g.image;
  }
  return {
    group, hot,
    feature(i) { if (i !== current) { current = i; present(); } },
    setData(d) {
      guests = d.speakers;
      hot.length = 0;
      present();
      if (!d.speakers.length) return;
      cards.forEach((slot, i) => {
        // With few guests the displays repeat rather than showing invented people.
        const g = d.speakers[i % d.speakers.length];
        show(slot, draw(g, null));
        hot.push({ mesh: slot.screen, action: { type: 'speaker', id: g.id }, label: `View ${g.name}`, glow: slot.glow });
        if (!g.image) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => show(slot, draw(g, img));
        img.src = g.image;
      });
    },
  };
}

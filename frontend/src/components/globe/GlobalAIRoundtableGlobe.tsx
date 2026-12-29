import { useEffect, useRef, useState } from 'react';
import styles from './GlobalAIRoundtableGlobe.module.css';
import { onLand } from './land';

type Vec = [number, number, number];
const RAD = Math.PI / 180;
const vec = (lon: number, lat: number): Vec => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];

const HUBS: Record<string, [number, number]> = {
  delhi: [77.2, 28.6], mumbai: [72.9, 19.1], bengaluru: [77.6, 13], singapore: [103.8, 1.35], hongkong: [114.2, 22.3], tokyo: [139.7, 35.7], seoul: [127, 37.5], sydney: [151.2, -33.9],
  dubai: [55.3, 25.2], nairobi: [36.8, -1.3], london: [-0.1, 51.5], frankfurt: [8.7, 50.1], sf: [-122.4, 37.8], ny: [-74, 40.7], saopaulo: [-46.6, -23.5],
};
const LINKS = ['delhi singapore', 'bengaluru sf', 'mumbai dubai', 'delhi london', 'singapore sydney', 'tokyo sf', 'hongkong delhi', 'seoul singapore', 'dubai nairobi', 'london ny', 'ny saopaulo', 'frankfurt tokyo', 'sydney bengaluru', 'nairobi mumbai'];
// Rings: size (in globe radii), squash, lean, turns per second.
const RINGS = [[1.14, 0.3, -18, 0.05], [1.19, 0.44, 24, -0.035], [1.1, 0.16, 6, 0.07]];
// The view starts with India above the centrepiece and the Asia-Pacific around it.
const HOME = { lon: 86, lat: -12 };

/** A rotating network globe drawn on a 2D canvas, with a centrepiece that stays still. Purely decorative. */
export default function GlobalAIRoundtableGlobe() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hit = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const box = root.current!;
    const el = canvas.current!;
    const grip = hit.current!;
    const ctx = el.getContext('2d');
    if (!ctx) return setFallback(true);

    // Dots spaced evenly over the land, worked out once.
    const dots: { v: Vec; india: boolean }[] = [];
    for (let lat = -56; lat <= 82; lat += 1.7) {
      const step = 1.7 / Math.max(0.2, Math.cos(lat * RAD));
      for (let lon = -180; lon < 180; lon += step) if (onLand(lon, lat)) dots.push({ v: vec(lon, lat), india: lon > 68 && lon < 89 && lat > 7 && lat < 33 });
    }
    const hubs = Object.values(HUBS).map(([lon, lat]) => vec(lon, lat));
    // Each connection is an arc lifted off the surface between its two cities.
    const arcs = LINKS.map((l) => {
      const [a, b] = l.split(' ').map((k) => vec(...HUBS[k]));
      const angle = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
      return Array.from({ length: 49 }, (_, i) => {
        const t = i / 48;
        const s = Math.sin(angle) || 1;
        const p = Math.sin((1 - t) * angle) / s;
        const q = Math.sin(t * angle) / s;
        const lift = 1 + Math.sin(Math.PI * t) * (0.04 + angle * 0.07);
        return [0, 1, 2].map((k) => (a[k] * p + b[k] * q) * lift) as Vec;
      });
    });

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let size = 0;
    let R = 0;
    let lon = HOME.lon;
    let lat = HOME.lat;
    let spin = 0; // degrees per second left over from a drag
    let held: { x: number; y: number } | null = null;
    let seen = true;
    let frame = 0;
    let last = 0;
    let time = 0;

    const project = ([x, y, z]: Vec): Vec => {
      const cy = Math.cos(lon * RAD), sy = Math.sin(lon * RAD), cp = Math.cos(lat * RAD), sp = Math.sin(lat * RAD);
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
    };
    const at = (p: Vec): [number, number] => [size / 2 + p[0] * R, size / 2 - p[1] * R];
    const shown = (p: Vec) => p[2] > 0 || p[0] * p[0] + p[1] * p[1] > 1;

    function rings(front: boolean) {
      const c = size / 2;
      RINGS.forEach(([r, squash, lean, speed], i) => {
        ctx!.save();
        ctx!.translate(c, c);
        ctx!.rotate(lean * RAD);
        ctx!.beginPath();
        ctx!.ellipse(0, 0, R * r, R * r * squash, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
        ctx!.strokeStyle = i === 1 ? `rgba(139,92,246,${front ? 0.75 : 0.3})` : `rgba(36,92,182,${front ? 0.65 : 0.25})`;
        ctx!.lineWidth = 1.2;
        ctx!.stroke();
        const a = (time * speed + i / 3) * Math.PI * 2;
        if (Math.sin(a) >= 0 === front) glow(Math.cos(a) * R * r, Math.sin(a) * R * r * squash, 3.2, i === 1 ? '#8B5CF6' : '#22D3EE');
        ctx!.restore();
      });
    }
    function glow(x: number, y: number, r: number, color: string) {
      ctx!.fillStyle = color;
      ctx!.globalAlpha = 0.25;
      ctx!.beginPath();
      ctx!.arc(x, y, r * 2.6, 0, 7);
      ctx!.fill();
      ctx!.globalAlpha = 1;
      ctx!.beginPath();
      ctx!.arc(x, y, r, 0, 7);
      ctx!.fill();
    }

    function draw() {
      if (!size) return;
      const c = size / 2;
      const g = ctx!;
      g.clearRect(0, 0, size, size);

      // Atmosphere: a soft halo that breathes, fading to nothing so the page shows around it.
      const halo = g.createRadialGradient(c, c, R * 0.96, c, c, R * 1.22);
      halo.addColorStop(0, `rgba(34,211,238,${0.34 + Math.sin(time * 1.1) * 0.06})`);
      halo.addColorStop(0.45, 'rgba(36,92,182,0.14)');
      halo.addColorStop(1, 'rgba(139,92,246,0)');
      g.fillStyle = halo;
      g.beginPath();
      g.arc(c, c, R * 1.22, 0, 7);
      g.fill();
      rings(false);

      const ocean = g.createRadialGradient(c - R * 0.35, c - R * 0.45, R * 0.05, c, c, R);
      ocean.addColorStop(0, '#1b3f86');
      ocean.addColorStop(0.45, '#0A1635');
      ocean.addColorStop(1, '#030817');
      g.fillStyle = ocean;
      g.beginPath();
      g.arc(c, c, R, 0, 7);
      g.fill();

      const dot = Math.max(1.2, R * 0.0125);
      for (const d of dots) {
        const p = project(d.v);
        if (p[2] <= 0.02) continue;
        const [x, y] = at(p);
        g.globalAlpha = 0.25 + p[2] * 0.75;
        g.fillStyle = d.india ? '#7ff0ff' : p[0] > 0.45 ? '#8f7cf8' : '#4f8fe6';
        g.fillRect(x - dot, y - dot, dot * 2, dot * 2);
      }
      g.globalAlpha = 1;

      // Rim light: cyan on one side, violet on the other.
      const rim = g.createLinearGradient(c - R, c - R, c + R, c + R);
      rim.addColorStop(0, 'rgba(34,211,238,0.95)');
      rim.addColorStop(0.55, 'rgba(36,92,182,0.55)');
      rim.addColorStop(1, 'rgba(139,92,246,0.9)');
      g.strokeStyle = rim;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(c, c, R, 0, 7);
      g.stroke();

      arcs.forEach((arc, i) => {
        const points = arc.map(project);
        g.strokeStyle = i % 4 === 3 ? 'rgba(139,92,246,0.8)' : 'rgba(34,211,238,0.7)';
        g.lineWidth = 1.1;
        g.beginPath();
        let pen = false;
        for (const p of points) {
          if (!shown(p)) { pen = false; continue; }
          const [x, y] = at(p);
          if (pen) g.lineTo(x, y);
          else g.moveTo(x, y);
          pen = true;
        }
        g.stroke();
        // A light travels along the connection, one way and then back.
        const t = (time * 0.22 + i * 0.137) % 2;
        const p = points[Math.round((t < 1 ? t : 2 - t) * 48)];
        if (shown(p)) glow(...at(p), 2, i % 4 === 3 ? '#c4b0ff' : '#a5f3fc');
      });

      hubs.forEach((h, i) => {
        const p = project(h);
        if (p[2] <= 0.05) return;
        const [x, y] = at(p);
        const beat = (time * 0.6 + i * 0.21) % 1;
        g.strokeStyle = `rgba(34,211,238,${(1 - beat) * p[2]})`;
        g.beginPath();
        g.arc(x, y, 3 + beat * 9, 0, 7);
        g.stroke();
        glow(x, y, 2.2 * (0.6 + p[2] * 0.4), '#e0fbff');
      });
      rings(true);
    }

    function tick(now: number) {
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      time += dt;
      if (!held) {
        // A drag's momentum fades into the steady turn, and the tilt drifts back.
        spin *= Math.pow(0.12, dt);
        lon = (lon + (6 + spin) * dt) % 360;
        lat += (HOME.lat - lat) * Math.min(1, dt * 0.8);
      }
      draw();
      frame = requestAnimationFrame(tick);
    }
    const run = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (still) draw();
      else if (seen && !document.hidden) frame = requestAnimationFrame(tick);
    };

    const fit = () => {
      size = box.clientWidth;
      R = size * 0.415;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      el.width = el.height = Math.round(size * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    };
    const resize = new ResizeObserver(fit);
    resize.observe(box);
    const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    view.observe(box);
    document.addEventListener('visibilitychange', run);

    // Drag to turn. Only the sphere itself takes the pointer; a finger moving up or down still scrolls the page.
    const down = (e: PointerEvent) => { held = { x: e.clientX, y: e.clientY }; spin = 0; grip.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!held || !R) return;
      const dx = (e.clientX - held.x) / R / RAD;
      lon -= dx;
      lat = Math.max(-55, Math.min(55, lat + (e.clientY - held.y) / R / RAD));
      spin = Math.max(-120, Math.min(120, -dx * 30));
      held = { x: e.clientX, y: e.clientY };
      if (still) draw();
    };
    const up = () => { held = null; };
    grip.addEventListener('pointerdown', down);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);

    // A slight lean towards the mouse.
    const lean = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !seen) return;
      box.style.setProperty('--px', `${((e.clientX / window.innerWidth - 0.5) * 12).toFixed(1)}px`);
      box.style.setProperty('--py', `${((e.clientY / window.innerHeight - 0.5) * 12).toFixed(1)}px`);
    };
    if (!still) window.addEventListener('pointermove', lean, { passive: true });
    fit();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      view.disconnect();
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('pointermove', lean);
      grip.removeEventListener('pointerdown', down);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
    };
  }, []);

  return (
    <div ref={root} className={styles.globe} role="img" aria-label="AI Roundtable Discussion: a rotating globe connecting technology hubs around the world">
      <div className={styles.lean}>
        <div className={styles.float}>
          {fallback ? <div className={styles.fallback} /> : <canvas ref={canvas} className={styles.canvas} />}
          <div ref={hit} className={styles.grip} />
          <div className={styles.core} aria-hidden>
            <span className={styles.ai}>AI</span>
            <span className={styles.name}>Roundtable</span>
            <span className={styles.sub}>Discussion</span>
          </div>
        </div>
      </div>
      <div className={styles.shadow} />
    </div>
  );
}

import {
  ACESFilmicToneMapping, BoxGeometry, Color, Texture, DirectionalLight, Fog, HalfFloatType, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera,
  AdditiveBlending, PMREMGenerator, RingGeometry, PointLight, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, BackSide,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Tier } from '../quality';
import { dwell, LAST, smooth, VenueAction, VenueData } from '../scenes';
import { Building, createKit, Hot, Kit, release, VenueScene } from './kit';
import { height, pointAt } from './ground';
import { viewAt } from './path';
import { atrium } from './scenes/atrium';
import { auditorium } from './scenes/auditorium';
import { exterior } from './scenes/exterior';
import { gallery } from './scenes/gallery';
import { Move, Walk } from './walk';
import { stagesHall } from './scenes/stages';

/** Which stretch of the route each room can be seen from. A room exists only near its stretch. */
const ROOMS: { build: (kit: Kit) => Building; from: number; to: number }[] = [
  { build: exterior, from: -1, to: 0.8 },
  { build: atrium, from: 0.42, to: 1.86 },
  { build: gallery, from: 0.82, to: 2.66 },
  { build: auditorium, from: 1.75, to: 3.9 },
  { build: stagesHall, from: 3.3, to: LAST + 1 },
];

/** Where on the route the visitor is well inside a room. */
const MIDDLE = [0.35, 1.15, 2.3, 3.05, 4.55];
const middle = (i: number) => MIDDLE[i];
const roomAt = (u: number) => ROOMS.reduce((best, r, i) => (u >= r.from && u <= r.to && (best < 0 || Math.abs(u - middle(i)) < Math.abs(u - middle(best))) ? i : best), -1);

/** Lighting per scene: sky, ground and key strengths, then two soft lamps [x, y, z, strength, colour]. */
type Lamp = [number, number, number, number, string];
const RIG: { sky: string; ground: string; hemi: number; sun: number; a: Lamp; b: Lamp; fog: [number, number] }[] = [
  { sky: '#b9a4ea', ground: '#33284f', hemi: 1.5, sun: 1.5, a: [0, 5, 16, 110, '#ffd3a0'], b: [-26, 22, 26, 420, '#6f8dff'], fog: [90, 620] },
  { sky: '#a9c6ff', ground: '#22335e', hemi: 1.35, sun: 0.5, a: [-6, 7, -20, 110, '#ffd9b0'], b: [6, 6, -36, 130, '#5aa8ff'], fog: [40, 170] },
  { sky: '#c2d0ff', ground: '#2c2f4e', hemi: 1.25, sun: 0.45, a: [0, 4.6, -62, 42, '#ffd2a0'], b: [0, 4.6, -74, 34, '#9fc4ff'], fog: [34, 130] },
  { sky: '#8fa6f4', ground: '#1b2550', hemi: 1.25, sun: 0.4, a: [0, 3, -146, 260, '#5aa4ff'], b: [0, 9, -118, 210, '#a18bff'], fog: [60, 190] },
  { sky: '#d9c3ee', ground: '#2f2a52', hemi: 1.45, sun: 0.7, a: [52, 6, -138, 150, '#ffd0b0'], b: [74, 5, -138, 170, '#b79cff'], fog: [60, 200] },
  { sky: '#e6c6d6', ground: '#3a2a44', hemi: 1.4, sun: 0.6, a: [62, 1, -153, 90, '#ffb98a'], b: [54, 5, -146, 90, '#c9b2ff'], fog: [60, 200] },
  { sky: '#d0c2f6', ground: '#2c2856', hemi: 1.4, sun: 0.6, a: [74, 1, -138, 90, '#b49cff'], b: [62, 5, -138, 90, '#ffd0c0'], fog: [60, 200] },
  { sky: '#bfe0ee', ground: '#20354e', hemi: 1.4, sun: 0.6, a: [62, 1, -123, 90, '#8ff0ea'], b: [54, 5, -130, 90, '#c9b2ff'], fog: [60, 200] },
];

export interface EngineEvents {
  onReady(): void;
  /** Quality was lowered as far as it goes and the page should switch to still images. */
  onFail(reason: string): void;
  onHover(label: string, x: number, y: number): void;
  onAction(action: VenueAction): void;
  onIntroEnd(): void;
  /** The visitor took over, or went back to the guided route. */
  onWalk(on: boolean): void;
  /** Walking freely, the visitor came into another scene. */
  onWander(scene: number): void;
}

export class Engine {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(50, 1, 0.2, 1200);
  private kit: Kit;
  private rooms = new Map<number, VenueScene>();
  private composer: EffectComposer | null = null;
  private hemi = new HemisphereLight();
  private sun = new DirectionalLight('#a9c8ff', 1);
  private lamps = [new PointLight('#fff', 0, 60, 1.6), new PointLight('#fff', 0, 60, 1.6)];
  private raf = 0;
  private last = 0;
  private time = 0;
  private current = 0;
  private target = 0;
  private quietSince = 0;
  private paused = new Set<string>();
  private intro = 0;
  private introRunning = false;
  private scale = 1;
  private frames: number[] = [];
  private settleUntil = 0;
  private slowWindows = 0;
  private data: VenueData | null = null;
  private pointer = new Vector2(9, 9);
  private drift = new Vector2();
  private ray = new Raycaster();
  private hovered: Hot | null = null;
  /** The room the visitor stands in. */
  private here = 0;
  private down: { x: number; y: number; t: number; id: number; lx: number; ly: number; moved: boolean } | null = null;
  private walk = new Walk();
  private wandered = -1;
  private marker = new Mesh(new RingGeometry(0.3, 0.38, 40), new MeshBasicMaterial({ color: '#8fe0ff', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, fog: false }));
  private aim: { x: number; z: number } | null = null;
  private size = { w: 1, h: 1 };
  private watcher: ResizeObserver;
  private dead = false;
  private building = false;
  private aspect = 1.6;

  constructor(private canvas: HTMLCanvasElement, private host: HTMLElement, private tier: Tier, private events: EngineEvents, start: number, intro: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: tier > 0, alpha: false, powerPreference: 'high-performance', stencil: false });
    // Reading shader logs back makes the browser wait for the graphics card; only useful while developing.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.scene.background = new Color('#171638');
    this.kit = createKit(tier, Math.min(tier === 2 ? 8 : 4, this.renderer.capabilities.getMaxAnisotropy()));
    this.scene.fog = new Fog('#0a1838', 40, 170);
    this.scene.add(this.hemi, this.sun, ...this.lamps);
    this.sun.position.set(-0.5, 0.9, 0.7);
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.renderOrder = 8;
    this.scene.add(this.marker);
    this.environment();
    this.current = this.target = start;
    this.introRunning = intro && start < 0.05;
    this.intro = this.introRunning ? 0 : 1;

    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(host);
    this.resize();
    canvas.addEventListener('webglcontextlost', this.lost);
    document.addEventListener('visibilitychange', this.visibility);
    host.addEventListener('pointermove', this.move, { passive: true });
    host.addEventListener('pointerleave', this.leave);
    host.addEventListener('pointerdown', this.press, { passive: true });
    host.addEventListener('pointerup', this.lift);
    host.addEventListener('pointercancel', this.cancel);
    window.addEventListener('keydown', this.key);
    window.addEventListener('keyup', this.key);
    window.addEventListener('blur', this.unkey);
    void this.begin();
  }

  // ---------- Set-up ----------
  /** A small studio of light panels, baked once: gives metal, glass and stone something to reflect. */
  private environment() {
    const studio = new Scene();
    const add = (color: string, power: number, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }));
      mesh.position.set(x, y, z);
      studio.add(mesh);
    };
    const shell = new Mesh(new BoxGeometry(40, 20, 40), new MeshBasicMaterial({ color: '#0b1c42', side: BackSide }));
    studio.add(shell);
    add('#bfe0ff', 7, 10, 0.2, 2, 0, 9, -4);
    add('#ffd9ae', 6, 2, 0.2, 12, -9, 9, 2);
    add('#6fb4ff', 5, 0.2, 9, 5, 19, 2, -4);
    add('#9a86ff', 3.5, 0.2, 7, 5, -19, 1, 6);
    add('#dcecff', 4, 14, 2.4, 0.2, 0, 4, -19);
    add('#14294f', 1, 40, 0.2, 40, 0, -9.8, 0);
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(studio, 0.04).texture;
    this.scene.environmentIntensity = 0.62;
    pmrem.dispose();
    studio.traverse((o) => { const mesh = o as Mesh; if (mesh.isMesh) { mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose(); } });
  }

  private effects() {
    if (this.tier !== 2 || this.composer) return;
    const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new Vector2(4, 4), 0.24, 0.5, 1));
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  private async begin() {
    try {
      await this.construct(Math.max(0, roomAt(this.current)));
      if (this.dead) return;
      this.effects();
      this.show();
      this.place(0);
      this.render();
      this.events.onReady();
      this.settleUntil = performance.now() + 1500;
      this.start();
    } catch (e) {
      this.fail(e instanceof Error ? e.message : 'start');
    }
  }

  /** Builds one room and compiles its shaders before it is ever shown, so entering it does not stutter. */
  private async construct(i: number) {
    if (this.rooms.has(i) || this.building) return;
    this.building = true;
    try {
      const work = ROOMS[i].build(this.kit);
      let step = work.next();
      for (let began = performance.now(); !step.done; step = work.next()) {
        if (performance.now() - began < 5) continue;
        await breath();
        if (this.dead) return;
        began = performance.now();
      }
      const room = step.value;
      const given = this.data;
      if (given) room.setData?.(given);
      room.feature?.(this.featured);
      this.applyTier(room);
      await this.renderer.compileAsync(room.group, this.camera, this.scene);
      // Pictures go to the graphics card one at a time, not all in the first frame that shows them.
      const pictures = new Set<Texture>();
      room.group.traverse((o) => { const map = ((o as Mesh).material as MeshBasicMaterial | undefined)?.map; if (map) pictures.add(map); });
      for (const map of pictures) {
        await breath();
        if (this.dead) break;
        this.renderer.initTexture(map);
      }
      if (this.dead) return release(room.group, this.kit.shared);
      // Only now does the room open: complete, compiled and with the latest event details
      if (this.data && this.data !== given) room.setData?.(this.data);
      this.applyTier(room);
      room.group.visible = false;
      this.scene.add(room.group);
      this.rooms.set(i, room);
      this.settleUntil = performance.now() + 700;
    } finally {
      this.building = false;
    }
  }

  private applyTier(room: VenueScene) {
    room.group.traverse((o) => {
      const { min, max } = o.userData as { min?: number; max?: number };
      if (min !== undefined || max !== undefined) o.visible = this.tier >= (min ?? 0) && this.tier <= (max ?? 2);
    });
  }

  /** Builds what is coming next, one room at a time in idle moments, and frees what is far behind. */
  private manage() {
    const ahead = this.target;
    const walking = this.walk.weight > 0;
    ROOMS.forEach((r, i) => {
      const room = this.rooms.get(i);
      const far = Math.max(r.from - Math.max(this.current, ahead), Math.min(this.current, ahead) - r.to);
      if (room && (walking ? Math.abs(i - this.walk.room) > 1 && far > 0.6 : far > (this.tier === 2 ? 2.2 : 1.1))) {
        this.scene.remove(room.group);
        release(room.group, this.kit.shared);
        this.rooms.delete(i);
        if (this.hovered && room.hot.includes(this.hovered)) this.hover(null);
      }
    });
    if (this.building) return;
    // A free walker may turn into either neighbouring room, so both are kept ready.
    const need = ROOMS.map((r, i) => ({ i, d: walking ? Math.abs(i - this.walk.room) * 0.9 : this.current < r.from ? r.from - this.current : this.current > r.to ? (this.current - r.to) * 1.4 : 0 })).filter(({ i, d }) => !this.rooms.has(i) && d < 0.95).sort((a, b) => a.d - b.d)[0];
    if (!need) return;
    const go = () => { if (!this.dead) this.construct(need.i).catch((e) => this.fail(String(e?.message ?? e))); };
    go();
  }

  // ---------- Page controls ----------
  setTarget(raw: number) {
    const next = Math.min(LAST, Math.max(0, dwell(raw)));
    if (Math.abs(next - this.target) > 1e-5) this.quietSince = performance.now();
    this.target = next;
  }
  setData(data: VenueData) {
    this.data = data;
    this.rooms.forEach((r) => r.setData?.(data));
  }
  /** Which guest the big screen in the gallery presents. */
  feature(i: number) {
    this.featured = i;
    this.rooms.forEach((r) => r.feature?.(i));
  }
  private featured = 0;
  skipIntro() { this.introRunning = false; }
  get walking() { return this.walk.on; }
  /** Free movement: the visitor leaves the guided route where they are, and comes back to it at the scene they reached. */
  roam(on: boolean) {
    if (on === this.walk.on || this.dead) return;
    this.introRunning = false;
    if (on) {
      if (this.intro < 1) { this.intro = 1; this.events.onIntroEnd(); }
      this.walk.enter(this.current, viewAt(this.current, this.aspect));
      this.wandered = -1;
    } else { this.walk.leave(); this.aim = null; }
    this.canvas.style.cursor = '';
    this.quietSince = performance.now();
    this.events.onWalk(on);
  }
  /** Sets a free walker down at one of the stops, once its room is ready. */
  async visit(scene: number) {
    const v = viewAt(scene, 1.6);
    const room = Math.min(ROOMS.length - 1, scene);
    for (let k = 0; k < 400 && !this.rooms.has(room) && !this.dead; k++) { if (this.building) await breath(); else await this.construct(room); }
    if (this.dead || !this.walk.on) return;
    this.current = scene;
    this.walk.enter(scene, v);
    this.wandered = scene;
    this.quietSince = performance.now();
  }
  /** Rendering stops completely while any reason to pause is present. */
  pause(reason: string, on: boolean) {
    if (on) this.paused.add(reason); else this.paused.delete(reason);
    if (this.paused.size) { this.walk.release(); this.stop(); } else this.start();
  }
  /** A still of one stop, used to produce the fallback pictures. Development only. */
  async still(u: number, w: number, h: number, type = 'image/webp', quality = 0.8) {
    this.stop();
    this.paused.add('still');
    this.current = this.target = u;
    this.intro = 1;
    for (let k = 0; k < 4; k++) for (const [i, r] of ROOMS.entries()) if (u >= r.from && u <= r.to) { while (this.building) await breath(); await this.construct(i); }
    this.fixed = { w, h };
    this.resize();
    await new Promise((r) => setTimeout(r, 900));
    this.show();
    this.place(0.016);
    for (let k = 0; k < 40; k++) this.rooms.forEach((r) => r.update?.((this.time += 0.05), 0.05, u));
    this.render();
    const blob = await new Promise<Blob | null>((r) => this.canvas.toBlob(r, type, quality));
    this.fixed = null;
    this.resize();
    this.pause('still', false);
    return blob;
  }
  private fixed: { w: number; h: number } | null = null;
  stats() { return { tier: this.tier, scale: this.scale, rooms: [...this.rooms.keys()], calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures, u: this.current, running: this.raf !== 0, frame: this.frames.length ? this.frames.reduce((a, b) => a + b, 0) / this.frames.length : 0 }; }

  // ---------- Loop ----------
  private start() {
    if (this.raf || this.dead || this.paused.size || document.hidden) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }
  private stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  private moving() { return this.walk.weight > 0 ? (this.walk.busy ? 1 : 0) : Math.abs(this.target - this.current); }

  private frame = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = this.last ? now - this.last : 16;
    // At rest only slow ambient motion remains, so half the frames are enough. Saves battery and heat.
    if (this.walk.busy) this.quietSince = now;
    const resting = this.moving() < 0.001 && now - this.quietSince > 1600 && !this.introRunning;
    if (resting && this.last && elapsed < (this.tier === 0 ? 48 : 30)) return;
    this.last = now;
    const dt = Math.min(0.1, elapsed / 1000);
    try {
      this.step(dt);
      this.render();
    } catch (e) {
      return this.fail(e instanceof Error ? e.message : 'render');
    }
    if (!resting) this.measure(elapsed, now);
  };

  private follow(dt: number) {
    // Eases towards the scroll position, at a limited speed, whatever the frame rate.
    const gap = (this.target - this.current) * (1 - Math.exp(-dt * 6.5));
    const next = this.current + MathUtils.clamp(gap, -dt * 3.2, dt * 3.2);
    // The camera waits at the door for the moment it takes a room to be ready, and never enters an empty one.
    if (this.rooms.has(roomAt(next))) this.current = next;
    if (this.moving() < 0.0004) this.current = this.target;
  }

  private step(dt: number) {
    this.time += dt;
    const walk = this.walk;
    walk.update(dt, (i) => this.rooms.has(i));
    if (walk.on) {
      // Light and page follow the walker
      this.current += (walk.u - this.current) * (1 - Math.exp(-dt * 3));
      const scene = Math.round(walk.u);
      if (scene !== this.wandered) { this.wandered = scene; this.events.onWander(scene); }
    } else this.follow(dt);
    if (this.intro < 1) {
      // Scrolling, or Skip, finishes the opening shot quickly but smoothly.
      const hurry = !this.introRunning || this.target > 0.02;
      this.intro = Math.min(1, this.intro + dt / (hurry ? 0.7 : 5.5));
      if (this.intro === 1) { this.introRunning = false; this.events.onIntroEnd(); }
    }
    this.manage();
    this.show();
    this.place(dt);
    // Outside, the doors open as a free walker comes near them.
    const u = walk.weight > 0 ? Math.max(this.current, 0.52 + 0.22 * smooth(24, 12, walk.z)) : this.current;
    this.rooms.forEach((r, i) => { if (r.group.visible) r.update?.(this.time, dt, i ? this.current : u); });
    this.pick(dt);
    this.mark(dt);
  }

  private show() {
    let here = 0;
    let best = Infinity;
    this.rooms.forEach((room, i) => {
      const { from, to } = ROOMS[i];
      room.group.visible = this.current >= from && this.current <= to;
      const d = Math.abs(this.current - middle(i));
      if (room.group.visible && d < best) { best = d; here = i; }
    });
    if (this.walk.on) {
      // A free walker sees their own room and, through the doors, the ones next to it. The pavilion's outer shell would cut
      // through the gallery, so from the atrium only the side the visitor faces is shown.
      here = this.walk.room;
      const back = Math.cos(this.camera.rotation.y) < 0;
      this.rooms.forEach((room, i) => { room.group.visible = Math.abs(i - here) <= 1 && !(here === 1 && i === (back ? 2 : 0)); });
    }
    this.here = here;
    // Only the room the visitor stands in gets a true reflection; one extra pass at most.
    if (this.tier === 2) this.rooms.forEach((room, i) => room.group.children.forEach((o) => {
      if (o.userData.mirror) o.visible = i === here;
      else if (o.userData.max === 1) o.visible = i !== here;
    }));
  }

  private place(dt: number) {
    const u = this.current;
    const v = this.walk.view(viewAt(u, this.aspect), this.aspect);
    const free = this.walk.weight;
    const cam = this.camera;
    const e = 1 - (1 - this.intro) ** 3;
    const away = 1 - e;
    // A breath of movement at rest, and a slight lean towards the pointer.
    const k = Math.min(1, dt * 2.5);
    const tx = this.pointer.x < 2 ? this.pointer.x : 0;
    const ty = this.pointer.x < 2 ? this.pointer.y : 0;
    this.drift.x += (tx - this.drift.x) * k;
    this.drift.y += (ty - this.drift.y) * k;
    cam.position.set(v.x - away * 44 + Math.sin(this.time * 0.21) * 0.06, v.y + away * 34 + Math.sin(this.time * 0.33) * 0.04, v.z + away * 74);
    const lean = 1 - free;
    cam.rotation.set(v.pitch - away * 0.1 + this.drift.y * 0.012 * lean, v.yaw - away * 0.16 - this.drift.x * 0.028 * lean, 0, 'YXZ');
    const { w, h } = this.fixed ?? this.size;
    cam.fov = v.fov;
    cam.aspect = w / h;
    // The words sit on the left on wide screens and at the foot of tall ones, so the subject moves to the free side.
    const wide = MathUtils.clamp((this.aspect - 0.75) / 0.6, 0, 1);
    const inside = smooth(0.6, 0.95, u);
    cam.setViewOffset(w, h, -w * wide * MathUtils.lerp(0.13, 0.15, inside) * (1 - free), h * (1 - wide) * MathUtils.lerp(0.18, 0.05, free), w, h);

    const i = Math.min(LAST - 1, Math.floor(u));
    const f = smooth(0.2, 0.8, u - i);
    const [a, b] = [RIG[i], RIG[i + 1]];
    this.hemi.color.set(a.sky).lerp(TMP.set(b.sky), f);
    this.hemi.groundColor.set(a.ground).lerp(TMP.set(b.ground), f);
    this.hemi.intensity = MathUtils.lerp(a.hemi, b.hemi, f);
    this.sun.intensity = MathUtils.lerp(a.sun, b.sun, f);
    (['a', 'b'] as const).forEach((key, n) => {
      const [p, q] = [a[key], b[key]];
      const lamp = this.lamps[n];
      lamp.position.set(p[0], p[1], p[2]).lerp(V.set(q[0], q[1], q[2]), f);
      lamp.intensity = MathUtils.lerp(p[3], q[3], f);
      lamp.color.set(p[4]).lerp(TMP.set(q[4]), f);
    });
    const fog = this.scene.fog as Fog;
    fog.near = MathUtils.lerp(a.fog[0], b.fog[0], f);
    fog.far = MathUtils.lerp(a.fog[1], b.fog[1], f);
  }

  private render() {
    if (this.composer && this.tier === 2) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  // ---------- Quality ----------
  private resize() {
    const box = this.fixed ?? { w: this.host.clientWidth, h: this.host.clientHeight };
    if (!box.w || !box.h) return;
    this.size = box;
    this.aspect = box.w / box.h;
    const dpr = this.fixed ? 1 : Math.min(window.devicePixelRatio || 1, [1.25, 1.5, 2][this.tier]) * this.scale;
    // A cap on the total pixels keeps very large screens smooth.
    const cap = Math.min(1, Math.sqrt([0.9e6, 2.2e6, 4.6e6][this.tier] / (box.w * box.h * dpr * dpr)));
    this.renderer.setPixelRatio(this.fixed ? 1 : dpr * cap);
    this.renderer.setSize(box.w, box.h, false);
    this.composer?.setPixelRatio(this.fixed ? 1 : dpr * cap);
    this.composer?.setSize(box.w, box.h);
    if (!this.raf && !this.dead && this.rooms.size) { this.place(0); this.render(); }
  }

  /** Lowers resolution first, then the quality level, when frames are consistently slow. */
  private measure(elapsed: number, now: number) {
    // Frames spent opening a room are left out; the rest add up, so a long scroll is judged too.
    if (now < this.settleUntil || this.building || elapsed > 250) return;
    this.frames.push(elapsed);
    if (this.frames.length < 40) return;
    const sorted = [...this.frames].sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length * 0.6)];
    this.frames.length = 0;
    this.slowWindows = typical > 23 ? this.slowWindows + (typical > 30 && this.tier === 1 ? 2 : 1) : 0;
    if (this.slowWindows < 2) return;
    this.slowWindows = 0;
    // Medium and far too slow: go down a level at once. Otherwise a softer picture is usually enough.
    if (typical > 30 && this.tier === 1) this.lower();
    else if (this.scale > (this.tier === 0 ? 0.85 : 0.7)) this.scale -= 0.15; // never so low that edges turn to blocks
    else if (this.tier > 0) this.lower();
    else if (typical > 62) return this.fail('slow');
    else return;
    this.settleUntil = now + 900;
    this.resize();
  }
  private lower() {
    this.tier = (this.tier - 1) as Tier;
    this.scale = 1;
    if (this.composer) {
      this.composer.passes.forEach((p) => p.dispose());
      this.composer.dispose();
      this.composer = null;
    }
    this.rooms.forEach((r) => this.applyTier(r));
  }

  // ---------- Pointer ----------
  private onScene = (e: PointerEvent) => e.target === this.canvas;
  private spot = (e: PointerEvent) => {
    const r = this.host.getBoundingClientRect();
    return new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
  };
  private move = (e: PointerEvent) => {
    const d = this.down;
    if (d && d.id === e.pointerId) {
      // Dragging turns the view. With a mouse that also starts free movement; a finger has to choose it first, so swipes still scroll.
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7 && (this.walk.on || e.pointerType !== 'touch')) {
        d.moved = true;
        this.roam(true);
        this.hover(null);
        this.aim = null;
        this.canvas.style.cursor = 'grabbing';
        try { this.canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
      }
      if (d.moved) {
        const k = ((this.camera.fov * Math.PI) / 180 / this.size.h) * 1.25;
        this.walk.look((e.clientX - d.lx) * k, (e.clientY - d.ly) * k);
        d.lx = e.clientX;
        d.ly = e.clientY;
        return;
      }
    }
    if (e.pointerType === 'touch') return;
    if (!this.onScene(e)) { this.hover(null); this.aim = null; this.pointer.set(9, 9); return; }
    this.pointer.copy(this.spot(e));
  };
  private leave = () => { this.pointer.set(9, 9); this.hover(null); this.aim = null; if (!this.down?.moved) this.down = null; };
  private cancel = () => { this.down = null; this.canvas.style.cursor = ''; };
  private press = (e: PointerEvent) => {
    if (!this.onScene(e) || e.button > 0 || (this.down && this.down.id !== e.pointerId)) return;
    this.down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, lx: e.clientX, ly: e.clientY, moved: false };
  };
  /** A click or tap, not the start or end of a drag or swipe. */
  private lift = (e: PointerEvent) => {
    const d = this.down;
    if (d && d.id !== e.pointerId) return;
    this.cancel();
    if (!d || d.moved || !this.onScene(e) || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 9 || e.timeStamp - d.t > 500) return;
    if (!this.walk.on && this.moving() > 0.12) return;
    const p = this.spot(e);
    const hit = this.at(p);
    if (hit) {
      this.hover(hit);
      if (e.pointerType === 'touch') window.setTimeout(() => this.hover(null), 260);
      this.events.onAction(hit.action);
      return;
    }
    // The floor: walk there. On the guided route a finger's tap does nothing, as before.
    if (!this.walk.on && e.pointerType === 'touch') return;
    const to = this.floor(p);
    if (!to) return;
    this.roam(true);
    this.walk.goTo(to);
  };
  private floor(p: Vector2) {
    this.ray.setFromCamera(p, this.camera);
    return pointAt(this.ray.ray.origin, this.ray.ray.direction);
  }
  private static KEYS: Record<string, Move> = { ArrowUp: 'forward', KeyW: 'forward', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', KeyA: 'left', KeyD: 'right', KeyQ: 'turnLeft', KeyE: 'turnRight' };
  /** Keys steer only while walking freely, so the arrow keys keep scrolling the page the rest of the time. */
  private key = (e: KeyboardEvent) => {
    const move = Engine.KEYS[e.code];
    if (!move) return;
    if (e.type === 'keyup') return this.walk.hold(move, false);
    if (!this.walk.on || this.paused.size || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable], [role=dialog]')) return;
    e.preventDefault();
    this.walk.hold(move, true);
  };
  private unkey = () => this.walk.release();
  private at(p: Vector2) {
    this.ray.setFromCamera(p, this.camera);
    this.ray.far = 90;
    // Only this room's objects respond, so nothing can be pressed through a wall.
    const list = this.rooms.get(this.here)?.hot ?? [];
    const first = this.ray.intersectObjects(list.map((h) => h.mesh), false)[0];
    return first ? list.find((h) => h.mesh === first.object) ?? null : null;
  }
  private pickAt = 0;
  private pick(dt: number) {
    const glow = this.hovered?.glow?.material as MeshBasicMaterial | undefined;
    if (glow) glow.opacity += (0.75 - glow.opacity) * Math.min(1, dt * 9);
    this.pickAt += dt;
    if (this.pointer.x > 2 || this.pickAt < 0.06) return;
    this.pickAt = 0;
    if (this.down?.moved || (!this.walk.on && this.moving() > 0.12)) { this.aim = null; return this.hover(null); }
    const hot = this.at(this.pointer);
    this.hover(hot);
    this.aim = hot ? null : this.floor(this.pointer);
    if (!hot) this.canvas.style.cursor = this.aim ? 'pointer' : 'grab';
  }
  /** A ring on the floor: where a click would lead, or where the visitor is heading. */
  private mark(dt: number) {
    const to = this.walk.goal ?? this.aim;
    const mat = this.marker.material;
    mat.opacity += ((to ? 0.95 : 0) - mat.opacity) * Math.min(1, dt * 10);
    this.marker.visible = mat.opacity > 0.02;
    if (!to) return;
    this.marker.position.set(to.x, height(to.x, to.z) + 0.07, to.z);
    const far = Math.hypot(to.x - this.camera.position.x, to.z - this.camera.position.z);
    this.marker.scale.setScalar(Math.min(4, Math.max(1, far * 0.07)) * (1 + Math.sin(this.time * 4) * 0.05));
  }
  private hover(h: Hot | null) {
    if (h !== this.hovered) {
      const old = this.hovered?.glow?.material as MeshBasicMaterial | undefined;
      if (old) old.opacity = 0;
      this.hovered = h;
      this.canvas.style.cursor = h ? 'pointer' : '';
      if (!h) this.events.onHover('', 0, 0);
    }
    if (h) {
      h.mesh.getWorldPosition(V);
      V.project(this.camera);
      this.events.onHover(h.label, ((V.x + 1) / 2) * this.size.w, ((1 - V.y) / 2) * this.size.h);
    }
  }

  // ---------- Failure and clean-up ----------
  private lost = (e: Event) => { e.preventDefault(); this.fail('context lost'); };
  private visibility = () => { if (document.hidden) this.stop(); else this.start(); };
  private fail(reason: string) {
    if (this.dead) return;
    this.dispose();
    this.events.onFail(reason);
  }
  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.stop();
    this.watcher.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    document.removeEventListener('visibilitychange', this.visibility);
    this.host.removeEventListener('pointermove', this.move);
    this.host.removeEventListener('pointerleave', this.leave);
    this.host.removeEventListener('pointerdown', this.press);
    this.host.removeEventListener('pointerup', this.lift);
    this.host.removeEventListener('pointercancel', this.cancel);
    window.removeEventListener('keydown', this.key);
    window.removeEventListener('keyup', this.key);
    window.removeEventListener('blur', this.unkey);
    this.walk.halt();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
    this.rooms.forEach((r) => { this.scene.remove(r.group); release(r.group, this.kit.shared); });
    this.rooms.clear();
    this.kit.shared.forEach((x) => x.dispose());
    this.scene.environment?.dispose();
    this.composer?.passes.forEach((p) => p.dispose());
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
/** Lets the browser answer the visitor before work goes on. */
const breath = () => new Promise<void>((r) => setTimeout(r, 0));
const TMP = new Color();
const V = new Vector3();

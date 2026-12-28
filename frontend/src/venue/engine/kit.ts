import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, Color, ColorRepresentation, CylinderGeometry, DoubleSide, Euler,
  Group, InstancedMesh, LatheGeometry, Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping,
  SphereGeometry, ShaderMaterial, SRGBColorSpace, Texture, TorusGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Tier } from '../quality';
import type { VenueAction, VenueData } from '../scenes';

export const CYAN = '#5cd6ff';
export const BLUE = '#2f7dff';
export const VIOLET = '#8a6bff';
export const WARM = '#ffcf9a';
export const WHITE = '#e9f2ff';

export interface Hot { mesh: Object3D; action: VenueAction; label: string; glow?: Mesh }
export interface VenueScene { group: Group; hot: Hot[]; update?: (t: number, dt: number, u: number) => void; setData?: (d: VenueData) => void; feature?: (i: number) => void }
/** A room under construction. It hands control back between steps, so building one never holds up a tap or a scroll. */
export type Building = Generator<void, VenueScene>;
export type Kit = ReturnType<typeof createKit>;

/** Deterministic pseudo-random numbers, so the venue looks the same on every visit. */
export function random(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

const DISPLAY = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const BODY = DISPLAY;
export const font = (px: number, weight = 700, display = true) => `${weight} ${px}px ${display ? DISPLAY : BODY}`;

/** Shared materials, textures and builders. Shared resources are marked so that releasing one room never breaks another. */
export function createKit(tier: Tier, anisotropy: number) {
  const shared = new Set<Material | Texture | BufferGeometry>();
  const keep = <T extends Material | Texture | BufferGeometry>(x: T) => { shared.add(x); return x; };

  function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
    const scale = tier === 0 ? 0.5 : 1;
    const el = document.createElement('canvas');
    el.width = Math.round(w * scale);
    el.height = Math.round(h * scale);
    const c = el.getContext('2d')!;
    c.scale(scale, scale);
    draw(c, w, h);
    const t = new CanvasTexture(el);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = anisotropy;
    return t;
  }

  const glowTexture = keep(canvas(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.42)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.09)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }));

  /** Light grazing a wall from a hidden strip above and a softer one below: a baked lighting look at no runtime cost. */
  const wash = (top: string, bottom: string) => keep(canvas(64, 512, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    const a = c.createLinearGradient(0, 0, 0, h * 0.7);
    a.addColorStop(0, top);
    a.addColorStop(0.12, `${top}aa`);
    a.addColorStop(1, `${top}00`);
    c.fillStyle = a;
    c.fillRect(0, 0, w, h);
    const b = c.createLinearGradient(0, h, 0, h * 0.62);
    b.addColorStop(0, bottom);
    b.addColorStop(1, `${bottom}00`);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = b;
    c.fillRect(0, 0, w, h);
  }));

  const std = (color: ColorRepresentation, roughness: number, metalness: number, extra = {}) => keep(new MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  const led = (color: ColorRepresentation, power: number) => keep(new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }));
  const m = {
    wall: std('#141f38', 0.72, 0.15),
    panel: std('#223254', 0.48, 0.35),
    fin: std('#2c3d62', 0.42, 0.5),
    metal: std('#9fb0cf', 0.4, 0.95),
    bronze: std('#b58d5e', 0.44, 0.95),
    gloss: std('#0a1222', 0.36, 0.55),
    stone: std('#8492ad', 0.55, 0.1),
    white: std('#dfe6f3', 0.5, 0.05),
    seat: std('#3f6ee0', 0.85, 0),
    fabric: std('#27426f', 0.92, 0),
    fabricLight: std('#8796b3', 0.92, 0),
    leather: std('#1a2134', 0.5, 0.1),
    wood: std('#6b4a30', 0.52, 0.05),
    leaf: std('#2c5a45', 0.8, 0, { side: DoubleSide, forceSinglePass: true }),
    suit: std('#141a29', 0.85, 0),
    skin: std('#7a5a49', 0.75, 0),
    // Clear when seen straight on, reflective at a glance. Lamps never flare on it, and it costs almost nothing to draw.
    glass: keep(new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
      vertexShader: 'varying vec3 n; varying vec3 v; varying float y; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; v = -p.xyz; y = position.y; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 n; varying vec3 v; varying float y; void main(){ float f = pow(1. - abs(dot(normalize(n), normalize(v))), 3.);
        gl_FragColor = vec4(mix(vec3(.10,.22,.46), vec3(.42,.66,1.), f), .07 + f * .34);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })),
    washCool: std('#1a2744', 0.6, 0.2, { emissive: '#ffffff', emissiveIntensity: 0.75, emissiveMap: wash('#3f8cff', '#1c3f8c') }),
    washCoolIn: std('#1a2744', 0.6, 0.2, { side: BackSide, emissive: '#ffffff', emissiveIntensity: 0.75, emissiveMap: wash('#3f8cff', '#1c3f8c') }),
    glossBoth: std('#0a1222', 0.36, 0.55, { side: DoubleSide, forceSinglePass: true }),
    washWarm: std('#2a2836', 0.6, 0.2, { emissive: '#ffffff', emissiveIntensity: 0.8, emissiveMap: wash('#ffc48a', '#2a4a92') }),
    washViolet: std('#1d2142', 0.6, 0.2, { emissive: '#ffffff', emissiveIntensity: 0.75, emissiveMap: wash('#8f78ff', '#1f58b8') }),
    cyan: led(CYAN, 1.9),
    blue: led(BLUE, 1.9),
    violet: led(VIOLET, 1.8),
    warm: led(WARM, 1.75),
    ledWhite: led(WHITE, 1.7),
  };

  // ---------- Merged static geometry: one draw call per material and room ----------
  const Q = new Quaternion();
  const M = new Matrix4();
  class Batch {
    private parts = new Map<Material, BufferGeometry[]>();
    add(mat: Material, geo: BufferGeometry, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      g.applyMatrix4(M.compose(new Vector3(x, y, z), Q.setFromEuler(new Euler(rx, ry, rz, 'YXZ')), new Vector3(1, 1, 1)));
      const list = this.parts.get(mat) ?? [];
      list.push(g);
      this.parts.set(mat, list);
      return this;
    }
    box(mat: Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0) { return this.add(mat, new BoxGeometry(w, h, d), x, y, z, ry, rx); }
    cyl(mat: Material, top: number, bottom: number, h: number, x: number, y: number, z: number, seg = 40) { return this.add(mat, new CylinderGeometry(top, bottom, h, tier === 0 ? Math.ceil(seg / 2) : seg), x, y, z); }
    /** A horizontal ring of light or metal. */
    ring(mat: Material, r: number, tube: number, x: number, y: number, z: number, seg = 96) { return this.add(mat, new TorusGeometry(r, tube, tier === 0 ? 4 : 6, tier === 0 ? seg / 2 : seg), x, y, z, 0, Math.PI / 2); }
    *build(group: Group): Generator<void, void> {
      for (const [mat, geos] of this.parts) {
        const merged = mergeGeometries(geos, false);
        geos.forEach((g) => g.dispose());
        const mesh = new Mesh(merged, mat);
        if (mat === m.glass) mesh.renderOrder = 5;
        group.add(mesh);
        yield;
      }
      this.parts.clear();
    }
  }

  // ---------- Small builders ----------
  const plane = keep(new PlaneGeometry(1, 1));
  function glow(color: ColorRepresentation, size: number, x: number, y: number, z: number, opacity = 0.5, flat = false) {
    const mesh = new Mesh(plane, new MeshBasicMaterial({ map: glowTexture, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false, side: DoubleSide, forceSinglePass: true }));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size);
    if (flat) mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 6;
    mesh.userData.min = 1; // soft light and shadows are left out on low quality
    return mesh;
  }
  const shadowMaterial = keep(new MeshBasicMaterial({ map: glowTexture, color: '#000308', transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
  /** Soft contact shadow under furniture. */
  function shadow(w: number, d: number, x: number, y: number, z: number) {
    const mesh = new Mesh(plane, shadowMaterial);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.025, z);
    mesh.scale.set(w, d, 1);
    mesh.renderOrder = 1;
    mesh.userData.min = 1;
    return mesh;
  }
  /** A self-lit display. */
  function screen(texture: Texture, w: number, h: number, x: number, y: number, z: number, ry = 0, power = 1) {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map: texture, color: new Color(1, 1, 1).multiplyScalar(power * 0.84), fog: false }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    return mesh;
  }

  function wave(c: CanvasRenderingContext2D, w: number, h: number, strong = false) {
    const lines = strong ? 34 : 18;
    for (let i = 0; i < lines; i++) {
      c.beginPath();
      for (let x = 0; x <= w; x += w / 60) {
        const k = x / w;
        const y = h * (0.72 + 0.16 * Math.sin(k * 5 + i * 0.075) + 0.1 * Math.sin(k * 9 - i * 0.05)) + i * h * 0.008;
        if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = `rgba(${90 + i * 2},${190 - i * 2},255,${0.34 - i * (0.3 / lines)})`;
      c.lineWidth = Math.max(1, h / 500);
      c.stroke();
    }
  }
  function backdrop(c: CanvasRenderingContext2D, w: number, h: number, a = '#0a2a6e', b = '#061230', glowAt = 0.5) {
    c.fillStyle = b;
    c.fillRect(0, 0, w, h);
    const g = c.createRadialGradient(w * glowAt, h * 0.42, 0, w * glowAt, h * 0.42, w * 0.62);
    g.addColorStop(0, a);
    g.addColorStop(1, `${a}00`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  /** Text that always fits its box. */
  function fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, px: number, weight = 700, display = true, spacing = 0) {
    let size = px;
    const set = () => { c.font = font(size, weight, display); if ('letterSpacing' in c) (c as any).letterSpacing = `${size * spacing}px`; };
    set();
    // Measured once: width grows in step with the size
    const width = c.measureText(text).width;
    if (width > max) { size = Math.max(8, (px * max) / width); set(); }
    c.fillText(text, x, y);
    if ('letterSpacing' in c) (c as any).letterSpacing = '0px';
    return size;
  }
  /** Centred title and caption on the house background. */
  const sign = (title: string, caption = '', w = 1024, h = 512, a?: string) => canvas(w, h, (c) => {
    backdrop(c, w, h, a);
    wave(c, w, h);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#f3f8ff';
    c.shadowColor = 'rgba(110,190,255,.55)';
    c.shadowBlur = h * 0.05;
    fit(c, title, w / 2, h * (caption ? 0.44 : 0.5), w * 0.84, h * 0.22, 700, true, 0.06);
    c.shadowBlur = 0;
    c.fillStyle = '#a9d4ff';
    if (caption) fit(c, caption, w / 2, h * 0.64, w * 0.8, h * 0.075, 500, false, 0.16);
  });

  // ---------- Polished floor ----------
  const floorTile = keep(canvas(512, 512, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 512, 512);
    const r = random(7);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${r() > 0.5 ? '20,40,80' : '255,255,255'},${r() * 0.06})`; c.fillRect(r() * 512, r() * 512, 2 + r() * 60, 1 + r() * 2); }
    c.strokeStyle = 'rgba(8,16,34,.85)';
    c.lineWidth = 2.5;
    c.strokeRect(0, 0, 512, 512);
  }));
  floorTile.wrapS = floorTile.wrapT = RepeatWrapping;

  function floor(group: Group, geo: BufferGeometry, x: number, y: number, z: number, opts: { color?: string; tile?: number; strength?: number; size?: number } = {}) {
    const { color = '#1a2747', tile = 4, strength = 0.62, size = 60 } = opts;
    const base = new Mesh(geo, new MeshStandardMaterial({ color: new Color(color).multiplyScalar(0.55), roughness: 0.62, metalness: 0.4, map: floorTile.clone() }));
    (base.material.map as Texture).repeat.set(size / tile, size / tile);
    base.rotation.x = -Math.PI / 2;
    base.position.set(x, y, z);
    base.userData.max = 1; // shown on low and medium quality
    group.add(base);
    if (tier === 2) {
      const mirror = new Reflector(geo.clone(), {
        textureWidth: 900, textureHeight: 560, clipBias: 0.002, multisample: 0,
        shader: {
          name: 'VenueFloor',
          uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uBase: { value: new Color(color) }, uTile: { value: tile }, uStrength: { value: strength } },
          vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
            void main(){ vUv = textureMatrix * vec4(position,1.); vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
          fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uBase; uniform float uTile; uniform float uStrength; varying vec4 vUv; varying vec3 vW;
            float h(vec2 p){ return fract(sin(dot(p, vec2(12.98,78.23)))*43758.5); }
            void main(){
              vec2 uv = vUv.xy / vUv.w; vec3 v = cameraPosition - vW; float dist = length(v);
              float f = pow(1. - clamp(v.y / dist, 0., 1.), 2.4);
              vec3 r = vec3(0.); float s = 0.; float spread = mix(.002, .0042, clamp(dist/40., 0., 1.));
              float jit = h(gl_FragCoord.xy) - .5;
              for (int i = -7; i <= 7; i++) { float k = float(i) + jit * .7; float w = exp(-k*k*.045); r += min(texture2D(tDiffuse, uv + vec2(mod(float(i), 2.) * .7 - .35, k) * spread).rgb, vec3(1.8)) * w; s += w; }
              r /= s;
              vec2 g = vW.xz / uTile; vec2 e = abs(fract(g - .5) - .5) / max(fwidth(g), vec2(1e-4));
              float line = (1. - min(min(e.x, e.y) * .6, 1.)) * exp(-dist * .045);
              float tone = .82 + .3 * h(floor(g));
              vec3 c = uBase * tone * .16 + r * mix(.2, 1., f) * uStrength;
              gl_FragColor = vec4(mix(c, c * .35, line * .7), 1.);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`,
        },
      });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.set(x, y, z);
      mirror.userData.min = 2;
      mirror.userData.mirror = true;
      group.add(mirror);
    }
    return base;
  }

  // ---------- People: quiet, dark figures that give the rooms their scale ----------
  function figure(seated: boolean) {
    const parts: BufferGeometry[] = [];
    const put = (g: BufferGeometry, x: number, y: number, z: number, tone: number) => {
      const n = g.index ? g.toNonIndexed() : g;
      n.translate(x, y, z);
      n.setAttribute('color', new BufferAttribute(new Float32Array(n.attributes.position.count * 3).fill(tone), 3));
      parts.push(n);
    };
    const seg = tier === 0 ? 7 : 14;
    const base = seated ? 0.4 : 0.84;
    // A tailored silhouette: hips, waist, chest, shoulders and neck in one turned shape
    const outline = [[0.02, 0], [0.15, 0.01], [0.158, 0.08], [0.14, 0.2], [0.165, 0.36], [0.185, 0.48], [0.17, 0.56], [0.1, 0.615], [0.056, 0.64], [0.05, 0.72]].map(([r, y]) => new Vector2(r, y));
    put(new LatheGeometry(outline, seg).scale(1.2, 1, 0.72), 0, base, 0, 0.55);
    for (const s of [-1, 1]) {
      put(new CapsuleGeometry(0.047, 0.27, 2, 7).rotateZ(s * 0.12), s * 0.218, base + 0.41, 0, 0.5);
      put(new CapsuleGeometry(0.04, 0.25, 2, 7).rotateX(seated ? -1.1 : -0.22), s * 0.236, base + (seated ? 0.2 : 0.14), seated ? 0.12 : 0.03, 0.5);
    }
    if (!seated) {
      for (const s of [-1, 1]) {
        put(new CylinderGeometry(0.088, 0.056, 0.84, seg), s * 0.082, 0.45, s * 0.02, 0.38);
        put(new BoxGeometry(0.09, 0.06, 0.25), s * 0.085, 0.03, s * 0.02 + 0.05, 0.2);
      }
    }
    const g = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return g;
  }
  /** Head and neck with hair, coloured on their own. */
  function head(seated: boolean) {
    const base = seated ? 0.4 : 0.84;
    const seg = tier === 0 ? 7 : 12;
    const tone = (g: BufferGeometry, t: number) => {
      const n = g.index ? g.toNonIndexed() : g;
      return n.setAttribute('color', new BufferAttribute(new Float32Array(n.attributes.position.count * 3).fill(t), 3));
    };
    return mergeGeometries([
      tone(new SphereGeometry(0.098, seg, seg).scale(0.86, 1.18, 0.98).translate(0, base + 0.8, 0.012), 1),
      tone(new CylinderGeometry(0.05, 0.058, 0.12, 8).translate(0, base + 0.68, 0), 0.8),
      tone(new SphereGeometry(0.106, seg, seg, 0, Math.PI * 2, 0, 1.75).rotateX(-0.5).scale(0.9, 1.16, 1.02).translate(0, base + 0.818, -0.006), 0.1),
    ], false);
  }
  const bodyMaterial = keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }));
  const TONES = ['#2c3a60', '#d9dfeb', '#3f6fd0', '#7a4fc0', '#1d2740', '#c4573c', '#2c8f96', '#8d9bb8', '#b98ad8', '#3b3f58', '#d79a4a', '#34548f'];
  const SKIN = ['#c98f6b', '#8d5a3c', '#e0b08c', '#6b4229', '#b57a54', '#d9a27c'];
  function people(spots: { x: number; y: number; z: number; ry: number }[], seated = false) {
    const mesh = new InstancedMesh(figure(seated), bodyMaterial, spots.length);
    const o = new Object3D();
    const r = random(spots.length + 11);
    spots.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.ry, 0);
      o.scale.setScalar(0.95 + r() * 0.12);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, new Color(TONES[Math.floor(r() * TONES.length)]).multiplyScalar(1.5));
    });
    const heads = new InstancedMesh(head(seated), bodyMaterial, spots.length);
    heads.instanceMatrix = mesh.instanceMatrix; // moves with the body
    spots.forEach((_, i) => heads.setColorAt(i, new Color(SKIN[Math.floor(r() * SKIN.length)])));
    mesh.add(heads);
    return mesh;
  }

  /** A material used for both single and repeated objects makes three.js switch shaders twice a frame, so repeats have their own. */
  const twins = new Map<Material, Material>();
  const twin = (mat: Material) => {
    if (!twins.has(mat)) twins.set(mat, keep(mat.clone()));
    return twins.get(mat)!;
  };
  /** Copies of one merged object. Geometry parts carry their material. */
  function instances(parts: [Material, BufferGeometry][], spots: { x: number; y: number; z: number; ry: number; s?: number }[], group: Group) {
    const o = new Object3D();
    for (const [mat, geo] of parts) {
      const mesh = new InstancedMesh(geo, twin(mat), spots.length);
      spots.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, p.ry, 0); o.scale.setScalar(p.s ?? 1); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
      group.add(mesh);
    }
  }

  const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => new BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z);
  const merge = (...g: BufferGeometry[]) => mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x)), false);
  /** Lounge armchair: soft body, slim metal base. */
  const armchair = (): [Material, BufferGeometry][] => [
    [m.fabricLight, merge(boxAt(0.86, 0.24, 0.8, 0, 0.4, 0), boxAt(0.86, 0.56, 0.18, 0, 0.72, 0.36, 0.14), boxAt(0.14, 0.34, 0.8, 0.44, 0.56, 0), boxAt(0.14, 0.34, 0.8, -0.44, 0.56, 0))],
    [m.metal, merge(boxAt(0.05, 0.28, 0.05, 0.34, 0.14, 0.3), boxAt(0.05, 0.28, 0.05, -0.34, 0.14, 0.3), boxAt(0.05, 0.28, 0.05, 0.34, 0.14, -0.3), boxAt(0.05, 0.28, 0.05, -0.34, 0.14, -0.3))],
  ];
  /** Conference chair. */
  const chair = (): [Material, BufferGeometry][] => [
    [m.leather, merge(boxAt(0.54, 0.09, 0.52, 0, 0.47, 0), boxAt(0.52, 0.66, 0.07, 0, 0.86, 0.27, 0.12))],
    [m.metal, merge(new CylinderGeometry(0.03, 0.03, 0.4, 8).translate(0, 0.24, 0), new CylinderGeometry(0.28, 0.3, 0.04, 16).translate(0, 0.03, 0), boxAt(0.04, 0.2, 0.36, 0.29, 0.6, 0.02), boxAt(0.04, 0.2, 0.36, -0.29, 0.6, 0.02))],
  ];
  /** Planter with broad leaves. */
  function plant(b: Batch, x: number, y: number, z: number, s = 1) {
    b.cyl(m.stone, 0.42 * s, 0.32 * s, 0.7 * s, x, y + 0.35 * s, z, 20);
    const r = random(Math.round(x * 31 + z * 17) + 400);
    for (let i = 0; i < (tier === 0 ? 9 : 20); i++) {
      const a = i * 2.4;
      const len = (0.7 + r() * 0.8) * s;
      const leaf = new PlaneGeometry(0.2 * s, len, 1, 3);
      const p = leaf.attributes.position;
      for (let k = 0; k < p.count; k++) { const v = p.getY(k) / len + 0.5; p.setZ(k, v * v * 0.35 * s); p.setX(k, p.getX(k) * Math.sin(Math.PI * (0.12 + v * 0.86)) * 1.2); }
      leaf.translate(0, len / 2, 0);
      leaf.computeVertexNormals();
      b.add(m.leaf, leaf, x, y + 0.68 * s, z, a, 0.2 + r() * 0.65);
    }
  }

  /**
   * A rectangular room with openings in the walls it is entered and left through.
   * `open` lists the sides with a doorway; the doorway is `gap` wide and 5.4 high, centred at `at` along that wall.
   */
  function room(b: Batch, o: { x: number; y: number; z: number; w: number; d: number; h: number; wash: Material; open: ('n' | 's' | 'e' | 'w')[]; without?: ('n' | 's' | 'e' | 'w')[]; gap?: number; at?: Partial<Record<'n' | 's' | 'e' | 'w', number>>; trim?: Material; fins?: boolean }) {
    const { x, y, z, w, d, h, open, gap = 7, trim = m.cyan, fins = true } = o;
    const wall = (side: 'n' | 's' | 'e' | 'w') => {
      const along = side === 'n' || side === 's';
      const len = along ? w : d;
      const ry = side === 'n' ? 0 : side === 's' ? Math.PI : side === 'e' ? -Math.PI / 2 : Math.PI / 2;
      const cx = x + (side === 'e' ? w / 2 : side === 'w' ? -w / 2 : 0);
      const cz = z + (side === 'n' ? -d / 2 : side === 's' ? d / 2 : 0);
      const local = (lx: number, ly: number, lz: number): [number, number, number] => [cx + Math.cos(ry) * lx + Math.sin(ry) * lz, y + ly, cz - Math.sin(ry) * lx + Math.cos(ry) * lz];
      const piece = (mat: Material, pw: number, ph: number, pd: number, lx: number, ly: number, lz: number) => b.box(mat, pw, ph, pd, ...local(lx, ly, lz), ry);
      const spans: [number, number][] = [];
      if (open.includes(side)) {
        const offset = (o.at?.[side] ?? 0) * (side === 'n' ? 1 : side === 's' ? -1 : side === 'e' ? 1 : -1);
        spans.push([-len / 2, offset - gap / 2], [offset + gap / 2, len / 2]);
        piece(m.panel, gap, h - 5.4, 0.4, offset, 5.4 + (h - 5.4) / 2, -0.2);
        piece(m.gloss, gap, 0.05, 1.5, offset, 0.005, -0.4); // threshold between two rooms
        // Illuminated portal
        piece(m.bronze, 0.22, 5.4, 0.9, offset - gap / 2, 2.7, 0);
        piece(m.bronze, 0.22, 5.4, 0.9, offset + gap / 2, 2.7, 0);
        piece(m.bronze, gap + 0.44, 0.22, 0.9, offset, 5.45, 0);
        piece(trim, 0.05, 5.3, 0.05, offset - gap / 2 + 0.14, 2.65, 0.44);
        piece(trim, 0.05, 5.3, 0.05, offset + gap / 2 - 0.14, 2.65, 0.44);
        piece(trim, gap - 0.28, 0.05, 0.05, offset, 5.31, 0.44);
      } else spans.push([-len / 2, len / 2]);
      for (const [a, c] of spans) {
        const lw = c - a;
        if (lw < 0.2) continue;
        const mid = (a + c) / 2;
        const [px, py, pz] = local(mid, h / 2, 0);
        b.add(o.wash, new PlaneGeometry(lw, h), px, py, pz, ry);
        piece(m.gloss, lw, 0.24, 0.08, mid, 0.12, 0.04);
        piece(trim, lw - 0.2, 0.04, 0.04, mid, 0.27, 0.07);
        if (!fins) continue;
        const step = tier === 0 ? 2.4 : 1.2;
        for (let f = a + step / 2; f < c; f += step) piece(m.fin, 0.09, h - 0.5, 0.26, f, h / 2 + 0.2, 0.13);
      }
    };
    (['n', 's', 'e', 'w'] as const).filter((s) => !o.without?.includes(s)).forEach(wall);
    b.add(m.wall, new PlaneGeometry(w, d), x, y + h, z, 0, Math.PI / 2);
  }

  return { tier, m, canvas, keep, shared, Batch, glow, glowTexture, shadow, screen, sign, backdrop, wave, fit, floor, people, instances, armchair, chair, plant, room, merge, boxAt };
}

/** Frees everything a room owned, leaving shared resources alone. */
export function release(root: Object3D, shared: Set<Material | Texture | BufferGeometry>) {
  root.traverse((o) => {
    const mesh = o as Mesh & { getRenderTarget?: () => { dispose(): void }; isInstancedMesh?: boolean; dispose?: () => void };
    if (mesh.geometry && !shared.has(mesh.geometry)) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      if (shared.has(mat)) continue;
      for (const v of Object.values(mat)) if ((v as Texture)?.isTexture && !shared.has(v as Texture)) (v as Texture).dispose();
      mat.dispose();
    }
    if (mesh.isInstancedMesh || o.userData.mirror) mesh.dispose?.();
  });
}

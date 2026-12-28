import { AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { createGlobe } from '../globe';
import { Kit, random, Building } from '../kit';
import { smooth } from '../../scenes';

const NOISE = `float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`;

/** Dusk sky with slow cloud. */
function sky(kit: Kit, time: { value: number }) {
  return new Mesh(new SphereGeometry(700, 32, 20), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms: { t: time }, defines: { OCT: [2, 4, 5][kit.tier] },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform float t; varying vec3 d; ${NOISE}
      float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<OCT;i++){ s+=a*n2(p); p=p*2.03+7.; a*=.5; } return s; }
      void main(){ vec3 v = normalize(d); float y = max(v.y, 0.);
        vec3 c = mix(vec3(.50,.25,.36), vec3(.17,.13,.40), smoothstep(0., .17, y)); c = mix(c, vec3(.03,.045,.17), smoothstep(.1, .62, y));
        c += vec3(.55,.24,.20) * exp(-y*13.) * (.6 + .4*sin(atan(v.x,-v.z)*1.4 + .8));
        vec2 q = v.xz / (y + .16);
        float k = fbm(q*1.05 + vec2(t*.006, 0.)); float k2 = fbm(q*1.05 + vec2(t*.006 + .1, .1));
        float cloud = smoothstep(.42,.82,k) * smoothstep(.02,.22,y);
        c = mix(c, vec3(.30,.20,.38) + max(k - k2, 0.)*vec3(3.2,1.9,2.2), cloud*.72);
        float star = step(.9982, h2(floor(vec2(atan(v.x,v.z)*260., v.y*330.)))) * smoothstep(.2,.6,y) * (1.-cloud);
        c += star * .7;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

/** The city: windows are computed in the shader, so hundreds of towers cost one draw call and no textures. */
function city(kit: Kit) {
  const r = random(42);
  const spots: { x: number; z: number; w: number; d: number; h: number }[] = [];
  const count = [90, 170, 260][kit.tier];
  for (let i = 0; spots.length < count && i < 4000; i++) {
    const a = r() * Math.PI * 2;
    const dist = 95 + r() ** 1.4 * 270;
    const x = Math.sin(a) * dist;
    const z = -40 - Math.cos(a) * dist * 0.95;
    // Nothing stands between the arriving visitor and the pavilion.
    if (z > -70 + Math.max(0, Math.abs(x) - 90) * 0.7) continue;
    const w = 13 + r() * 15;
    const d = 13 + r() * 15;
    if (spots.some((s) => Math.abs(s.x - x) < (s.w + w) / 2 + 3 && Math.abs(s.z - z) < (s.d + d) / 2 + 3)) continue;
    const near = 1 - Math.min(1, (dist - 95) / 270);
    spots.push({ x, z, w, d, h: 20 + r() ** 2 * 92 * (1 - near * 0.35) + (1 - near) * 14 });
  }
  const o = new Object3D();
  const boxes: Matrix4[] = [];
  const put = (x: number, y: number, z: number, w: number, h: number, d: number) => { o.position.set(x, y + h / 2, z); o.scale.set(w, h, d); o.updateMatrix(); boxes.push(o.matrix.clone()); };
  for (const s of spots) {
    put(s.x, 0, s.z, s.w, s.h, s.d);
    if (s.h > 42) { put(s.x, s.h, s.z, s.w * 0.72, s.h * 0.17, s.d * 0.72); put(s.x, s.h * 1.17, s.z, s.w * 0.4, s.h * 0.07, s.d * 0.4); put(s.x, s.h * 1.24, s.z, 0.5, s.h * 0.2, 0.5); }
  }
  const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new ShaderMaterial({
    vertexShader: `varying vec3 w; varying vec3 n; varying float top; varying float id;
      void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position,1.); w = p.xyz; n = normal;
        top = (.5 - position.y) * length(instanceMatrix[1].xyz); id = fract(instanceMatrix[3].x * .137 + instanceMatrix[3].z * .311); gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `varying vec3 w; varying vec3 n; varying float top; varying float id; ${NOISE}
      void main(){
        float side = abs(n.x) > abs(n.z) ? w.z : w.x;
        vec2 g = vec2(side / (.75 + id * .9), w.y / 1.75); vec2 c = floor(g), f = fract(g);
        float aa = clamp(max(fwidth(g.x), fwidth(g.y)) * 1.1, 0., 1.);
        float pane = smoothstep(.1,.1+aa,f.x) * smoothstep(.9,.9-aa,f.x) * smoothstep(.22,.22+aa,f.y) * smoothstep(.8,.8-aa,f.y);
        float lit = step(.74 - id*.14, h2(c + floor(id*97.))) * (.35 + .65*h2(c*1.7+3.)); float floorLit = step(.93, h2(vec2(c.y, id*31.)));
        float windows = mix(max(lit, floorLit*.8) * pane, .13, smoothstep(.45, 1., aa));
        vec3 tint = mix(vec3(1.,.72,.42), vec3(.45,.75,1.25), step(.42, h2(c.yy + id)));
        float light = .42 + .4 * max(dot(n, normalize(vec3(-.5,.3,.8))), 0.) + .22 * abs(n.x);
        vec3 col = vec3(.10,.095,.21) * light * (.75 + .5*id);
        col += vec3(.02,.045,.09) * step(.5, fract(g.x*.5)) * (1.-aa);
        if (abs(n.y) < .5) col += tint * windows * .62;
        col += vec3(.25,.65,1.1) * smoothstep(.55,.2,top) * step(.62,id) * step(abs(n.y),.5) * .9;
        col += vec3(.26,.15,.27) * exp(-w.y * .045) * .8;
        float dist = length(cameraPosition - w); vec3 haze = mix(vec3(.46,.25,.37), vec3(.20,.15,.39), smoothstep(0.,110.,w.y));
        gl_FragColor = vec4(mix(col, haze, smoothstep(100., 520., dist) * .84), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), boxes.length);
  boxes.forEach((mat, i) => mesh.setMatrixAt(i, mat));
  mesh.frustumCulled = false;
  return mesh;
}

/** Radius multiplier and height offset that give the roof its flowing edge. */
const flow = (a: number, k: number) => ({ r: 1 + 0.055 * Math.sin(2 * a + k * 0.7) + 0.02 * Math.sin(5 * a - k), y: 0.95 * Math.sin(2 * a + 0.6 + k * 0.5) + 0.35 * Math.sin(3 * a + k) });

export function* exterior(kit: Kit): Building {
  const { m, tier } = kit;
  yield;
  const group = new Group();
  yield;
  const time = { value: 0 };
  yield;
  const b = new kit.Batch();
  yield;
  const C = new Vector3(0, 0, -30); // centre of the pavilion
  yield;
  group.add(sky(kit, time), city(kit));

  // ---------- Plaza, water and approach ----------
  yield;
  kit.floor(group, new PlaneGeometry(520, 420), 0, -0.55, -20, { color: '#10203f', tile: 9, strength: 0.85, size: 480 });
  yield;
  b.box(m.stone, 11, 0.5, 100, 0, -0.27, 50.5);
  yield;
  b.cyl(m.stone, 37, 37.6, 0.5, C.x, -0.27, C.z, 96);
  yield;
  for (const s of [-1, 1]) {
    b.box(m.bronze, 0.16, 0.12, 95, s * 5.4, 0.04, 53);
    b.box(m.warm, 0.07, 0.05, 95, s * 5.55, -0.1, 53);
    for (let z = 10; z < 98; z += 8) {
      b.box(m.gloss, 0.16, 1.05, 0.16, s * 5.0, 0.5, z);
      b.box(m.warm, 0.17, 0.14, 0.17, s * 5.0, 1.08, z);
      if (tier) group.add(kit.glow('#ffc890', 2.2, s * 5.0, 1.1, z, 0.3));
    }
  }
  yield;
  b.ring(m.cyan, 37.3, 0.07, C.x, -0.02, C.z, 160);
  yield;
  b.ring(m.warm, 41, 0.06, C.x, -0.45, C.z, 160);

  // ---------- Pavilion ----------
  yield;
  const R = 27;
  yield;
  b.add(m.glass, new CylinderGeometry(R, R, 11.5, tier ? 96 : 48, 1, true, Math.PI * 0.075, Math.PI * 1.85), C.x, 5.8, C.z);
  // The lit interior seen through the glass
  yield;
  const inner = kit.canvas(2048, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffd9a6'); g.addColorStop(0.3, '#6f93d8'); g.addColorStop(1, '#16305f');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const r = random(5);
    for (let i = 0; i < 70; i++) { c.fillStyle = r() > 0.5 ? 'rgba(10,24,54,.55)' : 'rgba(150,205,255,.3)'; c.fillRect(r() * w, h * 0.28, 5 + r() * 34, h * 0.72); }
    for (let i = 0; i < 12; i++) { c.fillStyle = '#1b56c8'; c.fillRect(i * (w / 12) + 40, h * 0.3, 78, h * 0.32); c.fillStyle = 'rgba(200,232,255,.85)'; c.fillRect(i * (w / 12) + 52, h * 0.42, 54, 5); c.fillRect(i * (w / 12) + 52, h * 0.49, 36, 3); }
    c.fillStyle = 'rgba(4,10,24,.8)';
    for (let i = 0; i < 80; i++) { const x = r() * w; c.fillRect(x, h * 0.86, 4, h * 0.14); c.beginPath(); c.arc(x + 2, h * 0.845, 2.6, 0, 7); c.fill(); }
  });
  yield;
  const lining = new Mesh(new CylinderGeometry(R - 3.5, R - 3.5, 11, 64, 1, true, Math.PI * 0.13, Math.PI * 1.74), new MeshBasicMaterial({ map: inner, side: DoubleSide, forceSinglePass: true, color: new Color(0.95, 0.95, 0.95) }));
  lining.position.set(C.x, 5.5, C.z);
  yield;
  group.add(lining);
  yield;
  const mullions = tier === 0 ? 48 : 96;
  yield;
  for (let i = 0; i < mullions; i++) {
    const a = (i / mullions) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.21 && Math.cos(a) > 0) continue;
    const main = i % 8 === 0;
    b.box(main ? m.bronze : m.metal, main ? 0.3 : 0.09, 11.5, main ? 0.5 : 0.16, C.x + Math.sin(a) * (R + 0.05), 5.8, C.z + Math.cos(a) * (R + 0.05), a);
  }
  yield;
  for (const y of [0.15, 4.2, 8.2]) b.add(m.metal, new CylinderGeometry(R + 0.12, R + 0.12, 0.14, 96, 1, true, Math.PI * 0.07, Math.PI * 1.86), C.x, y, C.z);

  // Layered, flowing roof with light in every shadow gap
  yield;
  const slabs = [[33.5, 12.4, 2.3], [30, 14.6, 1.9], [25, 16.5, 1.6], [19.5, 18.1, 1.3], [13.5, 19.4, 1.1]];
  slabs.forEach(([radius, y, th], k) => {
    const profile = [new Vector2(0.01, -th * 0.2), new Vector2(radius * 0.8, -th * 0.45), new Vector2(radius * 0.965, -th * 0.12), new Vector2(radius, th * 0.12), new Vector2(radius * 0.985, th * 0.34), new Vector2(radius * 0.84, th * 0.5), new Vector2(0.01, th * 0.62)];
    const seg = tier === 0 ? 48 : 128;
    const bend = (g: BufferGeometry) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const q = Math.min(1, Math.hypot(x, z) / radius);
        const f = flow(Math.atan2(x, z), k);
        const s = 1 + (f.r - 1) * q;
        p.setXYZ(i, x * s, p.getY(i) + f.y * q * q, z * s);
      }
      g.computeVertexNormals();
      return g;
    };
    b.add(k % 2 ? m.panel : m.gloss, bend(new LatheGeometry(profile, seg)), C.x, y, C.z);
    const edge = (rr: number, dy: number) => new CatmullRomCurve3(Array.from({ length: 64 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      const f = flow(a, k);
      return new Vector3(Math.sin(a) * rr * f.r, dy + f.y, Math.cos(a) * rr * f.r);
    }), true);
    b.add(k === 0 ? m.warm : m.cyan, new TubeGeometry(edge(radius * 0.992, th * 0.33), seg, 0.06, 4, true), C.x, y, C.z);
    if (tier) b.add(m.metal, new TubeGeometry(edge(radius * 1.003, th * 0.1), seg, 0.05, 4, true), C.x, y, C.z);
  });
  yield;
  group.add(kit.glow('#4f9dff', 95, C.x, 20, C.z - 8, 0.34));

  yield;
  const globe = createGlobe(6.2, tier);
  globe.group.position.set(C.x, 29, C.z);
  yield;
  group.add(globe.group, kit.glow('#4aa8ff', 30, C.x, 29, C.z - 2, 0.42));
  yield;
  b.cyl(m.metal, 1.2, 3.6, 2.6, C.x, 21.2, C.z, 32);

  // ---------- Entrance portal and sliding glass doors ----------
  yield;
  const pz = 1.5;
  yield;
  for (const s of [-1, 1]) {
    b.box(m.gloss, 2.2, 9.4, 7, s * 7.1, 4.7, pz - 1.6);
    b.box(m.bronze, 0.14, 9.4, 0.14, s * 6.0, 4.7, pz + 1.95);
    b.box(m.cyan, 0.06, 6.6, 0.06, s * 5.95, 3.3, pz + 1.7);
  }
  yield;
  b.box(m.gloss, 16.4, 3.1, 7.6, 0, 8.6, pz - 1.4);
  yield;
  b.box(m.bronze, 16.5, 0.14, 7.7, 0, 7.02, pz - 1.4);
  yield;
  b.box(m.warm, 11.6, 0.05, 0.2, 0, 6.98, pz + 1.2);
  yield;
  const logo = kit.canvas(2048, 384, (c, w, h) => {
    c.fillStyle = '#070d1b'; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffffff';
    c.shadowColor = '#68c4ff'; c.shadowBlur = 34;
    kit.fit(c, 'BEYOND 2027', w / 2, h * 0.42, w * 0.9, h * 0.5, 700, true, 0.12);
    c.shadowBlur = 0; c.fillStyle = '#9fd4ff';
    kit.fit(c, 'VIRTUAL GLOBAL AI SUMMIT', w / 2, h * 0.79, w * 0.8, h * 0.13, 500, false, 0.34);
  });
  yield;
  group.add(kit.screen(logo, 14.6, 2.74, 0, 8.62, pz + 2.42, 0, 1.25));

  yield;
  const doors: Mesh[] = [];
  yield;
  const frame = kit.merge(kit.boxAt(2.7, 0.14, 0.1, 0, 6.8, 0), kit.boxAt(2.7, 0.14, 0.1, 0, 0.1, 0), kit.boxAt(0.12, 6.8, 0.1, -1.3, 3.45, 0), kit.boxAt(0.12, 6.8, 0.1, 1.3, 3.45, 0), kit.boxAt(0.06, 1.5, 0.22, 1.05, 2.6, 0));
  yield;
  for (const [x, dir] of [[-4.1, -1], [-1.36, -1], [1.36, 1], [4.1, 1]]) {
    const door = new Mesh(new BoxGeometry(2.6, 6.8, 0.05), m.glass);
    door.renderOrder = 5;
    const f = new Mesh(frame, m.metal);
    f.position.y = -3.45;
    if (dir > 0) f.scale.x = -1;
    door.add(f);
    door.position.set(x, 3.45, pz - 0.4 + (Math.abs(x) > 2 ? -0.16 : 0));
    door.userData.home = x;
    door.userData.dir = dir;
    doors.push(door);
    group.add(door);
  }
  // Welcome displays beside the walkway
  yield;
  const welcome = kit.sign('Welcome', 'VIRTUAL GLOBAL AI SUMMIT', 512, 900, '#1546a8');
  yield;
  for (const s of [-1, 1]) {
    b.box(m.gloss, 2.7, 4.7, 0.34, s * 9.2, 2.45, 9, -s * 0.34);
    group.add(kit.screen(welcome, 2.45, 4.4, s * 9.2 - s * 0.062, 2.5, 9.18, -s * 0.34, 1.15));
    kit.plant(b, s * 7.4, 0, 6.6, 1.35);
    kit.plant(b, s * 6.7, 0, 12.4, 1.1);
  }

  // ---------- Towers carrying the event's name ----------
  yield;
  const banner = (title: string, a: string) => kit.canvas(512, 1536, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fbf9ff'); g.addColorStop(0.5, '#cfc6ee'); g.addColorStop(1, a);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(70,60,130,.13)';
    c.lineWidth = 3;
    for (let x = 32; x < w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#17204d';
    kit.fit(c, title, w / 2, h * 0.2, w * 0.84, 170, 700, true, -0.02);
    c.fillStyle = '#4a4f86';
    kit.fit(c, 'AI SUMMIT', w / 2, h * 0.275, w * 0.6, 40, 600, false, 0.24);
  });
  const towers: [number, number, number, number, string, string][] = [[-35, -76, 50, 0.1, 'BEYOND', '#7a70c0'], [58, -52, 58, -0.55, 'BEYOND', '#7a70c0'], [-98, 0, 44, 0.95, '2027', '#7a70c0']];
  yield;
  const boards: { mesh: Mesh; a: string }[] = [];
  for (const [x, z, h, ry, title, a] of towers) {
    b.box(m.wall, 17, h, 15, x, h / 2, z, ry);
    const f = new Vector3(0, 0, 7.6).applyEuler(new Euler(0, ry, 0));
    const board = kit.screen(banner(title, a), 12, 36, x + f.x, h - 20.5, z + f.z, ry, 1.05);
    boards.push({ mesh: board, a });
    group.add(board);
    b.box(m.cyan, 17.1, 0.16, 15.1, x, h, z, ry);
  }

  // ---------- Light trails on the curved access roads ----------
  yield;
  const trail = (pts: Vector3[], color: string, off: number) => group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 140, 0.13, 5), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { t: time, c: { value: new Color(color) }, o: { value: off } },
    vertexShader: 'varying float x; void main(){ x = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform float t, o; uniform vec3 c; varying float x; void main(){ float p = fract(x * 3. - t * .12 - o); gl_FragColor = vec4(c * (.35 + 2.4 * smoothstep(.6, 1., p)), 1.); }',
  })));
  yield;
  const road = [[-52, 92], [-40, 52], [-46, 14], [-56, -22], [-40, -66], [0, -84], [44, -64], [54, -20], [44, 20], [48, 90]];
  ['#69c8ff', '#ffbf80', '#69c8ff'].slice(0, tier + 1).forEach((c, i) => trail(road.map(([x, z]) => new Vector3(x * (1 + i * 0.035), -0.3, z + i * 1.4)), c, i * 0.37));

  // ---------- Guests arriving ----------
  yield;
  const r = random(9);
  yield;
  const walkers = Array.from({ length: [10, 20, 30][tier] }, () => ({ x: (r() - 0.5) * 7.6, z: 6 + r() * 86, v: (0.55 + r() * 0.5) * (r() > 0.22 ? -1 : 1), p: r() * 9 }));
  yield;
  const crowd = kit.people(walkers.map((w) => ({ x: w.x, y: 0, z: w.z, ry: w.v < 0 ? Math.PI : 0 })));
  crowd.frustumCulled = crowd.children[0].frustumCulled = false;
  yield;
  group.add(crowd);
  yield;
  yield* b.build(group);

  yield;
  const hit = new Mesh(new PlaneGeometry(12, 7), new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  hit.position.set(0, 3.5, pz + 0.4);
  yield;
  group.add(hit);

  yield;
  const mat = new Matrix4();
  yield;
  const q = new Quaternion();
  yield;
  const up = new Vector3(0, 1, 0);
  yield;
  const pos = new Vector3();
  yield;
  const one = new Vector3(1, 1, 1);
  return {
    group,
    hot: [{ mesh: hit, action: { type: 'scene', id: 'atrium' }, label: 'Enter the venue' }],
    setData(d) {
      // Real partners only; without any, the towers keep the event's name.
      if (!d.partners.length) return;
      boards.forEach(({ mesh, a }, i) => {
        const mat = mesh.material as MeshBasicMaterial;
        mat.map?.dispose();
        mat.map = banner(d.partners[i % d.partners.length], a);
      });
    },
    update(t, dt, u) {
      time.value = t;
      globe.update(t, dt);
      const o = smooth(0.5, 0.69, u);
      for (const d of doors) d.position.x = d.userData.home + d.userData.dir * o * (Math.abs(d.userData.home) > 2 ? 1.9 : 4.6);
      walkers.forEach((w, i) => {
        // The path clears for the visitor as the camera comes down to it.
        const z = 6 + ((((w.z + w.v * t - 6) % 88) + 88) % 88);
        const clear = Math.sign(w.x || 1) * Math.max(Math.abs(w.x), 3.1 * smooth(0.2, 0.38, u));
        pos.set(clear, Math.abs(Math.sin(t * 5 * Math.abs(w.v) + w.p)) * 0.035, z);
        mat.compose(pos, q.setFromAxisAngle(up, w.v < 0 ? Math.PI : 0), one);
        crowd.setMatrixAt(i, mat);
      });
      crowd.instanceMatrix.needsUpdate = true;
    },
  };
}

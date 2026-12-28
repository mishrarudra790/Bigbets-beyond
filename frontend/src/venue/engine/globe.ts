import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, Points, QuadraticBezierCurve3, ShaderMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import type { Tier } from '../quality';

// Hand-simplified coastlines, [longitude, latitude]. Only used to decide which dots of the globe are land.
const LAND: [number, number][][] = [
  [[-167, 66], [-156, 71], [-125, 70], [-95, 72], [-82, 68], [-94, 59], [-82, 55], [-79, 62], [-64, 59], [-56, 52], [-66, 45], [-74, 40], [-81, 31], [-81, 25], [-90, 30], [-97, 26], [-95, 18], [-87, 21], [-83, 9], [-92, 14], [-105, 20], [-113, 30], [-122, 37], [-125, 48], [-140, 60], [-160, 56]],
  [[-54, 60], [-44, 60], [-22, 70], [-20, 81], [-50, 82], [-68, 77]],
  [[-79, 9], [-62, 11], [-50, 1], [-35, -6], [-40, -22], [-54, -34], [-65, -43], [-68, -55], [-75, -50], [-71, -20], [-81, -5]],
  [[-17, 15], [-10, 31], [10, 37], [32, 31], [43, 12], [51, 11], [40, -4], [35, -22], [27, -34], [18, -34], [12, -16], [9, 4], [-8, 5]],
  [[-9, 37], [-9, 43], [-2, 44], [-4, 48], [5, 53], [9, 57], [5, 61], [14, 68], [28, 71], [42, 67], [60, 69], [75, 73], [105, 77], [140, 73], [180, 69], [178, 63], [163, 58], [156, 51], [142, 58], [135, 45], [127, 39], [122, 39], [122, 30], [110, 20], [106, 10], [99, 14], [103, 2], [98, 9], [92, 21], [87, 21], [80, 13], [77, 8], [73, 18], [67, 25], [57, 26], [58, 20], [45, 13], [39, 21], [35, 30], [36, 36], [27, 37], [24, 38], [19, 42], [13, 45], [16, 39], [9, 44], [3, 43], [-2, 37]],
  [[-5, 50], [1, 51], [-2, 58], [-6, 57]], [[131, 32], [140, 36], [142, 44], [138, 38]],
  [[96, 5], [106, -5], [102, -4]], [[109, 1], [118, 6], [116, -4]], [[106, -6], [115, -8], [110, -8]], [[131, -1], [147, -6], [150, -10], [138, -7]],
  [[114, -22], [122, -18], [131, -12], [137, -12], [142, -11], [153, -26], [150, -37], [140, -38], [131, -32], [116, -35]],
  [[167, -46], [174, -41], [178, -38], [173, -35], [172, -43]], [[44, -25], [47, -25], [50, -15], [46, -16]], [[80, 9], [82, 7], [80, 6]],
];
const inside = (p: [number, number][], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  return hit;
};
const isLand = (lon: number, lat: number) => lat < -72 || LAND.some((p) => inside(p, lon, lat));
const at = (lon: number, lat: number, r: number) => {
  const a = (lat * Math.PI) / 180;
  const o = (lon * Math.PI) / 180;
  return new Vector3(Math.cos(a) * Math.sin(o) * r, Math.sin(a) * r, Math.cos(a) * Math.cos(o) * r);
};
const CITIES: [number, number][] = [[77, 28], [73, 19], [104, 1], [0, 51], [-74, 41], [-122, 37], [55, 25], [139, 36], [13, 52], [36, -1], [-47, -23], [151, -34]];
const LINKS = [[0, 3], [0, 4], [1, 6], [0, 7], [2, 11], [3, 4], [4, 5], [3, 10], [6, 9], [1, 2], [8, 0], [5, 7]];

/** Digital Earth: dotted continents, atmosphere, and pulses travelling between cities. */
export function createGlobe(radius: number, tier: Tier, rings = true) {
  const group = new Group();
  const earth = new Group();
  group.add(earth);
  const time = { value: 0 };

  earth.add(new Mesh(new SphereGeometry(radius * 0.985, tier ? 48 : 24, tier ? 32 : 16), new ShaderMaterial({
    vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 n; varying vec3 v; void main(){ float f = 1. - max(dot(normalize(n), normalize(v)), 0.);
      gl_FragColor = vec4(mix(vec3(.012,.04,.12), vec3(.12,.5,1.1), pow(f, 2.6)), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })));

  const pos: number[] = [];
  const seed: number[] = [];
  const n = [5200, 11000, 19000][tier];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const a = i * 2.399963;
    const lat = (Math.asin(y) * 180) / Math.PI;
    const lon = ((((a * 180) / Math.PI) % 360) + 540) % 360 - 180;
    if (!isLand(lon, lat)) continue;
    const p = at(lon, lat, radius);
    pos.push(p.x, p.y, p.z);
    seed.push((i * 0.618) % 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('seed', new BufferAttribute(new Float32Array(seed), 1));
  const scale = { value: 1000 };
  const dots = new Points(g, new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { t: time, h: scale, s: { value: radius * (tier === 0 ? 0.034 : 0.021) } },
    vertexShader: `attribute float seed; uniform float t, h, s; varying float a;
      void main(){ vec4 p = modelViewMatrix * vec4(position,1.); vec3 q = normalize(normalMatrix * normalize(position));
      a = smoothstep(-.05, .5, dot(q, normalize(-p.xyz))) * (.62 + .38 * sin(t * 1.3 + seed * 40.));
      gl_PointSize = clamp(s * h / -p.z, 1.1, 14.); gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(vec3(.42,.85,1.35) * a, a * smoothstep(.5,.2,d)); }',
  }));
  dots.onBeforeRender = (r) => { scale.value = r.domElement.height; };
  earth.add(dots);

  earth.add(new Mesh(new SphereGeometry(radius * 1.16, 40, 28), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 n; varying vec3 v; void main(){ float f = max(dot(normalize(-n), normalize(v)), 0.); gl_FragColor = vec4(vec3(.18,.5,1.) * pow(f, 3.2) * 1.5, 1.); }',
  })));

  const arcMaterial = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { t: time },
    vertexShader: 'attribute float k; varying float x; varying float o; void main(){ x = uv.x; o = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform float t; varying float x; varying float o; void main(){ float p = fract(x - t * .22 - o); float a = .16 + smoothstep(.72, 1., p) * 1.5; gl_FragColor = vec4(mix(vec3(.35,.8,1.2), vec3(.75,.6,1.4), o), 1.) * a; }',
  });
  LINKS.slice(0, tier === 0 ? 6 : LINKS.length).forEach(([a, b], i) => {
    const from = at(...CITIES[a], radius);
    const to = at(...CITIES[b], radius);
    const mid = from.clone().add(to).normalize().multiplyScalar(radius * (1 + from.distanceTo(to) / radius * 0.34));
    const tube = new TubeGeometry(new QuadraticBezierCurve3(from, mid, to), 36, radius * 0.0045, 4);
    tube.setAttribute('k', new BufferAttribute(new Float32Array(tube.attributes.position.count).fill(i / LINKS.length), 1));
    earth.add(new Mesh(tube, arcMaterial));
  });

  const orbits: Mesh[] = [];
  if (rings) {
    [[1.3, 1.2, 0.2, '#8fdcff'], [1.42, 1.75, 0.6, '#ffd2a1'], [1.22, 0.25, -0.5, '#a893ff']].forEach(([r, x, z, color]) => {
      const ring = new Mesh(new TorusGeometry(radius * (r as number), radius * 0.0075, 6, 128), new MeshBasicMaterial({ color: new Color(color as string).multiplyScalar(1.5) }));
      ring.rotation.set(x as number, 0, z as number);
      orbits.push(ring);
      group.add(ring);
    });
  }
  earth.rotation.set(0.3, -1.1, 0);
  return {
    group,
    update(t: number, dt: number) {
      time.value = t;
      earth.rotation.y += dt * 0.07;
      orbits.forEach((o, i) => { o.rotation.z += dt * 0.05 * (i % 2 ? -1 : 1); });
    },
  };
}

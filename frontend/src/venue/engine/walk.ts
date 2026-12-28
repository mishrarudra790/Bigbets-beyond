import { height, nearest, roomOf, route, Spot, STAGES, walkable } from './ground';
import type { View } from './path';

const EYE = 1.68;
const TURN = Math.PI * 2;
const near = (a: number, b: number) => ((((b - a) % TURN) + TURN * 1.5) % TURN) - Math.PI; // shortest way round
export type Move = 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight';

/** The visitor on their own two feet: looks where they drag, walks where they click or steer, and never through anything. */
export class Walk {
  on = false;
  /** 0 on the guided route, 1 walking freely; in between the camera glides from one to the other. */
  weight = 0;
  x = 0;
  z = 0;
  private y = 0;
  private yaw = 0;
  private pitch = 0;
  private toYaw = 0;
  private toPitch = 0;
  private path: Spot[] = [];
  private speed = 0;
  private stride = 0;
  private held = new Set<Move>();
  private plan = 0;

  get room() { return roomOf(this.x, this.z); }
  get busy() { return this.weight > 0 && (this.weight < 1 || !this.on || this.path.length > 0 || this.held.size > 0 || this.speed > 0.02 || Math.abs(near(this.yaw, this.toYaw)) + Math.abs(this.toPitch - this.pitch) > 0.002); }
  /** Where the current walk ends, for the marker on the floor. */
  get goal() { return this.path.at(-1) ?? null; }

  /** Steps off the guided route at a stop, or as close to it as there is floor. */
  enter(u: number, v: View) {
    // The first stops look down from the air; their walker starts on the approach.
    const spot = u < 0.35 ? { x: 0, z: 52 - u * 40 } : nearest(v.x, v.z) ?? { x: 0, z: 20 };
    this.x = spot.x;
    this.z = spot.z;
    this.y = height(spot.x, spot.z);
    this.yaw = this.toYaw = u < 0.35 ? 0 : v.yaw;
    this.pitch = this.toPitch = u < 0.35 ? 0.1 : Math.max(-0.12, Math.min(0.12, v.pitch));
    this.halt();
    this.on = true;
  }
  leave() { this.on = false; this.halt(); }
  halt() { this.path = []; this.held.clear(); window.clearTimeout(this.plan); }
  look(dx: number, dy: number) {
    this.toYaw += dx;
    this.toPitch = Math.max(-0.75, Math.min(0.85, this.toPitch + dy));
  }
  hold(move: Move, down: boolean) {
    if (down) { this.path = []; this.held.add(move); } else this.held.delete(move);
  }
  release() { this.held.clear(); }
  /** Route-finding runs just after the click, so the click itself is answered at once. */
  goTo(to: Spot) {
    window.clearTimeout(this.plan);
    this.plan = window.setTimeout(() => { if (this.on) this.path = route(this, to); }, 0);
  }

  update(dt: number, ready: (room: number) => boolean) {
    this.weight = Math.max(0, Math.min(1, this.weight + (this.on ? dt : -dt) / 1.1));
    if (!this.weight) return;
    const go = (x: number, z: number) => { if (!ready(roomOf(x, z))) return false; this.x = x; this.z = z; return true; };
    const has = (m: Move) => (this.held.has(m) ? 1 : 0);
    this.toYaw += (has('turnLeft') - has('turnRight')) * dt * 1.7;
    const f = has('forward') - has('back');
    const s = has('right') - has('left');
    if (f || s) {
      this.speed += (4.6 - this.speed) * Math.min(1, dt * 5);
      const d = (this.speed * dt) / Math.hypot(f, s);
      const dx = (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * s) * d;
      const dz = (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * s) * d;
      // Slides along walls and furniture instead of stopping dead
      if (walkable(this.x + dx, this.z + dz)) go(this.x + dx, this.z + dz);
      else if (walkable(this.x + dx, this.z)) go(this.x + dx, this.z);
      else if (walkable(this.x, this.z + dz)) go(this.x, this.z + dz);
    } else if (this.path.length) {
      let rest = 0;
      let from: Spot = this;
      for (const p of this.path) { rest += Math.hypot(p.x - from.x, p.z - from.z); from = p; }
      // Brisk over long distances, slowing gently on arrival
      this.speed += (Math.min(10, 0.7 + rest * 1.1) - this.speed) * Math.min(1, dt * 3);
      let step = this.speed * dt;
      while (step > 0 && this.path.length) {
        const p = this.path[0];
        const d = Math.hypot(p.x - this.x, p.z - this.z);
        const k = d > step ? step / d : 1;
        if (!go(this.x + (p.x - this.x) * k, this.z + (p.z - this.z) * k)) break;
        step -= d;
        if (k === 1) this.path.shift();
      }
    } else this.speed *= Math.exp(-dt * 8);
    this.stride += this.speed * dt;
    this.y += (height(this.x, this.z) - this.y) * (1 - Math.exp(-dt * 7));
    const turn = 1 - Math.exp(-dt * 14);
    this.yaw += (this.toYaw - this.yaw) * turn;
    this.pitch += (this.toPitch - this.pitch) * turn;
  }

  /** The walker's view, blended with the guided one while changing over. */
  view(guided: View, aspect: number): View {
    if (!this.weight) return guided;
    const w = this.weight * this.weight * (3 - 2 * this.weight);
    const mix = (a: number, b: number) => a + (b - a) * w;
    const fov = aspect < 0.8 ? 72 : aspect < 1.2 ? 66 : 60;
    return {
      x: mix(guided.x, this.x), y: mix(guided.y, this.y + EYE + Math.sin(this.stride * 1.9) * 0.018 * Math.min(1, this.speed)), z: mix(guided.z, this.z),
      yaw: guided.yaw + near(guided.yaw, this.yaw) * w, pitch: mix(guided.pitch, this.pitch), fov: mix(guided.fov, fov),
    };
  }

  /** The place on the guided route that matches where the visitor stands: sets the lighting and the page's scene. */
  get u() {
    if (this.room === 4) return 4 + 1 + STAGES.findIndex((s) => Math.hypot(this.x - s.x, this.z - s.z) < 18);
    return this.room || Math.max(0, Math.min(0.45, 0.45 - (this.z - 26) / 130));
  }
}

// The player: WASD/arrows to walk, Shift to run, E to interact.
// Smooth movement with tile collision, sliding along walls, little hops up and down ledges.
export class Player {
  constructor(world) {
    this.w = world;
    this.x = 0; this.z = 0; this.y = 0;
    this.vx = 0; this.vz = 0;
    this.dir = "down"; this.flip = false;
    this.anim = "idle_down"; this.animT = 0;
    this.hop = 0; this.hopFrom = 0; this.hopTo = 0;
    this.speed = 3.6; this.runSpeed = 6.4;
    this.moving = false; this.running = false;
    this.locked = false;
    this.act = null; this.actT = 0;
    this.stepT = 0;
    this.r = 0.26;
  }

  place(x, z) { this.x = x; this.z = z; this.y = this.w.surface(Math.floor(x), Math.floor(z)); this.vx = this.vz = 0; }

  passable(fx, fz) {
    const W = this.w;
    const tx = Math.floor(fx), tz = Math.floor(fz);
    if (W.blocked(tx, tz)) return false;
    const here = W.level(Math.floor(this.x), Math.floor(this.z));
    return Math.abs(W.level(tx, tz) - here) <= 1;
  }
  free(fx, fz) {
    const r = this.r;
    return this.passable(fx - r, fz - r * 0.6) && this.passable(fx + r, fz - r * 0.6) && this.passable(fx - r, fz + r * 0.4) && this.passable(fx + r, fz + r * 0.4);
  }

  update(dt, input, onStep) {
    this.animT += dt;
    if (this.act) {
      this.actT -= dt;
      this.anim = this.act;
      if (this.actT <= 0) this.act = null;
      return;
    }
    let ix = 0, iz = 0;
    if (!this.locked) {
      if (input.down("KeyA") || input.down("ArrowLeft")) ix -= 1;
      if (input.down("KeyD") || input.down("ArrowRight")) ix += 1;
      if (input.down("KeyW") || input.down("ArrowUp")) iz -= 1;
      if (input.down("KeyS") || input.down("ArrowDown")) iz += 1;
      // gamepad
      if (input.pad) { ix += input.pad.x; iz += input.pad.y; }
    }
    const len = Math.hypot(ix, iz);
    this.running = input.down("ShiftLeft") || input.down("ShiftRight") || (input.pad && input.pad.run);
    const sp = this.running ? this.runSpeed : this.speed;
    const tvx = len > 0.1 ? (ix / Math.max(1, len)) * sp : 0, tvz = len > 0.1 ? (iz / Math.max(1, len)) * sp : 0;
    const k = Math.min(1, dt * (len > 0.1 ? 14 : 18));
    this.vx += (tvx - this.vx) * k; this.vz += (tvz - this.vz) * k;
    this.moving = Math.hypot(this.vx, this.vz) > 0.3;

    // collision: axis separated with corner sliding
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    const before = this.w.level(Math.floor(this.x), Math.floor(this.z));
    if (this.free(nx, this.z)) this.x = nx;
    else {
      // nudge around corners
      const s = Math.sign(this.vx);
      if (s && this.free(this.x + s * 0.05, this.z - 0.2)) this.z -= dt * 2; else if (s && this.free(this.x + s * 0.05, this.z + 0.2)) this.z += dt * 2;
      this.vx = 0;
    }
    if (this.free(this.x, nz)) this.z = nz;
    else {
      const s = Math.sign(this.vz);
      if (s && this.free(this.x - 0.2, this.z + s * 0.05)) this.x -= dt * 2; else if (s && this.free(this.x + 0.2, this.z + s * 0.05)) this.x += dt * 2;
      this.vz = 0;
    }
    const after = this.w.level(Math.floor(this.x), Math.floor(this.z));
    const gy = this.w.surface(Math.floor(this.x), Math.floor(this.z));
    if (after !== before) { this.hop = 1; this.hopFrom = this.y; this.hopTo = gy; }
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 4.5);
      const u = 1 - this.hop;
      this.y = this.hopFrom + (this.hopTo - this.hopFrom) * u + Math.sin(u * Math.PI) * 0.45;
    } else this.y += (gy - this.y) * Math.min(1, dt * 14);

    if (this.moving) {
      if (Math.abs(this.vx) > Math.abs(this.vz) * 1.05) { this.dir = "side"; this.flip = this.vx < 0; }
      else this.dir = this.vz > 0 ? "down" : "up";
      this.stepT -= dt * (this.running ? 1.7 : 1);
      if (this.stepT <= 0) { this.stepT = 0.32; onStep && onStep(this); }
    }
  }
}

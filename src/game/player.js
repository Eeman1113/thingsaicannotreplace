// The player: WASD/arrows, a gamepad stick or the touch joystick to walk, Shift (or a pad
// shoulder, or the touch Run toggle) to run, E to interact.
// Frame-rate independent acceleration, sub-stepped tile collision that slides along walls and
// eases around corners, and little hops up and down ledges.
const RATE_ACC = 16, RATE_DEC = 22, RATE_TURN = 26;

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
    this.ix = 0; this.iz = 0; // last movement intent (unit-ish), useful for camera look-ahead
  }

  place(x, z) {
    this.x = x; this.z = z; this.y = this.w.surface(Math.floor(x), Math.floor(z));
    this.vx = this.vz = 0; this.hop = 0; this.moving = false;
  }

  passable(fx, fz) {
    const W = this.w;
    const tx = Math.floor(fx), tz = Math.floor(fz);
    if (W.blocked(tx, tz)) return false;
    const here = W.level(Math.floor(this.x), Math.floor(this.z));
    return Math.abs(W.level(tx, tz) - here) <= 1;
  }
  // the feet are a small box, a little deeper behind than in front so walking "up" past a
  // building's front edge feels right in the 3/4 view
  free(fx, fz) {
    const r = this.r;
    return this.passable(fx - r, fz - r * 0.6) && this.passable(fx + r, fz - r * 0.6) && this.passable(fx - r, fz + r * 0.4) && this.passable(fx + r, fz + r * 0.4);
  }

  // move along one axis; if blocked, look for a small sideways offset that clears the corner
  // and ease toward it so the player glides around posts, fences and building corners
  stepAxis(axis, d, intentOther, slide) {
    if (!d) return false;
    const nx = axis === 0 ? this.x + d : this.x, nz = axis === 0 ? this.z : this.z + d;
    if (this.free(nx, nz)) { if (axis === 0) this.x = nx; else this.z = nz; return false; }
    // only help when the player is mostly pushing straight into the obstacle
    if (Math.abs(intentOther) < 0.5 && slide > 0) {
      for (let o = 0.06; o <= 0.45; o += 0.06) {
        for (let s = -1; s <= 1; s += 2) {
          const ox = axis === 0 ? 0 : s * o, oz = axis === 0 ? s * o : 0;
          if (this.free(this.x + ox, this.z + oz) && this.free(nx + ox, nz + oz)) {
            const m = Math.min(o, slide);
            const px = this.x + (axis === 0 ? 0 : s * m), pz = this.z + (axis === 0 ? s * m : 0);
            if (this.free(px, pz)) { this.x = px; this.z = pz; }
            return true;
          }
        }
      }
    }
    return true;
  }

  update(dt, input, onStep) {
    this.animT += dt;
    const W = this.w;
    if (this.act) {
      this.actT -= dt;
      this.anim = this.act;
      this.vx = this.vz = 0; this.moving = false;
      if (this.actT <= 0) this.act = null;
      this.followGround(dt);
      return;
    }
    let ix = 0, iz = 0;
    if (!this.locked) {
      if (input.down("KeyA") || input.down("ArrowLeft")) ix -= 1;
      if (input.down("KeyD") || input.down("ArrowRight")) ix += 1;
      if (input.down("KeyW") || input.down("ArrowUp")) iz -= 1;
      if (input.down("KeyS") || input.down("ArrowDown")) iz += 1;
      // analog: gamepad stick and touch joystick (already dead-zoned, length <= 1)
      ix += input.ax || 0; iz += input.ay || 0;
    }
    let len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; len = 1; } // diagonals are never faster
    this.running = !this.locked && (input.down("ShiftLeft") || input.down("ShiftRight") || !!input.runHeld);
    const sp = this.running ? this.runSpeed : this.speed;
    const has = len > 0.08;
    const tvx = has ? ix * sp : 0, tvz = has ? iz * sp : 0;
    // exponential approach, identical feel at 30, 60 or 144 fps; turning around is snappier
    const reverse = has && (tvx * this.vx + tvz * this.vz) < 0;
    const rate = !has ? RATE_DEC : reverse ? RATE_TURN : RATE_ACC;
    const k = 1 - Math.exp(-rate * dt);
    this.vx += (tvx - this.vx) * k; this.vz += (tvz - this.vz) * k;
    if (!has && Math.abs(this.vx) < 0.02 && Math.abs(this.vz) < 0.02) this.vx = this.vz = 0;
    if (has) { this.ix = ix / len; this.iz = iz / len; }

    // sub-stepped collision so even a long frame never skips through a thin wall
    const x0 = this.x, z0 = this.z;
    const before = W.level(Math.floor(this.x), Math.floor(this.z));
    const dist = Math.hypot(this.vx, this.vz) * dt;
    const n = Math.min(8, Math.max(1, Math.ceil(dist / 0.12)));
    const sdt = dt / n;
    const slide = sp * sdt * 0.85;
    let hitX = false, hitZ = false;
    for (let i = 0; i < n; i++) {
      if (this.stepAxis(0, this.vx * sdt, iz, has ? slide : 0)) hitX = true;
      if (this.stepAxis(1, this.vz * sdt, ix, has ? slide : 0)) hitZ = true;
    }
    if (hitX) this.vx *= 0.25;
    if (hitZ) this.vz *= 0.25;
    const after = W.level(Math.floor(this.x), Math.floor(this.z));
    if (after !== before) { this.hop = 1; this.hopFrom = this.y; this.hopTo = W.surface(Math.floor(this.x), Math.floor(this.z)); }
    this.followGround(dt);

    // animation follows what actually happened, so pushing into a wall shows no moonwalk
    const moved = Math.hypot(this.x - x0, this.z - z0) / Math.max(dt, 1e-4);
    this.moving = moved > 0.35;
    if (has || this.moving) {
      const fx = has ? ix : this.vx, fz = has ? iz : this.vz;
      if (Math.abs(fx) > Math.abs(fz) * 1.05) { this.dir = "side"; this.flip = fx < 0; }
      else if (Math.abs(fz) > 0.01) this.dir = fz > 0 ? "down" : "up";
    }
    if (this.moving) {
      // footsteps keep time with the distance covered
      this.stepT -= dt * Math.max(0.6, moved / this.speed);
      if (this.stepT <= 0) { this.stepT = 0.32; onStep && onStep(this); }
    } else this.stepT = Math.min(this.stepT, 0.08);
  }

  followGround(dt) {
    const gy = this.w.surface(Math.floor(this.x), Math.floor(this.z));
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 4.5);
      const u = 1 - this.hop;
      const e = u * u * (3 - 2 * u);
      const up = this.hopTo > this.hopFrom;
      this.y = this.hopFrom + (this.hopTo - this.hopFrom) * e + Math.sin(u * Math.PI) * (up ? 0.42 : 0.3);
    } else this.y += (gy - this.y) * (1 - Math.exp(-14 * dt));
  }
}

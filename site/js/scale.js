// The moving scale: a beam on a damped spring, with a pan hanging at each end.
// Angles are in degrees; negative means the left pan (the person) is lower.
const RAD = Math.PI / 180;

export class Scale {
  constructor(info, images, balance = {}) {
    Object.assign(this, info);
    this.images = images;
    this.balance = { rest: -2.5, max: 4, give: 2, swing: 1.8, damping: 0.16, reaction: 0.6, ...balance };
    this.angle = this.balance.rest;
    this.speed = 0;
    this.shake = 0;       // how much the bar has been moving lately, degrees per second
    this.lastHeight = null;
    this.lastMove = 0;
    this.pulledTo = null; // angle at which someone holds the bar
    this.effort = 0;      // degrees it would turn without resistance
  }

  /**
   * Someone pulls the right pan `y` down (negative: up); null lets go.
   * The pan resists: however hard the pull, the bar turns `give` degrees at most.
   */
  pull(y) {
    if (y === null) {
      this.pulledTo = null;
      this.effort = 0;
      return;
    }
    // Swaying from before is not the fault of whoever takes hold now.
    if (this.pulledTo === null) this.shake = 0;
    const { rest, give } = this.balance;
    this.effort = Math.atan(y / (this.hang.pan_right[0] - this.hinge[1])) / RAD;
    this.pulledTo = rest + give * Math.tanh(this.effort / give / 1.5);
  }

  /** Is this point (in scale coordinates) on the right pan or its chains? */
  onRightPan(x, y) {
    const part = this.parts.pan_right;
    const img = this.images.pan_right;
    const dy = y - part.y - this.offset('pan_right').y;
    return x >= part.x && x <= part.x + img.naturalWidth && dy >= 0 && dy <= img.naturalHeight + 30;
  }

  /**
   * Call for every new frame with the height of the person's centre of mass.
   * Pushing off or landing presses the pan down; falling relieves it.
   */
  feel(height) {
    const limit = (v, m) => Math.max(-m, Math.min(m, v));
    const move = this.lastHeight === null ? 0 : limit(height - this.lastHeight, 40);
    this.speed -= limit(move - this.lastMove, 22) * this.balance.reaction;
    this.lastHeight = height;
    this.lastMove = move;
  }

  /** Let `seconds` pass. `swing` is the duration of one swing in seconds. */
  step(seconds) {
    const { max } = this.balance;
    const held = this.pulledTo !== null;
    const rest = held ? this.pulledTo : this.balance.rest;
    const damping = held ? 0.9 : this.balance.damping; // a hand stops the swinging
    const w = 2 * Math.PI / (held ? 0.35 : this.balance.swing);
    for (let left = seconds; left > 0; left -= 0.005) {
      const dt = Math.min(left, 0.005);
      this.speed += (w * w * (rest - this.angle) - 2 * damping * w * this.speed) * dt;
      this.angle += this.speed * dt;
      if (Math.abs(this.angle) > max) {
        this.angle = Math.sign(this.angle) * max;
        this.speed *= -0.2;
      }
    }
    this.shake += (Math.abs(this.speed) - this.shake) * (1 - Math.exp(-seconds / 0.6));
  }

  /** How far a pan has moved down from its place on a level bar. */
  offset(pan) {
    const hinge = this.hinge[pan === 'pan_left' ? 0 : 1];
    return { x: 0, y: (this.hang[pan][0] - hinge) * Math.tan(this.angle * RAD) };
  }

  /** Draw in scale coordinates; the caller has set up the transform. */
  draw(ctx) {
    const put = (name, o = { x: 0, y: 0 }) => {
      const { x, y } = this.parts[name];
      ctx.drawImage(this.images[name], x + o.x, y + o.y);
    };
    // Each arm slopes away from its hinge, so it never parts from the anchor.
    const bar = (side, clip) => {
      const slope = Math.tan(this.angle * RAD);
      ctx.save();
      ctx.transform(1, slope, 0, 1, 0, -slope * this.hinge[side]);
      if (clip) {
        ctx.beginPath();
        ctx.rect(...clip);
        ctx.clip();
      }
      put(side ? 'bar_right' : 'bar_left');
      ctx.restore();
    };
    bar(0);
    bar(1);
    put('base'); // with the bar's anchor, which stands still

    ctx.save();
    ctx.translate(...this.pivot);
    ctx.rotate(this.angle * RAD);
    ctx.translate(-this.pivot[0], -this.pivot[1]);
    put('needle');
    ctx.restore();
    put('bolt');

    for (const [side, pan] of ['pan_left', 'pan_right'].entries()) {
      put(pan, this.offset(pan));
      bar(side, this.front[side]); // one side of the bar's hook is in front of the pan's hook
    }
  }
}

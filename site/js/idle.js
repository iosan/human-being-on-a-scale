// What the person does when left alone: small, relaxed things in random order.
export class Idle {
  /** settings.play: { sequence: { often, stay, acts } }, see config.json */
  constructor(settings, sequences, random = Math.random) {
    this.random = random;
    this.seconds = settings?.seconds ?? [3, 8];
    this.options = Object.entries(settings?.play ?? {})
      .filter(([name]) => sequences[name])
      .map(([name, o]) => ({
        name,
        often: o.often ?? 1,  // how often it is picked
        stay: o.stay ?? 0,    // chance to go on with another act of the same sequence
        acts: (o.acts ?? [])
          .map((act) => sequences[name].acts.findIndex((a) => a.name === act))
          .filter((i) => i >= 0),
      }));
    this.restart();
  }

  /** Start waiting anew, for as long as the next action should last. */
  restart() {
    const [min, max] = this.seconds;
    this.left = min + this.random() * (max - min);
  }

  /** Returns the next { name, act } when it is time for it, otherwise null. */
  update(passed, player) {
    if (player.queued || (player.sequence.acts.length && player.phase !== 'act')) return null;
    this.left -= passed;
    if (this.left > 0 || player.frame !== 0) return null; // let the movement finish
    return this.next(player);
  }

  next(player) {
    this.restart();
    const here = this.options.find((o) => o.name === player.name);
    if (here && here.acts.length > 1 && this.random() < here.stay) {
      return { name: here.name, act: this.pick(here.acts.filter((a) => a !== player.act)) };
    }
    const others = this.options.filter((o) => o.name !== player.name);
    let n = this.random() * others.reduce((sum, o) => sum + o.often, 0);
    const option = others.find((o) => (n -= o.often) < 0);
    return option ? { name: option.name, act: this.pick(option.acts) } : null;
  }

  pick(list) {
    return list[Math.floor(this.random() * list.length)] ?? null;
  }
}

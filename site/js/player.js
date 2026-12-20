// Decides which frame is shown next. No drawing here.
//
// A sequence is { intro: [frames], acts: [{ name, frames }], outro: [frames] }.
// The intro leads from standing into the mood (or down to sitting), then the
// acts play one after another, or a single chosen act repeats. When another
// sequence is requested, the act is left at once, the outro leads back to
// standing, and the new sequence begins. Without acts it plays once.
export class Player {
  constructor(sequences, start) {
    this.sequences = sequences;
    this.start = start;
    this.enter(start, null);
  }

  enter(name, act) {
    this.name = name;
    this.chosen = act;   // index of the act to repeat, or null for all in turn
    this.queued = null;  // { name, act } waiting for the outro to finish
    this.act = act ?? 0;
    this.go('intro');
  }

  get sequence() { return this.sequences[this.name]; }
  get frames() {
    return this.phase === 'act' ? this.sequence.acts[this.act].frames : this.sequence[this.phase];
  }
  get image() { return this.frames[this.frame]; }
  /** What the user asked for last: { name, act }. */
  get target() { return this.queued ?? { name: this.name, act: this.chosen }; }

  request(name, act = null) {
    if (name !== this.name || this.phase === 'outro') {
      this.queued = { name, act };
      return;
    }
    this.queued = null;
    this.chosen = act;
    if (act === null || act === this.act) return;
    this.act = act;
    if (this.phase === 'act') this.frame = 0;
  }

  /** Leave everything at once, without the way out. */
  interrupt(name) {
    this.enter(name, null);
  }

  advance() {
    const { acts } = this.sequence;
    const leaving = this.queued && this.phase === 'act';
    if (!leaving && ++this.frame < this.frames.length) return;
    if (this.phase === 'intro') {
      this.go(acts.length && !this.queued ? 'act' : 'outro');
    } else if (leaving) {
      this.go('outro');
    } else if (this.phase === 'act') {
      if (this.chosen === null) this.act = (this.act + 1) % acts.length;
      this.frame = 0;
    } else {
      this.finish();
    }
  }

  /** Start a phase, skipping it if it has no frames. */
  go(phase) {
    this.phase = phase;
    this.frame = 0;
    if (phase === 'act' || this.sequence[phase].length) return;
    if (phase === 'intro') this.go(this.sequence.acts.length ? 'act' : 'outro');
    else this.finish();
  }

  finish() {
    const next = this.queued ?? { name: this.start, act: null };
    this.enter(next.name, next.act);
  }
}

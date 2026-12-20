// What the person feels when someone pulls the right pan.
const LEVELS = [null, 'surprised', 'sad', 'angry', 'afraid', 'hiding'];

export class Temper {
  constructor(settings = {}) {
    this.settings = {
      // Pulling is measured in degrees the bar would turn if it did not resist.
      notice: 1,        // noticed at all -> surprised
      surprise: 1.2,    // seconds until surprise turns into sadness
      patience: 6,      // seconds of holding before getting angry
      pulls: 3,         // or this many touches, however gentle ...
      cover: 5,         // and after this many they duck and cover ...
      within: 20,       // ... in this many seconds
      hard: 18,         // this hard is frightening
      jerk: 9,          // pulling this much within 0.15 seconds is a jerk
      calmAfter: 4,     // seconds until it is forgiven
      hide: 9,          // seconds until they dare to come out of cover
      ...settings,
    };
    this.held = false;
    this.level = 0;
    this.grabs = [];
  }

  grab(now) {
    this.held = true;
    this.level = 0;
    this.jerked = false;
    this.since = null; // when this pull was first noticed
    this.recent = [{ now, effort: 0 }];
    this.grabs = [...this.grabs.filter((t) => now - t < this.settings.within), now];
  }

  release(now) {
    this.held = false;
    this.releasedAt = now;
  }

  /**
   * Call often, with the time in seconds and how hard the pan is pulled.
   * Returns a new mood, 'calm' when it is over, or null if nothing changes.
   */
  update(now, effort) {
    const s = this.settings;
    if (!this.held) {
      const wait = this.level === 5 ? s.hide : s.calmAfter;
      if (this.level === 0 || now - this.releasedAt < wait) return null;
      this.level = 0;
      return 'calm';
    }
    this.recent = [...this.recent.filter((r) => now - r.now < 0.15), { now, effort }];
    const jerk = Math.abs(effort - this.recent[0].effort);
    if (this.since === null) {
      // Touched again and again, they do not wait for a pull.
      if (Math.abs(effort) < s.notice && this.grabs.length < s.pulls) return null;
      this.since = now;
    }
    if (jerk > s.jerk) this.jerked = true;
    let level = now - this.since > s.surprise ? 2 : 1;
    if (now - this.since > s.patience || this.grabs.length >= s.pulls) level = 3;
    if (Math.abs(effort) > s.hard) level = 4;
    if (this.grabs.length >= s.cover) level = 5;
    if (level <= this.level) return null;
    this.level = level;
    return LEVELS[level];
  }
}

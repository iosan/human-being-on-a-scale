// Words of humanity drifting through the background as watermarks. They move in from
// some direction and fade into other words, each in a random language, font and size.

// Fonts that come with common systems; the last name is always available.
const FONTS = [
  'Georgia, serif',
  '"Palatino Linotype", Palatino, "Book Antiqua", serif',
  'Garamond, "EB Garamond", "Times New Roman", serif',
  'Didot, "Bodoni MT", "Noto Serif Display", serif',
  '"Segoe Script", "Snell Roundhand", "Dancing Script", cursive',
  '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
  '"Century Gothic", Futura, "Avenir Next", sans-serif',
  '"Trebuchet MS", "Gill Sans", sans-serif',
  'Impact, "Arial Narrow Bold", "Roboto Condensed", sans-serif',
  '"Courier New", Courier, monospace',
  'Copperplate, "Copperplate Gothic Light", Rockwell, serif',
  '"Segoe UI Light", "Helvetica Neue", Roboto, sans-serif',
];

const WIDEST = 0.45; // of the area, so that there is room for others
const MARGIN = 0.04; // of the area, for drifting on without leaving it

/** Area shared by two boxes { x, y, w, h }. */
export const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export class HumanityWatermarks {
  /** texts: [{ en: 'Peace', de: 'Frieden', ... }, ...] */
  constructor(root, texts, settings = {}, random = Math.random) {
    this.root = root;
    this.texts = texts;
    this.random = random;
    this.settings = {
      atOnce: 6, opacity: 0.45, size: [26, 84], words: [2, 4], seconds: 4.5, shake: 1.8, still: false, ...settings,
    };
    this.boxes = new Set(); // where the living ones come to rest
    this.timers = [];
    this.round = 0;         // counts how often they have been shaken away
    this.gone = true;
  }

  between(min, max) { return min + this.random() * (max - min); }

  pick(list) { return list[Math.floor(this.random() * list.length)]; }

  /** Some [language, text] pairs, all random, but never the same text twice in a row. */
  choose() {
    const [min, max] = this.settings.words;
    const n = min + Math.floor(this.random() * (max - min + 1));
    const chosen = [];
    while (chosen.length < n) {
      const entry = this.pick(Object.entries(this.pick(this.texts)));
      if (entry[1] !== chosen.at(-1)?.[1]) chosen.push(entry);
    }
    return chosen;
  }

  /** A random place inside the area, away from the others as far as possible. */
  place(w, h, width, height) {
    const inside = (room, own) => this.between(room * MARGIN, Math.max(room * MARGIN, room * (1 - MARGIN) - own));
    let best;
    let least = Infinity;
    for (let i = 0; i < 60 && least > 0; i++) {
      const box = { x: inside(width, w), y: inside(height, h), w, h };
      const covered = [...this.boxes].reduce((sum, other) => sum + overlap(box, other), 0);
      if (covered < least) { best = box; least = covered; }
    }
    return { box: best, free: least === 0 };
  }

  /** Let them drift in, one after the other. */
  start() {
    if (!this.gone) return;
    this.gone = false;
    this.timers = Array.from({ length: this.settings.atOnce }, (_, i) => (
      setTimeout(() => this.float(), i * this.between(0.25, 0.45) * this.settings.seconds * 1000)
    ));
  }

  /** Shake them all until they have faded away. They stay away until start(). */
  shakeOff() {
    if (this.gone) return;
    this.gone = true;
    this.round++;
    this.timers.forEach(clearTimeout);
    this.boxes.clear();
    for (const element of [...this.root.children]) {
      const duration = this.settings.shake * 1000 * this.between(0.75, 1);
      if (!this.settings.still) {
        const jolt = () => `translate(${this.between(-14, 14)}px, ${this.between(-9, 9)}px) rotate(${this.between(-5, 5)}deg)`;
        const jolts = Array.from({ length: Math.round(duration / 70) }, () => ({ transform: jolt() }));
        // Added to the drifting, which goes on.
        element.animate([{ transform: 'none' }, ...jolts], { duration, fill: 'forwards', composite: 'add' });
      }
      element.animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration, fill: 'forwards' })
        .finished.then(() => element.remove());
    }
  }

  /** Let some words live at one place, then begin again elsewhere. */
  async float() {
    const { round } = this;
    const { seconds, opacity, size, still } = this.settings;
    const { clientWidth: width, clientHeight: height } = this.root;
    const words = this.choose();
    const step = seconds * 1000 * this.between(0.85, 1.25);
    const fade = step * 0.45;
    const life = words.length * step + fade;

    const element = document.createElement('div');
    const spans = words.map(([lang, text]) => {
      const span = document.createElement('span');
      span.lang = lang;
      span.dir = 'auto';
      span.textContent = text;
      span.style.fontFamily = this.pick(FONTS);
      element.append(span);
      return span;
    });
    this.root.append(element);

    // Small words are more frequent. Long ones shrink to fit narrow screens.
    const sizes = spans.map((span) => {
      const pixels = size[0] + (size[1] - size[0]) * this.random() ** 1.6;
      span.style.fontSize = `${pixels}px`;
      return pixels * Math.min(1, width * WIDEST / span.offsetWidth);
    });
    // In a crowd everything gets smaller until there is room.
    let spot;
    for (let scale = 1; scale > 0.4 && !spot?.free; scale *= 0.8) {
      spans.forEach((span, i) => { span.style.fontSize = `${sizes[i] * scale}px`; });
      spot = this.place(element.offsetWidth, element.offsetHeight, width, height);
    }
    const { box } = spot;
    this.boxes.add(box);
    element.style.left = `${box.x}px`;
    element.style.top = `${box.y}px`;

    if (!still) {
      const angle = this.between(0, 2 * Math.PI);
      const far = this.between(0.3, 0.5);
      const move = (part) => `translate(${Math.cos(angle) * width * part}px, ${Math.sin(angle) * height * part}px)`;
      element.animate([
        { transform: move(far), easing: 'cubic-bezier(.1, .7, .3, 1)' },
        { transform: move(MARGIN * 0.6), offset: Math.min(0.6, 1.3 * step / life), easing: 'linear' },
        { transform: move(-MARGIN) },
      ], { duration: life, fill: 'both' });
    }
    // Each word appears while the one before it disappears.
    const fades = spans.map((span, i) => span.animate(
      [{ opacity: 0 }, { opacity, offset: fade / (step + fade) }, { opacity, offset: step / (step + fade) }, { opacity: 0 }],
      { duration: step + fade, delay: i * step, fill: 'both', easing: 'linear' },
    ));
    await fades.at(-1).finished;
    if (round !== this.round) return; // shaken off
    element.remove();
    this.boxes.delete(box);
    this.float();
  }
}

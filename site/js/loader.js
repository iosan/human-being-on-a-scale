// Runs many downloads, but only a few at a time, and repeats those that fail.
// Web hosts refuse part of the requests when hundreds arrive at once.
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export class Loader {
  constructor({ atOnce = 12, tries = 5, pause = 400, patience = 15000 } = {}) {
    Object.assign(this, { atOnce, tries, pause, patience });
    this.running = 0;
    this.waiting = [];
  }

  /** Run `task` (a function returning a promise) when there is room for it. */
  async run(task) {
    if (this.running >= this.atOnce) await new Promise((resolve) => { this.waiting.push(resolve); });
    else this.running++;
    try {
      return await this.repeat(task);
    } finally {
      const next = this.waiting.shift();
      if (next) next(); // hand the place over
      else this.running--;
    }
  }

  async repeat(task) {
    for (let i = 1; ; i++) {
      let timer;
      const tooSlow = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Loading took too long')), this.patience);
      });
      try {
        return await Promise.race([task(), tooSlow]);
      } catch (err) {
        if (i >= this.tries) throw err;
      } finally {
        clearTimeout(timer);
      }
      await wait(this.pause * 2 ** (i - 1));
    }
  }
}

import { Idle } from './idle.js';
import { Loader } from './loader.js';
import { Player } from './player.js';
import { Scale } from './scale.js';
import { Temper } from './temper.js';
import { HumanityWatermarks } from './humanity_watermarks.js';

const $ = (id) => document.getElementById(id);
const canvas = $('stage');
const ctx = canvas.getContext('2d');

let config, player, scale;
let view = { k: 1, x: 0, y: 0 }; // scale pixels -> canvas pixels
let placing = false;

const getJson = async (url) => {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${url}`);
  return res.json();
};

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

const loader = new Loader();
const loadImage = (path) => loader.run(async () => {
  const img = new Image();
  img.src = encodePath(path);
  try { await img.decode(); } catch { throw new Error(`Could not load image: ${path}`); }
  return img;
});

const label = (name) => {
  const s = name.replace(/^\d+[\s_-]*/, '').replace(/[\s_-]+/g, ' ').trim() || name;
  return s[0].toUpperCase() + s.slice(1);
};

const anchorOf = (name) => config.sequences[name]?.anchor ?? config.frameAnchor;

// ---- drawing ----
function draw() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.clearRect(0, 0, w, h);

  const k = Math.min(w / scale.width, h / scale.height);
  view = { k, x: (w - scale.width * k) / 2, y: (h - scale.height * k) / 2 };
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(k, k);
  ctx.imageSmoothingQuality = 'high';
  scale.draw(ctx);
  ctx.restore();

  // The frame's anchor point is pinned onto the pan's edge point.
  const img = player.image;
  const a = anchorOf(player.name);
  const fh = config.figureHeight * k;
  const fw = fh * img.naturalWidth / img.naturalHeight;
  const pan = scale.offset('pan_left');
  const ex = view.x + (config.edge.x + pan.x) * k;
  const ey = view.y + (config.edge.y + pan.y) * k;
  ctx.drawImage(img, ex - a.x * fw, ey - a.y * fh, fw, fh);

  if (placing) {
    ctx.strokeStyle = '#c0261c';
    ctx.lineWidth = dpr;
    ctx.strokeRect(ex - a.x * fw, ey - a.y * fh, fw, fh);
    ctx.beginPath();
    ctx.moveTo(ex - 12 * dpr, ey); ctx.lineTo(ex + 12 * dpr, ey);
    ctx.moveTo(ex, ey - 12 * dpr); ctx.lineTo(ex, ey + 12 * dpr);
    ctx.stroke();
  }
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Height of the person's centre of mass in each frame, in frame pixels.
const heights = new Map();
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function measure(img) {
  const w = probe.canvas.width = 35;
  const h = probe.canvas.height = 45;
  probe.drawImage(img, 0, 0, w, h);
  const { data } = probe.getImageData(0, 0, w, h);
  let sum = 0;
  let mass = 0;
  for (let i = 3; i < data.length; i += 4) {
    mass += data[i];
    sum += data[i] * Math.floor(i / 4 / w);
  }
  heights.set(img, mass ? -(sum / mass) * img.naturalHeight / h : 0);
}

let last = 0;
let elapsed = 0;
function tick(now) {
  const passed = Math.min(now - last, 250); // do not fast-forward after a hidden tab
  elapsed += passed;
  last = now;
  for (;;) {
    const fps = config.sequences[player.name]?.fps ?? config.fps;
    // Someone is waiting for the next action: finish this one faster.
    const duration = 1000 / (player.queued ? fps * (config.sequences[player.name]?.hurry ?? config.hurry ?? 1) : fps);
    if (elapsed < duration) break;
    elapsed -= duration;
    player.advance();
    // Flailing arms do not shake the scale, or it would never end.
    if (!calm.matches && !stumbling) scale.feel(heights.get(player.image));
  }
  scale.step(passed / 1000);
  react(passed / 1000);
  disturb();
  live(passed / 1000);
  draw();
  updateControls();
  requestAnimationFrame(tick);
}

// ---- steering ----
// The person lives on their own until the user chooses something, and goes
// back to that a while after the last choice.
let idle;
let choiceLeft = 0; // seconds the user's choice still lasts; 0: on their own

function steer(name, act = null) {
  feeling = null;
  stumbling = null;
  choiceLeft = config.idle?.afterChoice ?? 20;
  player.request(name, act);
}

function setFree() {
  choiceLeft = 0;
  if (!feeling && !stumbling) liveOn();
}

function liveOn() {
  const next = idle.next(player);
  if (next) player.request(next.name, next.act);
}

function live(passed) {
  if (feeling || stumbling) return;
  if (choiceLeft > 0) {
    choiceLeft = Math.max(0, choiceLeft - passed);
    if (choiceLeft === 0) idle.restart();
    return;
  }
  if (calm.matches) return;
  const next = idle.update(passed, player);
  if (next) player.request(next.name, next.act);
}

function makeButton(text, onclick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.onclick = onclick;
  return b;
}

const buttons = new Map();
let freeButton;
function buildControls(names) {
  freeButton = makeButton('On their own', setFree);
  $('controls').append(freeButton);
  names.forEach((name, i) => {
    const b = makeButton(config.sequences[name]?.label ?? label(name), () => steer(name));
    if (i < 10) b.title = `Key ${(i + 1) % 10}`;
    buttons.set(name, b);
    $('controls').append(b);
  });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (/^[0-9]$/.test(e.key)) {
      const name = names[(Number(e.key) + 9) % 10];
      if (name) steer(name);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      stepAct(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.key.toLowerCase() === 'c' && isLocal) {
      togglePlacing();
    }
  });
}

function stepAct(step) {
  const { name, act } = player.target;
  if (choiceLeft > 0) choiceLeft = config.idle?.afterChoice ?? 20;
  const n = player.sequences[name].acts.length;
  if (n < 2) return;
  const from = act ?? (name === player.name && player.phase === 'act' ? player.act : step > 0 ? -1 : n);
  steer(name, (from + step + n) % n);
}

const hint = document.createElement('p');
hint.textContent = 'Pull the right pan down and see what happens.';

let shown = '';
let actsOf = null;
function updateControls() {
  const free = choiceLeft === 0;
  const { name, act } = player.target;
  const playing = player.name === name && player.phase === 'act' ? player.act : -1;
  const state = [free, player.name, name, act, playing].join('|');
  if (state === shown) return;
  shown = state;

  freeButton.setAttribute('aria-pressed', String(free));
  for (const [n, b] of buttons) {
    b.setAttribute('aria-pressed', String(!free && n === name));
    b.classList.toggle('waiting', !free && n === name && n !== player.name);
  }
  const acts = free ? [] : player.sequences[name].acts;
  const row = acts.length > 1 ? name : 'hint';
  if (actsOf !== row) {
    actsOf = row;
    $('acts').replaceChildren(...(row === 'hint' ? [hint] : [
      makeButton('All in turn', () => steer(name)),
      ...acts.map((a, i) => makeButton(label(a.name), () => steer(name, i))),
    ]));
  }
  $('acts').querySelectorAll('button').forEach((b, i) => {
    b.setAttribute('aria-pressed', String(act === (i ? i - 1 : null)));
    b.classList.toggle('playing', i - 1 === playing);
  });
}

// ---- pulling the right pan ----
let temper;
let feeling = null;   // what pulling has caused, e.g. 'sad'

function toScale(e) {
  const dpr = window.devicePixelRatio || 1;
  const box = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - box.left) * dpr - view.x) / view.k,
    y: ((e.clientY - box.top) * dpr - view.y) / view.k,
  };
}

const seconds = () => performance.now() / 1000;

function setupPulling() {
  temper = new Temper(config.temper);
  let grip = null; // where the pointer took hold
  const letGo = () => {
    if (scale.pulledTo === null) return;
    grip = null;
    scale.pull(null);
    temper.release(seconds());
    canvas.style.cursor = '';
  };

  canvas.addEventListener('pointerdown', (e) => {
    const p = toScale(e);
    if (placing || e.button !== 0 || !scale.onRightPan(p.x, p.y)) return;
    canvas.setPointerCapture(e.pointerId);
    grip = p.y;
    scale.pull(0);
    temper.grab(seconds());
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (placing) return;
    const p = toScale(e);
    if (grip !== null) scale.pull(p.y - grip);
    else canvas.style.cursor = scale.onRightPan(p.x, p.y) ? 'grab' : '';
  });
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);

  // The same with the arrow keys: down pulls the pan, up lifts it.
  const keys = { ArrowDown: 45, ArrowUp: -45 };
  addEventListener('keydown', (e) => {
    if (!(e.key in keys) || placing) return;
    e.preventDefault();
    if (e.repeat || grip !== null) return;
    scale.pull(keys[e.key]);
    temper.grab(seconds());
  });
  addEventListener('keyup', (e) => { if (e.key in keys && grip === null) letGo(); });
  addEventListener('blur', letGo);
}

const seated = (name) => config.seated?.includes(name);

let lastShown = '';
let changeAt = 0; // when the feeling is shown in another way

/** Show a feeling with a random one of the actions listed for it in config.json. */
function express(mood) {
  changeAt = seconds() + 4 + Math.random() * 4;
  const known = (config.moods?.[mood] ?? []).filter(([name]) => player.sequences[name]);
  // Someone sitting is surprised sitting, and then often stays seated.
  const here = seated(player.name) && player.phase === 'act' && !player.queued
    && (mood === 'surprised' || Math.random() < 0.6)
    ? known.filter(([name]) => name === player.name) : [];
  let options = here.length ? here : known.filter(([name]) => mood === 'hiding' || !seated(name));
  if (options.length > 1) options = options.filter((o) => o.join() !== lastShown);
  if (!options.length) return;
  const option = options[Math.floor(Math.random() * options.length)];
  lastShown = option.join();
  const [name, act] = option;
  const index = player.sequences[name].acts.findIndex((a) => a.name === act);
  player.request(name, index < 0 ? null : index);
}

function react(passed) {
  const now = seconds();
  const mood = temper.update(now, scale.effort);
  // The user has already chosen something else: there is nothing to calm down from.
  if (mood === 'calm' && !feeling && !stumbling) return;
  if (mood) {
    feeling = mood === 'calm' ? null : mood;
    if (feeling) choiceLeft = 0;
  }
  if (balance(now, passed, mood === 'surprised')) return;
  if (mood && !feeling) liveOn();
  else if (mood || (feeling && now > changeAt && !player.queued)) express(feeling);
}

// ---- humanity watermarks ----
let watermarks; // missing until loaded

const unhappy = () => {
  const act = player.phase === 'act' ? player.sequence.acts[player.act].name : null;
  return Object.values(config.moods ?? {}).flat()
    .some(([name, only]) => name === player.name && (!act || !only || only === act));
};

/**
 * Pulling the pan shakes the words off. They return once the person is in a good mood
 * again, or when the user chooses an action, whatever its mood: then it is only played.
 */
function disturb() {
  if (!watermarks) return;
  if (feeling) watermarks.shakeOff();
  else if (!temper.held && !stumbling && (choiceLeft > 0 || !unhappy())) watermarks.start();
}

// ---- losing balance when the scale shakes ----
let stumbling = null; // { sequence, since, lastShake } while the person has no balance
let shakingFor = 0;
let steadyUntil = 0;

/** Returns true while the person is busy not falling off. */
function balance(now, passed, touched) {
  const s = { shaken: ['12_balance'], touched: [], shake: 5, atLeast: 1.5, pause: 5, chance: 0.35, ...config.stumble };
  const pulled = scale.pulledTo !== null;
  const shaking = scale.shake > s.shake;

  if (!stumbling) {
    if (feeling === 'hiding') return false; // nothing gets them out of there
    // Getting up or down shakes the scale too, but that is under control.
    shakingFor = shaking && player.phase === 'act' ? shakingFor + passed : 0;
    const unlucky = touched && !seated(player.name) && Math.random() < s.chance;
    const heavy = pulled ? shaking || temper.jerked : choiceLeft === 0 && shakingFor > 0.3;
    if (!(heavy || unlucky) || now < steadyUntil) return false;
    // One of several ways to lose balance, depending on the cause.
    const options = (heavy ? s.shaken : s.touched).filter((name) => player.sequences[name]);
    if (!options.length) return false;
    const sequence = options[Math.floor(Math.random() * options.length)];
    temper.jerked = false;
    choiceLeft = 0;
    stumbling = { sequence, since: null, lastShake: now };
    if (seated(player.name)) player.request(sequence); // has to stand up first
    else player.interrupt(sequence);
    return true;
  }

  if (pulled && (shaking || temper.jerked)) stumbling.lastShake = now;
  temper.jerked = false;
  if (player.name !== stumbling.sequence || player.phase !== 'act') return true;
  stumbling.since ??= now;
  if (now - stumbling.since < s.atLeast || now - stumbling.lastShake < 0.6) return true;
  stumbling = null;
  steadyUntil = now + s.pause;
  if (feeling) express(feeling);
  else liveOn();
  return true;
}

// ---- placement mode (only on your own machine, key C) ----
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

function togglePlacing() {
  placing = !placing;
  $('calibrate').hidden = !placing;
  showValues();
}

function showValues(note = '') {
  const a = anchorOf(player.name);
  $('values').textContent =
    `edge: ${config.edge.x.toFixed(1)}, ${config.edge.y.toFixed(1)}\n` +
    `size: ${config.figureHeight.toFixed(1)}\n` +
    `${player.name} anchor: ${a.x.toFixed(3)}, ${a.y.toFixed(3)}` + (note && `\n${note}`);
}

function setupPlacing() {
  canvas.addEventListener('pointerdown', (e) => { if (placing) canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!placing || !(e.buttons & 1)) return;
    const f = (window.devicePixelRatio || 1) / view.k;
    const dx = e.movementX * f;
    const dy = e.movementY * f;
    if (e.shiftKey) {
      const a = anchorOf(player.name);
      const fw = config.figureHeight * player.image.naturalWidth / player.image.naturalHeight;
      const seq = (config.sequences[player.name] ??= {});
      seq.anchor = { x: a.x - dx / fw, y: a.y - dy / config.figureHeight };
    } else {
      config.edge.x += dx;
      config.edge.y += dy;
    }
    showValues();
  });
  canvas.addEventListener('wheel', (e) => {
    if (!placing) return;
    e.preventDefault();
    config.figureHeight *= e.deltaY < 0 ? 1.02 : 1 / 1.02;
    showValues();
  }, { passive: false });
  $('save').onclick = async () => {
    const res = await fetch('config.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    }).catch(() => null);
    showValues(res?.ok ? 'Saved.' : 'Not saved: is server.js running?');
  };
}

// ---- start ----
async function main() {
  const [cfg, manifest] = await Promise.all([getJson('config.json'), getJson('manifest.json')]);
  config = cfg;
  config.sequences ??= {};
  document.title = config.title;
  document.body.style.background = config.background;

  // Only decoration: the site works without it.
  getJson('humanity_watermarks.json')
    .then((texts) => {
      watermarks = new HumanityWatermarks(
        $('humanity_watermarks'), texts, { ...config.humanity_watermarks, still: calm.matches },
      );
    })
    .catch(console.error);

  const names = Object.keys(manifest);
  if (!names.length) throw new Error('No frames found in assets/human.');
  const total = new Set(names.flatMap((n) => manifest[n].flatMap((s) => s.frames))).size;
  let done = 0;
  const loading = new Map();
  const loadFrame = (path) => {
    if (!loading.has(path)) {
      loading.set(path, loadImage(path).then((img) => {
        measure(img);
        done++;
        if (!failed) $('message').textContent = `Loading ${Math.round(100 * done / total)} %`;
        return img;
      }));
    }
    return loading.get(path);
  };

  const loadAll = (subs) => Promise.all(subs.flatMap((s) => s.frames).map(loadFrame));
  const loadScale = async () => {
    const info = await getJson(`${config.scale}/scale.json`);
    const images = {};
    await Promise.all(Object.keys(info.parts).map(async (n) => {
      images[n] = await loadImage(`${config.scale}/${n}.webp`);
    }));
    return new Scale(info, images, config.balance);
  };
  const sequences = {};
  [scale] = await Promise.all([
    loadScale(),
    ...names.map(async (n) => {
      const subs = manifest[n];
      const first = subs.findIndex((s) => s.act);
      const last = subs.findLastIndex((s) => s.act);
      const [intro, outro, ...actFrames] = await Promise.all([
        loadAll(first < 0 ? subs : subs.slice(0, first)),
        loadAll(first < 0 ? [] : subs.slice(last + 1)),
        ...subs.filter((s) => s.act).map((s) => loadAll([s])),
      ]);
      const acts = subs.filter((s) => s.act).map((s, i) => ({ name: s.act, frames: actFrames[i] }));
      sequences[n] = { intro, acts, outro };
    }),
  ]);

  $('message').textContent = '';
  player = new Player(sequences, names.includes(config.start) ? config.start : names[0]);
  idle = new Idle(config.idle, sequences);
  buildControls(names);
  setupPlacing();
  setupPulling();
  last = performance.now();
  requestAnimationFrame(tick);
}

let failed = false;
main().catch((err) => {
  failed = true;
  console.error(err);
  $('message').textContent = `${err.message}. Please reload the page.`;
});

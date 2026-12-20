// Opens the real site in a real browser and uses it like a visitor.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Coverage, findBrowser, openBrowser, sleep, until } from './helpers/browser.js';

const root = path.join(import.meta.dirname, '..');
const port = 5199;
const executable = findBrowser();
if (!executable && process.env.CI) throw new Error('No browser found');
const options = { skip: executable ? false : 'no Chrome or Edge found (set BROWSER_PATH)' };
const LEAST_COVERAGE = 80;

let server;
let browser;
const coverage = new Coverage(path.join(root, 'site/js/app.js'), '/js/app.js');

// Runs in the page before its own code: shorter waiting times, saving goes nowhere.
const prepare = `(${() => {
  const original = window.fetch;
  window.saved = [];
  window.fetch = async (url, init) => {
    if (init?.method === 'POST') {
      if (location.hash === '#nosave') throw new Error('offline');
      window.saved.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
    }
    if (location.hash === '#broken' && String(url).includes('manifest')) return new Response('', { status: 500 });
    const response = await original(url, init);
    if (!String(url).endsWith('config.json')) return response;
    const config = await response.json();
    config.idle.afterChoice = 6;
    config.idle.seconds = [0.2, 0.5];
    config.temper = { surprise: 1.5, patience: 3, calmAfter: 0.8, within: 4, hide: 5 }; // forgotten before the next test
    config.stumble = { ...config.stumble, chance: location.hash === '#slip' ? 1 : 0, pause: 0.5, atLeast: 0.5 };
    return new Response(JSON.stringify(config));
  };
}})()`;

// Lets the tests see what the person does, and did: actions can be short.
const spy = `(async () => {
  const { Player } = await import('/js/player.js');
  const { Scale } = await import('/js/scale.js');
  const advance = Player.prototype.advance;
  window.past = [];
  Player.prototype.advance = function () {
    window.player = this;
    advance.call(this);
    const now = this.name + '/' + (this.phase === 'act' ? this.sequence.acts[this.act].name : this.phase);
    if (now !== past.at(-1)) past.push(now);
  };
  const step = Scale.prototype.step;
  Scale.prototype.step = function (t) { window.scale = this; return step.call(this, t); };
})()`;

const run = (code) => browser.run(code);
const button = (text, row = 'controls') => `[...document.querySelectorAll('#${row} button')].find((b) => b.textContent === '${text}')`;
const click = (text, row) => run(`${button(text, row)}.click()`);
const pressed = (row = 'controls') => run(`document.querySelector('#${row} [aria-pressed=true]')?.textContent`);
const doing = () => run(`player.name + '/' + (player.phase === 'act' ? player.sequence.acts[player.act].name : player.phase)`);
const doingUntil = (pattern, timeout) => until(async () => pattern.test(await doing()), `${pattern}`, timeout);
/** They may be sitting already and be busy with something else, so ask for one action. */
const sitDown = async () => {
  await click('Sit');
  await until(async () => await pressed() === 'Sit', 'Sit pressed');
  await click('Look left', 'acts');
  await doingUntil(/^02_sit\/look_left$/);
};
const forget = () => run('past.length = 0');
const did = (pattern) => until(async () => (await run('past')).some((a) => pattern.test(a)), `did ${pattern}`);
const key = (type, name, more = '') => run(`dispatchEvent(new KeyboardEvent('${type}', { key: '${name}', cancelable: true, ${more} }))`);

const keepCoverage = async () => coverage.add((await browser.send('Profiler.takePreciseCoverage')).result);

async function open(hash = '', ready = true) {
  await keepCoverage();
  await browser.send('Page.navigate', { url: 'about:blank' });
  await browser.send('Page.navigate', { url: `http://localhost:${port}/${hash}` });
  if (!ready) return;
  await until(() => run(`document.querySelectorAll('#controls button').length > 0`), 'site loaded', 60000);
  await run(spy);
  await until(() => run(`!!window.player && !!window.scale`), 'animation running');
}

/** Mouse at a point given in pixels of the scale image. */
let spot = { x: 0, y: 0 };
const toPage = (x, y) => run(`(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  const k = Math.min(r.width / scale.width, r.height / scale.height);
  return { x: r.left + (r.width - scale.width * k) / 2 + ${x} * k, y: r.top + (r.height - scale.height * k) / 2 + ${y} * k };
})()`);
const mouse = (type, more = {}) => browser.send('Input.dispatchMouseEvent', { type, ...spot, ...more });
const move = (dx, dy, more = {}) => { spot = { x: spot.x + dx, y: spot.y + dy }; return mouse('mouseMoved', { buttons: 1, ...more }); };
const press = () => mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
const release = () => mouse('mouseReleased', { button: 'left', buttons: 0, clickCount: 1 });
const grabPan = async () => {
  spot = await toPage(1750, 1360);
  await mouse('mouseMoved');
  await press();
};
const pullSlowly = async (px) => {
  for (let i = 0; i < 20; i++) { await move(0, px / 20); await sleep(25); }
};

before(async () => {
  if (!executable) return;
  server = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: port }, stdio: 'ignore' });
  await until(() => fetch(`http://localhost:${port}/`).then((r) => r.ok, () => false), 'server start');
  browser = await openBrowser(executable);
  await browser.send('Page.enable');
  await browser.send('Runtime.enable');
  await browser.send('Profiler.enable');
  await browser.send('Profiler.startPreciseCoverage', { callCount: false, detailed: true });
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: prepare });
  await open();
});

after(async () => {
  await browser?.close();
  server?.kill();
});

test('starts on their own, with a button for every sequence', options, async () => {
  assert.equal(await run(`document.querySelectorAll('#controls button').length`), 16);
  assert.equal(await run(`document.getElementById('message').textContent`), '');
  assert.equal(await pressed(), 'On their own');
  assert.match(await run(`document.getElementById('acts').textContent`), /Pull the right pan/);
  // something is drawn where the person stands
  const { x, y } = await toPage(520, 1150);
  assert.ok(await run(`(() => {
    const c = document.getElementById('stage'), r = c.getBoundingClientRect(), d = c.width / r.width;
    return c.getContext('2d').getImageData((${x} - r.left) * d, (${y} - r.top) * d, 1, 1).data[3] > 0;
  })()`));
});

test('left alone, the person finds something to do', options, async () => {
  await doingUntil(/^(02_sit|03_happy|13_faces)\//);
  assert.equal(await pressed(), 'On their own');
});

test('buttons choose sequences and single actions', options, async () => {
  await click('Sit');
  assert.equal(await run(`player.target.name`), '02_sit');
  await until(async () => await pressed() === 'Sit', 'Sit pressed');
  await click('Dream', 'acts');
  await doingUntil(/^02_sit\/dream$/);
  await until(async () => await pressed('acts') === 'Dream', 'Dream pressed');
  await click('All in turn', 'acts');
  assert.equal(await run('player.target.act'), null);
});

test('the keyboard steers too', options, async () => {
  await key('keydown', '3'); // Happy
  assert.equal(await run('player.target.name'), '03_happy');
  await key('keydown', 'ArrowRight');
  assert.equal(await run('player.target.act'), 0);
  await key('keydown', 'ArrowLeft');
  assert.equal(await run('player.target.act'), 7);
  await doingUntil(/^03_happy\/wave$/);
  await key('keydown', '1', 'ctrlKey: true'); // a browser shortcut, not for us
  assert.equal(await run('player.target.name'), '03_happy');
  await key('keydown', '1');
  await key('keydown', 'ArrowRight'); // standing has no actions to step through
  assert.equal(await run('player.target.name'), '01_stand');
});

test('after a while they go back to their own life', options, async () => {
  await click('Wondering');
  await doingUntil(/^08_wondering\//);
  await until(async () => await pressed() === 'On their own', 'choice expired');
  await doingUntil(/^(01_stand|02_sit|03_happy|13_faces)\//);
  await click('Arguing');
  await doingUntil(/^09_arguing\//);
  await click('On their own');
  assert.notEqual(await run('player.target.name'), '09_arguing');
});

test('a gentle pull: surprised, then unhappy, calm again after letting go', options, async () => {
  await sitDown();
  await forget();
  await grabPan();
  assert.equal(await run(`document.getElementById('stage').style.cursor`), 'grabbing');
  await pullSlowly(24);
  await did(/^02_sit\/surprised$/);
  const unhappy = await run(`fetch('config.json').then((r) => r.json()).then((c) => [...c.moods.sad, ...c.moods.angry].map((m) => m.join('/')))`);
  await until(async () => unhappy.includes(await doing()), 'an unhappy action');
  const first = await run(`player.target.name + player.target.act`);
  await until(async () => await run(`player.target.name + player.target.act`) !== first, 'another unhappy action');
  assert.ok(await run('scale.angle') > -2.4, 'the bar has moved');
  await release();
  assert.equal(await run('scale.pulledTo'), null);
  await doingUntil(/^(01_stand|02_sit|03_happy|13_faces)\/(?!surprised|sad|worr|angry|disg|cry|tired|bored)/);
});

test('a choice made right after letting go is not overruled by calming down', options, async () => {
  await click('Stand');
  await doingUntil(/^01_stand/);
  await grabPan();
  await pullSlowly(24);
  await until(async () => !/^01_stand/.test(await run('player.target.name')), 'a reaction');
  await release();
  await click('Wondering');
  for (let i = 0; i < 30; i++) { // longer than it takes to calm down
    assert.equal(await run('player.target.name'), '08_wondering');
    await sleep(60);
  }
});

test('pulling very hard frightens', options, async () => {
  await click('Stand');
  await doingUntil(/^01_stand/);
  await grabPan();
  for (let i = 0; i < 40; i++) { await move(0, 4); await sleep(40); }
  const afraid = await run(`fetch('config.json').then((r) => r.json()).then((c) => c.moods.afraid.map((m) => m[0]))`);
  await until(async () => afraid.includes((await doing()).split('/')[0]), 'a frightened action');
  await release();
  await sleep(1200);
});

test('rocking the pan costs them their balance until it stops', options, async () => {
  await click('Happy');
  await doingUntil(/^03_happy\/(?!intro)/);
  await forget();
  await grabPan();
  for (let i = 0; i < 12 && !/^(12_balance|15_trip)/.test(await doing()); i++) {
    await move(0, i % 2 ? -70 : 70);
    await sleep(200);
  }
  await did(/^(12_balance\/stumble|15_trip\/trip)$/);
  await release();
  await did(/^(12_balance|15_trip)\/outro$/);
  await until(async () => !/^(12_balance|15_trip)/.test(await doing()), 'recovered');
});

test('a gentle touch can make someone standing slip', options, async () => {
  await open('#slip');
  await click('Stand');
  await doingUntil(/^01_stand/);
  await forget();
  await grabPan();
  await pullSlowly(24);
  await did(/^(14_slide\/slip|15_trip\/trip)$/);
  await release();
  await did(/^(14_slide|15_trip)\/outro$/);
  await until(async () => !/^(14_slide|15_trip)/.test(await doing()), 'recovered');
  assert.ok(!(await run('past')).some((a) => a.startsWith('12_balance')), 'slipping is not stumbling');
  await open();
});

test('touched again and again, they argue and then duck and cover', options, async () => {
  await sleep(4000); // earlier touches are forgotten
  await click('Stand');
  await doingUntil(/^01_stand/);
  const tap = async () => { await grabPan(); await sleep(80); await release(); await sleep(150); };
  for (let i = 0; i < 3; i++) await tap();
  const angry = await run(`fetch('config.json').then((r) => r.json()).then((c) => c.moods.angry.map((m) => m[0]))`);
  assert.ok(angry.includes(await run('player.target.name')));
  for (let i = 0; i < 2; i++) await tap();
  await doingUntil(/^07_hide\/cower$/);
  await doingUntil(/^(01_stand|02_sit|03_happy|13_faces)\//, 15000);
});

test('someone sitting stands up before stumbling', options, async () => {
  await sitDown();
  await forget();
  await grabPan();
  await move(0, 90);
  await did(/^(12_balance\/stumble|15_trip\/trip)$/);
  const past = await run('past');
  assert.ok(past.indexOf('02_sit/outro') >= 0 && past.indexOf('02_sit/outro') < past.findIndex((a) => /^(12_balance\/stumble|15_trip\/trip)$/.test(a)), past.join(' > '));
  await release();
  await until(async () => !/^(12_balance|15_trip)/.test(await doing()), 'recovered');
});

test('the arrow keys pull as well, until released', options, async () => {
  await key('keydown', 'ArrowDown');
  assert.ok(await run('scale.effort') > 0);
  await key('keydown', 'ArrowDown', 'repeat: true');
  await key('keyup', 'ArrowDown');
  assert.equal(await run('scale.pulledTo'), null);
  await key('keydown', 'ArrowUp');
  assert.ok(await run('scale.effort') < 0);
  await run(`dispatchEvent(new Event('blur'))`);
  assert.equal(await run('scale.pulledTo'), null);
});

test('only the right pan can be grabbed', options, async () => {
  spot = await toPage(520, 1300);
  await mouse('mouseMoved');
  assert.equal(await run(`document.getElementById('stage').style.cursor`), '');
  await press();
  assert.equal(await run('scale.pulledTo'), null);
  await release();
});

test('placement mode moves, resizes and saves', options, async () => {
  await click('Stand');
  await key('keydown', 'c');
  assert.equal(await run(`document.getElementById('calibrate').hidden`), false);
  spot = await toPage(1750, 1360);
  await mouse('mouseMoved');
  await press();
  await move(20, 10);
  assert.equal(await run('scale.pulledTo'), null, 'the pan stays put while placing');
  await move(8, 0, { modifiers: 8 }); // shift: only this sequence
  await release();
  await mouse('mouseWheel', { deltaX: 0, deltaY: -100 });
  await mouse('mouseWheel', { deltaX: 0, deltaY: 100 });
  await mouse('mouseWheel', { deltaX: 0, deltaY: -100 });
  await run(`document.getElementById('save').click()`);
  const saved = await until(() => run('window.saved[0]'), 'saved');
  const original = await (await fetch(`http://localhost:${port}/config.json`)).json();
  assert.ok(saved.edge.x > original.edge.x && saved.edge.y > original.edge.y);
  assert.ok(saved.figureHeight > original.figureHeight);
  assert.ok(Object.values(saved.sequences).some((s) => s.anchor));
  await until(() => run(`/Saved/.test(document.getElementById('values').textContent)`), 'note');
  await key('keydown', 'c');
  assert.equal(await run(`document.getElementById('calibrate').hidden`), true);
});

test('says so when saving fails', options, async () => {
  await open('#nosave');
  await key('keydown', 'c');
  await run(`document.getElementById('save').click()`);
  await until(() => run(`/Not saved/.test(document.getElementById('values').textContent)`), 'note');
});

test('words of humanity drift behind the scale, inside their area', options, async () => {
  await open();
  await until(() => run(`document.querySelectorAll('#humanity_watermarks div').length >= 5`), 'watermarks');
  const seen = await run(`(() => {
    const root = document.getElementById('humanity_watermarks');
    const stage = document.getElementById('stage');
    return {
      hidden: root.getAttribute('aria-hidden'),
      behind: !!(root.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING),
      mouse: getComputedStyle(root).pointerEvents,
      moving: root.getAnimations({ subtree: true }).some((a) => a.effect.getKeyframes()[0].transform),
      cut: [...root.children].filter((d) => d.offsetLeft < 0 || d.offsetTop < 0
        || d.offsetLeft + d.offsetWidth > root.clientWidth || d.offsetTop + d.offsetHeight > root.clientHeight).length,
    };
  })()`);
  assert.deepEqual(seen, { hidden: 'true', behind: true, mouse: 'none', moving: true, cut: 0 });

  // When the last word has faded, another group takes over.
  await run(`(() => {
    const root = document.getElementById('humanity_watermarks');
    window.first = root.firstElementChild;
    for (const a of first.getAnimations({ subtree: true })) a.finish();
  })()`);
  await until(() => run(`!first.isConnected && document.querySelectorAll('#humanity_watermarks div').length >= 5`), 'next words');
});

test('pulling shakes the words off until the person is happy again', options, async () => {
  const words = () => run(`document.querySelectorAll('#humanity_watermarks div').length`);
  await click('On their own');
  await until(async () => await words() > 1, 'words');
  await grabPan();
  await pullSlowly(24);
  await until(() => run(`document.getElementById('humanity_watermarks').getAnimations({ subtree: true })
    .some((a) => a.effect.composite === 'add')`), 'shaking');
  await until(async () => await words() === 0, 'words gone');
  await sleep(1500);
  assert.equal(await words(), 0, 'gone as long as the pan is pulled');
  await release();
  const now = await until(() => run(`document.querySelectorAll('#humanity_watermarks div').length
    && player.name + '/' + (player.phase === 'act' ? player.sequence.acts[player.act].name : player.phase)`), 'words back');
  assert.doesNotMatch(now, /^(04|05|06|07|09|10|11|12)_|surprised|sad|worr|angry|scared|cry/);
});

test('choosing an action brings the words back, even an unhappy one', options, async () => {
  const words = () => run(`document.querySelectorAll('#humanity_watermarks div').length`);
  await until(async () => await words() > 0, 'words');
  await key('keydown', 'ArrowDown');
  await until(async () => await words() === 0, 'words gone');
  await key('keyup', 'ArrowDown');
  await click('Afraid');
  await until(async () => await words() > 0, 'words back', 4000);
  assert.equal(await run('player.target.name'), '06_afraid');
});

test('on a phone the buttons wrap and the scale keeps its size', options, async () => {
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  try {
    await open();
    const heights = new Set();
    for (const name of ['Sit', 'Faces']) {
      await click(name);
      await until(async () => await pressed() === name, `${name} pressed`);
      const seen = await run(`({
        outside: [...document.querySelectorAll('nav button')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.left < 0 || r.right > innerWidth;
        }).length,
        sideways: document.documentElement.scrollWidth > innerWidth,
        height: document.getElementById('stage').clientHeight,
      })`);
      assert.equal(seen.outside, 0);
      assert.equal(seen.sideways, false);
      heights.add(seen.height);
    }
    assert.equal(heights.size, 1);
  } finally {
    await browser.send('Emulation.clearDeviceMetricsOverride');
  }
});

test('with reduced motion nothing moves on its own', options, async () => {
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await open('#calm');
  await sleep(2000);
  assert.match(await doing(), /^01_stand/);
  assert.equal(await run('scale.shake'), 0);
  await browser.send('Emulation.setEmulatedMedia', { features: [] });
});

test('nothing went wrong in the page', options, () => {
  assert.deepEqual(browser.errors, []);
});

test('shows a message when the site cannot load', options, async () => {
  await open('#broken', false);
  await until(() => run(`/Could not load manifest.json.*reload/.test(document.getElementById('message').textContent)`), 'message');
});

test(`the tests above cover at least ${LEAST_COVERAGE} % of app.js`, options, async (t) => {
  await keepCoverage();
  const { percent, missing } = coverage.report();
  t.diagnostic(`app.js: ${percent.toFixed(1)} % of lines, not covered: ${missing.join(', ') || 'none'}`);
  assert.ok(percent >= LEAST_COVERAGE, `${percent.toFixed(1)} %`);
});

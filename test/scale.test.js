import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { Scale } from '../site/js/scale.js';

const info = JSON.parse(fs.readFileSync(new URL('../site/assets/scale/scale.json', import.meta.url)));
const images = Object.fromEntries(Object.keys(info.parts).map((n) => [n, { name: n, naturalWidth: 729, naturalHeight: 934 }]));
const settings = { rest: -2.5, max: 4, give: 2, swing: 1.8, damping: 0.16, reaction: 0.5 };
const make = (balance = settings) => new Scale(info, images, balance);
const near = (a, b, tolerance = 0.05) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not near ${b}`);

test('rests at its resting angle', () => {
  const scale = make();
  scale.step(5);
  assert.equal(scale.angle, -2.5);
  assert.equal(scale.shake, 0);
});

test('works without any settings', () => {
  const scale = new Scale(info, images);
  scale.step(1);
  near(scale.angle, scale.balance.rest);
});

test('a landing presses the person down, then the bar settles again', () => {
  const scale = make();
  scale.feel(-120);
  scale.feel(-150); // falling: the pan is relieved
  assert.ok(scale.speed > 0, 'left side goes up');
  scale.speed = 0;
  scale.feel(-150); // stopped by the pan
  assert.ok(scale.speed < 0, 'left side goes down');
  scale.step(0.3);
  assert.ok(scale.angle < settings.rest);
  assert.ok(scale.shake > 0);
  scale.step(20);
  near(scale.angle, settings.rest);
});

test('the first frame and steady movement do not shake it', () => {
  const scale = make();
  scale.feel(-150);
  assert.equal(scale.speed, 0);
  scale.feel(-140);
  const { speed } = scale;
  scale.feel(-130);
  assert.equal(scale.speed, speed);
});

test('never turns further than max', () => {
  const scale = make();
  for (const speed of [500, -500]) {
    scale.speed = speed;
    for (let i = 0; i < 100; i++) {
      scale.step(0.01);
      assert.ok(Math.abs(scale.angle) <= settings.max);
    }
  }
});

test('pulling moves the bar only a little, however hard', () => {
  const scale = make();
  for (const [y, sign] of [[60, 1], [5000, 1], [-5000, -1]]) {
    scale.pull(y);
    scale.step(3);
    const moved = (scale.angle - settings.rest) * sign;
    assert.ok(moved > 0 && moved <= settings.give + 0.01, `moved ${moved}`);
    assert.equal(Math.sign(scale.effort), sign);
  }
  scale.pull(null);
  assert.equal(scale.effort, 0);
  scale.step(20);
  near(scale.angle, settings.rest);
});

test('taking hold of a swaying scale gently does not count as shaking it, rocking does', () => {
  const scale = make();
  scale.speed = 20;
  scale.step(1);
  assert.ok(scale.shake > 5);
  let most = 0;
  for (let t = 0; t < 2; t += 0.02) {
    scale.pull(Math.min(60, t * 100));
    scale.step(0.02);
    most = Math.max(most, scale.shake);
  }
  assert.ok(most < 5, `gentle: ${most}`);
  for (let t = 0; t < 3; t += 0.02) {
    scale.pull(100 * Math.sin(t * 9));
    scale.step(0.02);
    most = Math.max(most, scale.shake);
  }
  assert.ok(most > 5, `rocking: ${most}`);
});

test('the pans move in opposite directions and stay level when the bar is', () => {
  const scale = make();
  scale.angle = 0;
  assert.equal(Math.abs(scale.offset('pan_left').y), 0);
  scale.angle = -3;
  assert.ok(scale.offset('pan_left').y > 0);
  near(scale.offset('pan_right').y, -scale.offset('pan_left').y, 2);
});

test('finds the right pan, also when it has moved', () => {
  const scale = make();
  const { x, y } = info.parts.pan_right;
  for (const angle of [0, -4, 4]) {
    scale.angle = angle;
    const dy = scale.offset('pan_right').y;
    assert.ok(scale.onRightPan(x + 300, y + dy + 900));
    assert.ok(!scale.onRightPan(x + 300, y + dy - 10));
    assert.ok(!scale.onRightPan(x - 10, y + dy + 900));
    assert.ok(!scale.onRightPan(x + 300, y + dy + 1000));
  }
});

test('draws every part, with the bar behind its anchor and the pans in front', () => {
  const scale = make();
  const drawn = [];
  let depth = 0;
  const ctx = new Proxy({}, {
    get: (_, name) => (...args) => {
      if (name === 'save') depth++;
      if (name === 'restore') depth--;
      if (name === 'drawImage') {
        assert.ok(args.slice(1).every(Number.isFinite));
        drawn.push(args[0].name);
      }
    },
  });
  scale.draw(ctx);
  assert.equal(depth, 0);
  assert.deepEqual(drawn, ['bar_left', 'bar_right', 'base', 'needle', 'bolt',
    'pan_left', 'bar_left', 'pan_right', 'bar_right']);
});

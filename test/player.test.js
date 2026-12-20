import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { Idle } from '../site/js/idle.js';
import { Player } from '../site/js/player.js';
import { Temper } from '../site/js/temper.js';

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../site/${file}`, import.meta.url)));
const config = read('config.json');
const manifest = read('manifest.json');

const sequences = Object.fromEntries(Object.entries(manifest).map(([name, subs]) => {
  const first = subs.findIndex((s) => s.act);
  const last = subs.findLastIndex((s) => s.act);
  const frames = (list) => list.flatMap((s) => s.frames);
  return [name, first < 0
    ? { intro: frames(subs), acts: [], outro: [] }
    : {
      intro: frames(subs.slice(0, first)),
      acts: subs.filter((s) => s.act).map((s) => ({ name: s.act, frames: s.frames })),
      outro: frames(subs.slice(last + 1)),
    }];
}));

test('every frame in the manifest exists', () => {
  for (const sub of Object.values(manifest).flat()) {
    assert.ok(sub.frames.length);
    for (const f of sub.frames) assert.ok(fs.existsSync(new URL(`../site/${f}`, import.meta.url)), f);
  }
});

test('every action named in config.json exists', () => {
  const used = [
    ...Object.values(config.moods).flat(),
    ...[...config.stumble.shaken, ...config.stumble.touched].map((name) => [name]),
    ...Object.entries(config.idle.play).flatMap(([name, o]) => (o.acts ?? []).map((act) => [name, act])),
  ];
  for (const [name, act] of used) {
    assert.ok(sequences[name], name);
    if (act) assert.ok(sequences[name].acts.some((a) => a.name === act), `${name}/${act}`);
  }
});

test('someone sitting always stands up before doing something else', () => {
  const player = new Player(sequences, config.start);
  const names = Object.keys(sequences);
  for (let i = 0; i < 100000; i++) {
    if (Math.random() < 0.1) player.request(names[Math.floor(Math.random() * names.length)]);
    const { name, phase } = player;
    player.advance();
    assert.ok(player.image);
    if (name === '02_sit' && player.name !== name) assert.equal(phase, 'outro');
  }
});

test('left alone, the person only does what is listed under idle', () => {
  const player = new Player(sequences, config.start);
  const idle = new Idle(config.idle, sequences);
  for (let i = 0; i < 50000; i++) {
    player.advance();
    const next = idle.update(1 / config.fps, player);
    if (next) player.request(next.name, next.act);
    const allowed = config.idle.play[player.name];
    assert.ok(allowed, player.name);
    if (player.phase === 'act') assert.ok(allowed.acts.includes(player.sequence.acts[player.act].name));
  }
});

test('a held pull surprises, saddens, then angers; letting go calms', () => {
  const temper = new Temper();
  const moods = [];
  temper.grab(0);
  for (let now = 0; now < 14; now += 0.02) {
    if (now > 8 && temper.held) temper.release(now);
    const mood = temper.update(now, Math.min(3, now * 3));
    if (mood) moods.push(mood);
  }
  assert.deepEqual(moods, ['surprised', 'sad', 'angry', 'calm']);
});

test('touched again and again, they get angry and then take cover', () => {
  const temper = new Temper();
  const touch = (now) => {
    temper.grab(now);
    const mood = temper.update(now + 0.02, 0); // only a tap
    temper.release(now + 0.1);
    return mood;
  };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(touch), [null, null, 'angry', 'angry', 'hiding', 'hiding']);
  assert.equal(temper.update(12, 0), null, 'still under cover');
  assert.equal(temper.update(15, 0), 'calm');
  assert.equal(touch(60), null, 'long forgotten');
});

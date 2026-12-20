import assert from 'node:assert/strict';
import test from 'node:test';
import { Loader } from '../site/js/loader.js';

test('never runs too many at once and repeats failures', async () => {
  const loader = new Loader({ atOnce: 4, pause: 1 });
  let running = 0;
  let most = 0;
  const failed = new Set();
  const results = await Promise.all(Array.from({ length: 60 }, (_, i) => loader.run(async () => {
    most = Math.max(most, ++running);
    await new Promise((r) => { setTimeout(r, 1); });
    running--;
    if (i % 3 === 0 && !failed.has(i)) {
      failed.add(i);
      throw new Error('refused');
    }
    return i;
  })));
  assert.deepEqual(results, Array.from({ length: 60 }, (_, i) => i));
  assert.equal(most, 4);
});

test('a hanging download is given up and repeated, then reported', async () => {
  const loader = new Loader({ tries: 2, pause: 1, patience: 10 });
  let calls = 0;
  await assert.rejects(loader.run(() => { calls++; return new Promise(() => {}); }), /too long/);
  assert.equal(calls, 2);
  assert.equal(await loader.run(async () => 'ok'), 'ok');
});

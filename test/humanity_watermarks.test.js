import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { HumanityWatermarks, overlap } from '../site/js/humanity_watermarks.js';

const texts = JSON.parse(fs.readFileSync(new URL('../site/humanity_watermarks.json', import.meta.url)));

/** Random numbers that are the same in every run. */
const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

test('eleven words, each in the same 18 languages', () => {
  assert.deepEqual(texts.map((t) => t.en), [
    'Peace', 'Freedom', 'Humanity', 'Equality', 'Individuality', 'Faith', 'Hope', 'Freedom of thought', 'Integrity',
    'Diversity', 'Fraternity',
  ]);
  const languages = Object.keys(texts[0]);
  assert.equal(languages.length, 18);
  for (const t of texts) {
    assert.deepEqual(Object.keys(t), languages);
    for (const [lang, text] of Object.entries(t)) assert.ok(text.trim(), `${t.en} in ${lang}`);
  }
});

test('different words fade into each other, the same one only by chance', () => {
  const marks = new HumanityWatermarks(null, texts, { words: [2, 4] }, seeded(7));
  const meaning = ([lang, text]) => texts.findIndex((t) => t[lang] === text);
  const counts = new Set();
  const words = new Set();
  const languages = new Set();
  let same = 0;
  let pairs = 0;
  for (let i = 0; i < 1000; i++) {
    const chosen = marks.choose();
    counts.add(chosen.length);
    chosen.forEach((entry, n) => {
      words.add(meaning(entry));
      languages.add(entry[0]);
      if (!n) return;
      assert.notEqual(entry[1], chosen[n - 1][1]);
      pairs++;
      if (meaning(entry) === meaning(chosen[n - 1])) same++;
    });
  }
  assert.deepEqual([...counts].sort(), [2, 3, 4]);
  assert.equal(words.size, 11);
  assert.equal(languages.size, 18);
  assert.ok(same > 0 && same / pairs < 0.2, `${same} of ${pairs}`);
});

test('overlap is the area shared by two boxes', () => {
  const a = { x: 0, y: 0, w: 10, h: 10 };
  assert.equal(overlap(a, { x: 5, y: 6, w: 10, h: 10 }), 20);
  assert.equal(overlap(a, { x: 10, y: 0, w: 10, h: 10 }), 0);
});

test('places are inside the area and free while there is room', () => {
  const marks = new HumanityWatermarks(null, texts, {}, seeded(3));
  for (let i = 0; i < 200; i++) {
    marks.boxes.clear();
    for (let n = 0; n < 4; n++) {
      const { box, free } = marks.place(200, 60, 1000, 400);
      assert.ok(free);
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + 200 <= 1000 && box.y + 60 <= 400);
      marks.boxes.add(box);
    }
  }
  marks.boxes.add({ x: 0, y: 0, w: 1000, h: 400 });
  assert.equal(marks.place(200, 60, 1000, 400).free, false);
});

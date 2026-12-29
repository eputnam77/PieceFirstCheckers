import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MARKS, WORDS, galleryHtml } from '../src/gallery.js';

test('the picture guide has a picture and a meaning for every word', () => {
  for (const [name, art, about] of [...WORDS, ...MARKS]) { assert.match(art, /^<svg/, name); assert.match(about, /\.$/, name); }
  const html = galleryHtml(), view = readFileSync('src/view.js', 'utf8');
  for (const [, id] of html.matchAll(/url\(#(\w+)\)/g)) assert.ok(view.includes(`id="${id}"`), id);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { feedbackHtml } from '../src/panel.js';

test('the reasons are bullets, and the better move stands under them', () => {
  assert.equal(feedbackHtml(['Loses a piece.', 'Better: 11-15.']), '<ul class="explain"><li>Loses a piece.</li></ul><p><b>Better: 11-15.</b></p>');
  assert.equal(feedbackHtml(['Makes a king.']), '<ul class="explain"><li>Makes a king.</li></ul>');
});

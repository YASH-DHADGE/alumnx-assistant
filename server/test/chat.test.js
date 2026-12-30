import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findUnsupported } from '../src/check.js';
import { chunks, knowledgeText, overviews } from '../src/knowledge.js';

const find = (heading) => chunks.find((chunk) => chunk.heading.endsWith(heading));

test('Knowledge Base splits into 40 chunks with whole tables', () => {
  assert.equal(chunks.length, 40);
  const plans = find('The two plans');
  assert.match(plans.heading, /^3\. Our programs and curriculum > 3\.1/);
  assert.match(plans.text, /20,060/);
  assert.match(plans.text, /25,000/);
  assert.match(find('Curriculum, week by week').text, /Week 1[\s\S]*Week 6/);
});

test('no text is lost when small intros are joined', () => {
  const all = chunks.map((chunk) => chunk.text).join('\n');
  for (const line of knowledgeText.split('\n')) {
    if (line.trim().length > 60 && !line.startsWith('#')) assert.ok(all.includes(line.trim()), line);
  }
});

test('details from the source are accepted', () => {
  const reply =
    'The fee is ₹20,060 or Rs. 25000. See https://alumnx.com/jobs, write to support@alumnx.com or WhatsApp +91 99490 14298. It runs 18 Jan to 26 Feb 2027, 9 to 10 PM.';
  assert.deepEqual(findUnsupported(reply, knowledgeText), []);
});

test('invented prices, links, emails and phone numbers are caught', () => {
  const reply = 'Pay ₹9,999 at www.alumnx-offers.com, or alumnx.com/discount, email sales@alumnx.com or call +91 90000 00000.';
  assert.equal(findUnsupported(reply, knowledgeText).length, 5);
});

test('a total is accepted only when it can be worked out', () => {
  assert.deepEqual(findUnsupported('For 3 people it is ₹60,180.', knowledgeText, 'total for 3 people on standard?'), []);
  assert.deepEqual(findUnsupported('For 3 people it is ₹60,000.', knowledgeText, 'total for 3 people on standard?'), ['₹60,000']);
  assert.deepEqual(findUnsupported('That is ₹60,180.', knowledgeText, 'what is the total?'), ['₹60,180']);
});

test('offers that are not in the source are caught', () => {
  for (const reply of ['The AI FDE Accelerator is free today.', 'It is free of cost.', 'Accelerator aaj free hai.', 'You get 50% off.', 'Yes, a 20 % discount applies.']) {
    assert.equal(findUnsupported(reply, knowledgeText).length, 1, reply);
  }
  assert.deepEqual(findUnsupported('It is not free. Feel free to ask. You are free to join the group.', knowledgeText), []);
});

test('the two overview sections are found and hold the dates', () => {
  assert.equal(overviews.length, 2);
  assert.match(overviews[0].text, /18 Jan/);
  assert.match(overviews[1].text, /3 Jan 2027/);
});

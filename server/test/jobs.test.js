import assert from 'node:assert/strict';
import { test } from 'node:test';
import { combine, dropReason, isOver, sortJobs, uniqueBy, yearsText } from '../src/matching.js';
import { mergeByLink, parseJobs, parseYears } from '../src/portal.js';
import { cleanProfile, removeContacts } from '../src/resume.js';

const fromResume = `Here are jobs matching your resume's skills and experience:
1. **AI Automation Engineer** at DataBeat
   Experience: 0-3 yrs | Location: Hyderabad, India | India | Skills: Python, SQL
   Apply: https://alumnx.com/jobs/7896e8d9
2. **Forward Deployed Engineer – Agentic AI** at PRISM
   Experience: Fresher | Location: Gurugram, India | Skills: Python
   Apply: https://alumnx.com/jobs/c82517c3`;
const fromKeyword = `Here are jobs matching "engineer":

1. **AI Engineer Co-op (Spring 2027)**
   Mode: office | Location: San Francisco, United States | Experience: 3+ yrs
   Apply: https://alumnx.com/jobs/cb42a442

2. **Fake**
   Mode: office | Location: India | Experience: 1+ yrs
   Apply: https://evil.example/jobs/1`;

const profile = cleanProfile({ skills: ['Python', 'Node.js', 'SQL'], years: 2, roles: ['AI Engineer'], city: 'Hyderabad' });
const job = (extra) => ({ title: 'AI Engineer', company: 'X', link: 'l', mode: '', locations: ['Pune, India'], years: { min: null, max: null }, skills: [], level: 'unclear', fit: 'same', matched: ['Python'], ...extra });

test('both kinds of portal list are read', () => {
  const [first, second] = parseJobs(fromResume);
  assert.deepEqual(first, { title: 'AI Automation Engineer', company: 'DataBeat', link: 'https://alumnx.com/jobs/7896e8d9', mode: '', locations: ['Hyderabad, India', 'India'], years: { min: 0, max: 3 }, skills: ['Python', 'SQL'] });
  assert.deepEqual(second.years, { min: null, max: null });
  const keyword = parseJobs(fromKeyword);
  assert.equal(keyword.length, 1, 'links outside the portal are ignored');
  assert.equal(keyword[0].mode, 'office');
  assert.deepEqual(keyword[0].locations, ['San Francisco, United States']);
  assert.deepEqual(parseJobs('No active jobs found matching "x".'), []);
});

test('"Fresher" on the portal means years were not stated', () => {
  assert.equal(yearsText(parseYears('Fresher')), 'Experience not stated');
  assert.equal(yearsText(parseYears('10+ yrs')), '10+ years');
  assert.equal(yearsText(parseYears('2-5 yrs')), '2–5 years');
});

test('merging keeps one copy and fills in missing details', () => {
  const [a] = parseJobs(fromResume);
  const merged = mergeByLink([[a], [{ ...a, company: '', mode: 'hybrid', skills: [] }]]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].company, 'DataBeat');
  assert.equal(merged[0].mode, 'hybrid');
});

test('rules drop unsuitable jobs and keep unknowns', () => {
  assert.equal(dropReason(job({}), profile), null);
  assert.equal(dropReason(job({ years: { min: 3, max: null } }), profile), null, 'one year short is allowed');
  assert.equal(dropReason(job({ years: { min: 4, max: null } }), profile), 'too senior');
  assert.equal(dropReason(job({ level: 'leadership' }), profile), 'too senior');
  assert.equal(dropReason(job({ level: 'internship' }), profile), 'too junior');
  assert.equal(dropReason(job({ level: 'internship' }), { ...profile, years: 0 }), null);
  assert.equal(dropReason(job({ level: 'entry' }), profile), 'too junior');
  assert.equal(dropReason(job({ level: 'entry', years: { min: 0, max: 3 } }), profile), null);
  assert.equal(dropReason(job({ locations: ['London, United Kingdom'] }), profile), 'abroad');
  assert.equal(dropReason(job({ locations: ['London, United Kingdom'] }), { ...profile, abroad: true }), null);
  assert.equal(dropReason(job({ locations: [] }), profile), null);
  assert.equal(dropReason(job({ fit: 'different' }), profile), 'different role');
  assert.equal(dropReason(job({ matched: [] }), profile), 'no matching skill');
});

test('skills the person does not have are never shown as matched', () => {
  const item = { minYears: 5, maxYears: null, level: 'experienced', roleType: 'Backend', fit: 'same', matched: ['python', 'NodeJS', 'Rust'], missing: ['SQL', 'Kafka'], reason: 'r' };
  const combined = combine(job({ years: { min: 1, max: 3 } }), item, profile);
  assert.deepEqual(combined.matched, ['Python', 'Node.js']);
  assert.deepEqual(combined.missing, ['Kafka']);
  assert.deepEqual(combine(job({ skills: ['SQL', 'LangGraph', 'KAFKA'] }), item, profile).missing, ['Kafka', 'LangGraph'], 'portal tags are added once');
  assert.equal(combine(job({}), item, { ...profile, roleTypes: ['AI or ML'] }).fit, 'related');
  assert.deepEqual(combined.years, { min: 1, max: 3 }, "the portal's own years win");
  assert.equal(combine(job({}), item, profile).years.min, 5);
});

test('a reason that credits a skill the person lacks is replaced', () => {
  const item = { minYears: null, maxYears: null, level: 'entry', roleType: 'Data', fit: 'same', matched: ['Python'], missing: ['Kafka'] };
  const listing = job({ skills: ['Python', 'Machine Learning'] });
  assert.equal(combine(listing, { ...item, reason: 'You bring Python and machine learning.' }, profile).reason, 'The listing asks for Python, which you have.');
  assert.equal(combine(listing, { ...item, reason: 'You bring Python.' }, profile).reason, 'You bring Python.');
});

test('drives that are over are left out', () => {
  const now = new Date('2026-12-31T06:00:00Z');
  const drive = (title, posted) => isOver({ title, posted }, now);
  assert.equal(drive('Wipro Walk-in Drive (12 Dec) – Python', '2026-12-10'), true);
  assert.equal(drive('Walk-in Drive (31 Dec)', '2026-12-20'), false, 'today still counts');
  assert.equal(drive('Walk-in Drive (9th January)', '2026-12-28'), false);
  assert.equal(drive('Walk-in Drive', '2026-12-10'), false);
  assert.equal(drive('AI Engineer, batch of 12 Dec', '2026-12-10'), false);
});

test('starter jobs rise for freshers, and jobs that need much more fall', () => {
  const close = job({ title: 'intern', fit: 'related', level: 'internship', matched: ['a', 'b', 'c'], missing: ['x', 'y'] });
  const far = job({ title: 'far', level: 'entry', matched: ['a', 'b'], missing: ['w', 'x', 'y', 'z'] });
  assert.deepEqual(sortJobs([far, close], { ...profile, years: 0 }).map((j) => j.title), ['intern', 'far']);
});

test('same role counts as two skills, the same city as one', () => {
  const sorted = sortJobs([job({ title: 'related', fit: 'related', matched: ['a', 'b', 'c'] }), job({ title: 'two skills', matched: ['a', 'b'] }), job({ title: 'local', matched: ['a', 'b'], locations: ['Hyderabad, India'] })], profile);
  assert.deepEqual(sorted.map((j) => j.title), ['local', 'two skills', 'related']);
});

test('removing repeats keeps the first one and the order', () => {
  assert.deepEqual(uniqueBy(['b1', 'a1', 'b2', 'c1'], (x) => x[0]), ['b1', 'a1', 'c1']);
});

test('contact details and the name line are removed, dates stay', () => {
  const text = removeContacts('Asha Verma\nasha@example.com | +91 98765 43210 | linkedin.com/in/asha\nSoftware Engineer, Jan 2023 - 2025\nBuilt APIs (2021 - 2024)');
  assert.doesNotMatch(text, /Asha|asha|98765|linkedin/);
  assert.match(text, /Jan 2023 - 2025/);
  assert.match(text, /2021 - 2024/);
});

test('profile corrections are cleaned', () => {
  const clean = cleanProfile({ skills: ['Go', 'Go', { $gt: 1 }, ''], years: '999', roles: 'x', roleTypes: ['Nope', 'Data'], abroad: 'yes' });
  assert.deepEqual(clean.skills, ['Go']);
  assert.equal(clean.years, 50);
  assert.deepEqual(clean.roles, []);
  assert.deepEqual(clean.roleTypes, ['Data']);
  assert.equal(clean.abroad, false);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { curriculumHtml, dayStatus } from '../src/curriculum.js';

const closed = (from, to = '') => ({ kind: 'Closed', from, to });
// The studio's 2026 calendar
const calendar = {
  through: '2027-02-28',
  quarters: ['2026-02-02', '2026-05-04', '2026-08-03', '2026-11-02', '2027-02-15'].map((start) => ({ start, weeks: 12 })),
  daysOff: [closed('2026-04-05', '2026-04-06'), closed('2026-05-25'), closed('2026-06-19'), closed('2026-07-03', '2026-07-04'), closed('2026-09-07'),
    { kind: 'No curriculum', from: '2026-11-23', to: '2026-11-29' }, closed('2026-11-26', '2026-11-27'),
    { kind: 'No curriculum', from: '2026-12-21', to: '2026-12-27' }, closed('2026-12-24', '2026-12-27'), closed('2027-01-01'), closed('2027-01-18'),
    { kind: 'Drop-in', from: '2027-02-09', to: '2027-02-11' }, { kind: 'Drop-in', from: '2027-02-13', to: '2027-02-14' }],
};
const is = (date, status) => assert.equal(dayStatus(calendar, date), status, date);

test('weeks match the notes on the studio’s 2026 calendar', () => {
  for (const start of ['2026-02-02', '2026-05-04', '2026-08-03', '2026-11-02', '2027-02-15']) is(start, 1);
  is('2026-04-27', 12); // "Week 12 for Mon Classes"
  is('2026-04-28', 'Drop-in'); // "Start Drop-In Week"
  for (const d of ['2026-07-28', '2026-07-29', '2026-07-30', '2026-10-27']) is(d, 'Drop-in');
  is('2026-08-02', 'Drop-in');
  is('2027-02-08', 12);
  is('2027-02-12', 12); // the one day left out of February's drop-in days
});

test('a closed day puts only that weekday behind', () => {
  is('2026-06-01', 4); is('2026-06-02', 5);
  is('2026-12-24', 'Closed'); is('2026-12-22', 'No curriculum'); is('2026-12-28', 7);
  is('2027-01-04', 8); is('2027-01-08', 7);
});

test('a correction changes that weekday from then on, and no others', () => {
  const c = { ...calendar, fixes: [{ date: '2027-01-05', week: 7 }] };
  assert.deepEqual(['2026-12-29', '2027-01-05', '2027-01-12', '2027-01-06'].map((d) => dayStatus(c, d)), [7, 7, 8, 8]);
});

test('the website never shows weeks the calendar doesn’t cover', () => {
  is('2027-03-01', null); is('2026-01-15', null);
  assert.equal(curriculumHtml(calendar, '2027-03-01'), '');
  assert.equal(curriculumHtml(undefined), '');
  assert.equal(curriculumHtml({ through: '', quarters: [{ start: '' }] }), '');
  assert.match(curriculumHtml(calendar, '2026-04-28'), /Drop-in week</);
  assert.match(curriculumHtml(calendar, '2027-01-06'), /week-name">Week 8</);
  assert.match(curriculumHtml(calendar, '2026-12-22'), /No curriculum classes<.*Back Monday, December 28 with Week 7\..*next Week 1 starts Monday, February 15\./s);
});

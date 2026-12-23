// Works out which curriculum week each day is on. The build and the editor use it, and it
// runs again in the visitor's browser so the week changes by itself.
//
// Every weekday keeps its own count. Mondays go Week 1, 2, 3 from the quarter's first
// Monday, and a Monday that's closed isn't counted, so Mondays run a week behind after it.
// Once a weekday has had all its weeks, its remaining days are drop-in days.

const DAY = 86_400_000;
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && !Number.isNaN(Date.parse(d));
const plus = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const show = (date, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(date));
const longDate = (date) => show(date, { weekday: 'long', month: 'long', day: 'numeric' });
const weekday = (date) => (new Date(date).getUTCDay() + 6) % 7; // Monday is 0
const KINDS = ['Closed', 'Drop-in', 'No curriculum'];

/** Today's date in Oklahoma City as YYYY-MM-DD. */
export const studioDate = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** A week number, one of KINDS, or null when the calendar doesn't cover that day. */
export function dayStatus(calendar, date) {
  if (!isDate(calendar?.through) || date > calendar.through) return null;
  const quarter = (calendar.quarters ?? []).filter((q) => isDate(q.start) && q.start <= date).sort((a, b) => (a.start < b.start ? 1 : -1))[0];
  if (!quarter) return null;
  const off = (d) => {
    const found = (calendar.daysOff ?? []).filter((o) => isDate(o.from) && o.from <= d && d <= (isDate(o.to) ? o.to : o.from)).map((o) => (KINDS.includes(o.kind) ? o.kind : 'No curriculum'));
    return KINDS.find((k) => found.includes(k));
  };
  const fixed = (d) => Number((calendar.fixes ?? []).find((f) => f.date === d)?.week) || 0;
  let week = 0;
  for (let d = plus(quarter.start, (weekday(date) - weekday(quarter.start) + 7) % 7); d <= date; d = plus(d, 7)) {
    if (fixed(d)) week = fixed(d);
    else if (!off(d)) week += 1;
  }
  if (!fixed(date) && off(date)) return off(date);
  return week > (Number(quarter.weeks) || 12) ? 'Drop-in' : week;
}

const weekDays = (calendar, monday) => Array.from({ length: 7 }, (_, i) => ({ date: plus(monday, i), status: dayStatus(calendar, plus(monday, i)) }));

/** What most open days are: a week number, 'Drop-in' or 'No curriculum'. 'Closed' only when every day is. */
function mainStatus(days) {
  const open = days.map((d) => d.status).filter((s) => s !== null && s !== 'Closed');
  const count = (s) => open.filter((o) => o === s).length;
  return open.sort((a, b) => count(b) - count(a) || (typeof b === 'number') - (typeof a === 'number') || b - a)[0] ?? 'Closed';
}

const weekName = (days) => {
  const main = mainStatus(days);
  return { Closed: 'Closed', 'Drop-in': 'Drop-in week', 'No curriculum': 'No curriculum classes' }[main] ?? `Week ${main}`;
};

/** Days that differ from the rest of the week, such as "Mon on Week 6" or "Fri closed". */
function exceptions(days) {
  const main = mainStatus(days);
  const groups = new Map();
  for (const { date, status } of days) {
    if (status === main || status === null) continue;
    const what = typeof status === 'number' ? `on Week ${status}` : { Closed: 'closed', 'Drop-in': 'drop-in' }[status] ?? 'no curriculum';
    groups.set(what, [...(groups.get(what) ?? []), show(date, { weekday: 'short' })]);
  }
  return [...groups].map(([what, names]) => `${names.join(', ')} ${what}`).join('; ');
}

/** The week display, or '' when the calendar has nothing for today. */
export function curriculumHtml(calendar, today = studioDate(), { open = false } = {}) {
  if (dayStatus(calendar, today) === null) return '';
  const monday = plus(today, -weekday(today));
  const days = weekDays(calendar, monday);
  const lines = [];
  if (!days.some((d) => typeof d.status === 'number')) {
    for (let i = 1, d = today; i < 60; i += 1) {
      d = plus(today, i);
      const status = dayStatus(calendar, d);
      if (typeof status === 'number') { lines.push(`Back ${longDate(d)} with Week ${status}.`); break; }
    }
  }
  const next = (calendar.quarters ?? []).map((q) => q.start).filter((d) => isDate(d) && d > today && d <= calendar.through).sort()[0];
  if (next) lines.push(`The next Week 1 starts ${longDate(next)}.`);
  const cell = ({ date, status }) => `<li${date === today ? ' class="today" aria-current="date"' : ''}><span>${show(date, { weekday: 'short' })} ${Number(date.slice(8))}</span>${
    typeof status === 'number' ? `<b><small>Week</small> ${status}</b>` : `<i>${{ 'No curriculum': 'Break' }[status] ?? status ?? ''}</i>`}</li>`;
  const ahead = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => weekDays(calendar, plus(monday, n * 7))).filter((w) => w.some((d) => d.status !== null));
  return `
    <div class="week-now"><p class="week-name">${weekName(days)}</p>${lines.map((l) => `<p>${l}</p>`).join('')}</div>
    <ol class="week-days">${days.map(cell).join('')}</ol>
    ${ahead.length ? `<details class="week-ahead"${open ? ' open' : ''}><summary>See the weeks ahead</summary><ul>${ahead.map((w) => `<li><span>${show(w[0].date, { month: 'short', day: 'numeric' })}</span><b>${weekName(w)}</b><span>${exceptions(w)}</span></li>`).join('')}</ul></details>` : ''}`;
}

if (typeof document !== 'undefined') {
  for (const el of document.querySelectorAll('.week[data-calendar]')) {
    const html = curriculumHtml(JSON.parse(el.dataset.calendar));
    el.innerHTML = html;
    el.closest('section').hidden = !html;
  }
}

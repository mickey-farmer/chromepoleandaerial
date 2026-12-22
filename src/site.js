// Small conveniences. Every page works without this file.

// Hide the announcement after its end date, even if the site hasn't been republished.
const bar = document.querySelector('.bar[data-until]');
if (bar?.dataset.until) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  if (bar.dataset.until < today) bar.remove();
}

// Close the phone menu after a tap, a tap outside, or Escape.
const menu = document.querySelector('.mobile-menu');
document.addEventListener('click', (e) => {
  if (menu?.open && (e.target.closest('.mobile-menu nav a') || !e.target.closest('.mobile-menu'))) menu.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); }
});

// Instructor filter.
const filters = document.querySelector('.filters');
if (filters) {
  filters.hidden = false;
  filters.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    for (const b of filters.children) b.setAttribute('aria-pressed', String(b === button));
    for (const p of document.querySelectorAll('.person')) {
      p.hidden = Boolean(button.dataset.filter) && !p.dataset.groups.split('|').includes(button.dataset.filter);
    }
  });
}

// Links straight to an instructor open their bio.
const openBio = () => {
  const target = document.getElementById(location.hash.slice(1));
  target?.querySelector(':scope > details')?.setAttribute('open', '');
};
openBio();
addEventListener('hashchange', openBio);

// Momence tells us how tall its appointment calendars are.
addEventListener('message', (e) => {
  if (e.origin !== 'https://momence.com') return;
  const height = Number(e.data?.height);
  if (!/_resize/.test(String(e.data?.type)) || !(height > 0)) return;
  for (const frame of document.querySelectorAll('.momence-frame')) {
    if (frame.contentWindow === e.source) frame.style.height = `${height}px`;
  }
});

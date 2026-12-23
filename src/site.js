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
  if (menu?.open && (e.target === menu || e.target.closest('.drawer a') || !e.target.closest('.mobile-menu'))) menu.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); }
});

document.addEventListener('focusin', (e) => { if (menu?.open && !menu.contains(e.target)) menu.open = false; });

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

// Tabs. Links such as /classes/#aerial open the right one.
const openTab = []; // one function per set of tabs, each given the element a link points to
document.querySelectorAll('.tabset').forEach((set, s) => {
  const bar = set.querySelector('.tabs');
  const tabs = [...bar.children];
  const panels = [...set.querySelectorAll('.tab-panel')];
  bar.setAttribute('role', 'tablist');
  tabs.forEach((tab, i) => {
    tab.id = `tab-${s + 1}-${i + 1}`;
    panels[i].id = `tab-panel-${s + 1}-${i + 1}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panels[i].id);
    panels[i].setAttribute('role', 'tabpanel');
    panels[i].setAttribute('aria-labelledby', tab.id);
  });
  const show = (n) => {
    tabs.forEach((tab, i) => {
      tab.classList.toggle('current', i === n);
      tab.setAttribute('aria-selected', String(i === n));
      tab.tabIndex = i === n ? 0 : -1;
      panels[i].hidden = i !== n;
    });
    bar.scrollTo({ left: tabs[n].offsetLeft - bar.clientWidth / 3 });
  };
  const pick = (n) => {
    show(n);
    panels[n].classList.add('arriving');
    // The bar may be stuck to the top of the screen, so go by where the whole set starts.
    const start = set.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(bar).top) || 0);
    if (scrollY > start) scrollTo({ top: start, behavior: 'instant' });
    history.replaceState(null, '', tabs[n].hash);
  };
  bar.addEventListener('click', (e) => {
    const n = tabs.indexOf(e.target.closest('a'));
    if (n < 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    pick(n);
  });
  bar.addEventListener('keydown', (e) => {
    const now = tabs.indexOf(document.activeElement);
    const next = { ArrowRight: now + 1, ArrowLeft: now - 1, Home: 0, End: tabs.length - 1, ' ': now }[e.key];
    if (now < 0 || next === undefined) return;
    e.preventDefault();
    const n = (next + tabs.length) % tabs.length;
    pick(n);
    tabs[n].focus({ preventScroll: true });
  });
  show(0);
  openTab.push((target) => {
    const n = panels.findIndex((p) => p.contains(target));
    if (n < 0) return;
    show(n);
    target.scrollIntoView({ behavior: 'instant' });
  });
});
if (openTab.length) {
  const follow = (hash) => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) for (const open of openTab) open(target);
  };
  follow(location.hash);
  addEventListener('hashchange', () => follow(location.hash));
  // Links on the same page: open the tab first, since the browser can't scroll to a hidden section.
  document.querySelector('main').addEventListener('click', (e) => {
    const a = e.target.closest('a[href*="#"]');
    if (!a || a.closest('.tabs') || a.pathname !== location.pathname || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (!document.getElementById(a.hash.slice(1))?.closest('.tab-panel')) return;
    e.preventDefault();
    if (a.hash !== location.hash) history.pushState(null, '', a.hash);
    follow(a.hash);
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

// The pole drawing: the dancer climbs as you scroll. --p runs from 0 (floor) to 1 (top).
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const climbs = [...document.querySelectorAll('.climb')].map((el) => ({ el, feet: Number(el.dataset.feet), ruler: el.querySelector('.ruler'), dancer: el.querySelector('.ruler-dancer'), label: el.querySelector('.climb-feet') }));
const clamp = (n) => Math.min(1, Math.max(0, n));
let queued = false;
function climb() {
  queued = false;
  for (const c of climbs) {
    const box = c.el.getBoundingClientRect();
    const ruler = c.ruler.getBoundingClientRect();
    const room = box.height - ruler.height;
    const p = calm.matches || room < 1 ? 1 : clamp((ruler.top - box.top) / room);
    c.dancer.style.setProperty('--p', p.toFixed(4));
    // The dancer takes up 40% of the pole, so their highest point runs from 40% to 100% of it.
    c.label.textContent = p === 1 ? String(c.feet) : (c.feet * (0.4 + 0.6 * p)).toFixed(1);
  }
}
const queueClimb = () => { if (!queued) { queued = true; requestAnimationFrame(climb); } };
addEventListener('scroll', queueClimb, { passive: true });
addEventListener('resize', queueClimb);
climb();

// Reviews take turns, sliding sideways. They wait while someone is reading closely
// (pointer over them, keyboard inside, off screen) and stop once someone takes over.
for (const box of document.querySelectorAll('.quotes[data-slides]')) {
  const track = box.querySelector('.quote-track');
  const slides = [...track.children];
  const controls = box.querySelector('.quote-controls');
  const count = box.querySelector('.quote-count');
  const pause = box.querySelector('.quote-pause');
  // A copy of the first review at the end lets the last one keep sliding forward.
  const copy = slides[0].cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  track.append(copy);
  let at = 0;
  let playing = !calm.matches;
  let waited = 0;
  let onScreen = false;
  let settle;
  let sliding = 0; // when the current slide began, so a slow one isn't mistaken for a swipe
  const jump = (n, behavior) => track.scrollTo({ left: n * track.clientWidth, behavior });
  const go = (step) => {
    waited = 0;
    if (at === slides.length) { at = 0; jump(0, 'instant'); }
    if (at + step < 0) { at = slides.length; jump(at, 'instant'); }
    at += step;
    sliding = Date.now();
    jump(at, calm.matches ? 'instant' : 'smooth');
    count.textContent = `${at % slides.length + 1} of ${slides.length}`;
  };
  const play = (on) => { playing = on; waited = 0; pause.textContent = on ? 'Pause' : 'Play'; };
  track.addEventListener('scroll', () => {
    clearTimeout(settle);
    settle = setTimeout(function rest() {
      const place = track.scrollLeft / track.clientWidth;
      if (Math.abs(place - at) > 0.02 && Date.now() - sliding < 1500) { settle = setTimeout(rest, 150); return; }
      at = Math.round(place);
      if (at === slides.length) { at = 0; jump(0, 'instant'); }
      count.textContent = `${at + 1} of ${slides.length}`;
    }, 150);
  }, { passive: true });
  addEventListener('resize', () => jump(at, 'instant'));
  controls.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (button === pause) play(!playing);
    else if (button) { play(false); go(Number(button.dataset.step)); }
  });
  track.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) { e.preventDefault(); play(false); go(step); }
  });
  track.addEventListener('touchmove', () => { sliding = 0; play(false); }, { passive: true });
  track.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { sliding = 0; play(false); } }, { passive: true });
  if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }, { threshold: 0.5 }).observe(track);
  setInterval(() => {
    if (!playing || !onScreen || document.hidden || track.matches(':hover') || box.querySelector(':focus-visible')) return;
    waited += 0.25;
    // Time to read it: longer reviews stay longer.
    if (waited >= Math.max(6, 2 + slides[at % slides.length].dataset.words * 0.25)) go(1);
  }, 250);
  play(playing);
  controls.hidden = false;
}

// Things below the screen rise into place as they arrive.
if (!calm.matches && 'IntersectionObserver' in window) {
  // The huge top margin counts anything already scrolled past, so a fast flick can't skip it.
  const arrive = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      arrive.unobserve(target);
      target.classList.add('seen');
      target.classList.remove('wait');
    }
  }, { rootMargin: '100000px 0px -8% 0px' });
  for (const el of document.querySelectorAll('.section h2, .split-copy > :not(h2), .callout-inner > *, .slant, .card, .features > div, .quotes, .person, .steps li, .price-group')) {
    if (el.closest('.climb') || el.getBoundingClientRect().top < innerHeight) continue;
    el.classList.add('wait');
    arrive.observe(el);
  }
}

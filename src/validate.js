// The rules content must meet before it can be saved or published.
// Used by the editor's server (worker/), the build and the tests.

import { findThemeProblem } from './themes.js';

const RESERVED = new Set(['admin', 'images', 'fonts', 'home', 'login']);
const isText = (v) => typeof v === 'string';

/** Returns a plain-language problem, or null when the content is fine. */
export function findProblem(content) {
  if (!content || typeof content !== 'object') return 'The content is empty.';
  const { site, pages, classGroups, instructors } = content;
  if (!site || typeof site !== 'object') return 'The site settings are missing.';
  for (const key of ['name', 'email', 'phone', 'momenceId', 'mapLink', 'logo']) if (!isText(site[key])) return `Site settings: "${key}" is missing.`;
  for (const key of ['address', 'social', 'menu', 'footerLinks']) if (!Array.isArray(site[key])) return `Site settings: "${key}" is missing.`;
  if (!site.menuButton || typeof site.menuButton !== 'object') return 'The menu button is missing.';
  if (!/^\d+$/.test(site.momenceId)) return 'The Momence ID should be a number, like 235677.';
  if (!Array.isArray(pages) || !Array.isArray(classGroups) || !Array.isArray(instructors)) return 'Part of the content is missing.';
  const themeProblem = findThemeProblem(site.theme);
  if (themeProblem) return themeProblem;
  if (site.badges !== undefined && !Array.isArray(site.badges)) return 'The footer badges are missing.';
  const slugs = new Set();
  for (const page of pages) {
    if (!isText(page?.title) || !page.title.trim()) return 'Every page needs a title.';
    if (!isText(page.slug) || !/^([a-z0-9]+(-[a-z0-9]+)*)?$/.test(page.slug)) return `The web address for "${page.title}" can only use lowercase letters, numbers and dashes.`;
    if (RESERVED.has(page.slug)) return `"/${page.slug}" is used by the site itself. Choose another web address for "${page.title}".`;
    if (slugs.has(page.slug)) return `Two pages use the web address "/${page.slug}". Each page needs its own.`;
    if (!Array.isArray(page.sections)) return `"${page.title}" has no sections.`;
    slugs.add(page.slug);
  }
  if (!slugs.has('')) return 'The home page is missing.';
  if (pages.find((p) => p.slug === '').hidden) return 'The home page can’t be hidden.';
  for (const g of classGroups) if (!isText(g?.name) || !g.name.trim()) return 'Every class type needs a name.';
  for (const p of instructors) if (!isText(p?.name) || !p.name.trim()) return 'Every instructor needs a name.';
  return null;
}

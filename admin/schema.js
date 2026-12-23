// What the editor shows for each kind of content.
// Field types: text, rich, plain, toggle, choice, number, date, monthday, theme, image, link, checks, lines, list

const heading = { key: 'heading', label: 'Heading', type: 'text' };
const text = { key: 'text', label: 'Text', type: 'rich' };
const link = { key: 'href', label: 'Goes to', type: 'link' };
const image = (more = {}) => ({ key: 'image', alt: 'imageAlt', label: 'Photo', type: 'image', ...more });
const threeSizes = [['small', 'Smaller'], ['', 'Normal'], ['large', 'Larger']];
const noText = ['photo', 'schedule', 'appointments', 'classList', 'instructorList'];
/** The "Size and spacing" choices that make sense for a kind of section. */
export const sizeFields = (type) => [
  !noText.includes(type) && { key: 'textSize', label: 'Text', type: 'choice', options: threeSizes },
  ['hero', 'split', 'cards', 'steps', 'photo'].includes(type) && { key: 'photoSize', label: type === 'cards' || type === 'steps' ? 'Photos' : 'Photo', type: 'choice', options: threeSizes },
  !['poster', 'schedule'].includes(type) && { key: 'space', label: 'Space above and below', type: 'choice', options: [['small', 'Less'], ['', 'Normal'], ['large', 'More']] },
].filter(Boolean);
const buttons = {
  key: 'buttons', label: 'Buttons', type: 'list', item: 'button', title: 'label',
  blank: { label: 'New button', href: '/book-a-class', style: 'primary' },
  fields: [
    { key: 'label', label: 'Button text', type: 'text' }, link,
    { key: 'style', label: 'Look', type: 'choice', options: [['primary', 'Solid'], ['secondary', 'Outline']] },
  ],
};

const tone = { key: 'tone', label: 'Background', type: 'choice', options: [['', 'Plain'], ['blush', 'Pale'], ['peach', 'Soft color'], ['red', 'Strong color'], ['black', 'Dark']] };

export const sectionKinds = {
  poster: { name: 'Big opening with a cut-out photo', fields: [heading, text, buttons, image()], note: 'This looks best with a photo that has its background removed, saved as a PNG. On an iPhone, press and hold the person in a photo to lift them out.', blank: { heading: 'New headline', text: '', buttons: [], image: '', imageAlt: '' } },
  hero: { name: 'Big photo and headline', fields: [heading, text, buttons, image({ focus: 'imageFocus' })], blank: { heading: 'New headline', text: '', buttons: [], image: '', imageAlt: '', imageFocus: '50% 50%' } },
  intro: { name: 'Page title', fields: [heading, text, buttons], blank: { heading: 'New title', text: '', buttons: [] } },
  text: { name: 'Text', fields: [heading, text, tone], blank: { heading: 'New heading', text: 'Write something here.' } },
  split: { name: 'Text beside a photo', fields: [heading, text, buttons, image({ focus: 'imageFocus' }), { key: 'imageSide', label: 'Photo side', type: 'choice', options: [['right', 'Right'], ['left', 'Left']] }, { key: 'wholeImage', label: 'Show the whole photo without cropping', type: 'toggle' }, tone], blank: { heading: 'New heading', text: 'Write something here.', buttons: [], image: '', imageAlt: '', imageFocus: '50% 50%', imageSide: 'right', wholeImage: false } },
  cards: { name: 'Photo cards', fields: [heading, text, { key: 'cards', label: 'Cards', type: 'list', item: 'card', title: 'title', blank: { title: 'New card', text: '', image: '', imageAlt: '', href: '/classes' }, fields: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'Text', type: 'plain' }, image(), link] }, tone], blank: { heading: 'New heading', text: '', cards: [] } },
  features: { name: 'Short points in columns', fields: [heading, text, { key: 'items', label: 'Points', type: 'list', item: 'point', title: 'title', blank: { title: 'New point', text: '' }, fields: [{ key: 'title', label: 'Title', type: 'text' }, text] }, tone], blank: { heading: 'New heading', text: '', items: [{ title: 'New point', text: '' }] } },
  callout: { name: 'Highlighted strip', fields: [heading, text, buttons, tone], blank: { heading: 'New heading', text: '', buttons: [], tone: 'blush' } },
  start: { name: 'New here? steps', fields: [heading, text, buttons, { key: 'items', label: 'Steps (three fit best)', type: 'list', item: 'step', title: 'title', blank: { title: 'New step', text: '', href: '/classes' }, fields: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'One short line', type: 'plain' }, link] }, tone], blank: { heading: 'New here?', text: '', buttons: [], items: [{ title: 'New step', text: '', href: '/classes' }], tone: 'blush' } },
  height: { name: 'Pole height drawing', fields: [heading, text, { key: 'poleFeet', label: 'Pole height in feet', type: 'number' }, { key: 'markerFeet', label: 'Comparison height in feet', type: 'number' }, { key: 'markerLabel', label: 'Comparison label', type: 'text' }, { key: 'specs', label: 'Facts', type: 'list', item: 'fact', title: 'label', blank: { value: '1', label: 'New fact' }, fields: [{ key: 'value', label: 'Number', type: 'text' }, { key: 'label', label: 'What it is', type: 'text' }] }, buttons, tone], blank: { heading: 'New heading', text: '', poleFeet: 14.5, markerFeet: 5.5, markerLabel: 'Most of us', specs: [], buttons: [] } },
  steps: { name: 'Picture steps', fields: [heading, text, { key: 'steps', label: 'Steps', type: 'list', item: 'step', title: 'text', blank: { image: '', imageAlt: '', text: 'New step' }, fields: [image(), { key: 'text', label: 'Instruction', type: 'plain' }] }], blank: { heading: 'New heading', text: '', steps: [] } },
  photo: { name: 'Wide photo', fields: [image(), { key: 'caption', label: 'Caption', type: 'text' }], blank: { image: '', imageAlt: '', caption: '' } },
  quote: { name: 'Student reviews', fields: [{ key: 'quotes', label: 'Reviews (two or more take turns)', type: 'list', item: 'review', title: 'name', blank: { text: 'What they said.', name: 'New review' }, fields: [{ key: 'text', label: 'Review (quotation marks are added for you)', type: 'plain' }, { key: 'name', label: 'Who said it', type: 'text' }] }, tone], blank: { quotes: [{ text: 'What they said.', name: '' }] } },
  prices: { name: 'Price list', fields: [heading, text, { key: 'groups', label: 'Price groups', type: 'list', item: 'price group', title: 'name', blank: { name: 'New group', note: '', rows: [] }, fields: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'rows', label: 'Prices', type: 'list', item: 'price', title: 'name', blank: { name: 'New item', price: '$0' }, fields: [{ key: 'name', label: 'Item', type: 'text' }, { key: 'price', label: 'Price', type: 'text' }] }, { key: 'note', label: 'Small print', type: 'plain' }] }], blank: { heading: 'Prices', text: '', groups: [] } },
  faqs: { name: 'Questions and answers', fields: [heading, { key: 'items', label: 'Questions', type: 'list', item: 'question', title: 'q', blank: { q: 'New question?', a: '' }, fields: [{ key: 'q', label: 'Question', type: 'text' }, { key: 'a', label: 'Answer', type: 'rich' }] }], blank: { heading: 'Questions', items: [] } },
  week: { name: 'Curriculum week', fields: [heading, text, tone], note: 'This updates itself every day. Change the dates under Settings, Curriculum calendar.', blank: { heading: 'What week are we on?', text: '' } },
  schedule: { name: 'Momence class schedule', fields: [heading, text], note: 'Classes, times and prices in the schedule come from Momence. Change them there.', blank: { heading: '', text: '' } },
  appointments: { name: 'Momence appointment calendar', fields: [heading, text, { key: 'boardId', label: 'Momence board number (blank shows every appointment type)', type: 'text' }], blank: { heading: 'Book an appointment', text: '', boardId: '' } },
  contact: { name: 'Address, email and phone', fields: [heading, text], note: 'The address, email, phone and social links come from Settings.', blank: { heading: 'Get in touch', text: '' } },
  classList: { name: 'All classes', fields: [], note: 'This shows everything under Classes in the menu on the left.', blank: {} },
  instructorList: { name: 'All instructors', fields: [], note: 'This shows everyone under Instructors in the menu on the left.', blank: {} },
};

export const classGroup = {
  blank: { id: '', name: 'New class type', tab: '', intro: '', image: '', imageAlt: '', classes: [] },
  fields: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'tab', label: 'Tab on the Classes page (class types with the same tab name share it)', type: 'text' },
    { key: 'intro', label: 'Introduction', type: 'rich' },
    { key: 'classes', label: 'Classes', type: 'list', item: 'class', title: 'name', blank: { name: 'New class', level: '', text: '' }, fields: [
      { key: 'name', label: 'Class name', type: 'text' }, { key: 'level', label: 'Level', type: 'text' }, { key: 'text', label: 'Description', type: 'rich' }] },
    image(),
  ],
};

export const instructor = {
  blank: { id: '', name: 'New instructor', role: '', groups: ['Pole'], classes: '', photo: '', photoAlt: '', photoFocus: '50% 30%', bio: '', credentials: '', hidden: false },
  fields: [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'role', label: 'Role, such as Owner (optional)', type: 'text' },
    { key: 'photo', alt: 'photoAlt', focus: 'photoFocus', label: 'Photo', type: 'image' },
    { key: 'classes', label: 'Classes they teach', type: 'plain' },
    { key: 'groups', label: 'Show under', type: 'checks', options: ['Pole', 'Aerial', 'Flexibility'] },
    { key: 'bio', label: 'Bio', type: 'rich' },
    { key: 'credentials', label: 'Certifications and awards', type: 'rich' },
    { key: 'hidden', label: 'Hide from the website', type: 'toggle' },
  ],
};

const menuLink = { type: 'list', item: 'link', title: 'label', blank: { label: 'New link', href: '/' }, fields: [{ key: 'label', label: 'Text', type: 'text' }, link] };

export const season = { key: 'seasons', label: 'Holidays and seasons', type: 'list', item: 'season', title: 'name', describe: (s) => `${s.name || 'Season'}: ${s.on ? 'on' : 'off'}, ${[s.from, s.to].map((d) => new Date(`2000-${d}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })).join(' to ')}`, blank: { name: 'New season', on: false, theme: 'chrome', from: '01-01', to: '01-31' }, fields: [
  { key: 'on', label: 'Turn on by itself every year on these dates', type: 'toggle' },
  { key: 'name', label: 'Name (not shown on the website)', type: 'text' },
  { key: 'theme', label: 'Theme', type: 'theme' },
  { key: 'from', label: 'First day', type: 'monthday' }, { key: 'to', label: 'Last day', type: 'monthday' }] };

export const settings = [
  { id: 'theme', name: 'Theme' }, // drawn by themeForm in admin.js
  { id: 'announcement', name: 'Announcement bar', at: 'announcement', fields: [
    { key: 'show', label: 'Show the announcement', type: 'toggle' },
    { key: 'text', label: 'Message', type: 'text' },
    { key: 'label', label: 'Link text', type: 'text' }, link,
    { key: 'until', label: 'Last day to show it (blank keeps it up)', type: 'date' },
    { key: 'tone', label: 'Background', type: 'choice', options: [['', 'Match the theme'], ['blush', 'Pale'], ['peach', 'Soft color'], ['red', 'Strong color'], ['black', 'Dark'], ['custom', 'My own color']] },
    { key: 'color', label: 'My own color (the text switches between dark and light so it’s readable)', type: 'color', start: '#f3c5bb', when: (a) => a.tone === 'custom' },
    { key: 'size', label: 'Size', type: 'choice', options: [['small', 'Slim'], ['', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']] }] },
  { id: 'curriculum', name: 'Curriculum calendar', at: 'curriculum',
    note: 'The website works out the week from these dates. Each weekday keeps its own count and skips days off, so if you close on a Monday, Mondays run a week behind from then on.',
    fields: [
      { key: 'through', label: 'Calendar is complete through (the week is hidden after this date)', type: 'date' },
      { key: 'quarters', label: 'Quarters', type: 'list', item: 'quarter', title: 'name', blank: { name: 'New quarter', start: '', weeks: 12 }, fields: [
        { key: 'name', label: 'Name (not shown on the page)', type: 'text' }, { key: 'start', label: 'First day of Week 1', type: 'date' }, { key: 'weeks', label: 'Weeks of curriculum', type: 'number' }] },
      { key: 'daysOff', label: 'Days off', type: 'list', item: 'day off', title: 'reason', blank: { reason: 'New day off', kind: 'Closed', from: '', to: '' }, fields: [
        { key: 'reason', label: 'Reason (not shown on the page)', type: 'text' },
        { key: 'kind', label: 'What happens', type: 'choice', options: [['Closed', 'Closed'], ['No curriculum', 'Open, no curriculum classes'], ['Drop-in', 'Drop-in']] },
        { key: 'from', label: 'First day', type: 'date' }, { key: 'to', label: 'Last day (blank for one day)', type: 'date' }] },
      { key: 'fixes', label: 'Corrections, for when a day isn’t on the week shown', type: 'list', item: 'correction', title: 'date', blank: { date: '', week: 1 }, fields: [
        { key: 'date', label: 'Date', type: 'date' }, { key: 'week', label: 'Week that day is on (that weekday keeps counting from here)', type: 'number' }] }] },
  { id: 'menu', name: 'Menu and footer links', fields: [
    { key: 'menu', label: 'Main menu', ...menuLink },
    { key: 'menuButton', label: 'Menu button', type: 'group', fields: [{ key: 'label', label: 'Text', type: 'text' }, link] },
    { key: 'footerLinks', label: 'Footer links (also in the phone menu)', ...menuLink }] },
  { id: 'contact', name: 'Contact details', fields: [
    { key: 'address', label: 'Address, one line per row', type: 'lines' },
    { key: 'mapLink', label: 'Google Maps link', type: 'text' },
    { key: 'email', label: 'Email', type: 'text' },
    { key: 'phone', label: 'Phone', type: 'text' },
    { key: 'social', label: 'Social links', ...menuLink }] },
  { id: 'badges', name: 'Footer badges', fields: [
    { key: 'badges', label: 'Badges', type: 'list', item: 'badge', title: 'label', blank: { label: 'New badge', icon: 'none', image: '' }, fields: [
      { key: 'label', label: 'Words', type: 'text' },
      { key: 'icon', label: 'Icon', type: 'choice', options: [['none', 'Words only'], ['woman', 'Woman symbol'], ['rainbow', 'Rainbow heart'], ['image', 'My own picture']] },
      { key: 'image', label: 'My own picture', type: 'image', when: (b) => b.icon === 'image' }] }] },
  { id: 'studio', name: 'Logo and Momence', fields: [
    { key: 'name', label: 'Studio name', type: 'text' },
    { key: 'logo', label: 'Logo', type: 'image' },
    { key: 'logoSize', label: 'Logo size', type: 'choice', options: threeSizes },
    { key: 'shareImage', label: 'Photo shown when someone shares the site', type: 'image' },
    { key: 'momenceId', label: 'Momence studio number', type: 'text' }] },
];

export const pageFields = [
  { key: 'title', label: 'Page name (shown in browser tabs and Google)', type: 'text' },
  { key: 'description', label: 'Short description for Google', type: 'plain' },
];

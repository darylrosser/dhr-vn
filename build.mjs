// Zero-dependency static build for dhr.vn (terminal edition).
//
//   node build.mjs           build into dist/
//   node build.mjs --serve   build, serve on http://127.0.0.1:4321, rebuild on change
//
// Content lives in content/pages and content/posts as HTML fragments that start
// with a JSON front-matter comment. Templates are the functions below.

import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist');
const SITE = {
  name: 'dhr.vn',
  url: 'https://dhr.vn',
  author: 'Daryl Rosser',
  // The reading shelf (public/reading): a bookcase of covers in plain HTML/CSS.
  readingUrl: '/reading/',
};

// ---------------------------------------------------------------- content

function readFragment(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const m = raw.match(/^<!--\s*([\s\S]*?)\s*-->\s*/);
  if (!m) throw new Error(`${file}: missing JSON front-matter comment`);
  const meta = JSON.parse(m[1]);
  const body = raw.slice(m[0].length).trim();
  return { ...meta, slug: path.basename(file, '.html'), body };
}

function loadDir(dir) {
  const full = path.join(ROOT, 'content', dir);
  return fs.readdirSync(full).filter((f) => f.endsWith('.html')).map((f) => readFragment(path.join(full, f)));
}

const wordCount = (html) => html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
const readMinutes = (html) => Math.max(1, Math.round(wordCount(html) / 230));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripTags = (s) => s.replace(/<[^>]+>/g, '');
const fmtDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// ---------------------------------------------------------------- templates

let assetVersion = '';
const asset = (p) => `/assets/${p}?v=${assetVersion}`;

// My name in the header ("dhr") is the way home, so home isn't in the list.
const NAV = [
  { key: 'blog', href: '/blog/', label: 'Writing' },
  { key: 'reading', href: SITE.readingUrl, label: 'Reading' },
  { key: 'about', href: '/about/', label: 'About' },
  { key: 'contact', href: '/contact/', label: 'Contact' },
];

// Lora for everything you read; JetBrains Mono for code; Share Tech Mono / VT323
// for the workshop's screens, the About case file and the footer band.
const FONTS = '<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,600;1,400&family=Share+Tech+Mono&family=VT323&family=Lora:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Reenie+Beanie&display=swap" rel="stylesheet">';

// Light ("paper") unless you've pressed D for dark (nav.js), which is
// remembered. The old footer switch's setting (dhr-theme) is forgotten. And the
// header's "dhr" writes itself in on the first page of a visit, not on every
// page. Inline, so it's all done before first paint.
// Also measures the scrollbar (--sbw, 0 where scrollbars float over the page):
// home has no scrollbar strip, so it pads by that much to line up with the rest.
const THEME_SNIPPET = `<script>try{var r=document.documentElement,d=document.createElement('div');d.style.cssText='position:absolute;top:-99px;width:60px;height:60px;overflow:scroll';r.appendChild(d);r.style.setProperty('--sbw',d.offsetWidth-d.clientWidth+'px');d.remove();localStorage.removeItem('dhr-theme');document.documentElement.dataset.theme=localStorage.getItem('dhr-look')||'paper';if(!sessionStorage.getItem('dhr-signed')){document.documentElement.classList.add('sign-in');sessionStorage.setItem('dhr-signed','1')}}catch(e){}</script>`;

// three.js for world mode, pinned. Only the home page loads it, and only on demand.
const THREE_VERSION = '0.170.0';
const IMPORT_MAP = `<script type="importmap">${JSON.stringify({ imports: {
  three: `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build/three.module.js`,
  'three/addons/': `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/examples/jsm/`,
} })}</script>`;


// The way out of a page into the warehouse: the bezel around the screen's edge,
// which pulls back on hover to show the room (or the footer's workshop button).
// uplink.js shows it on capable devices.
const BEZEL = `<div class="bezel" aria-hidden="true">
  <div class="bezel-edge" data-edge="top" data-jack-edge></div>
  <div class="bezel-edge" data-edge="right" data-jack-edge></div>
  <div class="bezel-edge" data-edge="bottom" data-jack-edge></div>
  <div class="bezel-edge" data-edge="left" data-jack-edge></div>
</div>`;

// World mode (the warehouse: the bezel round the screen's edge, uplink.js,
// world.js, the Blender scene). On, but nothing of it loads until you ask for
// the way out: Esc twice (uplink.js). The bezel round the screen's edge is not
// used any more.
const WORLD = true;

// `place` = where the page lives in the warehouse (world.js PLACES); none = no world mode.
function head({ title, description, canonical, kind, place = '' }) {
  if (!WORLD) place = '';
  // the homepage is just my name (search results already show the domain);
  // every other page is '<page> | dhr.vn'
  const fullTitle = title ? `${title} | ${SITE.name}` : 'Daryl Rosser';
  return `<!DOCTYPE html>
<html lang="en" data-kind="${kind}"${place ? ` data-place="${place}"` : ''}>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description || '')}">
<link rel="canonical" href="${SITE.url}${canonical}">
<link rel="icon" type="image/svg+xml" href="/images/favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${FONTS}
${THEME_SNIPPET}
${place ? `${IMPORT_MAP}
<script>window.__dhrAssets = ${JSON.stringify({ world: asset('js/world.js') })};</script>
` : ''}<link rel="stylesheet" href="${asset('css/base.css')}">
<link rel="stylesheet" href="${asset('css/reader.css')}">${place ? `
<link rel="stylesheet" href="${asset('css/world.css')}">` : ''}
</head>`;
}

// The site's top bar: "dhr" (home) on the left, the nav on the right, plain
// words. Each one's first letter works as a key (W, R, A, C; H for home;
// nav.js), though no key is shown. D flips light / dark (nav.js too).
// Used by every reader page and injected into the reading shelf (shelfChrome).
// The hoverboard: it hovers under whichever item you're on ("dhr" at home),
// and flies over to the next one when you go somewhere else (hoverboard.js).
const BOARD = `<span class="bar-board" aria-hidden="true"><svg viewBox="0 0 100 34" width="78" height="27"><defs><clipPath id="bar-board-top"><path d="M14 12 Q8 11.8 5 6 Q4.4 4.4 6.4 4.8 Q9.5 6 15 6 L86 6 Q95 6 95 9 Q95 12 86 12 Z"/></clipPath></defs><ellipse class="board-shadow" cx="50" cy="31.5" rx="32" ry="1.8"/><g class="board-float"><g transform="rotate(-2 50 12)"><ellipse class="board-glow" cx="30" cy="21.5" rx="10" ry="3.2"/><ellipse class="board-glow" cx="70" cy="21.5" rx="10" ry="3.2"/><ellipse class="board-pad" cx="30" cy="16.8" rx="9" ry="2.4"/><ellipse class="board-pad" cx="70" cy="16.8" rx="9" ry="2.4"/><ellipse class="board-pad-in" cx="30" cy="17.6" rx="5.5" ry="1.1"/><ellipse class="board-pad-in" cx="70" cy="17.6" rx="5.5" ry="1.1"/><path class="board-rail" d="M5 6 Q8 11.8 14 12 L86 12 Q95 12 95 9 L95 12.6 Q95 15.6 86 15.6 L14 15.6 Q8 15.4 5 9.6 Z"/><path class="board-stripe board-stripe-g" d="M7 9.6 Q9.5 13.4 15 13.6 L86 13.6 Q93 13.6 94.4 11.6"/><path class="board-stripe board-stripe-y" d="M17 14.8 L84 14.8"/><path class="board-deck" d="M14 12 Q8 11.8 5 6 Q4.4 4.4 6.4 4.8 Q9.5 6 15 6 L86 6 Q95 6 95 9 Q95 12 86 12 Z"/><g clip-path="url(#bar-board-top)"><path class="board-zig" d="M8 11 L16 6.8 L24 11.2 L32 6.8 L40 11.2 L48 6.8 L56 11.2 L64 6.8 L72 11.2 L80 6.8 L88 11.2 L96 6.8"/><path class="board-zag" d="M8 12.8 L16 8.4 L24 12.8 L32 8.4 L40 12.8 L48 8.4 L56 12.8 L64 8.4 L72 12.8 L80 8.4 L88 12.8 L96 8.4"/><g class="board-dots"><circle cx="17" cy="10.2" r=".55"/><circle cx="21" cy="8" r=".55"/><circle cx="47" cy="10.4" r=".55"/><circle cx="51" cy="8.2" r=".55"/><circle cx="77" cy="10" r=".55"/><circle cx="81" cy="7.8" r=".55"/><circle cx="89" cy="9.4" r=".55"/></g><path class="board-shine" d="M18 6.9 L32 6.9"/></g><path class="board-edge" d="M14 12 Q8 11.8 5 6 Q4.4 4.4 6.4 4.8 Q9.5 6 15 6 L86 6 Q95 6 95 9 Q95 12 86 12 Z"/></g></g></svg></span>`;

function siteBar({ active, skipTo = '#main' }) {
  const nav = NAV.map((n) => {
    const k = n.label[0];
    return `<a href="${n.href}" data-key="${k.toLowerCase()}" aria-keyshortcuts="${k}"${n.key === active ? ' aria-current="page"' : ''}>${n.label}${n.key === active ? BOARD : ''}</a>`;
  }).join('');
  return `<a class="skip-link" href="${skipTo}">Skip to content</a>
<header class="bar">
  <div class="bar-inner">
    <a class="bar-name" href="/"${active === 'home' ? ' aria-current="page"' : ''} aria-label="${SITE.name}, home" data-key="h" aria-keyshortcuts="H"><span class="bar-sig" aria-hidden="true">dhr</span>${active === 'home' ? BOARD : ''}</a>
    <nav class="bar-nav" aria-label="Main">${nav}</nav>
  </div>
</header>`;
}

function readerShell({ title, description, canonical, active, body, place = '', scripts = '' }) {
  if (!WORLD) place = '';
  return `${head({ title, description, canonical, kind: 'reader', place })}
<body>
${siteBar({ active })}
<main id="main" class="reader">
${body}
</main>
<script src="${asset('js/nav.js')}" defer></script>
<script src="${asset('js/hoverboard.js')}" defer></script>${place ? `
<script src="${asset('js/eye.js')}" defer></script>
<script src="${asset('js/uplink.js')}" defer></script>` : ''}
${scripts}</body>
</html>
`;
}


// Blade Runner-style case file shown above a page's prose (front-matter `dossier`).
function dossierPanel(d) {
  const rows = d.fields.map(([k, v]) => `<div class="dossier-row"><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('\n      ');
  return `<section class="dossier" aria-label="Case file">
  <header class="dossier-head">
    <span>${esc(d.file)}</span>
    <span class="dossier-stamp">${esc(d.stamp)}</span>
  </header>
  <div class="dossier-body">
    <dl class="dossier-fields">
      ${rows}
    </dl>
    <figure class="dossier-scan" aria-hidden="true">
      <pre class="eye" id="eye"></pre>
      <figcaption id="eye-status">Pupil response: nominal</figcaption>
    </figure>
  </div>
  <p class="dossier-verdict">${d.verdict}</p>
</section>`;
}

function pageView(page) {
  return readerShell({
    title: page.title,
    description: page.description,
    canonical: `/${page.slug}/`,
    active: page.nav,
    place: page.slug,
    // About has bugs (src/js/bugs.js) and a before / after slider (about.js);
    // Contact sends its postcard without leaving the page (contact.js)
    scripts: page.slug === 'about' ? `<script src="${asset('js/about.js')}" defer></script>
<script src="${asset('js/bugs.js')}" defer></script>`
      : page.slug === 'contact' ? `<script src="${asset('js/contact.js')}" defer></script>` : '',
    body: `${page.dossier ? dossierPanel(page.dossier) : ''}
<article class="prose${page.class ? ` ${page.class}` : ''}">
  ${page.dossier ? `<p class="kicker">${esc(page.dossier.statement)}</p>` : ''}
  ${page.hideTitle ? `<h1 class="visually-hidden">${page.title}</h1>` : `<h1 style="view-transition-name:t-${page.slug}">${page.title}</h1>`}
  ${page.body}
</article>`,
  });
}

function postView(post) {
  return readerShell({
    title: stripTags(post.title),
    description: post.description,
    canonical: `/blog/${post.slug}/`,
    active: 'blog',
    place: 'blog',
    scripts: post.body.includes('<video') ? `<script src="${asset('js/post-video.js')}" defer></script>` : '',
    body: `<article class="prose">
  <h1 style="view-transition-name:t-${post.slug}">${post.title}</h1>
  <p class="kicker post-meta"><time datetime="${post.date}">${fmtDate(post.date)}</time> <span class="kicker-dim">·</span> ${readMinutes(post.body)} min read</p>
  ${post.body}
  <p class="post-end"><a href="/blog/">← All writing</a></p>
</article>`,
  });
}

// ---------------------------------------------------------------- contents
// The home page and the Writing page list the site like a book's contents:
// numbered rows, a dot leader, and something real on the right (read time,
// book count…). Pointing at a row can peek at what's behind it (peek.js).

const two = (n) => String(n).padStart(2, '0');

function contentsRow({ no, href, title, value = '', sub = '', peek = '', vt = '' }) {
  const external = /^https?:/.test(href);
  return `<li><a class="row" href="${href}"${peek}>
      <span class="row-no">${two(no)}</span><span class="row-title"${vt ? ` style="view-transition-name:${vt}"` : ''}>${title}</span><span class="row-lead" aria-hidden="true"></span><span class="row-value">${value}${external ? ' <span class="row-out" aria-hidden="true">↗</span>' : ''}</span>
      ${sub ? `<span class="row-sub">${sub}</span>` : ''}
    </a></li>`;
}


function postPeek(p) {
  return p.cover ? ` data-peek-img="${p.cover}" data-peek-caption="${esc(stripTags(p.title))}"` : '';
}

function blogIndexView(posts) {
  const rows = posts.map((p, i) => contentsRow({
    no: i + 1,
    href: `/blog/${p.slug}/`,
    title: p.title,
    value: `${readMinutes(p.body)} min`,
    sub: `${p.excerpt ? `<span class="row-excerpt">${p.excerpt}</span>` : ''}<time datetime="${p.date}">${fmtDate(p.date)}</time>`,
    peek: postPeek(p),
    vt: `t-${p.slug}`,
  })).join('\n    ');
  return readerShell({
    title: 'Writing',
    description: 'Writing from Saigon: books, business, and things that seem important at 2am.',
    canonical: '/blog/',
    active: 'blog',
    place: 'blog',
    scripts: `<script src="${asset('js/peek.js')}" defer></script>`,
    body: `<section class="prose">
  <h1>Writing</h1>
  <ol class="toc toc-writing">
    ${rows}
  </ol>
</section>`,
  });
}

// ---------------------------------------------------------------- home

// The homepage's pile of books: every book on the shelf with a cover, newest
// read first (public/reading/data.js, read on every build, so new reads join
// on their own), written to home-pile.json. favourites.js lays my latest reads
// along the foot of the page, as many as fit, the same way every visit.
function shelfBooks() {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/reading/data.js'), 'utf8'), ctx);
  const cover = (b) => {
    const name = b.cover || b.isbn;
    if (!name) return null;
    return fs.existsSync(path.join(ROOT, 'public/reading/covers/thumbs', `${name}.webp`))
      ? `/reading/covers/thumbs/${name}.webp` : `/reading/covers/${name}.jpg`;
  };
  return (ctx.window.booksData || [])
    .filter((b) => cover(b))
    .sort((a, b) => (b.readDate || '').localeCompare(a.readDate || ''))
    .map((b) => ({
      title: b.title, author: b.author || '', rating: b.rating || null, review: b.review || '',
      audio: b.type === 'audio', cover: cover(b), favourite: b.favourite, readDate: b.readDate || '', pages: b.numberOfPages || 0,
      read: b.readDate ? new Date(`${b.readDate}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '',
    }));
}
const forPile = ({ favourite, readDate, ...b }) => b;

function homeView() {
  return readerShell({
    title: '',
    description: 'Daryl Rosser: marketing, digital business, and the occasional ramble. Based in Saigon.',
    canonical: '/',
    active: 'home',
    place: 'home',
    scripts: `<script src="${asset('js/favourites.js')}" defer></script>`,
    body: `<article class="prose home">
  <section class="home-intro">
  <p>I run a marketing agency that occasionally convinces businesses to give us money<sup><a href="#fn1" id="ref1">1</a></sup> in exchange for making them slightly more money. I also write an inordinate amount of code, though "write" is perhaps generous when it's mostly insulting AI agents until they get it right.<sup><a href="#fn2" id="ref2">2</a></sup></p>
  <p>I read a fair bit. Print books, audiobooks, eBooks. <mark><a class="pile-toggle" href="${SITE.readingUrl}">Too many books</a></mark>, if you ask my wife, who has requested I stop buying books until I finish the ones currently occupying three bookshelves, two nightstands, and what used to be the dining room table.</p>
  <p>This is where I write about some of this, and occasionally other things that seem important at 2am.</p>
  </section>

  <section class="footnotes" aria-label="Footnotes">
    <ol>
      <li id="fn1">Currency. A peculiar system where Earth inhabitants exchange actual goods and services for either decorative paper or numerical adjustments to electronic databases. Both parties in these transactions treat this as entirely reasonable. <a href="#ref1" aria-label="Back to reference 1">↩</a></li>
      <li id="fn2">Works surprisingly well. Not sure how well it'll play out when Skynet/AGI hits. <a href="#ref2" aria-label="Back to reference 2">↩</a></li>
    </ol>
  </section>
</article>`,
  });
}

function notFoundView() {
  return readerShell({
    title: 'Not found',
    description: '',
    canonical: '/404/',
    active: '',
    place: 'home',
    body: `<article class="prose">
  <h1>Nothing here.</h1>
  <p>Whatever you were looking for isn't here. It may never have been. <a href="/">Back home</a>.</p>
</article>`,
  });
}

// ---------------------------------------------------------------- reading shelf

// public/reading is hand-written HTML (copied as is). These placeholders in it
// get the site's shared pieces, so the shelf has the same header, theme and
// assets as every other page:
//   <!-- site:head -->     fonts, import map (world mode), shared CSS
//   <!-- site:bar -->      the top bar (siteBar)
//   <!-- site:scripts -->  nav keys, the hoverboard (+ world mode on pages that have a place)
const SHELF_PAGES = [
  { file: 'reading/index.html', place: 'reading', skipTo: '#shelves' },
];

// The shelf's own files are linked by plain names (style.css, data.js…), and
// Cloudflare tells browsers to keep static files for hours. So, like /assets,
// they get ?v=<hash of their contents>: a deploy changes the URL, nobody gets
// a new page with an old stylesheet.
const SHELF_FILES = ['style.css', 'data.js', 'grid.js', 'books.js', 'wrapped.js'];

function shelfVersion() {
  const h = crypto.createHash('sha1');
  for (const f of SHELF_FILES) h.update(f).update(fs.readFileSync(path.join(ROOT, 'public/reading', f)));
  return h.digest('hex').slice(0, 8);
}

function shelfChrome() {
  const v = shelfVersion();
  // grid.js and wrapped.js import books.js: version that URL too, or it could stay cached
  for (const name of ['grid.js', 'wrapped.js']) {
    const file = path.join(DIST, 'reading', name);
    const js = fs.readFileSync(file, 'utf8');
    if (!js.includes("from './books.js'")) throw new Error(`reading/${name} no longer imports './books.js'`);
    fs.writeFileSync(file, js.replace("from './books.js'", `from './books.js?v=${v}'`));
  }

  for (const shelfPage of SHELF_PAGES) {
    const page = { ...shelfPage, place: WORLD && shelfPage.place };
    const file = path.join(DIST, page.file);
    let html = fs.readFileSync(file, 'utf8');
    html = html.replace(/(href|src)="(style\.css|data\.js|grid\.js|wrapped\.js)"/g, `$1="$2?v=${v}"`);
    // no bezel (the way out is Esc, Esc now: uplink.js); no place without world mode
    html = html.replace(/<div class="bezel"[\s\S]*?<\/div>\n<\/div>\n/, '');
    if (!WORLD) html = html.replace(/ data-place="[^"]*"/, '');
    const headBits = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${FONTS}
${THEME_SNIPPET}
${page.place ? `${IMPORT_MAP}
<script>window.__dhrAssets = ${JSON.stringify({ world: asset('js/world.js') })};</script>` : ''}
<link rel="stylesheet" href="${asset('css/base.css')}">
<link rel="stylesheet" href="${asset('css/reader.css')}">
${page.place ? `<link rel="stylesheet" href="${asset('css/world.css')}">` : ''}`;
    const bar = siteBar({ active: 'reading', skipTo: page.skipTo });
    const scripts = `<script src="${asset('js/nav.js')}" defer></script>
<script src="${asset('js/hoverboard.js')}" defer></script>${page.place ? `
<script src="${asset('js/eye.js')}" defer></script>
<script src="${asset('js/uplink.js')}" defer></script>` : ''}`;
    for (const [marker, value] of [['<!-- site:head -->', headBits], ['<!-- site:bar -->', bar], ['<!-- site:scripts -->', scripts]]) {
      if (!html.includes(marker)) throw new Error(`${page.file} is missing ${marker}`);
      html = html.replace(marker, value);
    }
    fs.writeFileSync(file, html);
  }
}

// ---------------------------------------------------------------- build

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    entry.isDirectory() ? copyDir(a, b) : fs.copyFileSync(a, b);
  }
}

function hashDir(dir) {
  const h = crypto.createHash('sha1');
  for (const f of fs.readdirSync(dir, { recursive: true }).sort()) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isFile()) h.update(f).update(fs.readFileSync(full));
  }
  return h.digest('hex').slice(0, 8);
}

function out(rel, html) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

// ---------------------------------------------------------------- F1 timing screen
// The warehouse's F1 screen shows the last real race: the top eight and their
// gaps, fetched from Jolpica (the Ergast API's successor) when the site builds
// and written to /f1.json. No result (offline, API down): no file, and the
// screen falls back to a made-up grid.
let f1Result = null;

async function fetchF1() {
  try {
    const res = await fetch('https://api.jolpi.ca/ergast/f1/current/last/results.json', { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const race = (await res.json()).MRData.RaceTable.Races[0];
    if (!race) throw new Error('no race yet this season');
    const leaderLaps = Number(race.Results[0].laps);
    return {
      race: race.raceName.replace(/Grand Prix$/i, 'GP').toUpperCase(),
      date: race.date,
      rows: race.Results.slice(0, 8).map((r, i) => {
        const laps = leaderLaps - Number(r.laps);
        const gap = i === 0 ? 'WINNER'
          : r.Time && r.status === 'Finished' ? r.Time.time
          : laps > 0 && /lap/i.test(r.status) ? `+${laps} LAP${laps > 1 ? 'S' : ''}`
          : r.Time ? r.Time.time : r.status.toUpperCase();
        return { code: r.Driver.code || r.Driver.familyName.slice(0, 3).toUpperCase(), gap };
      }),
    };
  } catch (e) {
    console.warn(`F1 screen: no race result (${e.message}), using the made-up grid`);
    return null;
  }
}

export function build() {
  const t0 = Date.now();
  fs.rmSync(DIST, { recursive: true, force: true });
  copyDir(path.join(ROOT, 'public'), DIST);
  copyDir(path.join(ROOT, 'src'), path.join(DIST, 'assets'));
  assetVersion = hashDir(path.join(ROOT, 'src'));

  const pages = loadDir('pages');
  const posts = loadDir('posts').filter((p) => !p.draft).sort((a, b) => b.date.localeCompare(a.date));

  out('index.html', homeView());
  out('home-pile.json', JSON.stringify(shelfBooks().map(forPile)));
  out('blog/index.html', blogIndexView(posts));
  for (const p of posts) out(`blog/${p.slug}/index.html`, postView(p));
  for (const p of pages) out(`${p.slug}/index.html`, pageView(p));
  out('404.html', notFoundView());
  out('site.json', JSON.stringify({
    posts: posts.map((p) => ({ slug: p.slug, title: stripTags(p.title), date: p.date, minutes: readMinutes(p.body) })),
    readingUrl: SITE.readingUrl,
  }));
  shelfChrome();
  if (f1Result) out('f1.json', JSON.stringify(f1Result));

  console.log(`built ${posts.length} posts, ${pages.length} pages in ${Date.now() - t0} ms`);
}

// ---------------------------------------------------------------- dev server

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.avif': 'image/avif', '.woff2': 'font/woff2', '.otf': 'font/otf', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.mp4': 'video/mp4' };

// /api/hockey (the broom hockey top 10): on Netlify it's a function
// (netlify/functions/hockey.mjs) over a Blobs store; here the same code runs
// over a stand-in kept in memory, so it starts empty each time the server does.
const hockeyStore = (() => {
  let saved = null, n = 0;
  return {
    load: async () => saved && { data: structuredClone(saved.data), etag: saved.etag },
    save: async (data, etag) => {
      if ((saved?.etag) !== etag) return false;
      saved = { data: structuredClone(data), etag: String(++n) };
      return true;
    },
  };
})();
async function hockey(req, res) {
  const { handle } = await import('./netlify/hockey-board.mjs');
  let body = '';
  for await (const chunk of req) body += chunk;
  const out = await handle(new Request(`http://x${req.url}`, { method: req.method, body: req.method === 'POST' ? body : undefined }), hockeyStore);
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(await out.text());
}

function serve(port = 4321) {
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/api/hockey') return hockey(req, res).catch((e) => { console.error(e); res.writeHead(500).end(); });
    let file = path.join(DIST, p);
    if (!file.startsWith(DIST)) return res.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    else if (!fs.existsSync(file) && fs.existsSync(`${file}.html`)) file = `${file}.html`; // like Netlify's pretty URLs
    else if (!fs.existsSync(file) && fs.existsSync(path.join(DIST, p, 'index.html'))) {
      return res.writeHead(301, { Location: `${p}/` }).end();
    }
    if (!fs.existsSync(file)) {
      res.writeHead(404, { 'Content-Type': TYPES['.html'] });
      return res.end(fs.readFileSync(path.join(DIST, '404.html')));
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', () => console.log(`serving http://127.0.0.1:${port}`));

  let timer;
  for (const dir of ['content', 'src', 'public']) {
    fs.watch(path.join(ROOT, dir), { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => { try { build(); } catch (e) { console.error(e.message); } }, 80);
    });
  }
  fs.watch(path.join(ROOT, 'build.mjs'), () => console.log('build.mjs changed: restart the server to pick it up'));
}

f1Result = await fetchF1();
build();
if (process.argv.includes('--serve')) serve(Number(process.env.PORT) || 4321);

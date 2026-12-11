// Zero-dependency static build for dhr.vn (terminal edition).
//
//   node build.mjs           build into dist/
//   node build.mjs --serve   build, serve on http://127.0.0.1:4321, rebuild on change
//
// Content lives in content/pages and content/posts as HTML fragments that start
// with a JSON front-matter comment. Templates are the functions below.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import vm from 'node:vm';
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

// My name in the header is the way home, so home is only in the footer's list.
const NAV = [
  { key: 'blog', href: '/blog/', label: 'Writing' },
  { key: 'reading', href: SITE.readingUrl, label: 'Reading' },
  { key: 'about', href: '/about/', label: 'About' },
  { key: 'contact', href: '/contact/', label: 'Contact' },
];

// Lora for everything you read; JetBrains Mono for code; Share Tech Mono / VT323
// for the workshop's screens, the About case file and the footer band.
const FONTS = '<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,600;1,400&family=Share+Tech+Mono&family=VT323&family=Lora:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&display=swap" rel="stylesheet">';

// Inline so the saved theme applies before first paint (no flash).
const THEME_SNIPPET = `<script>try{var t=localStorage.getItem('dhr-theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>`;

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

// `place` = where the page lives in the warehouse (world.js PLACES); none = no world mode.
function head({ title, description, canonical, kind, place = '' }) {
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
${IMPORT_MAP}
<script>window.__dhrAssets = ${JSON.stringify({ world: asset('js/world.js') })};</script>
<link rel="stylesheet" href="${asset('css/base.css')}">
<link rel="stylesheet" href="${asset('css/reader.css')}">
<link rel="stylesheet" href="${asset('css/world.css')}">
</head>`;
}

// The site's top bar: my name (home) and the nav. Light / dark follows the
// browser; the switch to override it is in the footer.
// Used by every reader page and injected into the reading shelf (shelfChrome).
function siteBar({ active, skipTo = '#main' }) {
  const nav = NAV.map((n) => `<a href="${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${n.label}</a>`).join('');
  return `<a class="skip-link" href="${skipTo}">Skip to content</a>
<header class="bar">
  <div class="bar-inner">
    <a class="bar-name" href="/"${active === 'home' ? ' aria-current="page"' : ''}>${SITE.name}</a>
    <nav class="bar-nav" aria-label="Main">${nav}</nav>
  </div>
</header>`;
}

function readerShell({ title, description, canonical, active, body, place = '', scripts = '' }) {
  return `${head({ title, description, canonical, kind: 'reader', place })}
<body>
${place ? BEZEL : ''}
${siteBar({ active })}
<main id="main" class="reader">
${body}
</main>
${footer()}
<script src="${asset('js/theme.js')}" defer></script>
<script src="${asset('js/eye.js')}" defer></script>
<script src="${asset('js/uplink.js')}" defer></script>
${scripts}</body>
</html>
`;
}

function footer() {
  return `<footer class="foot">
  <div class="foot-marquee" aria-hidden="true"><div class="foot-marquee-track">${'<span>YOU ARE BUGS.</span>'.repeat(16)}</div></div>
  <div class="foot-inner">
    <nav class="foot-nav" aria-label="Footer"><a href="/">Home</a>${NAV.map((n) => `<a href="${n.href}">${n.label}</a>`).join('')}</nav>
    <p class="foot-meta">© ${new Date().getFullYear()} Daryl Rosser, Saigon</p>
    <div class="foot-switches">
      <button type="button" class="theme-toggle"><span class="theme-toggle-icon" aria-hidden="true"></span><span class="theme-toggle-label">Light / dark</span></button>
      <button type="button" class="foot-jack" data-jack hidden>Step into the workshop<span class="jack-state visually-hidden"></span></button>
    </div>
    <div class="foot-badges">
      <img src="/images/badges/aol-sucks.gif" alt="AOL Sucks" width="88" height="31">
      <img src="/images/badges/mac-made.gif" alt="Made on a Mac" width="88" height="31">
      <img src="/images/badges/valid-xhtml.gif" alt="Valid XHTML" width="88" height="31">
      <img src="/images/badges/claude-powered.gif" alt="Claude Powered" width="88" height="31">
    </div>
  </div>
</footer>`;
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
    body: `${page.dossier ? dossierPanel(page.dossier) : ''}
<article class="prose">
  ${page.dossier ? `<p class="kicker">${esc(page.dossier.statement)}</p>` : ''}
  <h1 style="view-transition-name:t-${page.slug}">${page.title}</h1>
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
  <p class="kicker"><time datetime="${post.date}">${fmtDate(post.date)}</time> <span class="kicker-dim">·</span> ${readMinutes(post.body)} min read</p>
  <h1 style="view-transition-name:t-${post.slug}">${post.title}</h1>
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

const monthYear = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayMonth = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

function postPeek(p) {
  return p.cover ? ` data-peek-img="${p.cover}" data-peek-caption="${esc(stripTags(p.title))}"` : '';
}

// The shelf's data (public/reading/data.js), read at build time.
function shelfStats() {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public/reading/data.js'), 'utf8'), ctx);
  const all = (ctx.window.booksData || []).filter((b) => b.readDate).sort((a, b) => b.readDate.localeCompare(a.readDate));
  const year = all.length ? all[0].readDate.slice(0, 4) : '';
  const thisYear = all.filter((b) => b.readDate.startsWith(year));
  const thumb = (b) => {
    const name = b.cover || b.isbn;
    if (!name) return null;
    return fs.existsSync(path.join(ROOT, 'public/reading/covers/thumbs', `${name}.webp`))
      ? `/reading/covers/thumbs/${name}.webp` : `/reading/covers/${name}.jpg`;
  };
  return {
    year,
    count: thisYear.length,
    print: thisYear.filter((b) => b.type !== 'audio').length,
    audio: thisYear.filter((b) => b.type === 'audio').length,
    latest: all[0],
    lastDate: all[0]?.readDate,
    // This year's books, oldest first, as spines for the homepage shelf.
    spines: thisYear.slice().reverse().map((b) => ({
      id: String(b.id), title: b.title, author: b.author || '', src: thumb(b), audio: b.type === 'audio',
      pages: b.numberOfPages || 0, month: monthYear(b.readDate).split(' ')[0],
    })),
    covers: all.slice(0, 3).map((b) => ({ src: thumb(b), audio: b.type === 'audio' })).filter((c) => c.src),
  };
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
  <p class="kicker">${posts.length} ${posts.length === 1 ? 'post' : 'posts'}, newest first</p>
  <h1>Writing</h1>
  <ol class="toc toc-writing">
    ${rows}
  </ol>
</section>`,
  });
}

// ---------------------------------------------------------------- home

function homeView(posts, pages) {
  const shelf = shelfStats();
  const page = Object.fromEntries(pages.map((p) => [p.slug, p]));
  let n = 0;
  const writing = posts.map((p) => contentsRow({
    no: ++n,
    href: `/blog/${p.slug}/`,
    title: p.title,
    value: `${readMinutes(p.body)} min`,
    sub: monthYear(p.date),
    peek: postPeek(p),
    vt: `t-${p.slug}`,
  })).join('\n      ');
  const covers = shelf.covers.map((c) => `${c.src}${c.audio ? '#audio' : ''}`).join(',');
  const reading = [
    contentsRow({
      no: ++n,
      href: SITE.readingUrl,
      title: 'The bookshelf',
      value: `${shelf.count} books`,
      sub: `Everything I've read in ${shelf.year}, with a note on each`,
      peek: ` data-peek-covers="${covers}" data-peek-caption="Latest: ${esc(shelf.latest.title)}, ${esc(shelf.latest.author)}"`,
    }),
    contentsRow({ no: ++n, href: '/reading/stats', title: 'Reading stats', value: `${shelf.print} print · ${shelf.audio} audio` }),
  ].join('\n      ');
  const me = [
    contentsRow({ no: ++n, href: '/about/', title: 'About', value: page.about?.contents || '', vt: 't-about' }),
    contentsRow({ no: ++n, href: '/contact/', title: 'Get in touch', value: page.contact?.contents || '', vt: 't-contact' }),
  ].join('\n      ');
  const businesses = [
    ['https://logeix.com', 'Logeix', 'SEO for Shopify stores'],
    ['https://rossercopper.com', 'Rosser &amp; Copper', 'plumbers and HVAC'],
    ['https://blindstyle.co.uk', 'Blindstyle', 'window blinds'],
  ].map(([href, title, value]) => contentsRow({ no: ++n, href, title, value })).join('\n      ');
  // The year's books standing on a shelf: a slice of each cover as its spine,
  // taller for longer books. Hover pulls one out; click opens it on the shelf.
  const spines = shelf.spines.map((b) => {
    const h = b.audio ? 0.35 : Math.min(1, Math.max(0, ((b.pages || 300) - 120) / 480));
    const label = `${esc(b.title)}${b.author ? `, ${esc(b.author)}` : ''}`;
    return `<a class="spine${b.audio ? ' is-audio' : ''}" href="${SITE.readingUrl}#book-${encodeURIComponent(b.id)}" style="--h:${h.toFixed(2)}" data-book="${esc(b.id)}" data-caption="${label}" data-when="${b.month}${b.audio ? ' · audio' : ''}" aria-label="${label}">${b.src ? `<img src="${b.src}" alt="" loading="lazy" decoding="async">` : ''}</a>`;
  }).join('');
  const updated = [posts[0]?.date, shelf.lastDate].filter(Boolean).sort().at(-1);

  return readerShell({
    title: '',
    description: 'Daryl Rosser: marketing, digital business, and the occasional ramble. Based in Saigon.',
    canonical: '/',
    active: 'home',
    place: 'home',
    scripts: `<script src="${asset('js/peek.js')}" defer></script>
<script src="${asset('js/spines.js')}" defer></script>`,
    body: `<article class="prose home">
  <section class="home-intro">
  <p>My name is Daryl. I live in Saigon, which is in Vietnam, which is on Earth, which is in the Milky Way. Which is also a chocolate bar. And choco stars. Man, I miss those things.</p>
  <p>I run a marketing agency that occasionally convinces businesses to give us money<sup><a href="#fn1" id="ref1">1</a></sup> in exchange for making them slightly more money. I also write an inordinate amount of code, though "write" is perhaps generous when it's mostly insulting AI agents until they get it right.<sup><a href="#fn2" id="ref2">2</a></sup></p>
  <p>I read a fair bit. Print books, audiobooks, eBooks. <mark>Too many books</mark>, if you ask my wife, who has requested I stop buying books until I finish the ones currently occupying three bookshelves, two nightstands, and what used to be the dining room table.</p>
  <p>This is where I write about some of this, and occasionally other things that seem important at 2am.</p>
  </section>

  <nav class="contents" aria-labelledby="contents-h">
    <header class="contents-head"><h2 id="contents-h">Contents</h2>${updated ? `<span>Updated ${dayMonth(updated)}</span>` : ''}</header>
    <p class="toc-part">Writing</p>
    <ol class="toc">
      ${writing}
    </ol>
    <p class="toc-part">Reading</p>
    <ol class="toc">
      ${reading}
    </ol>
    <figure class="spines">
      <div class="spines-row">${spines}</div>
      <figcaption class="spines-caption" aria-live="polite"><span class="spines-title">${shelf.count} books so far in ${shelf.year}</span> <span class="spines-when">January on the left, ${dayMonth(shelf.lastDate)} on the right</span></figcaption>
    </figure>
    <p class="toc-part">Me</p>
    <ol class="toc">
      ${me}
    </ol>
    <p class="toc-part">Businesses</p>
    <ol class="toc">
      ${businesses}
    </ol>
  </nav>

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
//   <!-- site:head -->     fonts, saved theme, import map (world mode), shared CSS
//   <!-- site:bar -->      the top bar (siteBar)
//   <!-- site:scripts -->  theme toggle (+ world mode on pages that have a place)
const SHELF_PAGES = [
  { file: 'reading/index.html', place: 'reading', skipTo: '#book-grid' },
  { file: 'reading/stats.html', place: 'reading', skipTo: '#stats-main' },
];

// The shelf's own files are linked by plain names (style.css, data.js…), and
// Cloudflare tells browsers to keep static files for hours. So, like /assets,
// they get ?v=<hash of their contents>: a deploy changes the URL, nobody gets
// a new page with an old stylesheet.
const SHELF_FILES = ['style.css', 'data.js', 'grid.js', 'books.js', 'stats.js'];

function shelfVersion() {
  const h = crypto.createHash('sha1');
  for (const f of SHELF_FILES) h.update(f).update(fs.readFileSync(path.join(ROOT, 'public/reading', f)));
  return h.digest('hex').slice(0, 8);
}

function shelfChrome() {
  const v = shelfVersion();
  // grid.js imports books.js: version that URL too, or it could stay cached
  const gridFile = path.join(DIST, 'reading/grid.js');
  const grid = fs.readFileSync(gridFile, 'utf8');
  if (!grid.includes("from './books.js'")) throw new Error("reading/grid.js no longer imports './books.js'");
  fs.writeFileSync(gridFile, grid.replace("from './books.js'", `from './books.js?v=${v}'`));

  for (const page of SHELF_PAGES) {
    const file = path.join(DIST, page.file);
    let html = fs.readFileSync(file, 'utf8');
    html = html.replace(/(href|src)="(style\.css|data\.js|grid\.js|stats\.js)"/g, `$1="$2?v=${v}"`);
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
    const scripts = `<script src="${asset('js/theme.js')}" defer></script>${page.place ? `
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

  out('index.html', homeView(posts, pages));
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

function serve(port = 4321) {
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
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

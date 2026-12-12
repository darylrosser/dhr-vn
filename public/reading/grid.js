// The reading shelf: the latest year's bookcase, filling the screen (style.css).
// The case is a self-contained widget with its own filter and sort (built per
// year, so other years could get cases later). Covers are small CSS
// "books": back board, a stack of page edges, the cover with a hinge crease
// near the spine. Hover (or a tap, on touch) swings the cover open; on touch
// the notes appear just after, so you see it open first.
import {
  getBooks, parseReadDate, booksForYear, bookMatchesGenreFilter, updateGenreFilterLabels,
  setBookCounter, coverUrl, thumbUrl, escapeHtml, modalEl, fillModal, initModal,
  drawWoodGrain, rotateCanvas90
} from './books.js';

const OPEN_DELAY_MS = 260;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');


let openCell = null;
let openBookId = null;
let openShelf = null;

const shelvesEl = document.getElementById('shelves');
const template = document.getElementById('shelf-template');
const cells = new Map(); // book id -> button (ids are unique across years)

// The wood (drawn in books.js), as repeating tiles shared by every case.
// Drawn at 512px and shown at half size so the grain stays crisp on retina.
function woodTiles() {
  const set = (name, canvas) => canvas.toBlob(blob => {
    if (blob) document.documentElement.style.setProperty(name, 'url(' + URL.createObjectURL(blob) + ')');
  });
  const frame = drawWoodGrain(512, 'frame');
  set('--wood-frame', frame);
  set('--wood-board', rotateCanvas90(frame));
  set('--wood-back', drawWoodGrain(512, 'back'));
}
(window.requestIdleCallback || setTimeout)(woodTiles);

// Thicker books show more page edge when the cover swings open (80–700 pages).
function pageDepth(book) {
  const p = book.numberOfPages || 300;
  return Math.min(1, Math.max(0, (p - 80) / 620)).toFixed(2);
}

function buildCell(book, shelf) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'gbook' + (book.type === 'audio' ? ' is-audio' : '');
  btn.dataset.id = book.id;
  if (book.cover || book.isbn) btn.dataset.cover = book.cover || book.isbn;  // for /reading/#<this>
  btn.setAttribute('aria-label', 'Open notes for ' + book.title + (book.author ? ' by ' + book.author : ''));
  btn.style.setProperty('--depth', pageDepth(book));
  if (book.type === 'audio') btn.style.setProperty('--ar', '1'); // square covers; right size before the image loads

  const url = thumbUrl(book);
  btn.innerHTML =
    '<span class="gb-floor" aria-hidden="true"></span>' +
    '<span class="gbook-3d" aria-hidden="true">' +
      '<span class="gb-back"></span>' +
      '<span class="gb-pages"><span></span><span></span><span></span></span>' +
      '<span class="gb-cover">' +
        (url
          ? '<img src="' + url + '" alt="" loading="lazy" decoding="async" draggable="false">'
          : '<span class="gb-fallback"><b>' + escapeHtml(book.title) + '</b>' + escapeHtml(book.author || '') + '</span>') +
      '</span>' +
      '<span class="gb-spine"></span>' +
      '<span class="gb-light"></span>' +
    '</span>';

  // Only the book itself slides when sorting or filtering; the cubby (wood,
  // floor, shading) stays put as part of the bookcase.
  btn.querySelector('.gbook-3d').style.viewTransitionName = 'gbook-' + String(book.id).replace(/[^\w-]/g, '');

  const img = btn.querySelector('img');
  if (img) {
    const setAspect = () => {
      if (img.naturalWidth && img.naturalHeight) {
        btn.style.setProperty('--ar', (img.naturalWidth / img.naturalHeight).toFixed(4));
        scheduleLayout(); // row heights change as covers arrive
      }
    };
    if (img.complete) setAspect(); else img.addEventListener('load', setAspect, { once: true });
    // no thumbnail yet (a newly added book)? use the full cover; no cover at all? title and author
    img.addEventListener('error', function onError() {
      const full = coverUrl(book);
      if (!img.dataset.full && full) {
        img.dataset.full = '1';
        img.src = full;
        return;
      }
      img.removeEventListener('error', onError);
      img.replaceWith(Object.assign(document.createElement('span'), {
        className: 'gb-fallback',
        innerHTML: '<b>' + escapeHtml(book.title) + '</b>' + escapeHtml(book.author || '')
      }));
    });
  }

  btn.addEventListener('click', () => { if (!btn.classList.contains('is-ghost')) openBook(book, btn, shelf); });
  return btn;
}

// Filtering: on the desktop case, books that don't match fade to ghosts where
// they stand (as on the old 3D shelf), so the case, its empty cubbies and their
// decorations never move. On phones they're hidden and the rest close up, so you
// aren't scrolling past rows of ghosts.
function ghostMode() {
  return innerWidth >= FIT_MIN_WIDTH && innerHeight >= FIT_MIN_HEIGHT;
}
let lastGhostMode = null;

// Some empty cubbies get decorations, as on the old 3D shelf: a few plain
// books, sometimes with a plant, a jar candle or a desk lamp. Random per load,
// with the old shelf's odds and caps.
const DECO_LAYOUTS = [
  'full_books', 'full_books', 'full_books', 'full_books', 'full_books',
  'few_books', 'few_books', 'few_books', 'few_books',
  'books_plant', 'books_candle', 'books_lamp',
  'plant_only', 'candle_only', 'lamp_only'
];
const DECO_MAX = { plant: 4, candle: 2, lamp: 2 };
const rand = (a, b) => a + Math.random() * (b - a);

function spine() {
  // plain neutrals, as the old shelf's looked under its lights: cream, tan, grey-beige
  const el = document.createElement('span');
  el.className = 'deco-spine';
  el.style.setProperty('--w', rand(0.3, 0.6).toFixed(2));
  el.style.setProperty('--h', rand(0.63, 0.92).toFixed(2));
  el.style.setProperty('--c', 'hsl(' + rand(28, 44).toFixed(0) + ' ' + rand(10, 24).toFixed(0) + '% ' + rand(60, 78).toFixed(0) + '%)');
  return el;
}

function decoItem(kind) {
  const el = document.createElement('span');
  if (kind === 'plant') {
    el.className = 'deco-item deco-plant ' + (Math.random() < 0.5 ? 'is-succulent' : 'is-leafy');
    el.innerHTML = '<span class="deco-leaves"></span><span class="deco-pot"></span>';
  } else if (kind === 'candle') {
    el.className = 'deco-item deco-candle';
    el.innerHTML = '<span class="deco-flame"></span><span class="deco-jar"></span>';
  } else {
    el.className = 'deco-item deco-lamp';
    el.innerHTML = '<span class="deco-shade"></span><span class="deco-stem"></span><span class="deco-base"></span>';
  }
  return el;
}

function decorate(cell, shelf) {
  const decoUsed = shelf.decoUsed;
  if (Math.random() >= shelf.decoFillRate) return;
  const allowed = DECO_LAYOUTS.filter(l => {
    const kind = l.includes('plant') ? 'plant' : l.includes('candle') ? 'candle' : l.includes('lamp') ? 'lamp' : null;
    return !kind || decoUsed[kind] < DECO_MAX[kind];
  });
  const layout = allowed[Math.floor(Math.random() * allowed.length)];
  const kind = layout.includes('plant') ? 'plant' : layout.includes('candle') ? 'candle' : layout.includes('lamp') ? 'lamp' : null;
  if (kind) decoUsed[kind]++;

  const deco = document.createElement('span');
  deco.className = 'deco' + (Math.random() < 0.5 ? ' is-right' : '');
  let books = 0;
  if (layout === 'full_books') books = Math.round(rand(6, 10));
  else if (layout === 'few_books') books = 2 + Math.floor(Math.random() * 3);
  else if (kind && !layout.endsWith('_only')) books = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < books; i++) deco.appendChild(spine());
  if (kind) deco.appendChild(decoItem(kind));
  cell.appendChild(deco);
}

// ------------------------------------------------------------ one year's case
function makeShelf(year) {
  const section = template.content.firstElementChild.cloneNode(true);
  section.dataset.year = year;
  section.setAttribute('aria-label', 'Books read in ' + year);
  const shelf = {
    year, section,
    bookcase: section.querySelector('.bookcase'),
    grid: section.querySelector('.book-grid'),
    genreNav: section.querySelector('.shelf-genre-filter'),
    sortNav: section.querySelector('.shelf-sort'),
    sortKey: 'oldest',
    genreKey: 'all',
    fillers: [],
    decoUsed: { plant: 0, candle: 0, lamp: 0 },
    decoFillRate: 0.28 + Math.random() * 0.24,
    books(sort = shelf.sortKey) { return booksForYear(year, sort); },
    visibleBooks() { return shelf.books().filter(b => bookMatchesGenreFilter(b, shelf.genreKey)); },
  };
  const all = shelf.books('oldest');
  if (!all.length) section.classList.add('is-empty');
  // the nameplate on the case (desktop): the year, and print and audio counted apart
  const plaque = section.querySelector('.shelf-plaque');
  const audio = all.filter(b => b.type === 'audio').length;
  if (all.length) plaque.textContent = year + ' · ' + (all.length - audio) + ' print · ' + audio + ' audio';
  else plaque.remove();
  setBookCounter(all, year, section.querySelector('.book-counter'));
  updateGenreFilterLabels(year, shelf.genreNav);

  const sync = () => {
    shelf.sortNav.querySelectorAll('.shelf-chip-btn').forEach(b => b.classList.toggle('is-active', b.dataset.sort === shelf.sortKey));
    shelf.genreNav.querySelectorAll('.shelf-chip-btn').forEach(b => b.classList.toggle('is-active', b.dataset.genre === shelf.genreKey));
  };
  shelf.sortNav.addEventListener('click', e => {
    const btn = e.target.closest('.shelf-chip-btn');
    if (!btn || !btn.dataset.sort || btn.dataset.sort === shelf.sortKey) return;
    shelf.sortKey = btn.dataset.sort;
    sync();
    withTransition(() => render(shelf));
  });
  shelf.genreNav.addEventListener('click', e => {
    const btn = e.target.closest('.shelf-chip-btn');
    if (!btn || !btn.dataset.genre || btn.dataset.genre === shelf.genreKey) return;
    shelf.genreKey = btn.dataset.genre;
    sync();
    withTransition(() => render(shelf));
  });
  new ResizeObserver(scheduleLayout).observe(shelf.grid);
  return shelf;
}

function render(shelf) {
  const ghost = ghostMode();
  lastGhostMode = ghost;
  shelf.books().forEach(book => {
    let cell = cells.get(book.id);
    if (!cell) { cell = buildCell(book, shelf); cells.set(book.id, cell); }
    const match = bookMatchesGenreFilter(book, shelf.genreKey);
    cell.hidden = !ghost && !match;
    cell.classList.toggle('is-ghost', ghost && !match);
    cell.tabIndex = match ? 0 : -1;
    if (match) cell.removeAttribute('aria-hidden'); else cell.setAttribute('aria-hidden', 'true');
    shelf.grid.appendChild(cell); // re-append = reorder
  });
  layoutShelf(shelf, sizing());
}

// Empty cubbies fill out the case, so the bottom shelf runs the full width.
// The wood is one continuous sheet across the whole bookcase: each cubby's
// shelf board and divider take their grain from where they sit in the case
// (--bx/--by), not from their own corner, so the grain doesn't restart per cubby.
function layoutShelf(shelf, size) {
  const { bookcase, grid, fillers } = shelf;
  let shown = 0;
  grid.querySelectorAll('.gbook:not(.is-empty)').forEach(c => { if (!c.hidden) shown++; });
  const slots = fitCase(shelf, shown, size);
  const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length || 1;
  const need = slots ? Math.max(0, slots - shown) : shown ? (cols - (shown % cols)) % cols : 0;
  while (fillers.length < need) {
    const f = document.createElement('div');
    f.className = 'gbook is-empty';
    f.setAttribute('aria-hidden', 'true');
    f.innerHTML = '<span class="gb-floor"></span>';
    decorate(f, shelf);
    fillers.push(f);
  }
  fillers.forEach((f, i) => { if (i < need) grid.appendChild(f); else f.remove(); });

  shelf.genreNav.classList.toggle('is-clipped', shelf.genreNav.scrollWidth > shelf.genreNav.clientWidth + 1);

  const origin = bookcase.getBoundingClientRect();
  grid.querySelectorAll('.gbook:not([hidden])').forEach((el, i) => {
    // the last cubby in a row meets the side post, so it has no divider of its own
    el.classList.toggle('is-row-end', (i + 1) % cols === 0);
    const r = el.getBoundingClientRect();
    el.style.setProperty('--bx', (origin.left - r.left).toFixed(1) + 'px');
    el.style.setProperty('--by', (origin.top - r.top).toFixed(1) + 'px');
    el.style.setProperty('--cw', r.width.toFixed(1) + 'px');
    el.style.setProperty('--ch', r.height.toFixed(1) + 'px');
  });
}

// Desktop: laid out like the old 3D shelf. A case of square cubbies, as big as
// they can be with the whole year (its label, filters, case and notes) still
// fitting the screen under the site bar, never wider than the header (whose
// edges it lines up under). It tries each column count and keeps the one with
// the biggest cubbies: more books, more columns. Empty cubbies get
// decorations. Phones and tablets keep the normal scrolling grid.
const FIT_MIN_WIDTH = 700;   // tablets too (style.css matches)
const FIT_MIN_HEIGHT = 560;
const MAX_COLS = 9;
const MIN_COLS = 4;
const MIN_CUBBIES = 50;    // even an empty or quiet year shows a full case (the rest decorated)
const MIN_BOOK_H = 80;
const COVER_AR = 0.66;     // a typical cover, for sizing
const FIT_PAD_X = 24;      // a cubby's side padding, both sides (matches .is-fit .gbook)
const BOOK_FILL = 0.92;    // books stand about this much of the space above the shelf
const GAP_TOP = 40;        // at least this much space under the nav (style.css, .shelf-year::before)
const GAP_BOTTOM = 24;     // and under the case (.shelf-year::after)
const SLACK = 12;          // rounding, so it never just tips into scrolling

// What every case shares in this window (null: not the desktop case).
function sizing() {
  const fit = ghostMode();
  document.body.classList.toggle('shelf-fit', fit);
  // the case fills the screen under the site bar (style.css)
  const bar = document.querySelector('.bar');
  const barH = bar ? bar.offsetHeight : 0;
  document.body.style.setProperty('--bar-h', barH + 'px');
  if (!fit) return null;
  const probe = shelves[0].bookcase;
  probe.classList.add('is-fit');
  const cs = getComputedStyle(probe);
  const post = parseFloat(cs.getPropertyValue('--post')) || 0;
  const plank = parseFloat(cs.getPropertyValue('--plank')) || 0;
  const floor = parseFloat(cs.getPropertyValue('--fit-floor')) || 0;
  const margins = (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
  const sideGap = Math.max(40, Math.min(96, innerWidth * 0.05)); // the case is centred; keep at least this either side
  const logo = document.querySelector('.bar-name'), last = document.querySelector('.bar-nav a:last-child');
  const barW = logo && last ? last.getBoundingClientRect().right - logo.getBoundingClientRect().left : Infinity;
  const availW = Math.min(document.documentElement.clientWidth - sideGap * 2, barW) - post * 2; // minus any scrollbar gutter
  return { post, plank, floor, margins, availW, screenH: innerHeight - barH };
}

// Sizes one year's case; returns how many cubbies it should have (desktop), or 0.
function fitCase(shelf, count, size) {
  const { bookcase, grid, section } = shelf;
  bookcase.classList.toggle('is-fit', !!size);
  if (!size) {
    grid.style.gridTemplateColumns = '';
    grid.style.gridAutoRows = '';
    bookcase.style.width = '';
    bookcase.style.removeProperty('--book-h');
    section.style.removeProperty('--case-w');
    return 0;
  }
  // the height left for the cubbies once the year's label, filters and notes are in
  const others = ['.shelf-toolbar', '.shelf-head']
    .reduce((h, sel) => h + section.querySelector(sel).offsetHeight, 0);
  const availH = size.screenH - others - size.margins - size.plank - GAP_TOP - GAP_BOTTOM - SLACK;
  let best = null;
  for (let cols = MIN_COLS; cols <= MAX_COLS; cols++) {
    const rows = Math.ceil(Math.max(count, MIN_CUBBIES) / cols);
    const cell = Math.floor(Math.min(size.availW / cols, availH / rows));
    // bigger cubbies win; on a tie, the wider case (closer to the header's width)
    if (!best || cell >= best.cell) best = { cols, rows, cell };
  }
  const { cols, rows, cell } = best;
  const bookH = Math.max(MIN_BOOK_H, Math.floor(Math.min((cell - size.plank - size.floor) * BOOK_FILL, (cell - FIT_PAD_X) / COVER_AR)));
  const caseW = cell * cols + size.post * 2;
  grid.style.gridTemplateColumns = 'repeat(' + cols + ', ' + cell + 'px)';
  grid.style.gridAutoRows = cell + 'px';
  bookcase.style.width = caseW + 'px';
  bookcase.style.setProperty('--book-h', bookH + 'px');
  // the year, filters and notes line up with the case (style.css)
  section.style.setProperty('--case-w', caseW + 'px');
  return rows * cols;
}

function layout() {
  const size = sizing();
  shelves.forEach(s => layoutShelf(s, size));
}

addEventListener('resize', () => {
  if (ghostMode() !== lastGhostMode) shelves.forEach(render); // crossing the desktop/phone line switches filter style
  else scheduleLayout();
});

let layoutFrame = 0;
function scheduleLayout() {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(layout);
}

function withTransition(update) {
  if (document.startViewTransition && !reduceMotion.matches) {
    document.startViewTransition(update);
  } else {
    update();
  }
}

function openBook(book, cell, shelf) {
  if (openCell) return;
  openShelf = shelf;
  openCell = cell;
  openBookId = book.id;
  cell.classList.add('is-open');
  setTimeout(() => {
    if (openCell === cell) fillModal(book);
  }, reduceMotion.matches ? 0 : OPEN_DELAY_MS);
}

function showInModal(book) {
  if (openCell) openCell.classList.remove('is-open');
  openCell = cells.get(book.id) || null;
  openBookId = book.id;
  if (openCell) openCell.classList.add('is-open');
  fillModal(book);
}

function closeModal() {
  modalEl.hidden = true;
  document.documentElement.classList.remove('is-modal-open');
  const cell = openCell;
  openCell = null;
  openBookId = null;
  if (cell) {
    cell.classList.remove('is-open');
    cell.focus({ preventScroll: true });
  }
}

function cycle(direction) {
  if (modalEl.hidden || openBookId == null) return;
  if (!openShelf) return;
  const books = openShelf.visibleBooks();
  const idx = books.findIndex(b => b.id === openBookId);
  if (idx < 0 || books.length < 2) return;
  const next = books[(idx + (direction === 'prev' ? -1 : 1) + books.length) % books.length];
  showInModal(next);
}

initModal({ onClose: closeModal, onPrev: () => cycle('prev'), onNext: () => cycle('next') });

// Swipe left/right inside the modal to step through books.
(function initModalSwipe() {
  let x0 = null, y0 = null;
  modalEl.addEventListener('touchstart', e => {
    const t = e.touches[0];
    x0 = t.clientX; y0 = t.clientY;
  }, { passive: true });
  modalEl.addEventListener('touchend', e => {
    if (x0 == null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = y0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) cycle(dx < 0 ? 'next' : 'prev');
  }, { passive: true });
})();

// ------------------------------------------------------------ start
// the latest year with books (so on 1 January the last year stays up until the
// new year's first book is in); this year if there are none at all
const years = getBooks().map(b => parseReadDate(b.readDate)).filter(Boolean).map(d => d.getFullYear());
const shelves = [years.length ? Math.max(...years) : new Date().getFullYear()].map(makeShelf);
shelves.forEach(s => shelvesEl.appendChild(s.section));
shelves.forEach(render);

// /reading/#<isbn> (or cover name) opens that book's notes: the home page's
// book links here for the rest of a review too long for its back cover
const linked = decodeURIComponent(location.hash.slice(1));
if (linked) {
  const cell = [...document.querySelectorAll('.gbook[data-cover]')].find(c => c.dataset.cover === linked);
  if (cell && !cell.hidden) requestAnimationFrame(() => { cell.scrollIntoView({ block: 'center' }); cell.click(); });
}

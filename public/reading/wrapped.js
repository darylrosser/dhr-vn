// The reading stats, under the shelf: one fact per screen, Wrapped style, kept
// up to date all year (the stats page used to be separate). Each card rises in
// as it scrolls into view and its number counts up. Built from the same data
// as the shelf (data.js). Styles: style.css, "The stats".
import { getBooks, parseReadDate, booksForYear, thumbUrl, escapeHtml } from './books.js';

const root = document.getElementById('wrapped');
const years = getBooks().map(b => parseReadDate(b.readDate)).filter(Boolean).map(d => d.getFullYear());
const year = years.length ? Math.max(...years) : null;
const books = year ? booksForYear(year, 'oldest') : [];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

if (root && books.length) build();

function build() {
  const now = new Date();
  const current = year === now.getFullYear();
  const soFar = current ? 'so far in ' + year : 'in ' + year;
  const print = books.filter(b => b.type !== 'audio');
  const audio = books.filter(b => b.type === 'audio');
  const pages = print.reduce((s, b) => s + (Number(b.numberOfPages) || 0), 0);
  const minutesOf = b => (Number(b.durationHours) || 0) * 60 + (Number(b.durationMinutes) || 0);
  const minutes = audio.reduce((s, b) => s + minutesOf(b), 0);
  const rated = books.filter(b => b.rating != null && b.rating !== '' && !isNaN(Number(b.rating)));
  const dateOf = b => parseReadDate(b.readDate);
  const stars = r => (Number.isInteger(r) ? r : r.toFixed(1)) + ' ★';
  const cards = [];

  // how many (print and audio apart: audio counts less)
  cards.push(card('books', {
    kicker: soFar,
    number: print.length,
    label: print.length === 1 ? 'book read' : 'books read',
    sub: 'and ' + audio.length + ' listened to',
    covers: print,
  }));

  // pace. Only finish dates are recorded, and print and audio run side by side
  // (finishing one starts the next of that kind), so the gap between finishes
  // is measured within each kind, then the two averaged.
  const gap = list => {
    const d = list.map(dateOf).sort((a, b) => a - b);
    if (d.length < 2) return null;
    return (d[d.length - 1] - d[0]) / 86400000 / (d.length - 1);
  };
  const gaps = [gap(print), gap(audio)].filter(g => g != null);
  if (gaps.length) {
    const days = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    const start = new Date(year, 0, 1);
    const end = current ? now : new Date(year, 11, 31);
    const perMonth = books.length / Math.max(1, (end - start) / 86400000 / 30.44);
    cards.push(card('pace', {
      kicker: 'a book every',
      number: Math.round(days),
      label: Math.round(days) === 1 ? 'day' : 'days',
      sub: 'about ' + perMonth.toFixed(1) + ' a month, print and audio together',
    }));
  }

  // pages, as a stack of paper (about 0.1 mm a sheet, two pages to a sheet), and words
  if (pages) {
    const metres = pages / 2 * 0.0001;
    cards.push(card('pages', {
      number: pages,
      label: 'pages',
      sub: 'about ' + (pages * 300 / 1e6).toFixed(1) + ' million words; a stack of paper ' +
        (metres >= 1 ? metres.toFixed(1) + ' metres' : Math.round(metres * 100) + ' cm') + ' tall',
    }));
  }

  // listening
  if (minutes) {
    cards.push(card('hours', {
      number: Math.round(minutes / 60),
      label: 'hours of audiobooks',
      sub: 'about ' + (minutes / 60 / 24).toFixed(1) + ' days, back to back',
    }));
  }

  // average rating, and how it's gone month by month
  if (rated.length) {
    const avg = rated.reduce((s, b) => s + Number(b.rating), 0) / rated.length;
    const byMonth = MONTHS.map((m, i) => {
      const r = rated.filter(b => dateOf(b).getMonth() === i);
      return { label: m, value: r.length ? r.reduce((s, b) => s + Number(b.rating), 0) / r.length : null };
    }).slice(0, current ? now.getMonth() + 1 : 12);
    cards.push(card('rating', {
      kicker: 'on average',
      number: avg.toFixed(1),
      label: 'stars out of 5',
      sub: 'am I getting better at picking books?',
      extra: columns(byMonth, { min: 1, max: 5, fmt: v => v.toFixed(1) }),
    }));
  }

  // genres: the top one big, then all of them
  const genres = tally(books.flatMap(b => b.genres || []));
  if (genres.length) {
    const [genre, n] = genres[0];
    cards.push(card('genre', {
      kicker: 'mostly',
      word: genre,
      sub: n + ' of ' + books.length + ' books',
      extra: rows(genres.map(([g, c]) => ({ label: g, value: c }))),
    }));
  }

  // authors read more than once
  const authors = tally(books.map(b => b.author).filter(Boolean)).filter(([, n]) => n > 1);
  if (authors.length) {
    const [author, n] = authors[0];
    cards.push(card('author', {
      kicker: 'kept coming back to',
      word: author,
      sub: n + ' books',
      covers: books.filter(b => b.author === author),
      extra: authors.length > 1 ? rows(authors.slice(1).map(([a, c]) => ({ label: a, value: c }))) : '',
    }));
  }

  // month by month
  const perMonth = MONTHS.map((m, i) => ({ label: m, value: books.filter(b => dateOf(b).getMonth() === i).length }))
    .slice(0, current ? now.getMonth() + 1 : 12);
  const busiest = perMonth.reduce((a, b) => (b.value > a.value ? b : a));
  cards.push(card('month', {
    kicker: 'busiest month',
    word: new Date(year, MONTHS.indexOf(busiest.label), 1).toLocaleString('en-GB', { month: 'long' }),
    sub: busiest.value + ' books finished',
    extra: columns(perMonth, { min: 0, max: busiest.value, fmt: v => String(v), mark: busiest.label }),
  }));

  // the longest read and the longest listen
  const longRead = print.filter(b => Number(b.numberOfPages) > 0).sort((a, b) => b.numberOfPages - a.numberOfPages)[0];
  const longListen = audio.filter(b => minutesOf(b) > 0).sort((a, b) => minutesOf(b) - minutesOf(a))[0];
  if (longRead || longListen) {
    const pair = [
      longRead && { book: longRead, note: 'longest read · ' + Number(longRead.numberOfPages).toLocaleString('en-GB') + ' pages' },
      longListen && { book: longListen, note: 'longest listen · ' + Math.round(minutesOf(longListen) / 60) + ' hours' },
    ].filter(Boolean);
    cards.push(card('longest', {
      kicker: 'the long ones',
      extra: '<div class="wr-pair">' + pair.map(p => '<figure>' + coverRow([p.book], true) +
        '<figcaption><b>' + escapeHtml(p.book.title) + '</b>' + escapeHtml(p.note) + '</figcaption></figure>').join('') + '</div>',
    }));
  }

  // top and lowest rated (ratings can be fractions: 4.7)
  if (rated.length) {
    const top = Math.max(...rated.map(b => Number(b.rating)));
    const best = rated.filter(b => Number(b.rating) === top);
    cards.push(card('best', {
      kicker: 'top rated',
      word: best.map(b => b.title).join(' & '),
      sub: stars(top),
      covers: best,
      big: true,
    }));
    const low = Math.min(...rated.map(b => Number(b.rating)));
    if (low < top) {
      const worst = rated.filter(b => Number(b.rating) === low);
      cards.push(card('worst', {
        kicker: 'lowest rated',
        word: worst.map(b => b.title).join(' & '),
        sub: stars(low),
        covers: worst,
        big: true,
      }));
    }
  }

  // the end: back up to the shelf
  cards.push('<section class="wr-card wr-end"><div class="wr-in">' +
    '<a class="wr-up" href="#shelves">↑ back to the shelf</a>' +
    '</div></section>');

  root.innerHTML = cards.join('');
  reveal();
  cornerKey();
  fadeOnLeave();
}

// as a screen scrolls up and away it fades, so what you were on gives way to
// what's next. It starts once its bottom edge comes up past the bottom of the
// window (so a shelf taller than the window doesn't fade while you're still in
// it), and it's gone by the time that edge is halfway up.
function fadeOnLeave() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const parts = [...document.querySelectorAll('.shelf-year, .wr-card')]
    .map(el => ({ el, fade: el.matches('.wr-card') ? el.querySelector('.wr-in') : el }));
  let queued = false;
  const update = () => {
    queued = false;
    for (const { el, fade } of parts) {
      const r = el.getBoundingClientRect();
      const span = Math.min(r.height, innerHeight) * 0.5;
      const gone = Math.max(0, Math.min(1, (innerHeight - r.bottom) / span));
      fade.style.opacity = gone ? (1 - gone).toFixed(3) : '';
    }
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

// a little ↓ key in the bottom-right corner: there's more below, and the arrow
// key gets you there. Clicking it does the same. Gone at the last card.
function cornerKey() {
  const key = document.createElement('button');
  key.type = 'button';
  key.className = 'wr-key';
  key.setAttribute('aria-label', 'Next');
  key.textContent = '↓';
  key.addEventListener('click', () => step(1));
  document.body.append(key);
  const end = root.querySelector('.wr-end');
  new IntersectionObserver(([e]) => key.classList.toggle('is-gone', e.isIntersecting), { threshold: 0.5 }).observe(end);
}

// [value, count] pairs, most first
function tally(list) {
  const counts = new Map();
  list.forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1]);
}

// a little column chart, one column per month (null: nothing that month)
function columns(list, { min, max, fmt, mark }) {
  return '<div class="wr-cols" aria-hidden="true">' + list.map(p => {
    const h = p.value == null ? 0 : Math.max(.04, (p.value - min) / ((max - min) || 1));
    return '<span class="wr-col' + (p.label === mark ? ' is-mark' : '') + '" style="--h:' + h.toFixed(3) + '">' +
      '<i>' + (p.value == null ? '' : fmt(p.value)) + '</i><b></b><em>' + p.label + '</em></span>';
  }).join('') + '</div>';
}

// a short list with bars (genres, authors)
function rows(list) {
  const max = Math.max(...list.map(r => r.value));
  return '<div class="wr-rows">' + list.map(r =>
    '<span class="wr-row"><span>' + escapeHtml(r.label) + '</span><b style="--w:' + (r.value / max).toFixed(3) + '"></b><em>' + r.value + '</em></span>'
  ).join('') + '</div>';
}

function card(key, { kicker, number, word, label, sub, covers, big, extra }) {
  const isNum = number != null && !isNaN(Number(number));
  return '<section class="wr-card" data-card="' + key + '"><div class="wr-in">' +
    (kicker ? '<p class="wr-kicker">' + escapeHtml(kicker) + '</p>' : '') +
    (isNum ? '<p class="wr-number" data-to="' + number + '">' + Number(number).toLocaleString('en-GB') + '</p>' : '') +
    (word ? '<p class="wr-word' + (word.length > 22 ? ' is-long' : '') + '">' + escapeHtml(word) + '</p>' : '') +
    (label ? '<p class="wr-label"><mark>' + escapeHtml(label) + '</mark></p>' : '') +
    (sub ? '<p class="wr-sub">' + escapeHtml(sub) + '</p>' : '') +
    (covers && covers.length ? coverRow(covers, big) : '') +
    (extra || '') +
    '</div></section>';
}

// a loose row of covers, a little overlapped and tilted
function coverRow(list, big) {
  const MAX = big ? 8 : 14;
  const shown = list.slice(0, MAX);
  const more = list.length - shown.length;
  return '<div class="wr-covers' + (big ? ' is-big' : '') + '" aria-hidden="true">' +
    shown.map((b, i) => {
      const url = thumbUrl(b);
      const tilt = (((i * 37) % 9) - 4) * 0.8;
      return '<span class="wr-cover" style="--tilt:' + tilt.toFixed(1) + 'deg; --i:' + i + '">' +
        (url ? '<img src="' + url + '" alt="" loading="lazy" decoding="async">' : '<b>' + escapeHtml(b.title) + '</b>') +
        '</span>';
    }).join('') +
    (more > 0 ? '<span class="wr-more">+' + more + '</span>' : '') +
    '</div>';
}

// each card rises in when it scrolls into view; numbers count up from 0
function reveal() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const all = root.querySelectorAll('.wr-card');
  if (still || !('IntersectionObserver' in window)) { all.forEach(c => c.classList.add('is-in')); return; }
  root.classList.add('is-animated');
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      e.target.classList.add('is-in');
      const n = e.target.querySelector('.wr-number');
      if (n) countUp(n);
    });
  }, { threshold: 0.35 });
  all.forEach(c => io.observe(c));
}

function countUp(el) {
  const to = Number(el.dataset.to);
  const dec = (el.dataset.to.split('.')[1] || '').length; // 3.6 stays 3.6
  const fmt = v => v.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const start = performance.now(), dur = Math.min(1600, 500 + to * 2);
  const step = now => {
    const t = Math.min(1, (now - start) / dur);
    el.textContent = fmt(to * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = fmt(0);
  requestAnimationFrame(step);
}

// ------------------------------------------------------------ keys
// Down, Space and Page Down jump to the next screen (the shelf, then each
// card); Up, Shift+Space and Page Up go back. Not while a book is open, and
// Space still presses a focused button or link.
addEventListener('keydown', e => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.documentElement.classList.contains('is-modal-open')) return;
  const t = e.target;
  if (t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
  let dir = 0;
  if (e.key === 'ArrowDown' || e.key === 'PageDown') dir = 1;
  else if (e.key === 'ArrowUp' || e.key === 'PageUp') dir = -1;
  else if (e.key === ' ') {
    if (t.closest && t.closest('button, a')) return;
    dir = e.shiftKey ? -1 : 1;
  }
  if (!dir) return;
  e.preventDefault();
  step(dir);
});

// to the next (1) or previous (-1) screen: the shelf's screen is the top of the
// page (nav and all), then each card
function step(dir) {
  const tops = [0, ...[...document.querySelectorAll('.wr-card')]
    .map(el => Math.round(el.getBoundingClientRect().top + scrollY))];
  const y = scrollY;
  const to = dir > 0 ? tops.find(top => top > y + 4) : tops.reverse().find(top => top < y - 4);
  scrollTo({ top: to != null ? to : (dir > 0 ? document.documentElement.scrollHeight : 0) });
}

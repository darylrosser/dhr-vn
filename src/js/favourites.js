// Home: the pile of books (build.mjs writes the list: /home-pile.json).
//
// The page arrives looking already swept up: every book I've read pushed into
// two heaps in the bottom corners, a cleared path between them, a few
// stragglers, the favourites on top, and the broom left leaning on the right
// heap. Point at the heap and you're holding the broom: press, hold and drag
// to sweep. Books shove ahead of the bristles, skid, knock into each other and
// drop off once pushed past the edge. A click (no drag) on a book opens a card
// with my thoughts on it. "Too many books" in the text tips the rest of the
// shelf back in. Without this script there's no pile, just the text, and the
// "Too many books" link goes to the shelf.
(function () {
  const text = document.querySelector('.reader > .home');
  const toggle = document.querySelector('.pile-toggle');
  if (!text || !window.HTMLDialogElement || !('animate' in Element.prototype)) return;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // the heap's layout draws from a seeded source, so it's laid out the same way
  // on every visit (for a given screen size and set of books); the rest of the
  // page's randomness (how things skid and land) is ordinary
  let rnd = Math.random;
  const rand = (a, b) => a + rnd() * (b - a);
  const seeded = (seed) => () => {  // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // ------------------------------------------------------------ the book
  // Click a book and it lifts out of the heap, comes up to you and turns over:
  // on the back, where the publisher's blurbs go, are my thoughts on it, and
  // my rating as the pull quote. Its back is coloured from its own cover.
  // Closing turns it face up again and drops it back where it was.
  const card = document.createElement('dialog');
  card.className = 'fav-card';
  card.setAttribute('aria-labelledby', 'fav-title');
  document.body.appendChild(card);
  let opener = null, openedByKeys = false, busy = false;
  // the cover's colour, roughly: its average, for the back
  const tone = (img) => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 10;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, 10, 10);
      const d = g.getImageData(0, 0, 10, 10).data;
      let r = 0, gr = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      return [r / n, gr / n, b / n];
    } catch { return [60, 55, 50]; }
  };
  const fullCover = (src) => src.replace('/covers/thumbs/', '/covers/').replace(/\.webp$/, '.jpg');
  const isbnOf = (src) => (src.match(/(97[89]\d{10}|\d{9}[\dX])/) || [])[1];
  // its real barcode: the ISBN as EAN-13, the way it's printed on the book
  // (an old 10-digit ISBN becomes 978 + its first nine + a new check digit).
  // Scan it with a phone and it's this book.
  const ean13 = (isbn) => {
    let d = isbn.toUpperCase();
    if (d.length === 10) {
      d = '978' + d.slice(0, 9);
      const sum = [...d].reduce((s, c, i) => s + c * (i % 2 ? 3 : 1), 0);
      d += (10 - sum % 10) % 10;
    }
    return /^\d{13}$/.test(d) ? d : null;
  };
  const barcode = (isbn) => {
    const code = ean13(isbn);
    if (!code) return '';
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const G = L.map((p) => [...p].map((b) => (b === '1' ? '0' : '1')).reverse().join(''));
    const R = L.map((p) => [...p].map((b) => (b === '1' ? '0' : '1')).join(''));
    const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][code[0]];
    let bits = '101';
    for (let i = 1; i <= 6; i++) bits += (parity[i - 1] === 'L' ? L : G)[code[i]];
    bits += '01010';
    for (let i = 7; i <= 12; i++) bits += R[code[i]];
    bits += '101';
    // 11 modules of white each side, as the spec asks (the quiet zone)
    let bars = '';
    for (let i = 0; i < bits.length; i++) if (bits[i] === '1') bars += `<rect x="${i + 11}" width="1" height="30"/>`;
    return `<svg class="fav-barcode-bars" viewBox="0 0 ${bits.length + 22} 30" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">${bars}</svg>`;
  };
  // where the book was in the heap, relative to the open book's place
  const from = (flip) => {
    const b = opener.getBoundingClientRect(), book = card.querySelector('.fav-book'), c = book.getBoundingClientRect();
    const k = Math.max(.05, Math.min(1, opener.offsetWidth / book.offsetWidth));  // its own width, not its tilted bounding box's
    const turn = state.get(opener)?.r ?? 0;
    return `translate(${(b.left + b.width / 2) - (c.left + c.width / 2)}px, ${(b.top + b.height / 2) - (c.top + c.height / 2)}px) scale(${k}) rotateZ(${turn}deg) rotateY(${flip}deg)`;
  };
  async function open(data, el, byKeys = false) {
    if (busy || card.open) return;
    opener = el;
    openedByKeys = byKeys;
    const src = fullCover(data.cover), isbn = isbnOf(data.cover);
    const img = new Image();
    img.src = src;
    try { await img.decode(); } catch { img.src = data.cover; try { await img.decode(); } catch {} }
    // its size: as big as fits, its own shape, as thick as its pages
    const ratio = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : (data.audio ? 1 : .66);
    const w = Math.min(window.innerWidth * .84, 26 * 16, window.innerHeight * .84 * ratio), h = w / ratio;
    const t = data.audio ? w * .035 : Math.max(w * .045, Math.min(w * .16, (data.pages || 320) / 320 * w * .09));
    const [r, g, b] = tone(img);
    const back = `rgb(${r * .62 | 0} ${g * .62 | 0} ${b * .62 | 0})`;
    const light = (r * .299 + g * .587 + b * .114) * .62 > 150;
    const review = data.review
      ? data.review.split(/\n\s*\n/).map((p) => `<p>${esc(p)}</p>`).join('')
      : '<p class="fav-none">No notes on this one yet.</p>';
    const meta = [data.read ? `Read ${data.read}` : '', data.audio ? 'audiobook' : ''].filter(Boolean).join(' · ');
    card.classList.toggle('is-audio', !!data.audio);
    card.innerHTML = `
      <button type="button" class="fav-close" aria-label="Close">×</button>
      <div class="fav-book${light ? ' is-light' : ''}" style="--w:${w}px;--h:${h}px;--t:${t}px;--back:${back}">
        <div class="fav-face fav-front"><img src="${esc(img.src)}" alt=""></div>
        <div class="fav-face fav-spine"></div>
        <div class="fav-face fav-pages"></div>
        <div class="fav-face fav-back" tabindex="-1" autofocus>
          ${data.rating ? `<p class="fav-quote"><span class="fav-stars" style="--r:${esc(data.rating)}" aria-hidden="true">★★★★★</span><span class="fav-sr">Rated ${esc(data.rating)} out of 5</span><span class="fav-by">— Daryl Rosser</span></p>` : ''}
          <div class="fav-blurb">${review}</div>
          <div class="fav-foot">
            <div>
              <h2 class="fav-title" id="fav-title">${esc(data.title)}</h2>
              ${data.author ? `<p class="fav-author">${esc(data.author)}</p>` : ''}
              ${meta ? `<p class="fav-meta">${esc(meta)}</p>` : ''}
              <a class="fav-more" href="/reading/">The rest of the shelf →</a>
            </div>
            ${isbn && !data.audio ? `<div class="fav-barcode">${barcode(isbn)}<span>ISBN ${isbn}</span></div>` : ''}
          </div>
        </div>
      </div>`;
    card.querySelector('.fav-close').addEventListener('click', shut);
    card.showModal();
    const book = card.querySelector('.fav-book');
    fit(card.querySelector('.fav-back'), data);
    if (still.matches) return;
    busy = true;
    el.style.visibility = 'hidden';  // it's in your hands now
    const a = book.animate([
      { transform: from(0) },
      { transform: 'translateZ(60px) rotateY(0deg)', offset: .42 },
      { transform: 'translateZ(90px) rotateY(-100deg)', offset: .72 },  // turned the other way: the pages' edge comes round, not the spine
      { transform: 'rotateY(-166deg)' },  // not quite square on: its pages' edge stays in view
    ], { duration: 1100, easing: 'cubic-bezier(.3, .7, .3, 1)' });
    await a.finished.catch(() => {});
    busy = false;
  }
  // No scrolling on a back cover: a review too long for it is cut at the last
  // sentence that fits, with a link to the rest on the Reading page
  function fit(back, data) {
    const blurb = back.querySelector('.fav-blurb');
    if (back.scrollHeight <= back.clientHeight || !data.review) return;
    const name = (data.cover.match(/([^/]+)\.(?:webp|jpg)$/) || [])[1];
    const more = `<a class="fav-rest" href="/reading/${name ? `#${encodeURIComponent(name)}` : ''}">Read the rest →</a>`;
    const sentences = data.review.split(/\n\s*\n/).map((p) => p.match(/[^.!?]+(?:[.!?]+["”’)]*|$)\s*/g) || [p]);
    const flat = sentences.flatMap((ss, pi) => ss.map((t) => ({ t, pi })));
    for (let n = flat.length - 1; n > 0; n--) {
      const paras = [];
      flat.slice(0, n).forEach(({ t, pi }) => { (paras[pi] ??= []).push(t); });
      const html = paras.filter(Boolean).map((p) => `<p>${esc(p.join('').trim())}</p>`);
      html[html.length - 1] = html[html.length - 1].replace(/<\/p>$/, ` … ${more}</p>`);
      blurb.innerHTML = html.join('');
      if (back.scrollHeight <= back.clientHeight) return;
    }
  }
  // face up again, and back down into the heap, then closed
  async function shut() {
    if (busy || !card.open) return;
    const book = card.querySelector('.fav-book');
    if (!still.matches && opener?.isConnected && book) {
      busy = true;
      card.classList.add('is-leaving');
      await book.animate([
        { transform: 'rotateY(-166deg)' },
        { transform: 'translateZ(80px) rotateY(-60deg)', offset: .4 },
        { transform: from(0) },
      ], { duration: 750, easing: 'cubic-bezier(.45, 0, .6, 1)', fill: 'forwards' }).finished.catch(() => {});
      busy = false;
      card.classList.remove('is-leaving');
    }
    card.close();
  }
  card.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });  // Esc
  // a click on the dimmed page around the book closes it
  card.addEventListener('click', (e) => { if (e.target === card) shut(); });
  // back to the book it came from; focus quietly (no cue) after a click
  card.addEventListener('close', () => {
    card.innerHTML = '';  // done with this book (and its held last frame)
    if (!opener?.isConnected) return;
    opener.style.visibility = '';
    if (openedByKeys) opener.focus({ preventScroll: true });
    else {
      const book = opener;
      book.classList.add('is-clicked');  // Safari ignores focusVisible: false
      book.addEventListener('blur', () => book.classList.remove('is-clicked'), { once: true });
      book.focus({ preventScroll: true, focusVisible: false });
    }
  });

  // ------------------------------------------------------------ the pile
  // Laid out in page coordinates (it sits at the foot of the page, and scrolls
  // with it). Each book: where it was put (cx, cy = centre), how far it's been
  // pushed since (x, y), its tilt (r) and how fast it's sliding and turning.
  const pile = document.createElement('div');
  pile.className = 'pile';
  pile.setAttribute('aria-label', 'Books I’ve read');
  const state = new Map();
  let list = null, size = null, z = 0, touched = false;

  function measure() {
    const W = document.documentElement.clientWidth;
    const w = Math.round(Math.min(84, Math.max(42, W / 16)));
    return { W, w, h: Math.round(w * 1.5) };
  }

  // A book's thickness: its block of pages showing along two edges, and its
  // shadow, on the side away from the light (down and a little right) whichever
  // way it's turned. Redrawn when it turns. Thickness is from its page count
  // (about 40% of true scale, as seen from above). An audiobook is a thin
  // dark case instead, like a CD's.
  function edges(b) {
    const a = -b.r * Math.PI / 180;
    const lx = .45 * Math.cos(a) - Math.sin(a), ly = .45 * Math.sin(a) + Math.cos(a);
    const n = Math.round(b.t), unit = 1 / Math.hypot(.45, 1), layers = [];
    for (let k = 1; k <= n; k++) {
      const colour = b.data.audio ? (k === n ? '#0e0f12' : '#2b2d33')
        : k === n ? '#3b322a' : k % 2 ? '#efe7d4' : '#d6ccb4';
      layers.push(`${(lx * k * unit).toFixed(2)}px ${(ly * k * unit).toFixed(2)}px 0 ${colour}`);
    }
    const g = (n + 3) * unit;
    layers.push(`${(lx * g).toFixed(1)}px ${(ly * g).toFixed(1)}px 10px -2px rgba(0,0,0,.5)`);
    b.el.style.boxShadow = layers.join(',');
    b.sr = b.r;
  }

  function makeBook(data, cx, cy, r) {
    const { w } = size;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = data.audio ? 'pile-book is-audio' : 'pile-book';
    const bw = data.audio ? Math.round(w * 1.05) : w, bh = data.audio ? bw : size.h;
    // only a few take a tab stop; all of them would be a slog
    if (!data.tab) el.tabIndex = -1;
    el.setAttribute('aria-label', `${data.title}${data.author ? ` by ${data.author}` : ''}: my thoughts`);
    el.style.cssText = `left:${(cx - bw / 2).toFixed(1)}px;top:${(cy - bh / 2).toFixed(1)}px;width:${bw}px;rotate:${r.toFixed(1)}deg`;
    el.innerHTML = `<img src="${esc(data.cover)}" alt="" decoding="async" draggable="false">`;
    el.addEventListener('click', (e) => { if (!moved) open(data, el, e.detail === 0); });  // detail 0: Enter or Space, not a click
    const t = data.audio ? 2.5 : Math.min(9, Math.max(2.5, data.pages ? 1.5 + data.pages / 75 : rand(3, 6)));
    const b = { el, data, cx, cy, r, r0: r, t, x: 0, y: 0, vx: 0, vy: 0, vr: 0, rho: (bw + bh) / 4 };
    el.style.zIndex = ++z;
    edges(b);
    state.set(el, b);
    pile.append(el);
    return b;
  }

  // A heap, built the way a real one settles: each book is tried at a few spots
  // and goes where it lands lowest, sinking a little into the gaps below. `cols`
  // is the heap's height (up from the floor) every 4px across. `spot()` picks
  // where to try; `cap(x)` is how high the heap may reach there.
  const COL = 4;
  // (`ground`: the bottom layer, side by side on the floor, not on each other)
  function settle(cols, floor, spot, cap, tilt, ground = false) {
    const { w, h } = size;
    const r = tilt();
    const rad = r * Math.PI / 180;
    const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
    const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
    let best = null;
    for (let k = 0; k < 7; k++) {
      const x = spot(bw);
      const a = Math.max(0, Math.floor(x / COL)), zc = Math.min(cols.length, Math.ceil((x + bw) / COL));
      let base = 0;
      if (!ground) for (let c = a; c < zc; c++) base = Math.max(base, cols[c]);
      // sinks a little into the books below; at the floor, a little below
      // it (a quarter at most), so the bottom layer sits just off the edge
      let top = Math.max(base - bh * .42, -bh * .22) + bh;
      const allowed = Math.min(cap(x), cap(x + bw / 2), cap(x + bw)) + bh * .25;
      // on the floor where there's little room (under the text on a short
      // screen) it sinks further off the edge instead, as long as half shows
      if (top > allowed && (ground || base - bh * .42 <= -bh * .22) && allowed >= bh * .5) top = allowed;
      if (top > allowed) continue;
      if (!best || base < best.base) best = { x, a, zc, base, top };
    }
    if (!best) return null;
    for (let c = best.a; c < best.zc; c++) cols[c] = Math.max(cols[c], best.top - bh * .28);
    return { cx: best.x + bw / 2, cy: floor - best.top + bh / 2, r };
  }

  // The page's floor (its foot) and how high the heap may reach at each point
  // across: under the text, only up to the text (never over it); out in the
  // side margins, well up beside it. (The page never grows for it: under the
  // text on a short screen, books just sit further off the bottom edge.)
  function room() {
    document.body.style.paddingBottom = '';
    const docH = () => Math.max(document.documentElement.scrollHeight, innerHeight);
    const box = text.getBoundingClientRect();
    const textBottom = box.bottom + scrollY + 24;
    const floor = docH();
    pile.style.height = `${floor}px`;
    const left = box.left - 28, right = box.right + 28;
    const beside = floor - Math.max(scrollY + 110, floor - innerHeight * .4);  // in the margins
    const under = floor - textBottom - size.h * .3;  // settle() lets a book poke a little above its cap
    return { floor, avail: (x) => (x > left && x < right ? under : beside), beside };
  }

  // The swept look: a low, lumpy band of books right across the foot of the
  // page, a little higher towards the corners, with a clear spot by the
  // right-hand edge where the broom's left standing.
  function sweptUp() {
    size = measure();
    const { W } = size;
    const { floor, avail, beside } = room();
    const peak = Math.min(beside, size.h * 1.6);  // a low heap, barely higher at the corners
    // the floor starts a little below the edge: the bottom layer is just cut off
    const cols = new Array(Math.ceil(W / COL) + 1).fill(-size.h * .25);
    // heaped up in the corners, and a low band of books right across between them
    const band = size.h * 1.4;
    const R = W;
    const mound = (x) => {
      const t = Math.min(x, R - x) / W;  // 0 at the edges, .5 in the middle
      return Math.min(avail(x), Math.max(peak * Math.exp(-((t / .17) ** 2)), band));
    };
    const corner = (bw) => {
      const d = Math.abs(rand(0, 1) + rand(0, 1) - 1) * W * .3;  // mostly near the edge
      return rnd() < .5 ? d - bw * .35 : R - d - bw * .65;
    };
    const anywhere = (bw) => rand(-bw * .3, R - bw);
    const tilt = () => (rnd() < .25 ? (rnd() < .5 ? -1 : 1) * rand(70, 110) : rand(-35, 35));
    // one run of the heap settling, the same every time for the same books
    const lay = (books) => {
      rnd = seeded(20261211);
      cols.fill(-size.h * .25);
      const every = Math.max(4, Math.round(books.length / Math.max(2, Math.round(books.length * .08))));
      const out = [];
      // first a bottom layer right across, no gaps (in a shuffled order, so
      // it doesn't read as a row); then the rest heap up on top of it
      const stride = size.w * .72;
      const slots = Array.from({ length: Math.ceil((R + size.w * .4) / stride) }, (_, k) => k);
      for (let k = slots.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [slots[k], slots[j]] = [slots[j], slots[k]]; }
      books.forEach((data, i) => {
        const slot = slots[i];
        const spot = slot !== undefined
          ? (bw) => slot * stride - size.w * .2 + (size.w - bw) / 2 + rand(-size.w * .1, size.w * .1)
          : (i % every === 3 || rnd() < .45) ? anywhere : corner;
        const at = slot !== undefined
          ? settle(cols, floor, spot, mound, () => rand(-16, 16), true)
          : settle(cols, floor, spot, mound, tilt);
        if (at) out.push({ data, at });
      });
      return out;
    };
    // My latest reads, as many as there's room for. The heap settles one
    // place at a time, each landing on the ones before, so the last places
    // are on top: the newest book gets the last place, the next newest the
    // one before, and so on. (The newest six take a tab stop.)
    const placed = lay(list);
    const books = placed.map((p) => p.data).reverse();
    books.slice(-6).forEach((d) => { d.tab = true; });
    placed.forEach(({ at }, i) => makeBook(books[i], at.cx, at.cy, at.r));
    rnd = Math.random;
    parkBroom(floor, cols);
  }

  // ------------------------------------------------------------ the broom
  // Drawn travelling right (+x), the middle of the bristles' leading edge at
  // (0, 0), which is the pointer. It leans on the right-hand heap until you
  // click it; then it's in your hand (see "holding it" below).
  const HEAD = 124;
  const broom = document.createElement('div');
  broom.className = 'broom';
  broom.innerHTML = `<svg viewBox="-190 -90 220 180" width="220" height="180" aria-hidden="true">
    <line class="broom-handle" x1="-20" y1="0" x2="-178" y2="-70"/>
    <g class="broom-bristles">${Array.from({ length: 31 }, (_, i) => {
      const y = -HEAD / 2 + 2 + i * (HEAD - 4) / 30;
      return `<line x1="-8" y1="${y.toFixed(1)}" x2="${(-1 + Math.sin(i * 2.7) * 2.5).toFixed(1)}" y2="${(y + Math.sin(i * 1.9) * 1.4).toFixed(1)}"/>`;
    }).join('')}</g>
    <rect class="broom-head" x="-24" y="${-HEAD / 2 - 3}" width="17" height="${HEAD + 6}" rx="4"/>
    <circle class="broom-bolt" cx="-15.5" cy="0" r="2.6"/>
    <line class="broom-grip" x1="-4" y1="0" x2="-178" y2="-70"/>
    <rect class="broom-grip-head" x="-26" y="${-HEAD / 2 - 6}" width="30" height="${HEAD + 12}"/>
  </svg>`;
  pile.append(broom);
  const brush = { x: 0, y: 0, vx: 0, vy: 0, a: 0, down: false, t: 0, start: null, held: false };
  let parked = null;
  let moved = false;  // the last press became a sweep (so it isn't a click)

  // Left the way you'd leave a broom: leaning against the right-hand edge,
  // its head resting on top of the heap there, the handle up against the edge.
  function parkBroom(floor, cols) {
    const a = 1.59;  // the handle about 20° off upright
    // where the handle's top ends up, from the bristles' edge (the broom's origin)
    const topX = -178 * Math.cos(a) + 70 * Math.sin(a);
    const x = size.W - topX - 3;
    // resting on the highest book under its head, bristles a little in among them
    let y = floor;
    for (const b of state.values()) {
      const rad = b.r * Math.PI / 180, w = size.w, h = size.h;
      const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
      const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
      if (b.cx + bw / 2 > x - HEAD / 2 && b.cx - bw / 2 < x + HEAD / 2) y = Math.min(y, b.cy - bh / 2);
    }
    // stood well clear above the heap where there's room (most screens),
    // never higher than about halfway up the screen
    const clear = Math.min(innerHeight * .14, 120);
    parked = { x, y: Math.max(floor - innerHeight * .5, Math.min(floor - 3, y - clear)), a };
    if (!brush.held) Object.assign(brush, parked), drawBroom();
  }
  function drawBroom() {
    broom.style.translate = `${brush.x.toFixed(1)}px ${brush.y.toFixed(1)}px`;
    broom.style.rotate = `${brush.a.toFixed(3)}rad`;
    broom.classList.toggle('is-down', brush.down);
    broom.classList.toggle('is-held', brush.held);
  }

  // ------------------------------------------------------------ the rest of the page
  // All of it sweepable too: the first time the broom's picked up, each word of
  // the text becomes its own thing that can be shoved about, and so do the
  // signature, each nav link, the footnotes' rule and their numbers. Put the
  // broom down and everything slides back into place, so the page is always
  // readable again.
  let words = [];
  function wordsReady() {
    if (!words.length) {
      for (const block of text.querySelectorAll('.home-intro > p, .footnotes li')) {
        const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) if (walker.currentNode.textContent.trim()) nodes.push(walker.currentNode);
        for (const node of nodes) {
          const frag = document.createDocumentFragment();
          for (const part of node.textContent.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) { frag.append(part); continue; }
            const w = document.createElement('span');
            w.className = 'w';
            w.textContent = part;
            frag.append(w);
          }
          node.replaceWith(frag);
        }
      }
      // the footnotes' dashed rule and list numbers are CSS: make them real bits
      const notes = text.querySelector('.footnotes');
      if (notes) {
        const rule = document.createElement('span');
        rule.className = 'w fn-rule';
        rule.setAttribute('aria-hidden', 'true');
        notes.prepend(rule);
        notes.querySelectorAll('li').forEach((li, i) => {
          const n = document.createElement('span');
          n.className = 'w fn-num';
          n.setAttribute('aria-hidden', 'true');
          n.textContent = `${i + 1}.`;
          li.prepend(n);
        });
      }
      document.querySelectorAll('.bar-name, .bar-nav a').forEach((el) => el.classList.add('w'));
      // anything swept past the edge would stretch the page (and bring up
      // scrollbars): the page's content goes in a box that clips at its edges
      const clip = document.createElement('div');
      clip.className = 'sweep-clip';
      const keep = new Set([pile, card]);
      const header = document.querySelector('header.bar');
      header.before(clip);
      for (const el of [...document.body.children]) {
        if (el !== clip && !keep.has(el) && el.tagName !== 'SCRIPT') clip.append(el);
      }
      text.classList.add('is-split');
      words = [...document.querySelectorAll('.w')].map((el) => ({ el, word: true, x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0 }));
      // and the hoverboard in the header: it gets swept like the rest
      const hover = document.querySelector('.bar-board');
      if (hover) words.push({ el: hover, word: true, x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0 });
    }
    // where each one sits at home (when they're all home)
    if (words.every((w) => !w.x && !w.y && !w.returning)) {
      for (const w of words) {
        const rect = w.el.getBoundingClientRect();
        w.cx = rect.left + scrollX + rect.width / 2;
        w.cy = rect.top + scrollY + rect.height / 2;
        w.rho = Math.max(rect.width, rect.height * 1.4) / 2;
      }
    }
  }
  // Books go back to where the heap had them, the ones swept off the page
  // sliding back in from where they went.
  function booksHome() {
    for (const b of [...state.values()]) {
      if (b.extra) {
        // from the flood: all of it clears away at once, dropping off the
        // bottom of the screen (gone for good)
        state.delete(b.el);
        if (b.out || still.matches) { b.el.remove(); continue; }
        b.returning = true;
        const drop = innerHeight + scrollY - (b.cy + b.y) + size.h * 1.5;
        b.el.animate([
          { translate: `${b.x}px ${b.y}px`, rotate: `${b.r}deg` },
          { translate: `${b.x + rand(-40, 40)}px ${b.y + drop}px`, rotate: `${b.r + rand(-60, 60)}deg` },
        ], { duration: 520 + rand(0, 260), delay: rand(0, 220), easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' })
          .finished.then(() => b.el.remove(), () => b.el.remove());
        continue;
      }
      if (!b.x && !b.y && b.r === b.r0) continue;
      b.returning = true;
      b.vx = b.vy = b.vr = 0;
      const far = Math.hypot(b.x, b.y);
      const from = { translate: `${b.x}px ${b.y}px`, rotate: `${b.r}deg` };
      b.el.style.translate = '0 0';
      b.el.style.rotate = `${b.r0}deg`;
      b.r = b.r0;
      edges(b);
      b.el.animate([from, { translate: '0 0', rotate: `${b.r0}deg` }], {
        duration: still.matches ? 0 : 550 + Math.min(far, 1000) * .45,
        delay: still.matches ? 0 : Math.random() * 300,
        easing: 'cubic-bezier(.3,1.15,.5,1)',
      }).finished.then(() => {
        Object.assign(b, { x: 0, y: 0, returning: false, out: false, moving: false });
      }, () => {});
    }
    touched = false;
  }
  function wordsHome() {
    for (const w of words) {
      if (!w.x && !w.y && !w.r) continue;
      const from = { translate: `${w.x}px ${w.y}px`, rotate: `${w.r}deg` };
      w.returning = true;
      w.vx = w.vy = w.vr = 0;
      const far = Math.hypot(w.x, w.y);
      w.el.animate([from, { translate: '0 0', rotate: '0deg' }], {
        duration: still.matches ? 0 : 500 + Math.min(far, 900) * .5,
        delay: still.matches ? 0 : Math.random() * 250,
        easing: 'cubic-bezier(.3,1.25,.5,1)',
      }).finished.then(() => {
        Object.assign(w, { x: 0, y: 0, r: 0, returning: false, out: false });
        w.el.style.translate = w.el.style.rotate = w.el.style.zIndex = '';
      }, () => {});
      w.el.style.translate = '0 0';
      w.el.style.rotate = '0deg';
    }
  }

  // ------------------------------------------------------------ sweeping
  // Pressed, the bristles shove anything in their way, book or word, out in
  // front of them at the broom's speed; one caught near an end turns and slips
  // off sideways. Loose things skid to a stop, and a sliding one that hits
  // another hands on some of its speed and sets it spinning. Nothing changes
  // its place in the stacking order. Whatever's pushed off the page waits
  // there; putting the broom down brings everything home.
  let loop = 0;
  // (the stacking order never changes: what's on top stays on top)
  function wake(b) { b.moving = true; }
  function step() {
    loop = 0;
    const W = size.W, floor = parseFloat(pile.style.height);
    const speed = Math.hypot(brush.vx, brush.vy);
    const ux = Math.cos(brush.a), uy = Math.sin(brush.a);
    let going = brush.down, gone = false;
    const live = [...state.values()].filter((b) => !b.falling && !b.out && !b.returning).concat(brush.booksOnly ? [] : words.filter((w) => !w.returning && !w.out));
    // how far the broom's come since the last frame: a fast stroke covers a
    // lot of ground between frames, and everything along that stretch counts
    // as swept (else it would jump straight over things)
    const travelled = brush.down
      ? Math.min(900, Math.max(0, (brush.x - brush.lx) * ux + (brush.y - brush.ly) * uy)) : 0;
    brush.lx = brush.x; brush.ly = brush.y;
    if (brush.down) {
      for (const b of live) {
        const px = b.cx + b.x - brush.x, py = b.cy + b.y - brush.y;
        const u = px * ux + py * uy, v = -px * uy + py * ux;
        const front = b.rho * .7;
        if (u > -b.rho * .5 - travelled && u < front && Math.abs(v) < HEAD / 2 + b.rho * .45) {
          const push = front - u;
          b.x += ux * push; b.y += uy * push;
          const along = b.vx * ux + b.vy * uy;
          if (along < speed) { b.vx += ux * (speed - along); b.vy += uy * (speed - along); }
          b.vr += (v / (HEAD / 2)) * Math.min(speed, 1.5) * (b.word ? 2.2 : 1.4);
          const ex = Math.max(0, Math.abs(v) - HEAD / 2 + b.rho * .3) / b.rho;
          b.vx += -uy * Math.sign(v) * ex * speed * .3;
          b.vy += ux * Math.sign(v) * ex * speed * .3;
          wake(b);
          b.dirty = true;
          if (!b.word) touched = true;
        }
      }
    }
    // knocks: only things closing on each other; resting overlaps stay put
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      for (let k = i + 1; k < live.length; k++) {
        const c = live[k];
        if (Math.abs(a.vx) + Math.abs(a.vy) + Math.abs(c.vx) + Math.abs(c.vy) < .03) continue;
        const dx = (c.cx + c.x) - (a.cx + a.x), dy = (c.cy + c.y) - (a.cy + a.y);
        const dist = Math.hypot(dx, dy);
        if (dist > (a.rho + c.rho) * .62 || dist < .5) continue;
        const nx = dx / dist, ny = dy / dist;
        const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
        if (rel <= 0) continue;
        const j = rel * .7;
        a.vx -= j * nx; a.vy -= j * ny;
        c.vx += j * nx; c.vy += j * ny;
        const t = (a.vx - c.vx) * -ny + (a.vy - c.vy) * nx;
        a.vr -= t * 3; c.vr += t * 3 + (Math.random() - .5) * rel * 4;
        wake(c);
      }
    }
    for (const b of live) {
      if (!b.dirty && Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vr) <= .01) { b.moving = false; continue; }
      b.dirty = false;
      going = true;
      b.x += b.vx * 16; b.y += b.vy * 16; b.r += b.vr;
      b.vx *= .93; b.vy *= .93; b.vr *= .9;  // floor friction: they skid, then stop
      b.el.style.translate = `${b.x.toFixed(1)}px ${b.y.toFixed(1)}px`;
      b.el.style.rotate = `${b.r.toFixed(1)}deg`;
      if (!b.word && Math.abs(b.r - b.sr) > 3) edges(b);
      const cx = b.cx + b.x, cy = b.cy + b.y, m = b.rho * 1.7;  // (tilted, a corner reaches further)
      // the game: over the goal line between the posts
      if (game && b.game && !game.over && cy < game.line && cx > game.left && cx < game.right) {
        b.out = true; b.vx = b.vy = b.vr = 0;
        scored(b);
        continue;
      }
      // more than halfway over an edge: it slides the rest of the way off, like
      // something pushed off a table (the broom can't get behind it there)
      if (cx < 0) b.vx = Math.min(b.vx, -.5);
      else if (cx > W) b.vx = Math.max(b.vx, .5);
      if (cy > floor) b.vy = Math.max(b.vy, .5);
      else if (cy < 0) b.vy = Math.min(b.vy, -.5);
      if (cx < -m || cx > W + m || cy < -m || cy > floor + m) {
        // off the page: it stays there (out of sight) until it's brought home
        b.out = true;
        b.vx = b.vy = b.vr = 0;
        gone = true;
        if (b.game) wide(b);  // wide of the goal
      }
    }
    if (gone && !game) cleared();
    if (going) loop = requestAnimationFrame(step);
  }
  const kick = () => { if (!loop) loop = requestAnimationFrame(step); };

  // ------------------------------------------------------------ holding it
  // Click the broom to pick it up: it's your pointer now, anywhere on the page.
  // Press, hold and drag to sweep. A click without a drag (or Escape) puts it
  // down: it goes back to leaning on the heap, and the words go home. While
  // you're holding it, clicks sweep rather than follow links or open books.
  let swallow = false;
  // `booksOnly`: handed over by the flood, it sweeps only books, so you can dig
  // the page out from under them (picked up from where it leans, everything)
  function pickUp(e, booksOnly = false) {
    brush.booksOnly = booksOnly;
    if (!booksOnly) wordsReady();
    brush.held = true;
    document.documentElement.classList.add('broom-on');
    broom.classList.add('is-moving');
    brush.x = e.pageX; brush.y = e.pageY; brush.a = 0; brush.vx = brush.vy = 0;
    drawBroom();
    setTimeout(() => broom.classList.remove('is-moving'), 200);
  }
  function putDown() {
    if (!brush.held) return;
    brush.held = brush.down = false;
    document.documentElement.classList.remove('broom-on', 'is-sweeping');
    broom.classList.add('is-moving');
    Object.assign(brush, parked, { vx: 0, vy: 0 });
    drawBroom();
    setTimeout(() => broom.classList.remove('is-moving'), 450);
    endGame();
    wordsHome();
    booksHome();
  }
  broom.addEventListener('pointerdown', (e) => {
    if (brush.held || e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    swallow = true;
    pickUp(e);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!brush.held || e.button > 0 || card.open) return;
    if (e.target.closest?.('.game-back, .game-board')) return;  // the way out, and the top 10: not a sweep
    e.preventDefault();  // no text selection, no focus: it's a sweep
    swallow = true;
    brush.down = true;
    brush.x = e.pageX; brush.y = e.pageY; brush.t = e.timeStamp; brush.vx = brush.vy = 0;
    brush.start = [e.pageX, e.pageY];
    brush.lx = e.pageX; brush.ly = e.pageY;
    moved = false;
    document.documentElement.classList.add('is-sweeping');
    drawBroom();
    kick();
  });
  const pointer = { pageX: 0, pageY: 0 };  // where it was last seen
  addEventListener('pointermove', (e) => {
    pointer.pageX = e.pageX; pointer.pageY = e.pageY;
    if (!brush.held) return;
    const dx = e.pageX - brush.x, dy = e.pageY - brush.y, dt = Math.max(4, e.timeStamp - brush.t);
    brush.vx = brush.vx * .6 + (dx / dt) * .4;
    brush.vy = brush.vy * .6 + (dy / dt) * .4;
    const sp = Math.hypot(dx, dy);
    if (sp > 1.5 && sp < 400) {
      // turns to face the way it's going, smoothly
      let d = Math.atan2(dy, dx) - brush.a;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      brush.a += d * Math.min(1, sp / 30);
    }
    brush.x = e.pageX; brush.y = e.pageY; brush.t = e.timeStamp;
    if (brush.down && Math.hypot(e.pageX - brush.start[0], e.pageY - brush.start[1]) > 6) moved = true;
    drawBroom();
    if (brush.down) kick();
  }, { passive: true });
  const lift = () => {
    if (!brush.down) return;
    brush.down = false;
    brush.vx = brush.vy = 0;
    document.documentElement.classList.remove('is-sweeping');
    if (!moved) { if (game?.over) again(); else if (!askToStop()) putDown(); } else { drawBroom(); if (game) game.asking = 0; }
    setTimeout(() => { moved = false; }, 0);
  };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
  // (a drag between two things fires no click: don't let the flag eat a later one)
  addEventListener('pointerup', () => setTimeout(() => { swallow = false; }, 0));
  // the click that ends a pick-up, a sweep or a put-down does nothing else
  document.addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && brush.held && !card.open && !askToStop()) putDown(); });

  // ------------------------------------------------------------ too many books
  // The flood: a ridiculous number of books (my reads, over and over, there
  // aren't enough to do it once) pour in from above and bury the page right up
  // to the header; once they've landed, the broom jumps into your hand, for
  // books only, to dig the page back out. Putting it down (a click, or
  // Escape) clears the lot in one go: the flood drops off the bottom of the
  // screen and the original heap goes home.
  function flood(e) {
    const { W, w, h } = size;
    const floor = parseFloat(pile.style.height);
    const viewTop = scrollY;
    const roof = document.querySelector('header.bar').getBoundingClientRect().bottom + viewTop + 6;
    // the heap as it stands now
    const cols = new Array(Math.ceil(W / COL) + 1).fill(-h * .5);
    for (const b of state.values()) {
      if (b.out) continue;
      const rect = b.el.getBoundingClientRect();
      const top = floor - (rect.top + scrollY);
      for (let c = Math.max(0, Math.floor(rect.left / COL)); c < Math.min(cols.length, Math.ceil(rect.right / COL)); c++) {
        cols[c] = Math.max(cols[c], top - rect.height * .3);
      }
    }
    // enough to fill the screen a few books deep
    const count = Math.max(60, Math.min(260, Math.round(W * (innerHeight - (roof - viewTop)) / (w * h * .42))));
    const deck = [...list].sort(() => Math.random() - .5);
    const tilt = () => (Math.random() < .25 ? (Math.random() < .5 ? -1 : 1) * rand(70, 110) : rand(-40, 40));
    const spread = Math.max(1600, count * 9);  // they all arrive within a couple of seconds
    let n = 0;
    const landing = [];
    for (let i = 0; i < count; i++) {
      const at = settle(cols, floor, (bw) => rand(-bw * .3, W - bw * .7), () => floor - roof, tilt);
      if (!at) continue;
      const b = makeBook(deck[i % deck.length], at.cx, at.cy, at.r);
      b.extra = true;
      if (still.matches) continue;
      b.falling = true;
      const fall = at.cy - viewTop + h + 40;
      const anim = b.el.animate([
        { translate: `0 ${-fall}px`, rotate: `${at.r + rand(-90, 90)}deg`, easing: 'cubic-bezier(.5,0,.9,.4)' },
        { translate: '0 0', rotate: `${at.r}deg`, offset: .82, easing: 'ease-out' },
        { translate: '0 -6px', rotate: `${at.r * .97}deg`, offset: .91, easing: 'ease-in' },
        { translate: '0 0', rotate: `${at.r}deg` },
      ], { duration: 380 + Math.sqrt(fall) * 14, delay: (n++ / count) * spread + rand(0, 120), fill: 'backwards' });
      landing.push(anim.finished.then(() => { b.falling = false; }, () => { b.falling = false; }));
    }
    // once the last one's landed, here's the broom: wherever the pointer is now
    Promise.allSettled(landing).then(() => {
      if (!brush.held && state.size) pickUp(pointer.pageX ? pointer : e, true);
    });
  }
  if (toggle) toggle.addEventListener('click', (e) => {
    if (!list) return;  // not loaded: the link goes to the shelf
    e.preventDefault();
    flood(e);
  });

  // ------------------------------------------------------------ the game
  // Sweep absolutely everything off the page (every book and every word, with
  // the broom you picked up yourself) and it's "Game On.": a goal appears at
  // the top, and books get tossed onto the empty page, quicker and quicker.
  // Hockey them up into the net. Knock one off any other edge and that's a
  // wide; three wides and you're out. Let ten pile up on the floor and you're
  // buried. Either way it's "Game Over.": click to go again, or put the broom
  // down (Escape) to tidy up.
  const WIDES = 3, BURIED = 10, BEST = 'dhr-hockey-best';
  let game = null;
  function cleared() {
    if (!brush.held || brush.booksOnly || game || !words.length) return;
    for (const b of state.values()) if (!b.out) return;
    for (const w of words) if (!w.out) return;
    gameOn();
  }

  // writes a line into the middle of the screen, like "dhr" in the header
  function headline(text, sub = '', back = false) {
    const el = document.createElement('div');
    el.className = 'game-title';
    el.innerHTML = `<span>${esc(text)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}`
      + (back ? '<a class="game-back" href="/">Back to the site</a>' : '');
    document.body.append(el);
    return el;
  }

  function gameOn() {
    const mouth = Math.min(size.W * .4, Math.max(240, size.w * 3.4));
    let best = 0;
    try { best = +localStorage.getItem(BEST) || 0; } catch {}
    game = {
      score: 0, wides: 0, best, over: false, timer: 0, started: 0, asking: 0,
      line: scrollY + 34,  // the goal line, down from the top edge
      left: size.W / 2 - mouth / 2, right: size.W / 2 + mouth / 2,
      els: [],
    };
    const g = game;
    const title = headline('Game On.');
    game.els.push(title);
    title.animate([{ opacity: 1 }, { opacity: 1, offset: .75 }, { opacity: 0 }], { duration: still.matches ? 1600 : 2600, fill: 'forwards' })
      .finished.then(() => { title.remove(); if (game === g) kickOff(); }, () => title.remove());
  }

  function kickOff() {
    // the goal: a net along the top edge, open to the field, a post each side
    const goal = document.createElement('div');
    goal.className = 'game-goal';
    goal.style.left = `${game.left}px`;
    goal.style.width = `${game.right - game.left}px`;
    goal.style.top = `${game.line - 34}px`;
    goal.style.height = '34px';
    pile.append(goal);
    // the score, bottom left; wides and the floor, bottom right
    const score = document.createElement('div');
    score.className = 'game-score';
    const hud = document.createElement('div');
    hud.className = 'game-hud';
    hud.innerHTML = `<div class="game-wides">${'<i></i>'.repeat(WIDES)}</div><div class="game-floor">${'<i></i>'.repeat(BURIED)}</div>`;
    document.body.append(score, hud);
    game.els.push(goal, score, hud);
    Object.assign(game, { goal, scoreEl: score, hud, started: performance.now() });
    // a signed note of when this game began, for the top 10 (see board below)
    game.token = api({ start: true }).then((r) => r.token, () => null);
    tally();
    toss();
  }

  const onFloor = () => [...state.values()].filter((b) => b.game && !b.out && !b.falling).length;
  function tally() {
    if (!game?.scoreEl) return;
    game.scoreEl.innerHTML = `<span>${game.score}</span><small>${game.best ? `best ${Math.max(game.best, game.score)}` : ''}</small>`;
    game.hud.querySelectorAll('.game-wides i').forEach((i, k) => i.classList.toggle('is-gone', k < game.wides));
    const n = onFloor();
    game.hud.querySelectorAll('.game-floor i').forEach((i, k) => i.classList.toggle('is-on', k < n));
    game.hud.classList.toggle('is-close', n >= BURIED - 2);
  }

  // a book tossed onto the page from the top, landing out in the field
  function toss() {
    if (!game || game.over) return;
    const g = game;
    const data = list[Math.floor(Math.random() * list.length)];
    const cx = size.W * rand(.1, .9), cy = scrollY + innerHeight * rand(.42, .86);
    const b = makeBook(data, cx, cy, rand(-40, 40));
    b.extra = b.game = true;
    const settleIn = () => {
      b.falling = false;
      if (game !== g || g.over) return;
      b.dirty = true;  // it lands where it lands: no skid after the bounce
      kick();
      tally();
      if (onFloor() >= BURIED) gameOver('Buried.');
    };
    if (still.matches) settleIn();
    else {
      b.falling = true;
      const fall = cy - scrollY + size.h + 40;
      b.el.animate([
        { translate: `0 ${-fall}px`, rotate: `${b.r + rand(-120, 120)}deg`, easing: 'cubic-bezier(.5,0,.9,.4)' },
        { translate: '0 0', rotate: `${b.r}deg`, offset: .85, easing: 'ease-out' },
        { translate: '0 -5px', rotate: `${b.r}deg`, offset: .93 },
        { translate: '0 0', rotate: `${b.r}deg` },
      ], { duration: 650, fill: 'backwards' }).finished.then(settleIn, settleIn);
    }
    // quicker and quicker: from one every 2.4s down to one every 0.65s
    const secs = (performance.now() - g.started) / 1000;
    g.timer = setTimeout(toss, Math.max(650, 2400 - secs * 22 - g.score * 25));
  }

  function scored(b) {
    if (game.over) return;
    game.score++;
    tally();
    const n = game.scoreEl.querySelector('span');
    n.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 400, easing: 'cubic-bezier(.3,1.6,.5,1)' });
    // into the net
    b.el.animate([
      { translate: `${b.x}px ${b.y}px`, scale: 1, opacity: 1 },
      { translate: `${b.x}px ${b.y - 30}px`, scale: .5, opacity: 0 },
    ], { duration: 320, easing: 'ease-in', fill: 'forwards' }).finished.then(() => { state.delete(b.el); b.el.remove(); });
    game.goal.animate([{ transform: 'scaleY(1.3)' }, { transform: 'scaleY(1)' }], { duration: 300, easing: 'ease-out' });
    shout('Goal!', b.cx + b.x);
  }

  // knocked off the page anywhere but the goal
  function wide(b) {
    state.delete(b.el); b.el.remove();
    if (!game || game.over) return;
    game.wides++;
    tally();
    game.hud.animate([{ translate: '-6px 0' }, { translate: '6px 0' }, { translate: '0 0' }], { duration: 220 });
    if (game.wides >= WIDES) gameOver('Three wides.');
  }

  function shout(text, x) {
    const el = document.createElement('div');
    el.className = 'game-shout';
    el.textContent = text;
    el.style.left = `${Math.max(60, Math.min(size.W - 60, x))}px`;
    el.style.top = `${game.line - scrollY + 26}px`;
    document.body.append(el);
    el.animate([
      { opacity: 0, transform: 'translateX(-50%) scale(.6) rotate(-8deg)' },
      { opacity: 1, transform: 'translateX(-50%) scale(1.1) rotate(-4deg)', offset: .2 },
      { opacity: 1, transform: 'translate(-50%, 10px) rotate(-4deg)', offset: .7 },
      { opacity: 0, transform: 'translate(-50%, 24px) rotate(-4deg)' },
    ], { duration: 1100, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
  }

  function gameOver(why) {
    if (game.over) return;
    game.over = true;
    clearTimeout(game.timer);
    if (game.score > game.best) { try { localStorage.setItem(BEST, game.score); } catch {} }
    tally();
    const best = game.score > game.best && game.best ? 'a new best' : '';
    const goals = `${game.score} goal${game.score === 1 ? '' : 's'}`;
    const over = headline('Game Over.', `${why} ${goals}${best ? `, ${best}` : ''}. Click to go again.`, true);
    over.classList.add('is-over');
    // back to the site: the broom goes down, the game packs away, all comes home
    over.querySelector('.game-back').addEventListener('click', (e) => { e.preventDefault(); putDown(); });
    game.els.push(over);
    board(over, game);
  }

  // ------------------------------------------------------------ the top 10
  // Arcade initials, kept by /api/hockey (netlify/hockey-board.mjs). Under
  // "Game Over." the top 10 shows; if your score would make it, your row is
  // there already with three blanks to type your initials into. Offline, or
  // locally without the API, there's simply no board.
  const api = (body) => fetch('/api/hockey', body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : {}).then((r) => r.json().then((j) => (r.ok ? j : Promise.reject(j))));

  async function board(over, g) {
    const [token, got] = await Promise.all([g.token, api().catch(() => null)]);
    if (!got || game !== g) return;
    let top = got.top;
    const el = document.createElement('div');
    el.className = 'game-board';
    over.insertBefore(el, over.querySelector('.game-back'));
    const row = (e, k, mine) => `<li${mine ? ' class="is-mine"' : ''}><b>${k + 1}</b><span>${mine && !e.i ? '<input maxlength="3" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Your initials" placeholder="___">' : esc(e.i)}</span><em>${e.s}</em></li>`;
    const show = (list, mine = -1, note = '') => {
      el.innerHTML = `${note ? `<p>${esc(note)}</p>` : ''}`
        + (list.length ? `<ol>${list.map((e, k) => row(e, k, k === mine)).join('')}</ol>` : '<p>No scores yet.</p>');
    };
    // would this score make it? (ties: the earlier one stays ahead)
    let at = top.findIndex((e) => g.score > e.s);
    if (at < 0) at = top.length;
    if (!token || g.score < 1 || at >= 10) return show(top);
    show([...top.slice(0, at), { i: '', s: g.score }, ...top.slice(at)].slice(0, 10), at, 'A high score! Type your initials, then Enter.');
    const input = el.querySelector('input');
    input.focus({ preventScroll: true });
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3); });
    input.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (input.value.length < 3) return input.animate([{ translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], { duration: 200 });
      input.disabled = true;
      try {
        const r = await api({ token, initials: input.value, score: g.score });
        if (game !== g) return;
        show(r.top, r.rank - 1);
      } catch (err) {
        if (game !== g) return;
        input.disabled = false;
        input.focus();
        el.querySelector('p').textContent = err?.error ? `Hmm: ${err.error}.` : 'Couldn’t save that one, try again.';
      }
    });
  }

  // mid-game, putting the broom down (a click, or Escape) would end it: so the
  // first one only asks, and a second within a couple of seconds stops it.
  // Returns true if it asked (so don't put it down yet).
  function askToStop() {
    if (!game || game.over) return false;
    const now = performance.now();
    if (now < game.asking) return false;
    game.asking = now + 2500;
    const el = document.createElement('div');
    el.className = 'game-ask';
    el.textContent = 'Stop the game? Click again (or Esc) to stop, or keep sweeping.';
    document.body.append(el);
    game.els.push(el);
    el.animate([{ opacity: 0, translate: '-50% 6px' }, { opacity: 1, translate: '-50% 0' }, { opacity: 1, translate: '-50% 0', offset: .85 }, { opacity: 0, translate: '-50% 0' }],
      { duration: 2500, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    return true;
  }

  // after "Game Over.", a click (not a sweep) starts a fresh game
  function again() {
    const old = game;
    for (const b of [...state.values()]) if (b.game) { state.delete(b.el); b.el.remove(); }
    for (const el of old.els) el.remove();
    game = null;
    gameOn();
  }

  function endGame() {
    if (!game) return;
    clearTimeout(game.timer);
    for (const el of game.els) {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    }
    game = null;
  }

  // Leaving for another page: name the heap so it can tip off the bottom of
  // the screen (reader.css, home-pile). Only now, so arriving it's not named.
  addEventListener('pageswap', () => pile.classList.add('is-leaving'));
  addEventListener('pageshow', () => pile.classList.remove('is-leaving'));

  // ------------------------------------------------------------ start
  // After the page has settled: the text first, the covers after.
  function start() {
    fetch('/home-pile.json').then((r) => r.json()).then(async (books) => {
      list = books;
      sweptUp();
      await Promise.race([
        Promise.all([...pile.querySelectorAll('img')].map((img) => img.decode().catch(() => {}))),
        new Promise((r) => setTimeout(r, 500)),
      ]);
      document.body.append(pile);
      if (still.matches) { requestAnimationFrame(() => pile.classList.add('is-in')); return; }
      // the books rise back up into their heap, the way they tipped off it
      // going to another page (reader.css, home-pile): each from a little
      // further down, a touch apart, settling as they land
      pile.classList.add('is-in');
      for (const el of pile.children) {
        el.animate([{ transform: 'translateY(55vh) rotate(3deg)' }, { transform: 'none' }],
          { duration: 700, delay: Math.random() * 120, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'backwards' });
      }
    }).catch(() => {});
  }
  // a new screen size before anything's been swept: sweep it up afresh
  let resizing = 0;
  addEventListener('resize', () => {
    if (!list || touched) return;
    clearTimeout(resizing);
    resizing = setTimeout(() => {
      if (measure().W === size.W) return;
      for (const b of state.values()) b.el.remove();
      state.clear();
      sweptUp();
    }, 200);
  });
  // as soon as the text's in its final place (its font loaded), not waiting on the rest
  (document.fonts?.ready || Promise.resolve()).then(start);
})();

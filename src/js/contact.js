// Contact: two postcards and a post-it on the table, all of which can be
// dragged about. The fair warning is the post-it, over the address side.
// Sends it (a Netlify form) without leaving the page, then
// the card goes off in the post. Without JS the form posts normally and Netlify
// shows its own thank-you page. Styles: reader.css, "Contact: the postcard".
(function () {
  'use strict';
  const card = document.querySelector('form.postcard');
  if (!card) return;
  const status = card.querySelector('.postcard-status');
  const send = card.querySelector('.postcard-send');
  const slip = card.querySelector('.postcard-slip');

  // Everything on the desk can be picked up and moved: the two postcards, the
  // post-it, the book and the mug. Whatever you grab comes to the top of the
  // pile. Pile heights go up in twos, so the post-it can sit just above the
  // card it's stuck to (its card's z + 1). The CSS starts them at 2 to 8.
  const table = card.closest('.postcard-stack');
  const front = table && table.querySelector('.postcard-front');
  let top = 10;
  const raise = () => (top += 2);
  const zOf = (el) => parseInt(getComputedStyle(el).zIndex, 10) || 0;
  let stuckTo = slip ? card : null;  // the card the post-it moves with, if any

  // The post-it starts inside the card it's stuck to (so it sits right without
  // JS). The first time anything moves, it's lifted out onto the table at the
  // same spot, and from then on follows its card by hand: that way it always
  // stays on top of the card it's on, even when that card is lower in the pile.
  const centre = () => { const r = slip.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const loosen = () => {
    if (!slip || slip.parentNode === table) return;
    const c = centre();
    Object.assign(slip.style, { position: 'absolute', width: slip.offsetWidth + 'px', minHeight: slip.offsetHeight + 'px', right: 'auto', bottom: 'auto', margin: '0', zIndex: zOf(stuckTo) + 1 });
    table.appendChild(slip);
    // its centre back where it was (it turns about its top edge, so measure)
    slip.style.left = slip.style.top = '0px';
    const p = centre();
    slip.style.left = (c.x - p.x) + 'px';
    slip.style.top = (c.y - p.y) + 'px';
  };
  // put el inside parent with its centre at screen point c. The parent may be
  // moved and tilted, so try three spots, see where they land, and solve.
  const placeAt = (el, parent, c) => {
    const mid = () => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const at = (u, v) => { el.style.left = u + 'px'; el.style.top = v + 'px'; return mid(); };
    const p0 = at(0, 0), p1 = at(100, 0), p2 = at(0, 100);
    const ax = (p1.x - p0.x) / 100, ay = (p1.y - p0.y) / 100;
    const bx = (p2.x - p0.x) / 100, by = (p2.y - p0.y) / 100;
    const dx = c.x - p0.x, dy = c.y - p0.y, det = ax * by - bx * ay;
    at((dx * by - bx * dy) / det, (ax * dy - dx * ay) / det);
  };
  const nudgeSlip = (dx, dy) => {
    slip.style.left = (parseFloat(slip.style.left) + dx) + 'px';
    slip.style.top = (parseFloat(slip.style.top) + dy) + 'px';
  };

  const draggable = (el, { touch = true, skip = null, move, beforeGrab, onGrab, onMoveStart, onDrop } = {}) => {
    let last = null, from = null, moved = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || last) return;
      if (skip && e.target.closest(skip)) return;  // typing, not moving
      if (!touch && e.pointerType === 'touch') return;  // leave the page scrollable
      e.preventDefault();
      e.stopPropagation();
      loosen();
      el.setPointerCapture(e.pointerId);
      last = from = { x: e.clientX, y: e.clientY };
      moved = false;
      if (beforeGrab) beforeGrab();  // while the pile is still as it was
      el.style.zIndex = raise();
      el.classList.remove('is-nudge');
      el.classList.add('is-dragging');
      if (onGrab) onGrab();
    });
    el.addEventListener('pointermove', (e) => {
      if (!last) return;
      if (!moved) {
        if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 4) return;  // not a drag yet
        moved = true;
        if (onMoveStart) onMoveStart();
      }
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      move(dx, dy);
    });
    const end = (e) => {
      if (!last) return;
      last = null;
      el.classList.remove('is-dragging');
      if (onDrop) onDrop(e, moved);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };

  // Height. Everything has a thickness (paper barely any, the book some, the
  // mug a lot), and rests on the highest thing under it: the higher it sits,
  // the closer it is to you, so the bigger it looks and the deeper its shadow
  // (--lift, in reader.css). Worked out whenever something's picked up or put
  // down. Paper (or the book) dropped across the mug's rim slides off it;
  // dropped well over it, it's propped up on top.
  const pieces = [];
  const held = new Set();
  const mug = table && table.querySelector('.desk-mug');
  const book = table && table.querySelector('.desk-book');
  const watch = table && table.querySelector('.desk-watch');
  const area = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  const meet = (a, b) => area({ left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) });
  // the mug is two shapes, the cup and the handle on its left (see the SVG's
  // viewBox: 124 x 100, the cup x 30-118 (its rim y 6-94, its side showing
  // below that to 97), the handle x 5-43, y 31-69)
  const mugParts = () => {
    const r = mug.getBoundingClientRect(), x = (f) => r.left + r.width * f / 124, y = (f) => r.top + r.height * f / 100;
    return [
      { left: x(30), right: x(118), top: y(6), bottom: y(97) },
      { left: x(5), right: x(43), top: y(31), bottom: y(69) },
    ];
  };
  // the watch: the case and the open lid (viewBox 420 x 260: the case x 204-406,
  // y 49-251, with its bow up to y 9; the lid x 2-198, y 52-248); shut, just the case
  const watchParts = () => {
    const r = watch.querySelector('.watch-body').getBoundingClientRect(), x = (f) => r.left + r.width * f / 420, y = (f) => r.top + r.height * f / 260;
    const parts = [{ left: x(204), right: x(406), top: y(9), bottom: y(251) }];
    if (!watch.classList.contains('is-shut')) parts.push({ left: x(2), right: x(198), top: y(52), bottom: y(248) });
    return parts;
  };
  const partsOf = (p) => (p.el === mug ? mugParts() : p.el === watch ? watchParts() : [p.el.getBoundingClientRect()]);
  const sum = (parts) => parts.reduce((t, r) => t + area(r), 0);
  const overlap = (as, bs) => as.reduce((t, a) => t + bs.reduce((u, b) => u + meet(a, b), 0), 0);
  const middle = (parts) => {
    const r = parts[0];
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  };
  const shown = (el) => el.isConnected && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const inCard = () => slip && slip.parentNode !== table;  // not yet lifted out of its card
  const settle = () => {
    const list = pieces
      .filter((p) => !held.has(p) && shown(p.el) && !(p.el === slip && inCard()))
      .map((p) => ({ p, z: zOf(p.el), r: partsOf(p) }))
      .sort((a, b) => a.z - b.z);
    const lift = new Map();
    list.forEach((a, i) => {
      let h = 0;
      for (let j = 0; j < i; j++) {
        const b = list[j];
        if (overlap(a.r, b.r) > .06 * Math.min(sum(a.r), sum(b.r))) h = Math.max(h, lift.get(b) + b.p.thick);
      }
      lift.set(a, h);
      a.p.el.style.setProperty('--lift', h.toFixed(2));
    });
  };
  const settling = (els, ms = 380) => {
    els.forEach((el) => el.classList.add('is-settling'));
    setTimeout(() => { els.forEach((el) => el.classList.remove('is-settling')); settle(); }, ms);
  };
  // slide p straight away from `from` until they no longer overlap
  const slideAway = (p, from) => {
    const mine = partsOf(p), theirs = partsOf(from);
    const m = middle(mine), t = middle(theirs);
    let vx = m.x - t.x, vy = m.y - t.y;
    const n = Math.hypot(vx, vy) || 1;
    vx /= n; vy /= n;
    const moved = (k) => mine.map((r) => ({ left: r.left + vx * k, right: r.right + vx * k, top: r.top + vy * k, bottom: r.bottom + vy * k }));
    const small = .005 * Math.min(sum(mine), sum(theirs));
    let d = 0;
    while (d < 900 && overlap(moved(d), theirs) > small) d += 6;
    return slideBy(p, vx * d, vy * d);
  };
  const slideBy = (p, dx, dy) => {
    const riders = [p.el, ...(stuckTo === p.el ? [slip] : [])];
    settling(riders);
    p.shift(dx, dy);
    // and it twists a little as it goes: a fresh tilt, either way, within 9
    // degrees of how it usually sits (so it never winds round), at least 3
    // degrees off its last one (so you see it)
    const was = parseFloat(p.el.dataset.spin || 0);
    let spin;
    do spin = (Math.random() * 2 - 1) * 9; while (Math.abs(spin - was) < 3);
    const turn = spin - was;
    // a post-it stuck to it turns with it, round the card's middle, not its
    // own: it swings to the same spot on the card, as well as tilting
    if (stuckTo === p.el) {
      // the post-it turns about the middle of its top edge (where it's stuck)
      const c = p.el.getBoundingClientRect(), t0 = table.getBoundingClientRect(), cs = getComputedStyle(slip);
      const ox = t0.left + slip.offsetLeft + slip.offsetWidth / 2 + (parseFloat(cs.getPropertyValue('--dx')) || 0);
      const oy = t0.top + slip.offsetTop + (parseFloat(cs.getPropertyValue('--dy')) || 0);
      const x = ox - (c.left + c.right) / 2, y = oy - (c.top + c.bottom) / 2;
      const t = turn * Math.PI / 180;
      nudgeSlip(x * Math.cos(t) - y * Math.sin(t) - x, x * Math.sin(t) + y * Math.cos(t) - y);
    }
    riders.forEach((el) => { el.dataset.spin = (parseFloat(el.dataset.spin || 0) + turn).toFixed(1); el.style.setProperty('--spin', el.dataset.spin + 'deg'); });
    return true;
  };
  const below = (q, p) => q && shown(q.el) && zOf(q.el) < zOf(p.el);
  // The book's real outline (it's tilted, so its bounding box is far bigger
  // than it is) against the cup's circle: does the cup touch the book?
  const bookShape = () => {
    const r = book.getBoundingClientRect(), cs = getComputedStyle(book);
    const k = parseFloat(cs.scale) || 1, a = (parseFloat(cs.rotate) || 0) * Math.PI / 180;
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: book.offsetWidth * k / 2, h: book.offsetHeight * k / 2, a };
  };
  const cupCircle = () => {
    const c = mugParts()[0];
    return { x: (c.left + c.right) / 2, y: (c.top + c.bottom) / 2, r: (c.right - c.left) / 2 };
  };
  const touches = (c, b) => {
    const dx = c.x - b.x, dy = c.y - b.y, cos = Math.cos(b.a), sin = Math.sin(b.a);
    const u = dx * cos + dy * sin, v = -dx * sin + dy * cos;  // in the book's own frame
    const nu = Math.max(-b.w, Math.min(b.w, u)), nv = Math.max(-b.h, Math.min(b.h, v));
    return Math.hypot(u - nu, v - nv) < c.r - 2;
  };
  const slideOff = (p) => {
    const mugP = pieces.find((q) => q.el === mug), bookP = pieces.find((q) => q.el === book);
    // the mug never goes on the book (I love books): off it slides, straight
    // away from the book's middle, until the cup's clear of it
    if (p.el === mug) {
      if (!below(bookP, p)) return false;
      const b = bookShape(), c = cupCircle();
      if (!touches(c, b)) return false;
      let vx = c.x - b.x, vy = c.y - b.y;
      const n = Math.hypot(vx, vy) || 1;
      vx /= n; vy /= n;
      let d = 0;
      while (d < 1200 && touches({ x: c.x + vx * d, y: c.y + vy * d, r: c.r }, b)) d += 6;
      return slideBy(p, vx * (d + 8), vy * (d + 8));
    }
    // anything else across the mug's rim slides off it; well over it, it's propped up
    if (!below(mugP, p)) return false;
    const on = overlap(partsOf(p), partsOf(mugP)) / sum(partsOf(mugP));
    return on >= .04 && on <= .45 ? slideAway(p, mugP) : false;
  };

  // pick it up (lifted, so it's in your hand) and put it down (settles)
  const piece = (el, { thick, touch = false, skip = null, shift, beforeGrab: before, onGrab, onMoveStart, onDrop }) => {
    const beforeGrab = () => { if (el !== mug) stainIfUnder(el); if (before) before(); };
    const p = { el, thick, shift };
    pieces.push(p);
    const riders = () => [p, ...(slip && stuckTo === el ? pieces.filter((q) => q.el === slip) : [])];
    draggable(el, {
      touch,
      skip,
      move: shift,
      beforeGrab,
      onMoveStart,
      onGrab: () => {
        if (slip && stuckTo === el) slip.style.zIndex = zOf(el) + 1;
        riders().forEach((q) => { held.add(q); q.el.style.setProperty('--lift', '2.5'); });
        if (onGrab) onGrab();
        settle();  // whatever it was holding up settles back down
      },
      onDrop: (e, moved) => {
        if (onDrop) onDrop(e, moved);
        riders().forEach((q) => held.delete(q));
        if (!slideOff(p)) settle();
      },
    });
    return p;
  };
  // a card, the book or the mug: moved by --dx / --dy (the CSS adds them to
  // its resting place), taking the post-it along if it's stuck to it
  const offsetShift = (el) => {
    let x = 0, y = 0;
    return (dx, dy) => {
      x += dx; y += dy;
      el.style.setProperty('--dx', x + 'px');
      el.style.setProperty('--dy', y + 'px');
      if (slip && stuckTo === el) nudgeSlip(dx, dy);
    };
  };
  if (front) piece(front, { thick: .15, shift: offsetShift(front) });
  piece(card, { thick: .15, skip: 'input, textarea, button, label, .postcard-slip', shift: offsetShift(card) });
  if (book) piece(book, { thick: 1.7, shift: offsetShift(book) });

  // The mug: wherever it's been sitting, it leaves a coffee ring on whatever
  // it was on (the post-it, a card, the book, or the desk), when it's lifted
  // off, or when that thing is pulled out from under it. A ring on something
  // moves with it, clipped to its edges.
  let stainIfUnder = () => {};
  if (mug) {
    let settled = 0;  // since it was put down (0: it's always been there)
    const rings = [];
    const cupMiddle = () => { const m = mug.getBoundingClientRect(); return { x: m.left + m.width * 74 / 124, y: m.top + m.height / 2 }; };
    // what the cup's standing on: the highest thing under its middle that's
    // lower in the pile than the mug (a card propped on top of it isn't)
    const underCup = () => {
      const c = cupMiddle(), z = zOf(mug);
      for (const el of document.elementsFromPoint(c.x, c.y)) {
        if (mug.contains(el)) continue;
        if (!table.contains(el)) return null;
        const host = el.closest('.postcard-slip, .postcard, .desk-book, .desk-watch');
        if (!host) return null;  // the desk
        if (zOf(host) < z) return host.matches('.desk-watch') ? null : host;
      }
      return null;
    };
    stainIfUnder = (el) => {
      if (!shown(mug) || underCup() !== el) return;
      ring();
      settled = Date.now();  // it's now sitting on whatever was under that
    };
    const ring = (at) => {
      if (Date.now() - settled < 400) return;  // just put down, not long enough
      const c = at ? at.c : cupMiddle();
      const host = at ? at.host : underCup();
      let on = table;
      if (host) {
        on = host.querySelector(':scope > .desk-stains');
        if (!on) { on = document.createElement('span'); on.className = 'desk-stains'; host.appendChild(on); }
      }
      const r = document.createElement('span');
      r.className = 'desk-ring';
      r.style.rotate = Math.round(Math.random() * 360) + 'deg';
      on.appendChild(r);
      placeAt(r, on, c);
      rings.push(r);
      if (rings.length > 6) rings.shift().remove();
    };
    // the ring's left where it was sitting, once it actually moves (a click
    // to sip doesn't leave one)
    let was = null;
    const sip = makeSip();
    piece(mug, {
      thick: 4,
      shift: offsetShift(mug),
      beforeGrab: () => { was = { c: cupMiddle(), host: underCup() }; },  // before it's lifted to the top
      onMoveStart: () => ring(was),
      onDrop: (e, moved) => { if (moved) settled = Date.now(); else sip(); },
    });
  }

  // The pocket watch: it keeps the time where you are, the small seconds
  // stepping five times a second (an 18,000-beat movement); click it to shut
  // or open the lid.
  if (watch) {
    const hand = (sel, cx, cy) => { const g = watch.querySelector(sel); return (deg) => g.setAttribute('transform', `rotate(${deg.toFixed(2)} ${cx} ${cy})`); };
    const hour = hand('.watch-hour', 305, 150), minute = hand('.watch-min', 305, 150), second = hand('.watch-sec', 305, 190);
    const beats = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 5;
    const tick = () => {
      const t = new Date(), s = t.getSeconds() + Math.floor(t.getMilliseconds() / (1000 / beats)) / beats;
      second(s * 6);
      minute(t.getMinutes() * 6 + t.getSeconds() * .1);
      hour((t.getHours() % 12) * 30 + t.getMinutes() * .5);
    };
    tick();
    let timer = null;
    const run = () => {
      clearInterval(timer);
      timer = document.hidden ? null : setInterval(tick, 1000 / beats);
      tick();
    };
    document.addEventListener('visibilitychange', run);
    run();
    let turning = null;
    const toggle = () => {
      const shut = !watch.classList.contains('is-shut');
      watch.classList.toggle('is-shut', shut);
      // halfway round, edge on, the lid shows its other side
      clearTimeout(turning);
      turning = setTimeout(() => watch.classList.toggle('is-shut-face', shut), 250);
    };
    piece(watch, { thick: .5, shift: offsetShift(watch), onDrop: (e, moved) => { if (!moved) toggle(); } });
  }

  // A sip: the coffee sits lower in the mug. Seen from above and a little in
  // front, a lower surface shows further down, with more of the inside wall
  // above it, a shadow from the rim across its top, and a faint tide mark
  // left on the wall where it was. Empty, the next click fills it up again.
  function makeSip() {
    const coffee = mug.querySelector('.mug-coffee'), tide = mug.querySelector('.mug-tide');
    const shade = mug.querySelector('.mug-shade');
    const drop = [0, 4, 8, 12, 16];  // how far down the surface shows, per sip
    const R = 37, cx = 74, cy = 50;
    let at = 0;
    const show = () => {
      const empty = at === drop.length;
      const d = empty ? 30 : drop[at];
      coffee.style.transform = `translate(0, ${empty ? 24 : d}px)`;
      // the rim's shadow: the mug's opening, less where the light gets in
      shade.setAttribute('d', `M${cx - R} ${cy}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z` +
        `M${cx - R} ${cy + d * .55 + 3}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z`);
      shade.style.opacity = d ? Math.min(.3, .1 + d * .012) : 0;
      mug.classList.toggle('is-empty', empty);
    };
    show();
    return () => {
      if (at === drop.length) {  // empty: a refill
        at = 0;
        tide.replaceChildren();
      } else {
        const mark = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        mark.setAttribute('cx', cx);
        mark.setAttribute('cy', cy + drop[at]);
        mark.setAttribute('r', R);
        tide.appendChild(mark);
        at++;
      }
      show();
    };
  }

  // keyboard: tabbing into the form brings it to the top of the pile
  card.addEventListener('focusin', () => {
    if (zOf(card) === top) return;
    card.style.zIndex = raise();
    if (slip && stuckTo === card && slip.parentNode === table) slip.style.zIndex = zOf(card) + 1;
    settle();
  });

  // The fair warning: a post-it over the address side. Drag it away; when you
  // let go it sticks to the card or book under the pointer (or lies on the desk).
  if (slip && table) {
    card.classList.add('is-live');
    slip.classList.add('is-live');
    // a little wiggle the first time it's in view, to show it's loose
    new IntersectionObserver((entries, io) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      setTimeout(() => slip.classList.add('is-nudge'), 500);
    }, { threshold: .8 }).observe(slip);
    slip.addEventListener('animationend', () => slip.classList.remove('is-nudge'));

    piece(slip, {
      thick: .05,
      touch: true,
      shift: nudgeSlip,
      onGrab: () => { stuckTo = null; },  // it's lifted above everything
      onDrop: (e) => {
        const under = document.elementsFromPoint(e.clientX, e.clientY)
          .find((el) => !slip.contains(el) && table.contains(el) && el.closest('.postcard, .desk-book'));
        stuckTo = under ? under.closest('.postcard, .desk-book') : null;
      },
    });

    // Keyboard users can't drag it: tabbing into an address line it's
    // covering peels it off. (Clicking into one doesn't: drag it instead.)
    let pressed = 0;
    addEventListener('pointerdown', () => { pressed = Date.now(); }, true);
    card.querySelector('.postcard-address').addEventListener('focusin', (e) => {
      if (slip.hidden || Date.now() - pressed < 500) return;
      const a = slip.getBoundingClientRect(), b = e.target.getBoundingClientRect();
      if (!(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)) return;
      slip.classList.add('is-peeled');
      const gone = () => { slip.hidden = true; };
      matchMedia('(prefers-reduced-motion: reduce)').matches ? gone() : setTimeout(gone, 450);
    });
  }

  // how everything rests to begin with (once the fonts have set the sizes)
  if (table) {
    requestAnimationFrame(settle);
    if (document.fonts) document.fonts.ready.then(settle);
  }

  // the message grows as you write, where CSS field-sizing can't do it
  const msg = card.querySelector('textarea');
  if (msg && !CSS.supports('field-sizing', 'content')) {
    const fit = () => { msg.style.height = 'auto'; msg.style.height = msg.scrollHeight + 'px'; };
    msg.addEventListener('input', fit);
  }

  card.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (card.classList.contains('is-sending')) return;
    card.classList.add('is-sending');
    send.disabled = true;
    status.textContent = '';
    try {
      const res = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(new FormData(card)).toString(),
      });
      if (!res.ok) throw new Error(res.status);
      // the card goes off in the post (and the post-it, if it's stuck on it)
      if (slip && stuckTo === card) slip.hidden = true;
      card.classList.add('is-sent');
      // the card is off; say so where it was
      const done = document.createElement('p');
      done.className = 'postcard-done';
      done.setAttribute('role', 'status');
      done.textContent = card.dataset.sent || 'Sent. I\'ll write back.';
      (table || card.parentNode).appendChild(done);
      const gone = () => { card.style.visibility = 'hidden'; };  // keeps its space
      matchMedia('(prefers-reduced-motion: reduce)').matches ? gone() : card.addEventListener('animationend', gone, { once: true });
    } catch {
      status.textContent = card.dataset.failed || 'That didn\'t send. Try again in a moment?';
      send.disabled = false;
    } finally {
      card.classList.remove('is-sending');
    }
  });
})();

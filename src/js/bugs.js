// About page: bugs. A beetle or two crawl in from the edges of the screen and
// wander about over the page, stopping now and then; if the pointer gets close
// they freeze or scuttle off. Click (or tap) one and it splats. Splat two and the
// Trisolarans take over the screen to tell you what they think of you ("YOU
// ARE BUGS", The Three-Body Problem; the old site had it in the footer), then the
// signal drops, the page comes back, and so do the bugs. They never stay
// beaten.
//
// Purely decoration: the page underneath is untouched, nothing here takes focus
// or stops a click on a link (a bug sitting on a link gets splatted instead,
// which seems fair). With reduced motion there are no bugs.
(function () {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const PER_TAKEOVER = 2;
  const MOST = 2;  // on screen at once: it's a bug or two, not an infestation
  const rand = (a, b) => a + Math.random() * (b - a);
  const NS = 'http://www.w3.org/2000/svg';

  const layer = document.createElement('div');
  layer.className = 'bugs';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);

  // a beetle, facing right: legs in two sets of three that step in turn
  const legs = (set) => set.map(([x1, y1, x2, y2, x3, y3]) => `<path d="M${x1} ${y1} L${x2} ${y2} L${x3} ${y3}"/>`).join('');
  const BEETLE = `<svg viewBox="-13 -11 26 22" width="26" height="22">
    <g class="bug-legs">
      <g class="leg-a">${legs([[4, -2, 7, -6, 10, -7], [1, 3, 0, 7, -1, 10], [-3, -3, -6, -7, -9, -9]])}</g>
      <g class="leg-b">${legs([[4, 2, 7, 6, 10, 7], [1, -3, 0, -7, -1, -10], [-3, 3, -6, 7, -9, 9]])}</g>
    </g>
    <path class="bug-feelers" d="M8.5 -1 Q11 -3 12.5 -5.5 M8.5 1 Q11 3 12.5 5.5"/>
    <ellipse class="bug-shell" cx="-2.5" cy="0" rx="6.6" ry="5"/>
    <path class="bug-split" d="M3.6 0 H-9"/>
    <ellipse class="bug-shine" cx="-3.5" cy="-2" rx="3" ry="1.1"/>
    <ellipse class="bug-thorax" cx="4.6" cy="0" rx="2.4" ry="3.1"/>
    <circle class="bug-head" cx="7.6" cy="0" r="1.8"/>
  </svg>`;

  const bugs = [];
  const pointer = { x: -999, y: -999 };
  let splats = 0, takeover = false, loop = 0;

  // in from a random edge, heading roughly across the screen
  function spawn(delay = 0) {
    setTimeout(() => {
      if (takeover || bugs.length >= MOST) return;
      const W = innerWidth, H = innerHeight, edge = Math.floor(rand(0, 4));
      const x = edge === 0 ? -20 : edge === 1 ? W + 20 : rand(.1, .9) * W;
      const y = edge === 2 ? -20 : edge === 3 ? H + 20 : rand(.15, .9) * H;
      const el = document.createElement('div');
      el.className = 'bug';
      el.innerHTML = BEETLE;
      const size = rand(.8, 1.15);
      el.style.setProperty('--size', size);
      layer.append(el);
      const b = {
        el, x, y, size,
        a: Math.atan2(H / 2 + rand(-H / 4, H / 4) - y, W / 2 + rand(-W / 4, W / 4) - x),
        v: 0, pace: rand(.35, .6), rest: 0, walk: rand(80, 240), wiggle: 0, spooked: 0,
      };
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); squash(b); });
      bugs.push(b);
      go();
    }, delay);
  }

  function step() {
    loop = 0;
    const W = innerWidth, H = innerHeight;
    for (const b of bugs) {
      let want = b.a, speed = b.pace;
      const dx = b.x - pointer.x, dy = b.y - pointer.y, near = Math.hypot(dx, dy);
      // something's coming: some freeze, some make a run for it (not a fast one)
      if (near < 80 && !b.spooked) b.spooked = Math.random() < .4 ? -1 : 1;
      if (near > 140) b.spooked = 0;
      if (b.spooked === -1) {
        speed = 0;
      } else if (b.spooked === 1) {
        want = Math.atan2(dy, dx);
        speed = 1.5;
        b.rest = 0;
      } else if (b.rest > 0) {
        b.rest--;
        speed = 0;
        if (Math.random() < .03) b.a += rand(-.6, .6);  // a look round
      } else {
        // wander: a slow drift of heading, now and then a stop
        b.wiggle += rand(-.08, .08);
        b.wiggle *= .94;
        want = b.a + b.wiggle;
        if (--b.walk <= 0) { b.rest = rand(30, 140); b.walk = rand(90, 300); }
        // keep to the screen: steer back in from the edges
        const m = 50;
        if (b.x < m || b.x > W - m || b.y < m || b.y > H - m) {
          want = Math.atan2(H / 2 - b.y, W / 2 - b.x);
        }
      }
      let d = want - b.a;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      b.a += d * (b.spooked === 1 ? .2 : .12);
      b.v += (speed - b.v) * .2;
      b.x += Math.cos(b.a) * b.v;
      b.y += Math.sin(b.a) * b.v;
      b.el.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px) rotate(${b.a.toFixed(3)}rad)`;
      b.el.classList.toggle('is-walking', b.v > .15);
      b.el.style.setProperty('--gait', `${Math.max(.07, .32 / Math.max(b.v, .5)).toFixed(2)}s`);
    }
    if (bugs.length) loop = requestAnimationFrame(step);
  }
  const go = () => { if (!loop) loop = requestAnimationFrame(step); };

  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { pointer.x = e.clientX; pointer.y = e.clientY; } }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { pointer.x = pointer.y = -999; });

  // ---------------------------------------------------------------- splat
  function squash(b) {
    const i = bugs.indexOf(b);
    if (i < 0 || takeover) return;
    bugs.splice(i, 1);
    b.el.remove();
    const mark = document.createElement('div');
    mark.className = 'bug-splat';
    mark.style.transform = `translate(${b.x}px, ${b.y}px) rotate(${rand(0, 360)}deg) scale(${b.size})`;
    mark.innerHTML = splatSvg();
    layer.append(mark);
    mark.animate([{ scale: .4 }, { scale: 1.12, offset: .45 }, { scale: 1 }], { duration: 220, easing: 'ease-out' });
    mark.animate([{ opacity: 1 }, { opacity: 1, offset: .7 }, { opacity: 0 }], { duration: 9000, fill: 'forwards' })
      .finished.then(() => mark.remove(), () => mark.remove());
    splats++;
    if (splats % PER_TAKEOVER === 0) hijack();
    else spawn(rand(5000, 10000));  // another one turns up, in a while
  }

  // goo: a spiky smear, a few drops flung out, and the bug, flattened, legs
  // splayed
  function splatSvg() {
    const n = 16, pts = [];
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2 + rand(-.12, .12);
      const r = k % 2 ? rand(4, 7) : rand(8, 17);  // in, out, in, out: splashes
      pts.push([Math.cos(t) * r, Math.sin(t) * r * .8]);
    }
    let d = `M${((pts[0][0] + pts[n - 1][0]) / 2).toFixed(1)} ${((pts[0][1] + pts[n - 1][1]) / 2).toFixed(1)}`;
    for (let k = 0; k < n; k++) {
      const p = pts[k], q = pts[(k + 1) % n];
      d += ` Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${((p[0] + q[0]) / 2).toFixed(1)} ${((p[1] + q[1]) / 2).toFixed(1)}`;
    }
    const drops = Array.from({ length: 6 }, () => {
      const t = rand(0, Math.PI * 2), r = rand(14, 22);
      return `<circle cx="${(Math.cos(t) * r).toFixed(1)}" cy="${(Math.sin(t) * r * .8).toFixed(1)}" r="${rand(.6, 1.8).toFixed(1)}"/>`;
    }).join('');
    // six legs, sticking out at odd angles
    const legs = [-1, 1].flatMap((side) => [[4, 50], [0, 90], [-4, 130]].map(([x, deg]) => {
      const t = ((deg + rand(-25, 25)) * Math.PI) / 180, l = rand(6, 9), kink = rand(-.6, .6);
      const mx = x + Math.cos(t) * l * .5, my = side * Math.sin(t) * l * .5 * 1.1;
      const ex = x + Math.cos(t + kink) * l, ey = side * Math.sin(t + kink) * l * 1.1;
      return `<path d="M${x} ${side * 2.5} L${mx.toFixed(1)} ${my.toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)}"/>`;
    })).join('');
    return `<svg viewBox="-24 -24 48 48" width="48" height="48">
      <g class="splat-goo"><path d="${d} Z"/>${drops}</g>
      <g class="splat-legs">${legs}</g>
      <path class="splat-shell" d="M-9 -1 Q-8 -5.5 -2 -5 L1 -2.2 L-1 0 L2 1.6 Q-1 5.5 -7 4.2 Q-9.5 2.5 -9 -1 Z"/>
      <path class="splat-shell" d="M2.4 -4.4 Q7 -4 8.4 -.6 Q8 3.4 3.6 3.6 L4.2 .8 L2.2 -.6 Z"/>
    </svg>`;
  }

  // ---------------------------------------------------------------- the takeover
  // The page shudders, the screen breaks up into streaks of corrupted signal,
  // and in big blocky white letters, a word at a time: YOU / ARE / BUGS. It
  // stays like that until you click, tap or press Escape (a hint says so after
  // a few seconds); then the picture collapses to a line like an old set
  // switching off, and the page is back.

  // the letters, drawn on a 5 × 7 grid
  const GLYPHS = {
    Y: ['1...1', '1...1', '.1.1.', '..1..', '..1..', '..1..', '..1..'],
    O: ['.111.', '1...1', '1...1', '1...1', '1...1', '1...1', '.111.'],
    U: ['1...1', '1...1', '1...1', '1...1', '1...1', '1...1', '.111.'],
    A: ['.111.', '1...1', '1...1', '11111', '1...1', '1...1', '1...1'],
    R: ['1111.', '1...1', '1...1', '1111.', '1.1..', '1..1.', '1...1'],
    E: ['11111', '1....', '1....', '1111.', '1....', '1....', '11111'],
    B: ['1111.', '1...1', '1...1', '1111.', '1...1', '1...1', '1111.'],
    G: ['.1111', '1....', '1....', '1.111', '1...1', '1...1', '.1111'],
    S: ['.1111', '1....', '1....', '.111.', '....1', '....1', '1111.'],
  };
  const WORDS = ['YOU', 'ARE', 'BUGS'];
  function message() {
    const widest = Math.max(...WORDS.map((w) => w.length * 6 - 1));
    const lineH = 9.5;
    const rows = WORDS.map((word, line) => {
      const x0 = (widest - (word.length * 6 - 1)) / 2;
      const cells = [...word].flatMap((ch, i) => GLYPHS[ch].flatMap((row, y) => [...row].map((on, x) => (on === '1'
        ? `<rect x="${x0 + i * 6 + x}" y="${line * lineH + y}" width="1.04" height="1.04"/>` : '')))).join('');
      return `<g class="hijack-word">${cells}</g>`;
    }).join('');
    const svg = `<svg viewBox="-.5 -.5 ${widest + 1} ${lineH * 2 + 8}" preserveAspectRatio="xMidYMid meet">${rows}</svg>`;
    // three copies: the white one, and two colour ghosts that slip sideways
    return `<div class="hijack-text">${svg}<div class="hijack-ghost is-r">${svg}</div><div class="hijack-ghost is-c">${svg}</div></div>`;
  }

  // corrupted signal: horizontal streaks of coloured pixel noise, most of them
  // dim, some bright, shifting about a dozen times a second
  const NOISE = [[0, 255, 70], [30, 140, 255], [255, 40, 60], [220, 60, 255], [0, 230, 230], [240, 240, 240], [255, 200, 40], [20, 90, 30], [20, 40, 110]];
  function corruption(canvas) {
    const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H), px = img.data;
    const band = () => ({
      y: Math.floor(rand(0, H)), h: Math.floor(Math.random() < .25 ? rand(6, 14) : rand(1, 5)),
      x: Math.floor(rand(-80, W)), w: Math.floor(rand(30, W)),
      c: NOISE[Math.floor(rand(0, NOISE.length))], c2: NOISE[Math.floor(rand(0, NOISE.length))],
      bright: Math.random() < .28 ? rand(.75, 1) : rand(.2, .5), dense: rand(.35, .95),
    });
    let bands = Array.from({ length: 130 }, band);
    return (amount) => {
      px.fill(0);
      for (let k = 3; k < px.length; k += 4) px[k] = 255;
      if (Math.random() < .5) bands = bands.map((b) => (Math.random() < .3 ? band() : { ...b, x: b.x + Math.floor(rand(-12, 12)) }));
      const n = Math.floor(bands.length * amount);
      for (let i = 0; i < n; i++) {
        const b = bands[i];
        for (let y = b.y; y < Math.min(H, b.y + b.h); y++) {
          for (let x = Math.max(0, b.x); x < Math.min(W, b.x + b.w); x++) {
            if (Math.random() > b.dense) continue;
            const c = Math.random() < .7 ? b.c : b.c2, v = b.bright * rand(.5, 1), o = (y * W + x) * 4;
            px[o] = c[0] * v; px[o + 1] = c[1] * v; px[o + 2] = c[2] * v;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    };
  }

  function hijack() {
    takeover = true;
    for (const b of bugs.splice(0)) b.el.remove();
    const root = document.documentElement;
    root.classList.add('is-jolted');
    setTimeout(() => root.classList.remove('is-jolted'), 520);

    const screen = document.createElement('div');
    screen.className = 'hijack';
    screen.setAttribute('role', 'img');
    screen.setAttribute('aria-label', 'You are bugs.');
    screen.innerHTML = `<canvas width="320" height="180"></canvas>${message()}<p class="hijack-hint">click or press Esc</p>`;
    document.body.append(screen);
    const draw = corruption(screen.querySelector('canvas'));

    // the signal: a burst of corruption, it settles a bit, the words come in
    const t0 = performance.now();
    let frame = 0, last = 0, timers = [], done = false;
    const tick = (now) => {
      if (now - last > 75) {
        last = now;
        const t = now - t0;
        // heavy at first, thinner once the message is up, with the odd surge
        const amount = t < 900 ? 1 : (Math.random() < .08 ? 1 : .65 + Math.random() * .15);
        draw(amount);
      }
      frame = requestAnimationFrame(tick);
    };
    timers.push(setTimeout(() => { frame = requestAnimationFrame(tick); screen.classList.add('is-on'); }, 380));
    WORDS.forEach((_, i) => timers.push(setTimeout(() => screen.classList.add(`has-${i + 1}`), 1300 + i * 550)));
    timers.push(setTimeout(() => { screen.classList.add('is-said'); timers.push(setTimeout(() => screen.classList.add('is-hinting'), 3500)); }, 1300 + WORDS.length * 550));

    const skip = (e) => {
      if (!screen.classList.contains('is-said')) return;
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      e.preventDefault();
      off();
    };
    addEventListener('keydown', skip);
    screen.addEventListener('pointerdown', skip);

    function off() {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      removeEventListener('keydown', skip);
      screen.classList.add('is-off');
      setTimeout(() => {
        cancelAnimationFrame(frame);
        screen.remove();
        takeover = false;
        // and they're back
        for (let k = 0; k < MOST; k++) spawn(600 + k * rand(1500, 3000));
      }, 650);
    }
  }

  // ---------------------------------------------------------------- start
  // a moment after arriving, one wanders in; a while later, maybe another
  const start = () => { spawn(1500); spawn(rand(9000, 16000)); };
  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });
})();

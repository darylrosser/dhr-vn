// The hoverboard (build.mjs, BOARD): it floats under whichever header item
// you're on, "dhr" at home. Point at another item and it turns to face it and
// glides over to wait
// under that one; move away and it drifts back. On the way it banks into the
// turn, and on a quick long run it drops onto the rail under the nav and
// grinds along it, sparks and all, before popping back up to float. Go to
// another page from the header and the new page carries on the trip from
// where the board was. Without JS (or with reduced motion) it simply sits
// under the current item.
(function () {
  const KEY = 'dhr-board-from';
  const board = document.querySelector('.bar-board');
  const bar = document.querySelector('.bar-inner');
  if (!board || !bar) return;
  const items = [...document.querySelectorAll('.bar-name, .bar-nav a')];
  const current = board.parentElement;

  // leaving from the header: remember where the board was on screen
  document.addEventListener('click', (e) => {
    const link = e.target.closest && e.target.closest('.bar-nav a, .bar-name');
    if (!link || link === current) return;
    const r = board.getBoundingClientRect();
    try { sessionStorage.setItem(KEY, JSON.stringify({ x: r.left, y: r.top, t: Date.now() })); } catch {}
  });
  let from = null;
  try { from = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch {}

  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !board.animate) return;

  // from here the board lives in the header bar and JS places it
  const W = 78;
  const spot = (item) => {
    const r = item.getBoundingClientRect(), b = bar.getBoundingClientRect();
    // centred under the item, but never past the bar's ends (at 320px wide it'd poke over)
    const x = Math.min(Math.max(r.left - b.left + r.width / 2 - W / 2, 0), b.width - W);
    return { x, y: r.bottom - b.top + 4 };
  };
  let home = spot(current);
  let x = home.x, y = home.y, vx = 0, vy = 0, tilt = 0, raf = 0, target = current;
  let grinding = false, lastSpark = 0;
  let face = 1, facing = 1;  // which way the nose points (1: right); `face` eases round to it
  if (from && Date.now() - from.t < 8000) {
    const b = bar.getBoundingClientRect();
    x = from.x - b.left; y = from.y - b.top;
  }
  bar.appendChild(board);
  board.classList.add('is-free');

  const draw = () => { board.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg) scaleX(${face.toFixed(3)})`; };

  // grind sparks: off the back of the board where it meets the rail
  const COLOURS = ['#ffe14d', '#ffb347', '#fff3b0', '#ff5fa8'];
  function spark(dir) {
    const r = board.getBoundingClientRect();
    const s = document.createElement('i');
    s.className = 'board-spark';
    s.style.background = COLOURS[Math.floor(Math.random() * COLOURS.length)];
    s.style.left = `${r.left + r.width / 2 - dir * r.width * (.15 + Math.random() * .3)}px`;
    s.style.top = `${r.top + r.height * .62}px`;
    document.body.appendChild(s);
    const fx = -dir * (14 + Math.random() * 22), fy = 4 + Math.random() * 14;
    s.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${fx.toFixed(1)}px, ${(fy * .4 - 6).toFixed(1)}px) scale(.8)`, opacity: .9, offset: .35 },
      { transform: `translate(${(fx * 1.4).toFixed(1)}px, ${fy.toFixed(1)}px) scale(.2)`, opacity: 0 },
    ], { duration: 320 + Math.random() * 260, easing: 'ease-out' }).finished.then(() => s.remove(), () => s.remove());
  }

  function step(t) {
    raf = 0;
    const to = spot(target);
    const dx = to.x - x;
    // grind: a quick, long run drops it onto the rail just under the nav
    const wasGrinding = grinding;
    grinding = Math.abs(vx) > (wasGrinding ? 6 : 11) && Math.abs(dx) > 60;
    if (grinding !== wasGrinding) board.classList.toggle('is-grinding', grinding);
    const ty = to.y + (grinding ? 5 : 0);
    // a soft spring, with a top speed: glides after its target and settles
    vx = Math.max(-20, Math.min(20, (vx + dx * .025) * .76));
    vy = (vy + (ty - y) * .08) * .8;
    x += vx; y += vy;
    // banks into the way it's going; grinding, it sits tail-down on the rail
    const dir = Math.sign(vx) || 1;
    // nose first: it swivels round (edge-on, then the other way) when it
    // sets off the other way, and keeps facing that way once it's there
    if (vx > 1.2) facing = 1; else if (vx < -1.2) facing = -1;
    face += (facing - face) * .22;
    if (Math.abs(facing - face) < .01) face = facing;
    const lean = grinding ? -7 * dir : Math.max(-12, Math.min(12, vx * 1.1));
    tilt += (lean - tilt) * .18;
    draw();
    if (grinding && t - lastSpark > 22) { lastSpark = t; spark(dir); spark(dir); }
    if (Math.abs(dx) < .3 && Math.abs(to.y - y) < .3 && Math.abs(vx) + Math.abs(vy) < .05 && Math.abs(tilt) < .2 && face === facing) {
      x = to.x; y = to.y; tilt = 0; draw();
      return;
    }
    raf = requestAnimationFrame(step);
  }
  // (not while the homepage's broom is in hand: then it's something to sweep)
  const go = (item) => {
    if (document.documentElement.classList.contains('broom-on')) return;
    target = item;
    if (!raf) raf = requestAnimationFrame(step);
  };

  // pointing at an item sends it over; leaving the header brings it back
  let back = 0;
  for (const item of items) {
    item.addEventListener('pointerenter', () => { clearTimeout(back); go(item); });
    item.addEventListener('focus', () => { clearTimeout(back); go(item); });
    item.addEventListener('pointerleave', () => { back = setTimeout(() => go(current), 220); });
    item.addEventListener('blur', () => { back = setTimeout(() => go(current), 220); });
  }
  addEventListener('resize', () => { home = spot(current); go(target); });
  draw();
  go(target);
})();

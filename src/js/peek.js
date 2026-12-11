// Peek: pointing at a contents row (home, Writing) shows what's behind it in
// the left margin, lined up with the row: a post's cover, or the latest books
// off the shelf fanned out. Wide screens with a mouse only (CSS hides it
// otherwise); the rows are plain links without it.
(function () {
  const rows = document.querySelectorAll('.row[data-peek-img], .row[data-peek-covers]');
  if (!rows.length || !window.matchMedia('(hover: hover)').matches) return;

  const peek = document.createElement('div');
  peek.className = 'peek';
  peek.setAttribute('aria-hidden', 'true');
  document.body.append(peek);

  let current = null;
  const fill = (row) => {
    peek.textContent = '';
    if (row.dataset.peekCovers) {
      const fan = document.createElement('div');
      fan.className = 'peek-covers';
      for (const c of row.dataset.peekCovers.split(',')) {
        const img = new Image();
        img.alt = '';
        img.src = c.replace('#audio', '');
        if (c.endsWith('#audio')) img.className = 'is-audio';
        fan.append(img);
      }
      peek.append(fan);
    } else {
      const img = new Image();
      img.alt = '';
      img.src = row.dataset.peekImg;
      peek.append(img);
    }
    if (row.dataset.peekCaption) {
      const cap = document.createElement('p');
      cap.className = 'peek-caption';
      cap.textContent = row.dataset.peekCaption;
      peek.append(cap);
    }
  };

  for (const row of rows) {
    row.addEventListener('mouseenter', () => {
      if (current !== row) { fill(row); current = row; }
      const r = row.getBoundingClientRect();
      peek.style.top = `${Math.max(16, r.top - 8)}px`;
      peek.classList.add('is-on');
    });
    row.addEventListener('mouseleave', () => peek.classList.remove('is-on'));
  }
  addEventListener('scroll', () => peek.classList.remove('is-on'), { passive: true });
})();

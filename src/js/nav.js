// Keyboard nav (build.mjs, siteBar): the header links' letters are their keys.
// W, R, A, C go to Writing, Reading, About, Contact; H goes home ("dhr").
// D flips between light (the default) and dark, and remembers it.
// Typing in a field, holding a modifier, or the shelf's book notes being open
// leaves the keys alone.
(function () {
  const targets = [...document.querySelectorAll('.bar-nav a[data-key], .bar-name[data-key]')];
  if (!targets.length) return;

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.repeat || e.isComposing) return;
    const t = e.target;
    if (t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
    const root = document.documentElement;
    if (root.classList.contains('is-modal-open') || root.classList.contains('in-world')) return;
    if (e.key.toLowerCase() === 'd') {
      const next = root.dataset.theme === 'night' ? 'paper' : 'night';
      root.dataset.theme = next;
      try { localStorage.setItem('dhr-look', next); } catch {}
      e.preventDefault();
      return;
    }
    const link = targets.find((a) => a.dataset.key === e.key.toLowerCase());
    if (!link || link.getAttribute('aria-current') === 'page') return;
    e.preventDefault();
    link.click();
  });
})();

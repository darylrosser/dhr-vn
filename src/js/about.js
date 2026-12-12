// About: the before / after photo (content/pages/about.html, .before-after).
// The "before" sits on top, cut off at a line you drag across; the whole photo
// is an invisible range slider, so it works by mouse, touch and keyboard.
// Without this script you just see the "after".
(function () {
  for (const ba of document.querySelectorAll('.before-after')) {
    const line = document.createElement('span');
    line.className = 'before-after-line';
    line.setAttribute('aria-hidden', 'true');
    const range = document.createElement('input');
    range.type = 'range';
    range.min = 0; range.max = 100; range.value = 50;
    range.setAttribute('aria-label', 'Before and after: drag to compare');
    ba.append(line, range);
    const set = () => ba.style.setProperty('--x', `${range.value}%`);
    range.addEventListener('input', set);
    set();
    ba.classList.add('is-ready');
  }
})();

// The homepage shelf (build.mjs, homeView): a spine per book read this year.
// Hovering or focusing a spine names it in the caption; clicking one gives it
// the same view-transition name as that book on /reading/, so in browsers
// with cross-document view transitions it flies across into the bookcase.
(function () {
  const shelf = document.querySelector('.spines');
  if (!shelf) return;
  const title = shelf.querySelector('.spines-title');
  const when = shelf.querySelector('.spines-when');
  const rest = { title: title.textContent, when: when.textContent };

  const show = (spine) => {
    title.textContent = spine ? spine.dataset.caption : rest.title;
    when.textContent = spine ? spine.dataset.when : rest.when;
    shelf.classList.toggle('is-naming', !!spine);
  };

  shelf.addEventListener('pointerover', (e) => show(e.target.closest('.spine')));
  shelf.addEventListener('pointerleave', () => show(null));
  shelf.addEventListener('focusin', (e) => show(e.target.closest('.spine')));
  shelf.addEventListener('focusout', (e) => { if (!shelf.contains(e.relatedTarget)) show(null); });

  shelf.addEventListener('click', (e) => {
    const spine = e.target.closest('.spine');
    if (!spine) return;
    spine.style.viewTransitionName = 'gbook-' + spine.dataset.book.replace(/[^\w-]/g, '');
  });
  // Coming back with the back button: drop the name so the page restores cleanly.
  addEventListener('pageshow', () => {
    shelf.querySelectorAll('.spine').forEach((s) => { s.style.viewTransitionName = ''; });
  });
})();

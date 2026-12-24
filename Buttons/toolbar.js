import '../CoreJS/feed-state.js?v=time-memory-20261210';

// Clicking the current page keeps the panel in place; its icon is styled by CSS.
for (const link of document.querySelectorAll('.control-panel-button[aria-current="page"]')) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  });
}

const toolbar = document.querySelector('#toolbar');
// Match the floating-toolbar media query in buttons.css and styles.css.
const mobile = matchMedia('(max-width: 700px), (orientation: landscape) and (max-height: 600px) and (pointer: coarse)');
const orientation = matchMedia('(orientation: landscape)');
const SCROLL_THRESHOLD = 8;
let previousY = scrollPosition();
let distance = 0;
let scheduled = 0;
let pressedPointer = null;

function scrollPosition() {
  const maximum = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  // Ignore overscroll bounce at either end of the page.
  return Math.max(0, Math.min(scrollY, maximum));
}

function revealToolbar() {
  toolbar.classList.remove('is-scroll-hidden');
  previousY = scrollPosition();
  distance = 0;
}

function updateScrollDirection() {
  scheduled = 0;
  const currentY = scrollPosition();
  const delta = currentY - previousY;
  previousY = currentY;
  // Keep controls reachable while using a keyboard or holding the mode button.
  if (!mobile.matches || currentY <= SCROLL_THRESHOLD || pressedPointer !== null
    || toolbar.querySelector(':focus-visible')) {
    revealToolbar();
    return;
  }
  if (!delta) return;
  if (Math.sign(delta) !== Math.sign(distance)) distance = 0;
  distance += delta;
  if (Math.abs(distance) >= SCROLL_THRESHOLD) {
    toolbar.classList.toggle('is-scroll-hidden', distance > 0);
    distance = 0;
  }
}

window.addEventListener('scroll', () => {
  if (!scheduled) scheduled = requestAnimationFrame(updateScrollDirection);
}, { passive: true });
toolbar.addEventListener('focusin', revealToolbar);
toolbar.addEventListener('pointerdown', event => {
  if (!event.isPrimary) return;
  pressedPointer = event.pointerId;
  revealToolbar();
});
function releasePointer(event) {
  if (event.pointerId === pressedPointer) pressedPointer = null;
}
document.addEventListener('pointerup', releasePointer);
document.addEventListener('pointercancel', releasePointer);
window.addEventListener('blur', () => { pressedPointer = null; });
window.addEventListener('pageshow', () => {
  pressedPointer = null;
  revealToolbar();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pressedPointer = null;
});
mobile.addEventListener('change', revealToolbar);
// Rotation can keep the same compact breakpoint, including when controls were hidden.
orientation.addEventListener('change', revealToolbar);
window.addEventListener('resize', () => {
  previousY = scrollPosition();
  distance = 0;
  if (!mobile.matches) revealToolbar();
}, { passive: true });

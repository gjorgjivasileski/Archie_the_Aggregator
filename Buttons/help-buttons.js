import { readFeedMode } from '../CoreJS/feed-state.js?v=time-memory-20261210';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const feedModeLink = document.querySelector('#help-feed-mode');

function syncFeedMode() {
  const mode = readFeedMode();
  const dateMode = mode === 'date';
  feedModeLink.dataset.mode = mode;
  feedModeLink.href = dateMode ? '#help-time-sort' : '#help-shuffle';
  feedModeLink.querySelector('.control-label').textContent = dateMode ? 'Time sort' : 'Shuffle';
  feedModeLink.setAttribute('aria-label', dateMode ? 'About Time sort' : 'About Shuffle');
  feedModeLink.title = dateMode ? 'About Time sort — newest first' : 'About Shuffle';
}

syncFeedMode();
window.addEventListener('pageshow', syncFeedMode);
window.addEventListener('focus', syncFeedMode);
window.addEventListener('storage', event => {
  if (event.key === null || event.key === 'archie.feed-mode.v1') syncFeedMode();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') syncFeedMode();
});

function pulseIcon(icon) {
  icon.classList.remove('is-pulsing');
  if (reducedMotion.matches) return;
  // Restart even when the same icon is clicked before its glow has finished.
  void icon.offsetWidth;
  icon.classList.add('is-pulsing');
}

for (const link of document.querySelectorAll('#toolbar a[href^="#help-"], .help-page a[href^="#help-"]')) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // The toolbar's destination can change when the saved feed mode changes.
    const icon = document.querySelector(`${link.hash} .help-symbol`);
    if (icon) pulseIcon(icon);
    // The link's normal fragment navigation still reveals the matching section.
  });
}

// Help previews only highlight an icon; they never change the feed or its saved mode.
for (const button of document.querySelectorAll('[data-help-demo]')) {
  button.addEventListener('click', () => pulseIcon(button));
}

for (const icon of document.querySelectorAll('.help-symbol')) {
  icon.addEventListener('animationend', event => {
    if (event.animationName === 'help-highlight') icon.classList.remove('is-pulsing');
  });
}

reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) {
    document.querySelectorAll('.help-symbol.is-pulsing').forEach(icon => icon.classList.remove('is-pulsing'));
  }
});

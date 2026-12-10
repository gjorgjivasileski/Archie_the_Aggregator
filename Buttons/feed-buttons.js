// Button state and events live here; app.js supplies the feed operations.
export function createFeedButtons({ onInteract, onShuffle, onToggleMode }) {
  const shuffle = document.querySelector('#shuffle');
  const interact = document.querySelector('#interact');
  const HOLD_DURATION = 3000;
  let busy = false;
  let press = null;
  let holdTimer;
  let suppressClick = false;

  function clearHold() {
    clearTimeout(holdTimer);
    shuffle.classList.remove('is-holding');
  }

  function cancelPress() {
    if (!press) return;
    suppressClick = press.kind === 'pointer';
    clearHold();
    press = null;
  }

  function startPress(input) {
    if (busy || shuffle.disabled || press) return;
    suppressClick = false;
    press = { ...input, triggered: false };
    shuffle.classList.add('is-holding');
    holdTimer = setTimeout(() => {
      if (!press || busy || shuffle.disabled) return cancelPress();
      press.triggered = true;
      suppressClick = press.kind === 'pointer';
      clearHold();
      onToggleMode();
    }, HOLD_DURATION);
  }

  function insideButton(event) {
    const bounds = shuffle.getBoundingClientRect();
    return event.clientX >= bounds.left && event.clientX <= bounds.right
      && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
  }

  shuffle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || press) return;
    if (busy || shuffle.disabled) {
      suppressClick = true;
      return;
    }
    startPress({ kind: 'pointer', id: event.pointerId, x: event.clientX, y: event.clientY });
    shuffle.setPointerCapture(event.pointerId);
  });

  shuffle.addEventListener('pointermove', event => {
    if (press?.kind !== 'pointer' || press.id !== event.pointerId) return;
    if (!insideButton(event) || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 20) cancelPress();
  });

  shuffle.addEventListener('pointerup', event => {
    if (press?.kind !== 'pointer' || press.id !== event.pointerId) return;
    if (!insideButton(event)) return cancelPress();
    clearHold();
    press = null;
    // The browser's following click handles a short press, or is suppressed after a hold.
  });
  shuffle.addEventListener('pointercancel', cancelPress);
  shuffle.addEventListener('lostpointercapture', cancelPress);
  shuffle.addEventListener('contextmenu', event => event.preventDefault());

  const activationKey = event => event.key === ' ' || event.key === 'Enter';
  shuffle.addEventListener('keydown', event => {
    if (!activationKey(event)) return;
    // Enter normally clicks on keydown; defer both keys until release or the hold timer.
    event.preventDefault();
    if (!event.repeat) startPress({ kind: 'keyboard', key: event.key });
  });
  shuffle.addEventListener('keyup', event => {
    if (!activationKey(event)) return;
    event.preventDefault();
    if (press?.kind !== 'keyboard' || press.key !== event.key) return;
    const triggered = press.triggered;
    clearHold();
    press = null;
    if (!triggered && !busy && !shuffle.disabled) onShuffle();
  });
  shuffle.addEventListener('blur', cancelPress);
  window.addEventListener('blur', cancelPress);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelPress(); });

  interact.addEventListener('click', () => {
    if (busy || interact.disabled) return;
    const enabled = interact.getAttribute('aria-pressed') !== 'true';
    interact.setAttribute('aria-pressed', String(enabled));
    onInteract(enabled);
  });

  shuffle.addEventListener('click', event => {
    if (suppressClick || busy || shuffle.disabled) {
      event.preventDefault();
      suppressClick = false;
      return;
    }
    onShuffle();
  });

  return {
    setAvailable(postCount) {
      shuffle.disabled = postCount === 0;
      interact.disabled = postCount === 0;
      if (!postCount) cancelPress();
    },
    setMode(mode) {
      const dateMode = mode === 'date';
      shuffle.dataset.mode = mode;
      shuffle.querySelector('.control-label').textContent = dateMode ? 'Next posts' : 'Shuffle';
      shuffle.setAttribute('aria-label', dateMode ? 'Next posts, newest first' : 'Shuffle');
      shuffle.title = dateMode
        ? 'Next posts, newest first. Hold for 3 seconds to return to Shuffle.'
        : 'Shuffle. Hold for 3 seconds to browse newest first.';
    },
    setShuffling(shuffling) {
      busy = shuffling;
      if (busy && press && !press.triggered) cancelPress();
      // Keep keyboard focus while disabling repeat clicks during the fade.
      for (const button of [shuffle, interact]) {
        if (busy) button.setAttribute('aria-disabled', 'true');
        else button.removeAttribute('aria-disabled');
      }
    },
  };
}

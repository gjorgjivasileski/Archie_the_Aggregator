const footer = document.querySelector('.site-footer');
const author = footer?.querySelector('a[rel~="me"]');

if (author && typeof HTMLDialogElement !== 'undefined') {
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'control-button';
  open.setAttribute('aria-haspopup', 'dialog');
  open.textContent = 'Feedback';

  const dialog = document.createElement('dialog');
  dialog.className = 'feedback-dialog';
  dialog.setAttribute('aria-labelledby', 'feedback-title');
  dialog.innerHTML = `
    <header>
      <h2 id="feedback-title">Feedback</h2>
      <button type="button" class="feedback-close" aria-label="Close feedback">×</button>
    </header>
    <form method="dialog">
      <label for="feedback-message">What could we improve in Archie?</label>
      <textarea id="feedback-message" rows="5" maxlength="3000" required autofocus aria-describedby="feedback-help"></textarea>
      <input type="text" name="website" autocomplete="off" tabindex="-1" hidden>
      <p id="feedback-help">Your message goes to Archie’s author by email via Resend. Please leave out sensitive details.</p>
      <button type="submit" class="control-button">Send feedback</button>
      <p role="status"></p>
    </form>`;
  const send = dialog.querySelector('[type="submit"]');
  let requestId;
  const message = dialog.querySelector('textarea');
  const status = dialog.querySelector('[role="status"]');

  open.addEventListener('click', () => dialog.showModal());
  dialog.querySelector('.feedback-close').addEventListener('click', () => dialog.close());
  message.addEventListener('input', () => {
    requestId = undefined;
    message.setCustomValidity('');
    status.textContent = '';
  });
  dialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (send.disabled) return;
    const text = message.value.trim();
    if (!text) {
      message.setCustomValidity('Write a message first.');
      message.reportValidity();
      return;
    }
    send.disabled = true;
    message.readOnly = true;
    status.textContent = 'Sending…';
    try {
      requestId ??= crypto.randomUUID();
      const response = await fetch('/api/archie/feedback', {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, requestId, website: dialog.querySelector('[name="website"]').value }),
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 429) {
        status.textContent = 'Too many attempts. Please wait a few minutes and try again.';
      } else if (response.status === 202 && (await response.json()).accepted === true) {
        status.textContent = 'Thanks! Your feedback was accepted for email delivery.';
        message.value = '';
        requestId = undefined;
      } else {
        status.textContent = 'We couldn’t confirm delivery. Please try again later.';
      }
    } catch {
      status.textContent = 'We couldn’t confirm delivery. Check your connection and try again.';
    } finally {
      message.readOnly = false;
      send.disabled = false;
    }
  });

  document.body.append(dialog);
  footer.append(open);
}

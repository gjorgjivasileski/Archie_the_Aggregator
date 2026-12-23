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
      <textarea id="feedback-message" rows="5" required autofocus aria-describedby="feedback-help"></textarea>
      <p id="feedback-help">Copy your message, then open the author’s Mastodon profile to paste and send it. Check who can see your post before sending.</p>
      <div class="feedback-actions">
        <button type="submit" class="control-button">Copy message</button>
        <a target="_blank" rel="noopener noreferrer">Open Mastodon ↗</a>
      </div>
      <p role="status"></p>
    </form>`;
  dialog.querySelector('a').href = author.href;
  const message = dialog.querySelector('textarea');
  const status = dialog.querySelector('[role="status"]');

  open.addEventListener('click', () => dialog.showModal());
  dialog.querySelector('.feedback-close').addEventListener('click', () => dialog.close());
  message.addEventListener('input', () => {
    message.setCustomValidity('');
    status.textContent = '';
  });
  dialog.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const text = message.value.trim();
    if (!text) {
      message.setCustomValidity('Write a message first.');
      message.reportValidity();
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = 'Copied. Send your message on Mastodon.';
    } catch {
      message.select();
      status.textContent = 'Use your device’s Copy command, then paste the message on Mastodon.';
    }
  });

  document.body.append(dialog);
  footer.append(open);
}

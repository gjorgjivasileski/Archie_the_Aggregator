// X's widget crops tall images. Build one card from public post metadata
// and load the photos at their original aspect ratios directly from X.
// Only the first few downloads need to finish before the card can appear.
const EAGER_PHOTOS = 4;

function photoSource(photo) {
  const match = /^https:\/\/pbs\.twimg\.com\/media\/([\w-]+)\.(jpg|png|webp)(?:\?.*)?$/.exec(photo.url);
  if (!match) throw new Error('Unsupported X photo URL');
  const [, key, format] = match;
  return `https://pbs.twimg.com/media/${key}?format=${format}&name=medium`;
}

async function buildPhoto(src, status, index, signal) {
  const number = index + 1;
  const photo = status.media.all[index];
  const link = document.createElement('a');
  link.href = `https://x.com/${status.author.screen_name}/status/${status.id}/photo/${number}`;
  const image = new Image();
  image.alt = photo.alt_text || `View photo ${number} on X`;
  image.referrerPolicy = 'no-referrer';
  image.crossOrigin = 'anonymous';
  link.append(image);

  // Reserve space for later photos so the strip is scrollable immediately.
  // If dimensions are missing, decode the image to learn its actual size.
  if (index >= EAGER_PHOTOS && Number.isSafeInteger(photo.width) && photo.width > 0 &&
      Number.isSafeInteger(photo.height) && photo.height > 0) {
    image.width = photo.width;
    image.height = photo.height;
    image.loading = 'lazy';
    image.onerror = () => {
      link.classList.add('x-photo-fallback');
      link.style.aspectRatio = `${photo.width} / ${photo.height}`;
      link.textContent = `View photo ${number} on X`;
    };
    image.src = src;
    return { link, ratio: photo.width / photo.height };
  }

  image.src = src;
  const cancel = () => image.removeAttribute('src');
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await image.decode();
  } finally {
    signal.removeEventListener('abort', cancel);
  }

  return { link, ratio: image.naturalWidth / image.naturalHeight };
}

export function setPhotos(gallery, photos) {
  let widest = 0;
  for (const { link, ratio } of photos) {
    gallery.append(link);
    widest = Math.max(widest, ratio);
  }
  if (photos.length === 1) return;

  gallery.classList.add('x-photo-strip');
  gallery.tabIndex = 0;
  gallery.setAttribute('role', 'group');
  gallery.setAttribute('aria-label', `${photos.length} photos`);
  gallery.style.setProperty('--widest-photo', widest);

  // Touch, trackpad and keyboard scrolling are native. Add mouse dragging
  // without opening a photo when the user releases the mouse button.
  let drag;
  let moved = false;
  gallery.addEventListener('pointerenter', () => {
    gallery.classList.toggle('can-scroll', gallery.scrollWidth > gallery.clientWidth);
  });
  gallery.addEventListener('dragstart', event => event.preventDefault());
  gallery.addEventListener('pointerdown', event => {
    moved = false;
    if (event.pointerType !== 'mouse' || event.button !== 0 || gallery.scrollWidth <= gallery.clientWidth) return;
    const scale = gallery.clientWidth / gallery.getBoundingClientRect().width;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: gallery.scrollLeft, scale };
    event.target.setPointerCapture(event.pointerId);
  });
  gallery.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const distance = drag.x - event.clientX;
    if (!moved && Math.hypot(distance, drag.y - event.clientY) < 4) return;
    moved = true;
    gallery.scrollLeft = drag.left + distance * drag.scale;
  });
  gallery.addEventListener('lostpointercapture', event => {
    if (event.pointerId === drag?.id) drag = null;
  });
  gallery.addEventListener('click', event => {
    if (moved && event.detail) event.preventDefault();
  });
}

// FxTwitter indexes the original text by Unicode code point. The display
// range excludes the short media link that X adds to regular photo posts.
function appendCaption(element, status) {
  const raw = status.raw_text;
  if (!raw || raw.facets?.every(facet => facet.type === 'media')) {
    element.textContent = status.text;
    return;
  }
  const text = Array.from(raw.text);
  const [start, end] = raw.display_text_range;
  if (start < 0 || end < start || end > text.length) throw new Error('Invalid X caption range');
  let cursor = start;
  for (const facet of raw.facets) {
    const [from, to] = facet.indices;
    if (from < cursor || to > end || !['url', 'mention', 'hashtag'].includes(facet.type)) continue;
    const value = text.slice(from, to).join('');
    const link = document.createElement('a');
    if (facet.type === 'url' && /^https:\/\/t\.co\/\w+$/.test(value)) {
      link.href = value;
      link.textContent = facet.display || value;
    } else if (facet.type === 'mention' && /^@\w+$/.test(value)) {
      link.href = 'https://x.com/' + value.slice(1);
      link.textContent = value;
    } else if (facet.type === 'hashtag' && value.startsWith('#')) {
      link.href = 'https://x.com/search?q=' + encodeURIComponent(value);
      link.textContent = value;
    } else continue;
    element.append(text.slice(cursor, from).join(''), link);
    cursor = to;
  }
  element.append(text.slice(cursor, end).join(''));
}

function createCard(status, photos, darkTheme) {
  const { author, id } = status;
  const profile = 'https://x.com/' + author.screen_name;
  const permalink = profile + '/status/' + id;
  const article = document.createElement('article');
  article.className = 'x-photo-card';
  if (darkTheme) article.classList.add('is-dark');
  // Only local markup here. Remote names and captions are inserted as text.
  article.innerHTML = `
    <header>
      <div class="x-author">
        <a class="x-profile"><strong dir="auto"></strong><span></span></a>
        <a class="x-follow">Follow</a>
      </div>
      <a class="x-mark" aria-label="Open original post on X">
        <svg viewBox="0 0 28 28" aria-hidden="true"><use href="Buttons/icons.svg#x"/></svg>
      </a>
    </header>
    <p dir="auto"></p>
    <div class="x-photos"></div>
    <footer>
      <a class="x-date"><time></time></a>
      <div class="x-actions">
        <a class="x-like"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3.8 13C-2 7 6 .1 12 6.2 18 .1 26 7 20.2 13Z"/></svg></a>
        <a class="x-reply"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11a9 8 0 1 1-18 0 9 8 0 0 1 18 0ZM6 15l-1 7 9-5Z"/></svg>Reply</a>
        <a class="x-repost"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10V8a3 3 0 0 1 3-3h14m-4-4 4 4-4 4M21 14v2a3 3 0 0 1-3 3H4m4 4-4-4 4-4"/></svg></a>
        <button type="button"><svg viewBox="0 0 28 28" aria-hidden="true"><use href="Buttons/icons.svg#content-link"/></svg><span aria-live="polite">Copy link</span></button>
      </div>
      <a class="x-discussion"></a>
    </footer>`;
  const find = selector => article.querySelector(selector);
  const authorLink = find('.x-profile');
  authorLink.href = profile;
  authorLink.querySelector('strong').textContent = author.name || author.screen_name;
  authorLink.querySelector('span').textContent = '@' + author.screen_name;
  if (author.avatar_url?.startsWith('https://pbs.twimg.com/profile_images/')) {
    const avatar = new Image();
    avatar.alt = '';
    avatar.referrerPolicy = 'no-referrer';
    avatar.crossOrigin = 'anonymous';
    avatar.onerror = () => avatar.remove();
    avatar.src = author.avatar_url;
    authorLink.prepend(avatar);
  }
  find('.x-follow').href = 'https://x.com/intent/follow?screen_name=' + author.screen_name;
  find('.x-mark').href = permalink;
  const caption = find('p');
  appendCaption(caption, status);
  if (!caption.textContent.trim()) caption.remove();
  if (status.lang) caption.lang = status.lang;
  setPhotos(find('.x-photos'), photos);

  setActions(article, status, permalink);
  article.addEventListener('click', event => {
    if (event.pointerType === 'touch' && !event.target.closest('a, button, .x-photo-strip') && !window.getSelection()?.toString()) {
      find('.x-mark').click();
    }
  });
  for (const link of article.querySelectorAll('a')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow';
  }
  return article;
}

function setActions(article, status, permalink) {
  const find = selector => article.querySelector(selector);
  const { id } = status;
  const date = new Date(Number.isFinite(status.created_timestamp)
    ? status.created_timestamp * 1000 : status.created_at);
  const time = find('time');
  time.dateTime = date.toISOString();
  time.textContent = date.toLocaleTimeString('en-US', { timeStyle: 'short' })
    + ' · ' + date.toLocaleDateString('en-US', { dateStyle: 'medium' });
  find('.x-date').href = permalink;
  find('.x-reply').href = 'https://x.com/intent/tweet?in_reply_to=' + id;
  for (const [selector, action, label, count] of [
    ['.x-like', 'like', 'Like', status.likes],
    ['.x-repost', 'retweet', 'Repost', status.reposts],
  ]) {
    const link = find(selector);
    link.href = 'https://x.com/intent/' + action + '?tweet_id=' + id;
    const total = Number.isSafeInteger(count) && count >= 0 ? count.toLocaleString() : '';
    const metric = label.toLowerCase() + (count === 1 ? '' : 's');
    link.setAttribute('aria-label', total ? `${label} on X, ${total} ${metric}` : label + ' on X');
    link.append(total || label);
  }
  const discussion = find('.x-discussion');
  discussion.href = permalink;
  discussion.textContent = status.replies > 0
    ? `Read ${status.replies.toLocaleString()} ${status.replies === 1 ? 'reply' : 'replies'}` : 'View on X';
  find('button').addEventListener('click', async () => {
    const label = find('button span');
    try {
      await navigator.clipboard.writeText(permalink);
      label.textContent = 'Copied!';
      setTimeout(() => { label.textContent = 'Copy link'; }, 2000);
    } catch {
      window.prompt('Copy link to post', permalink);
    }
  });
}

export async function loadPhotoCard(post, signal) {
  signal.throwIfAborted();
  const response = await fetch(`https://api.fxtwitter.com/2/status/${post.id}`, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  });
  if (!response.ok) throw new Error('X photo lookup failed');
  const { code, status } = await response.json();
  const media = status?.media?.all;
  // Leave sensitive media, mixed attachments and posts requiring additional
  // context (such as replies and quotes) to the native widget.
  if (code !== 200 || status?.id !== post.id || status.possibly_sensitive !== false ||
      typeof status.text !== 'string' || status.quote || status.reposted_by || status.community_note ||
      status.replying_to || status.author?.protected !== false || !/^\w+$/.test(status.author.screen_name || '') ||
      !Array.isArray(media) || !media.length ||
      !media.every(item => item.type === 'photo')) return null;

  signal.throwIfAborted();
  const sources = media.map(photoSource);
  const photos = await Promise.all(sources.map((src, index) => buildPhoto(src, status, index, signal)));
  return createCard(status, photos, post.darkTheme);
}

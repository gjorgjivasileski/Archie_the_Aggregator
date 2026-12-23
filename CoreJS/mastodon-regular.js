// Regular Mastodon REST API posts. Instance-specific loaders stay independent.
// Only build DOM from known fields: remote HTML is parsed in an inert template
// and never inserted in the live document.
import { createMastodonCard } from './mastodon-card.js?v=mastodon-cards-20261220';
import { setPhotos } from './x-photos.js?v=bluesky-gallery-20261222';

function httpsURL(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function link(href, text = '') {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer nofollow';
  a.textContent = text;
  return a;
}

function element(tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function image(src, alt, className) {
  const img = document.createElement('img');
  img.alt = alt;
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  if (className) img.className = className;
  img.src = src;
  return img;
}

function appendEmojiText(target, text, emojis = []) {
  const mapping = new Map((Array.isArray(emojis) ? emojis : []).map(emoji =>
    [':' + emoji?.shortcode + ':', httpsURL(emoji?.static_url || emoji?.url)]));
  for (const part of text.split(/(:[a-zA-Z0-9_+-]+:)/g)) {
    const src = mapping.get(part);
    if (!src) { target.append(part); continue; }
    const img = image(src, part, 'mastodon-emoji');
    img.onerror = () => img.replaceWith(document.createTextNode(part));
    target.append(img);
  }
}

// Rebuild common Mastodon formatting, including links, hashtags and paragraphs.
// No remote style, class, event handler, inline media or executable markup.
const BLOCKED = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE',
  'SVG', 'MATH', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'VIDEO', 'AUDIO']);
const ALLOWED = new Set(['P', 'BR', 'BLOCKQUOTE', 'PRE', 'CODE', 'STRONG', 'B',
  'EM', 'I', 'S', 'DEL', 'U', 'UL', 'OL', 'LI', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

function appendContent(target, source, emojis) {
  for (const node of source.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) appendEmojiText(target, node.data, emojis);
    else if (node.nodeType === Node.ELEMENT_NODE && node.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
      !BLOCKED.has(node.nodeName)) {
      const href = node.nodeName === 'A' && httpsURL(node.getAttribute('href'));
      if (href) {
        const a = link(href);
        appendContent(a, node, emojis);
        target.append(a);
      } else if (ALLOWED.has(node.nodeName)) {
        const item = element(node.nodeName.toLowerCase());
        appendContent(item, node, emojis);
        target.append(item);
      } else if (node.nodeName === 'IMG') {
        // Preserve alt text, but never load an image supplied in arbitrary HTML.
        target.append(node.getAttribute('alt') || '');
      } else {
        appendContent(target, node, emojis);
      }
    }
  }
}

// ALT is a separate button, not part of the image link. A native dialog
// stays above the scaled/clipped embed and horizontal gallery, including on
// narrow screens. The remote description is always inserted as plain text.
function withImageDescription(imageLink, description, number) {
  if (!description.trim()) return imageLink;
  const frame = element('div');
  frame.className = 'mastodon-image-description';
  const button = element('button', 'ALT');
  button.type = 'button';
  button.className = 'mastodon-alt-button';
  button.setAttribute('aria-label', 'Read image ' + number + ' description');
  button.setAttribute('aria-haspopup', 'dialog');
  const dialog = element('dialog');
  dialog.className = 'mastodon-alt-dialog';
  dialog.setAttribute('aria-label', 'Image description');
  const heading = element('h2', 'Image description');
  const text = element('p', description);
  text.dir = 'auto';
  const close = element('button', 'Close');
  close.type = 'button';
  close.autofocus = true;
  dialog.append(heading, text, close);
  // Do not start a carousel drag or activate a photo when opening/closing ALT.
  for (const control of [button, dialog]) {
    control.addEventListener('pointerdown', event => event.stopPropagation());
    control.addEventListener('click', event => event.stopPropagation());
  }
  button.addEventListener('click', () => dialog.showModal());
  close.addEventListener('click', () => dialog.close());
  frame.append(imageLink, button, dialog);
  return frame;
}

// Use the same natural-aspect horizontal strip as X and Bluesky. Dimensions
// from Mastodon reserve space immediately; decoded sizes refine missing metadata.
function appendPhotoGallery(body, files, startIndex, postURL) {
  const gallery = element('div');
  gallery.className = 'x-photos mastodon-photo-gallery';
  const photos = [];
  function updateWidest() {
    gallery.style.setProperty('--widest-photo', Math.max(...photos.map(photo => photo.ratio)));
  }

  for (const [offset, file] of files.entries()) {
    const number = startIndex + offset + 1;
    const src = httpsURL(file.url);
    const a = link(src || postURL);
    const { width, height } = file.meta?.original || {};
    const hasSize = Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0;
    const description = typeof file.description === 'string' ? file.description : '';
    const photo = { link: withImageDescription(a, description, number), ratio: hasSize ? width / height : 1 };
    photos.push(photo);
    const fallback = () => {
      a.href = postURL;
      a.classList.add('x-photo-fallback');
      a.style.aspectRatio = String(photo.ratio);
      a.textContent = 'View photo ' + number + ' on Mastodon ↗';
    };
    if (!src) {
      fallback();
      continue;
    }
    const img = image(src, description.trim() ? description : 'Photo ' + number);
    if (hasSize) {
      img.width = width;
      img.height = height;
    }
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        photo.ratio = img.naturalWidth / img.naturalHeight;
        updateWidest();
      }
    };
    img.onerror = fallback;
    a.append(img);
  }
  setPhotos(gallery, photos);
  body.append(gallery);
}

function appendMedia(body, files, postURL) {
  if (!Array.isArray(files)) throw new Error('Invalid media list');
  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    // Consecutive photos share one strip; keep the order of mixed attachments.
    if (file?.type === 'image') {
      let end = index + 1;
      while (files[end]?.type === 'image') end++;
      if (end - index > 1) {
        appendPhotoGallery(body, files.slice(index, end), index, postURL);
        index = end - 1;
        continue;
      }
    }
    const src = httpsURL(file?.url);
    const fallback = link(postURL, 'View attachment ' + (index + 1) + ' on Mastodon ↗');
    fallback.className = 'mastodon-media-fallback';
    const description = typeof file?.description === 'string' ? file.description : '';
    if (!src || !['image', 'video', 'gifv', 'audio'].includes(file?.type)) {
      body.append(file?.type === 'image' ? withImageDescription(fallback, description, index + 1) : fallback);
      continue;
    }
    if (file.type === 'image') {
      const a = link(src);
      const img = image(src, description.trim() ? description : 'Photo ' + (index + 1));
      const { width, height } = file.meta?.original || {};
      if (Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0) {
        img.width = width;
        img.height = height;
      }
      img.onerror = () => a.replaceWith(fallback);
      a.append(img);
      body.append(withImageDescription(a, description, index + 1));
    } else {
      const media = element(file.type === 'audio' ? 'audio' : 'video');
      media.controls = true;
      media.preload = 'none';
      if (file.type !== 'audio') {
        media.playsInline = true;
        const poster = httpsURL(file.preview_url);
        if (poster) media.poster = poster;
        const { width, height } = file.meta?.original || {};
        if (Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0) {
          media.width = width;
          media.height = height;
        }
      }
      if (description) media.setAttribute('aria-label', description);
      media.onerror = () => media.replaceWith(fallback);
      media.src = src;
      body.append(media);
    }
  }
}

function appendPreview(body, preview) {
  const href = httpsURL(preview?.url);
  if (!href) return;
  const a = link(href);
  a.className = 'mastodon-link-preview';
  const src = httpsURL(preview.image);
  if (src) {
    const img = image(src, '');
    img.onerror = () => img.remove();
    a.append(img);
  }
  a.append(element('strong', typeof preview.title === 'string' && preview.title ? preview.title : new URL(href).hostname));
  if (typeof preview.description === 'string' && preview.description) a.append(element('span', preview.description));
  a.append(element('small', new URL(href).hostname));
  body.append(a);
}

function appendPoll(body, poll, postURL) {
  if (!Array.isArray(poll.options)) throw new Error('Invalid poll');
  const box = element('div');
  box.className = 'mastodon-poll';
  const options = element('ul');
  for (const option of poll.options) {
    if (typeof option.title !== 'string') throw new Error('Invalid poll option');
    const item = element('li');
    appendEmojiText(item, option.title, poll.emojis);
    if (Number.isSafeInteger(option.votes_count) && option.votes_count >= 0) {
      item.append(' · ' + option.votes_count.toLocaleString() + ' votes');
    }
    options.append(item);
  }
  box.append(options, link(postURL, poll.expired ? 'View poll results ↗' : 'Vote on Mastodon ↗'));
  body.append(box);
}

function isPublic(status) {
  return status?.visibility === 'public' && !status.local_only && status.sensitive === false &&
    status.spoiler_text === '' && !status.reblog && !status.filtered?.length &&
    typeof status.content === 'string' && Array.isArray(status.media_attachments) &&
    typeof status.account?.username === 'string' && /^[a-z0-9_]+$/i.test(status.account.username) &&
    !status.account.suspended && !status.account.limited &&
    Number.isFinite(Date.parse(status.created_at));
}

function createRegularCard(post, status, depth = 0) {
  if (!isPublic(status)) throw new Error('Use native presentation for this post');
  const user = status.account;
  const { article, body } = createMastodonCard(post, {
    username: user.username, name: user.display_name, createdAt: status.created_at,
    replies: status.replies_count, boosts: status.reblogs_count, favourites: status.favourites_count,
  });
  article.classList.add('mastodon-regular-card');
  // Keep the timestamp's machine-readable time and reuse the existing safe
  // original-post anchor. Leave the shared instance card presentation alone.
  const footer = article.querySelector('footer');
  const dateLink = footer.querySelector('a');
  const time = footer.querySelector('time');
  dateLink.replaceChildren(time);
  dateLink.setAttribute('aria-label', 'Open original post: ' + time.textContent);
  // Capture the outer count row before an accepted quote adds a nested card.
  let counts = article.querySelector('.mastodon-counts');
  const author = article.querySelector('.mastodon-author');
  const profile = httpsURL(user.url);
  if (profile) author.href = profile;
  const identity = author.querySelector('span');
  const name = element('strong');
  name.dir = 'auto';
  appendEmojiText(name, typeof user.display_name === 'string' && user.display_name || user.username, user.emojis);
  const handle = typeof user.acct === 'string' && user.acct.includes('@') ? user.acct : user.username + '@' + new URL(post.url).hostname;
  identity.replaceChildren(name, '@' + handle);
  const avatar = httpsURL(user.avatar_static || user.avatar);
  if (avatar) {
    const img = image(avatar, '');
    img.onerror = () => img.remove();
    author.prepend(img);
  }

  if (status.language) body.lang = status.language;
  const template = document.createElement('template');
  template.innerHTML = status.content;
  appendContent(body, template.content, status.emojis);
  appendMedia(body, status.media_attachments, post.url);
  if (status.poll) appendPoll(body, status.poll, post.url);
  if (status.card) appendPreview(body, status.card);

  if (status.quote) {
    const quote = status.quote;
    const quoted = quote.quoted_status;
    const quotedURL = httpsURL(quoted?.url);
    const box = element('section');
    box.className = 'mastodon-quote';
    box.append(element('small', 'Quoted post'));
    // Only an accepted, public, non-sensitive quote is eligible. Never expose
    // content from pending, revoked, muted or unauthorized quote states.
    if (depth === 0 && quote.state === 'accepted' && quotedURL && isPublic(quoted)) {
      box.append(createRegularCard({ url: quotedURL, id: quoted.id }, quoted, depth + 1));
    } else {
      box.append(link(post.url, 'View quoted post on Mastodon ↗'));
    }
    body.append(box);
  }
  if (!body.textContent.trim() && !body.querySelector('img, video, audio')) throw new Error('Empty post');

  if (Number.isSafeInteger(status.quotes_count) && status.quotes_count >= 0) {
    if (!counts) {
      counts = element('div');
      counts.className = 'mastodon-counts';
      footer.before(counts);
    }
    counts.append(element('span', status.quotes_count.toLocaleString() + (status.quotes_count === 1 ? ' quote' : ' quotes')));
  }
  return article;
}

export async function loadRegularMastodonCard(post, signal) {
  signal.throwIfAborted();
  const origin = new URL(post.url).origin;
  const response = await fetch(origin + '/api/v1/statuses/' + encodeURIComponent(post.id), {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  });
  if (!response.ok) throw new Error('Mastodon post unavailable');
  const status = await response.json();
  signal.throwIfAborted();
  // IDs are scoped to their server. Verify both the returned ID and the
  // canonical author path before displaying a public post.
  const original = new URL(post.url);
  const source = httpsURL(status?.url);
  const expected = original.pathname.match(/^\/(?:@|users\/)([^/]+)\/(?:statuses\/)?(\d+)$/);
  const actual = source && new URL(source);
  const actualPath = actual?.pathname?.match(/^\/(?:@|users\/)([^/]+)\/(?:statuses\/)?(\d+)$/);
  if (!expected || !actualPath || actual.origin !== origin || status.id !== post.id ||
      actualPath[2] !== post.id || expected[2] !== post.id ||
      expected[1].toLowerCase() !== actualPath[1].toLowerCase() ||
      status.account?.username?.toLowerCase() !== expected[1].toLowerCase()) return null;
  return createRegularCard(post, status);
}

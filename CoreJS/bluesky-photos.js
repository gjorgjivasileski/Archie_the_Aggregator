// Full-aspect Bluesky photo cards; unsupported posts retain the official embed.
import { setPhotos } from './x-photos.js?v=bluesky-gallery-20261222';

const EAGER_PHOTOS = 4;
const MAX_GALLERY_IMAGES = 20; // AT Protocol gallery lexicon ceiling.

function cdnURL(value, kind) {
  if (typeof value !== 'string') throw new Error('Invalid Bluesky media URL');
  const url = new URL(value);
  if (url.origin !== 'https://cdn.bsky.app' || url.username || url.password ||
      !url.pathname.startsWith('/img/' + kind + '/') || url.search || url.hash) {
    throw new Error('Unsupported Bluesky media URL');
  }
  return url.href;
}

function safeLink(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Invalid Bluesky caption link');
  }
  return url.href;
}

function appendCaption(element, record) {
  // AT Protocol rich-text ranges are UTF-8 byte offsets, not JS string indices.
  const bytes = new TextEncoder().encode(record.text);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const slice = (start, end) => decoder.decode(bytes.slice(start, end));
  const facets = record.facets ?? [];
  if (!Array.isArray(facets)) throw new Error('Invalid Bluesky facets');
  let cursor = 0;
  for (const facet of [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart)) {
    const { byteStart: start, byteEnd: end } = facet.index;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < cursor ||
        end <= start || end > bytes.length || facet.features?.length !== 1) {
      throw new Error('Unsupported Bluesky facet');
    }
    const feature = facet.features[0];
    const link = document.createElement('a');
    if (feature.$type === 'app.bsky.richtext.facet#link') {
      link.href = safeLink(feature.uri);
    } else if (feature.$type === 'app.bsky.richtext.facet#mention' && /^did:[a-z0-9]+:[a-zA-Z0-9._:%-]+$/.test(feature.did || '')) {
      link.href = 'https://bsky.app/profile/' + encodeURIComponent(feature.did);
    } else if (feature.$type === 'app.bsky.richtext.facet#tag' && typeof feature.tag === 'string') {
      link.href = 'https://bsky.app/search?q=' + encodeURIComponent('#' + feature.tag);
    } else {
      throw new Error('Unsupported Bluesky facet');
    }
    link.textContent = slice(start, end);
    element.append(slice(cursor, start), link);
    cursor = end;
  }
  element.append(slice(cursor));
}

async function buildPhoto(photo, index, postURL, signal) {
  const link = document.createElement('a');
  link.href = postURL;
  const image = new Image();
  image.alt = typeof photo.alt === 'string' && photo.alt.trim() ? photo.alt : `View photo ${index + 1} on Bluesky`;
  image.referrerPolicy = 'no-referrer';
  // The public CDN serves display-only images without a CORS header. No pixel reads.
  link.append(image);
  const src = cdnURL(photo.fullsize, 'feed_fullsize');
  const { width, height } = photo.aspectRatio || {};
  // Larger galleries can appear immediately after the first few images.
  // Reserve the remaining images' aspect ratios and let the browser lazy-load.
  if (index >= EAGER_PHOTOS && Number.isSafeInteger(width) && width > 0 &&
      Number.isSafeInteger(height) && height > 0) {
    image.width = width;
    image.height = height;
    image.loading = 'lazy';
    image.onerror = () => {
      link.classList.add('x-photo-fallback');
      link.style.aspectRatio = String(width / height);
      link.textContent = `View photo ${index + 1} on Bluesky ↗`;
    };
    image.src = src;
    return { link, ratio: width / height };
  }
  // Decode original-aspect fullsize media, rather than a potentially cropped thumbnail.
  const cancel = () => image.removeAttribute('src');
  signal.throwIfAborted();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    image.src = src;
    await image.decode();
    signal.throwIfAborted();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Invalid Bluesky image dimensions');
    return { link, ratio: image.naturalWidth / image.naturalHeight };
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

function createCard(view, photos, postURL) {
  const article = document.createElement('article');
  article.className = 'x-photo-card bluesky-photo-card';
  article.innerHTML = `
    <header>
      <div class="x-author">
        <a class="x-profile"><strong dir="auto"></strong><span></span></a>
      </div>
      <a class="x-mark" aria-label="Open original post on Bluesky">
        <svg viewBox="0 0 28 28" aria-hidden="true"><use href="Buttons/icons.svg#bluesky"/></svg>
      </a>
    </header>
    <p dir="auto"></p>
    <div class="x-photos"></div>
    <footer>
      <a class="x-date"><time></time></a>
      <a class="x-discussion">View on Bluesky ↗</a>
    </footer>`;
  const { author, record } = view;
  const profile = article.querySelector('.x-profile');
  profile.href = 'https://bsky.app/profile/' + encodeURIComponent(author.did);
  profile.querySelector('strong').textContent = author.displayName || author.handle;
  profile.querySelector('span').textContent = '@' + author.handle + (author.labels?.some(label => label.val === 'bot') ? ' · Bot' : '');
  if (author.avatar) {
    try {
      const avatar = new Image();
      avatar.alt = '';
      avatar.referrerPolicy = 'no-referrer';

      avatar.onerror = () => avatar.remove();
      avatar.src = cdnURL(author.avatar, 'avatar');
      profile.prepend(avatar);
    } catch { /* The avatar is optional. */ }
  }
  const caption = article.querySelector('p');
  appendCaption(caption, record);
  if (!caption.textContent.trim()) caption.remove();
  else if (Array.isArray(record.langs) && typeof record.langs[0] === 'string') caption.lang = record.langs[0];
  const gallery = article.querySelector('.x-photos');
  if (photos.length) setPhotos(gallery, photos);
  else gallery.remove();
  const date = new Date(record.createdAt);
  const time = article.querySelector('time');
  time.dateTime = date.toISOString();
  time.textContent = date.toLocaleTimeString('en-US', { timeStyle: 'short' }) +
    ' · ' + date.toLocaleDateString('en-US', { dateStyle: 'medium' });
  for (const link of article.querySelectorAll('.x-mark, .x-date, .x-discussion')) link.href = postURL;
  for (const link of article.querySelectorAll('a')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow';
  }
  return article;
}

// Both the original image embed and the newer gallery embed use fullsize
// image views. Galleries may later contain non-image items; don't discard them
// or render a partial post. Leave unsupported media to Bluesky's official UI.
function photoViews(record, embed) {
  if (record?.embed?.$type === 'app.bsky.embed.images' &&
      embed?.$type === 'app.bsky.embed.images#view' &&
      Array.isArray(embed.images) && embed.images.length > 0 && embed.images.length <= 4) {
    return embed.images;
  }
  if (record?.embed?.$type === 'app.bsky.embed.gallery' &&
      embed?.$type === 'app.bsky.embed.gallery#view' &&
      Array.isArray(record.embed.items) && Array.isArray(embed.items) &&
      embed.items.length > 0 && embed.items.length <= MAX_GALLERY_IMAGES &&
      record.embed.items.length === embed.items.length &&
      record.embed.items.every(item => item?.$type === 'app.bsky.embed.gallery#image') &&
      embed.items.every(item => item?.$type === 'app.bsky.embed.gallery#viewImage')) {
    return embed.items;
  }
  return null;
}

// A self-declared bot is an identity badge, not a content restriction.
// Keep every other label and any unsupported record in the official embed.
function eligible(view, record) {
  const author = view?.author;
  return typeof author?.handle === 'string' && typeof record?.text === 'string' &&
    record.$type === 'app.bsky.feed.post' && !record.reply && !view.labels?.length &&
    !record.labels?.values?.length && (author.labels ?? []).every(label =>
      label?.val === 'bot' && label.src === author.did &&
      label.uri === 'at://' + author.did + '/app.bsky.actor.profile/self');
}

function quotedPost(record, embed) {
  const ref = record?.record;
  const quote = embed?.record;
  const match = /^at:\/\/(did:[a-z0-9]+:[a-zA-Z0-9._:%-]+)\/app\.bsky\.feed\.post\/([a-z0-9]+)$/.exec(ref?.uri);
  if (!match || record.$type !== 'app.bsky.embed.record' ||
      embed?.$type !== 'app.bsky.embed.record#view' ||
      quote?.$type !== 'app.bsky.embed.record#viewRecord' ||
      quote.uri !== ref.uri || !ref.cid || quote.cid !== ref.cid ||
      quote.author?.did !== match[1] || !eligible(quote, quote.value)) return null;

  const embeds = quote.embeds ?? [];
  if (!Array.isArray(embeds) || embeds.length !== (quote.value.embed ? 1 : 0)) return null;
  const media = embeds.length ? photoViews(quote.value, embeds[0]) : [];
  if (!media || (!media.length && !quote.value.text.trim())) return null;
  return {
    view: { author: quote.author, record: quote.value },
    url: 'https://bsky.app/profile/' + encodeURIComponent(match[1]) + '/post/' + match[2],
    media,
  };
}

export async function loadBlueskyPhotoCard(post, did, signal) {
  signal.throwIfAborted();
  const uri = `at://${did}/app.bsky.feed.post/${post.id}`;
  const response = await fetch('https://public.api.bsky.app/xrpc/app.bsky.feed.getPosts?uris=' + encodeURIComponent(uri), {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal,
  });
  if (!response.ok) throw new Error('Bluesky photo lookup failed');
  const { posts } = await response.json();
  const view = posts?.[0];
  const record = view?.record;
  if (view?.uri !== uri || view.author?.did !== did || !eligible(view, record)) return null;

  const embed = view.embed;
  let media, quote;
  if (record.embed?.$type === 'app.bsky.embed.recordWithMedia') {
    if (embed?.$type !== 'app.bsky.embed.recordWithMedia#view') return null;
    // Bluesky can omit the type on the fixed nested record wrapper.
    quote = quotedPost(record.embed.record, { $type: 'app.bsky.embed.record#view', ...embed.record });
    if (!quote) return null;
    media = photoViews({ embed: record.embed.media }, embed.media);
  } else if (record.embed?.$type === 'app.bsky.embed.record') {
    quote = quotedPost(record.embed, embed);
    if (!quote?.media.length) return null;
    media = [];
  } else {
    media = photoViews(record, embed);
  }
  if (!media || [...media, ...(quote?.media ?? [])].some(item => typeof item?.fullsize !== 'string')) return null;

  const build = (items, url) => Promise.all(items.map((photo, index) => buildPhoto(photo, index, url, signal)));
  const [photos, quotedPhotos] = await Promise.all([build(media, post.url), quote && build(quote.media, quote.url)]);
  signal.throwIfAborted();
  const article = createCard(view, photos, post.url);
  if (quote) {
    // Attach after building both cards so parent selectors never rewrite quote links.
    const nested = createCard(quote.view, quotedPhotos, quote.url);
    nested.classList.add('bluesky-quote');
    nested.setAttribute('aria-label', 'Quoted Bluesky post');
    nested.querySelector('.x-discussion').remove();
    article.querySelector('footer').before(nested);
  }
  return article;
}

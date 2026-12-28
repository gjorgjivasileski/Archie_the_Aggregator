// Post metadata and the native embed container are managed here.
// Use native embeds where possible and render standalone cards for X photos, Reentry, Friend Camp and snug.moe.
// A feed card can group a note, a primary embed, a translated caption and a related embed.
import { normalizeContent } from './filters.js?v=multi-category-20261218';

const NETWORKS = {
  x: { name: 'X' },
  bluesky: { name: 'Bluesky' },
  mastodon: { name: 'Mastodon' },
  threads: { name: 'Threads' },
};

const CARD_LOADERS = {
  reentry: async () => (await import('./reentry.js?v=reentry-20261219')).loadReentryCard,
  friendCamp: async () => (await import('./friend-camp.js?v=mastodon-cards-20261220')).loadFriendCampCard,
  iceshrimp: async () => (await import('./iceshrimp.js?v=mastodon-cards-20261220')).loadIceshrimpCard,
};

const frameRecords = new Set();
const handleRequests = new Map();
const EMBED_TIMEOUT = 25000;
const MIN_EMBED_WIDTH = 320;
const THREADS_WIDTH = 384;
const compactFeed = matchMedia('(max-width: 700px)');
let twitterRequest;
let nextId = 0;

// Existing posts use a single string, including '' for Uncategorized.
function normalizeCategory(value) {
  if (typeof value === 'string') return value.trim();
  if (!Array.isArray(value) || !value.length || !value.every(item => typeof item === 'string')) return null;
  return value.map(item => item.trim());
}

export function parsePosts(data) {
  if (!data || !Array.isArray(data.posts)) throw new TypeError('Expected a posts collection');
  const posts = new Map();
  let skipped = 0;
  let duplicates = 0;
  for (const entry of data.posts) {
    const category = normalizeCategory(entry?.category);
    if (!entry || typeof entry.SN !== 'string' || typeof entry.postURL !== 'string' || category === null) {
      skipped++;
      continue;
    }
    const post = parsePost(entry.postURL.trim());
    // The declared network must match the URL used for the card.
    if (!post || entry.SN.trim().toLowerCase() !== post.network) skipped++;
    else if (posts.has(post.key)) duplicates++;
    else {
      const undated = entry.Date == null || (typeof entry.Date === 'string' && !entry.Date.trim());
      const publishedAt = typeof entry.Date === 'string' ? Date.parse(entry.Date) : NaN;
      const related = typeof entry.RelatedPost === 'string' ? parsePost(entry.RelatedPost.trim()) : null;
      const contentTypes = normalizeContent(entry.Content);
      posts.set(post.key, {
        ...post, category,
        publishedAt: Number.isFinite(publishedAt) ? publishedAt : null,
        undated,
        contentTypes,
        fullImage: ['x', 'bluesky'].includes(post.network) && contentTypes.includes('image'),
        note: typeof entry.Note === 'string' ? entry.Note.trim() : '',
        explanation: typeof entry.Explanation === 'string' ? entry.Explanation.trim() : '',
        darkTheme: post.network === 'x' && entry.Theme === 'dark',
        relatedPost: related && related.key !== post.key ? related : null,
        translation: typeof entry.Translation?.text === 'string' && entry.Translation.text.trim()
          && typeof entry.Translation.from === 'string' && entry.Translation.from.trim()
          ? { text: entry.Translation.text.trim(), from: entry.Translation.from.trim(), collapsed: entry.Translation.collapsed === true } : null,
      });
    }
  }
  return { posts: [...posts.values()], skipped, duplicates };
}

function parsePost(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\/$/, '');
    const host = url.hostname.replace(/^www\./, '');
    let match;
    if (['x.com', 'twitter.com', 'mobile.twitter.com'].includes(host)
      && (match = url.pathname.match(/\/(?:status|statuses)\/(\d+)$/))) {
      return { network: 'x', id: match[1], key: `x:${match[1]}`, url: `https://x.com/i/status/${match[1]}` };
    }
    if (host === 'bsky.app' && (match = url.pathname.match(/^\/profile\/([^/]+)\/post\/([a-z0-9]+)$/))) {
      return { network: 'bluesky', handle: match[1], id: match[2], key: `bluesky:${match[1]}/${match[2]}`, url: url.href };
    }
    if (['threads.com', 'threads.net'].includes(host)
      && (match = url.pathname.match(/^\/(@[^/]+)\/post\/([\w-]+)$/))) {
      return { network: 'threads', id: match[2], key: `threads:${match[2]}`, url: `https://www.threads.com/${match[1]}/post/${match[2]}` };
    }
    // Reentry uses GoToSocial status URLs and belongs in the Mastodon filter.
    if (url.origin === 'https://reentry.codl.fr'
      && (match = url.pathname.match(/^\/(?:@|users\/)([a-z0-9_]+)\/statuses\/([0-7][0-9a-hjkmnp-tv-z]{25})$/i))) {
      const handle = match[1];
      const id = match[2].toUpperCase();
      return {
        network: 'mastodon', embedType: 'reentry', handle, id,
        key: `mastodon:${host}/${id}`, url: `${url.origin}/@${handle}/statuses/${id}`,
      };
    }
    // snug.moe runs Iceshrimp and doesn't provide a Misskey iframe.
    if (url.origin === 'https://snug.moe' && (match = url.pathname.match(/^\/notes\/([a-z0-9]+)$/))) {
      return { network: 'mastodon', embedType: 'iceshrimp', id: match[1], key: `mastodon:${host}/notes/${match[1]}`, url: url.href };
    }
    // Sharkey/Misskey notes use a different native iframe protocol, but
    // remain in the existing Mastodon (Fediverse) network filter.
    if (host === 'mk.absturztau.be' && (match = url.pathname.match(/^\/notes\/([a-z0-9]+)$/))) {
      return { network: 'mastodon', embedType: 'misskey', id: match[1], key: `mastodon:${host}/notes/${match[1]}`, url: url.href };
    }
    if ((match = url.pathname.match(/^\/@[^/]+\/(\d+)$/))
      || (match = url.pathname.match(/^\/users\/[^/]+\/statuses\/(\d+)$/))) {
      const post = { network: 'mastodon', id: match[1], key: `mastodon:${host}/${match[1]}`, url: url.href };
      if (url.origin === 'https://friend.camp') post.embedType = 'friendCamp';
      return post;
    }
  } catch { /* An invalid URL should not stop the rest of the feed. */ }
  return null;
}

function createEmbed(post) {
  const network = NETWORKS[post.network];
  const element = document.createElement('div');
  element.className = 'embed-slot';
  element.dataset.network = post.network;
  element.dataset.embedType = post.embedType ?? '';
  element.dataset.state = 'waiting';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', `${network.name} post`);
  // Everything interpolated here is a local constant, never post content.
  element.innerHTML = `
    <div class="embed-mount" aria-hidden="true" inert><div class="embed-viewport"></div></div>
    <div class="embed-placeholder">
      <span class="placeholder-network">${network.name}</span>
      <span class="placeholder-lines" aria-hidden="true"></span>
      <p class="placeholder-message">Waiting to load…</p>
      <a class="original-link" target="_blank" rel="noopener noreferrer">Open on ${network.name} ↗</a>
    </div>`;
  element.querySelector('.original-link').href = post.url;
  return {
    post, element, mount: element.querySelector('.embed-mount'),
    viewport: element.querySelector('.embed-viewport'), id: ++nextId, started: false,
  };
}

// Support a deliberately small subset of Markdown in explanations. Never parse HTML.
function appendExplanationText(target, value) {
  const tokens = /\[([^\]\r\n]+)\]\(([^()\s]+)\)|\*\*([^*\r\n]+)\*\*/g;
  let offset = 0;
  for (const match of value.matchAll(tokens)) {
    target.append(document.createTextNode(value.slice(offset, match.index)));
    if (match[3] !== undefined) {
      const strong = document.createElement('strong');
      strong.textContent = match[3];
      target.append(strong);
    } else {
      let url;
      try {
        url = new URL(match[2]);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) url = null;
      } catch { url = null; }
      if (!url) {
        target.append(document.createTextNode(match[0]));
      } else {
        const link = document.createElement('a');
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        const bold = match[1].match(/^\*\*([^*]+)\*\*$/);
        if (bold) {
          const strong = document.createElement('strong');
          strong.textContent = bold[1];
          link.append(strong);
        } else {
          link.textContent = match[1];
        }
        target.append(link);
      }
    }
    offset = match.index + match[0].length;
  }
  target.append(document.createTextNode(value.slice(offset)));
}

export function createCard(post) {
  const element = document.createElement('li');
  element.className = 'post-card';
  element.dataset.network = post.network;
  element.dataset.post = post.key;
  element.innerHTML = '<div class="card-shell"><div class="card-surface" inert></div></div>';
  const surface = element.querySelector('.card-surface');
  const primary = createEmbed(post);
  const embeds = [primary];
  if (post.note) {
    const note = document.createElement('div');
    note.className = 'post-note';
    note.setAttribute('role', 'note');
    note.textContent = post.note;
    surface.append(note);
  }
  surface.append(primary.element);
  if (post.explanation) {
    const explanation = document.createElement('div');
    explanation.className = 'caption-translation';
    explanation.setAttribute('role', 'note');
    const label = document.createElement('span');
    label.className = 'caption-translation-label';
    label.textContent = 'Explanation';
    const text = document.createElement('p');
    appendExplanationText(text, post.explanation);
    explanation.append(label, text);
    surface.append(explanation);
  }
  if (post.translation) {
    const caption = document.createElement('div');
    caption.className = 'caption-translation';
    caption.lang = 'en';
    const label = document.createElement('span');
    label.className = 'caption-translation-label';
    label.textContent = `Caption translated from ${post.translation.from}`;
    const text = document.createElement('p');
    const translated = post.translation.text;
    if (post.translation.collapsed && translated.length > 320) {
      const paragraphBreak = translated.lastIndexOf('\n\n', 300);
      const wordBreak = translated.lastIndexOf(' ', 300);
      const cutoff = paragraphBreak >= 100 ? paragraphBreak : wordBreak > 0 ? wordBreak : 300;
      text.textContent = translated.slice(0, cutoff).trimEnd();
      const disclosure = document.createElement('details');
      disclosure.className = 'translation-disclosure';
      const summary = document.createElement('summary');
      summary.textContent = 'Show more';
      const remainder = document.createElement('p');
      remainder.textContent = translated.slice(cutoff).trimStart();
      disclosure.append(summary, remainder);
      disclosure.addEventListener('toggle', () => {
        summary.textContent = disclosure.open ? 'Show less' : 'Show more';
      });
      caption.append(label, text, disclosure);
    } else {
      text.textContent = translated;
      caption.append(label, text);
    }
    surface.append(caption);
  }
  if (post.relatedPost) {
    const related = createEmbed(post.relatedPost);
    const section = document.createElement('div');
    section.className = 'related-post';
    const label = document.createElement('span');
    label.className = 'caption-translation-label';
    label.textContent = 'Related post';
    section.append(label, related.element);
    surface.append(section);
    embeds.push(related);
  }
  return { element, embeds };
}

export function disposeCard(card) {
  for (const embed of card.embeds) {
    embed.disposed = true;
    clearEmbed(embed);
    finishLoad(embed);
  }
  card.element.remove();
}

function clearEmbed(card) {
  card.request?.abort();
  clearTimeout(card.timeout);
  clearInterval(card.handshake);
  cancelAnimationFrame(card.resizeFrame);
  card.resizeObserver?.disconnect();
  frameRecords.delete(card);
  // Removing an iframe stops its media and releases its browsing context.
  // Detach the viewport too: a late X widget must not attach to the live card.
  card.mount.replaceChildren();
  card.viewport.replaceChildren();
}

function stopped(card) {
  return card.disposed || card.failed;
}

function finishLoad(card) {
  const resolve = card.resolveLoad;
  card.resolveLoad = null;
  resolve?.();
}

function markReady(card) {
  if (stopped(card)) return;
  clearTimeout(card.timeout);
  clearInterval(card.handshake);
  card.element.dataset.state = 'ready';
  card.mount.removeAttribute('aria-hidden');
  card.mount.inert = false;
  finishLoad(card);
}

function markUnavailable(card) {
  if (stopped(card) || card.element.dataset.state === 'ready') return;
  card.failed = true;
  clearEmbed(card);
  card.element.dataset.state = 'unavailable';
  card.element.querySelector('.placeholder-message').textContent = 'The preview couldn’t load. You can still open the original post.';
  finishLoad(card);
}

// The queue waits for readiness, failure, or cancellation—not iframe insertion.
export function loadEmbed(card) {
  if (card.loadPromise) return card.loadPromise;
  card.loadPromise = new Promise(resolve => { card.resolveLoad = resolve; });
  if (stopped(card)) {
    finishLoad(card);
    return card.loadPromise;
  }
  card.started = true;
  startEmbed(card);
  return card.loadPromise;
}

async function startEmbed(card) {
  try {
    card.element.dataset.state = 'loading';
    card.element.querySelector('.placeholder-message').textContent = 'Loading the original post…';
    card.timeout = setTimeout(() => markUnavailable(card), EMBED_TIMEOUT);
    let { post } = card;
    if (post.network === 'mastodon' && /^\/@[^/]+@[^/]+\//.test(new URL(post.url).pathname)) {
      // A Mastodon instance redirects remote embeds instead of rendering them.
      // Resolve the original, including Bluesky posts shared through Bridgy.
      post = await resolveFederatedPost(post);
      if (stopped(card)) return;
      card.post = post;
      const network = NETWORKS[post.network];
      card.element.dataset.network = post.network;
      card.element.dataset.embedType = post.embedType ?? '';
      card.element.setAttribute('aria-label', `${network.name} post`);
      card.element.querySelector('.placeholder-network').textContent = network.name;
      const original = card.element.querySelector('.original-link');
      original.href = post.url;
      original.textContent = `Open on ${network.name} ↗`;
    }
    observeEmbedSize(card);
    const getLoader = CARD_LOADERS[post.embedType];
    if (getLoader) {
      card.request = new AbortController();
      const loadCard = await getLoader();
      if (stopped(card)) return;
      const article = await loadCard(post, card.request.signal);
      if (stopped(card)) return;
      card.viewport.append(article);
      sizeEmbed(card);
      markReady(card);
      return;
    }
    if (post.network === 'x') {
      if (post.fullImage) {
        const article = await loadXPhotoCard(card);
        if (stopped(card)) return;
        if (article) {
          card.viewport.append(article);
          sizeEmbed(card);
          markReady(card);
          return;
        }
      }
      const twitter = await loadTwitter();
      if (stopped(card)) return;
      const iframe = await twitter.widgets.createTweet(post.id, card.viewport, {
        theme: post.darkTheme ? 'dark' : 'light', conversation: 'none', dnt: true, align: 'center',
        width: Math.min(550, Math.round(card.embedWidth)),
      });
      if (stopped(card)) {
        iframe?.remove();
        card.viewport.replaceChildren();
        return;
      }
      if (!iframe) throw new Error('No X embed returned');
      iframe.title = 'X post';
      sizeEmbed(card);
      markReady(card);
      return;
    }

    // Only regular Mastodon posts use the naturally sized REST card.
    // Keep instance-specific cards and Misskey iframes on their existing paths.
    if (post.network === 'mastodon' && !post.embedType) {
      card.request = new AbortController();
      try {
        const { loadRegularMastodonCard } = await import('./mastodon-regular.js?v=mastodon-tooltip-20261224');
        if (stopped(card)) return;
        const signal = AbortSignal.any([card.request.signal, AbortSignal.timeout(6500)]);
        const article = await loadRegularMastodonCard(post, signal);
        if (stopped(card)) return;
        if (article) {
          card.naturalMastodon = true;
          card.viewport.append(article);
          sizeEmbed(card);
          markReady(card);
          return;
        }
      } catch {
        // CORS, unavailable/unsupported API responses or restricted posts:
        // let the existing native iframe handle the post instead.
        if (stopped(card)) return;
      }
    }

    let src = `${post.url}/embed`;
    if (post.network === 'bluesky') {
      const did = post.handle.startsWith('did:') ? post.handle : await resolveHandle(post.handle);
      if (stopped(card)) return;
      if (post.fullImage) {
        const article = await loadBlueskyPhotos(card, did);
        if (stopped(card)) return;
        if (article) {
          card.viewport.append(article);
          sizeEmbed(card);
          markReady(card);
          return;
        }
      }
      const identity = encodeURIComponent(did).replaceAll('%3A', ':');
      src = `https://embed.bsky.app/embed/${identity}/app.bsky.feed.post/${post.id}?id=${card.id}&colorMode=light`;
    } else if (post.embedType === 'misskey') {
      src = `${new URL(post.url).origin}/embed/notes/${post.id}`;
    } else if (post.network === 'threads') {
      src += '/';
    }
    const frame = document.createElement('iframe');
    frame.title = `${NETWORKS[post.network].name} post`;
    frame.src = src;
    frame.height = '400';
    frame.setAttribute('scrolling', 'no');
    frame.allow = 'fullscreen';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    card.frame = frame;
    card.origin = new URL(src).origin;
    frameRecords.add(card);
    frame.addEventListener('error', () => markUnavailable(card));
    if (post.network === 'mastodon') {
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
      if (post.embedType !== 'misskey') frame.addEventListener('load', () => requestMastodonHeight(card));
    }
    card.viewport.append(frame);
    sizeEmbed(card);
    if (post.network === 'mastodon' && post.embedType !== 'misskey') {
      // Images can delay iframe.onload even after its message listener is ready.
      card.handshake = setInterval(() => requestMastodonHeight(card), 1000);
    }
  } catch {
    markUnavailable(card);
  }
}

function requestMastodonHeight(card) {
  if (stopped(card) || card.post.embedType === 'misskey' || !card.frame?.contentWindow) return;
  card.frame.contentWindow?.postMessage({ type: 'setHeight', id: card.id }, card.origin);
}

function observeEmbedSize(card) {
  // The viewport keeps the embed's natural height, independently of the scaled mount.
  // Watching it also catches X widget height changes after images or videos load.
  card.resizeObserver = new ResizeObserver(() => {
    if (card.resizeFrame || stopped(card)) return;
    card.resizeFrame = requestAnimationFrame(() => {
      card.resizeFrame = 0;
      sizeEmbed(card);
    });
  });
  card.resizeObserver.observe(card.mount);
  card.resizeObserver.observe(card.viewport);
  sizeEmbed(card);
}

function sizeEmbed(card) {
  if (stopped(card)) return;
  const width = card.mount.getBoundingClientRect().width;
  if (width <= 0) return;
  // Narrow mobile columns show a scaled native card instead of forcing the network
  // to render below its usable width. Threads always needs a stable inner viewport.
  const embedWidth = card.post.network === 'threads'
    ? THREADS_WIDTH : Math.max(compactFeed.matches ? MIN_EMBED_WIDTH : 0, width);
  const widthChanged = embedWidth !== card.embedWidth;
  if (widthChanged) {
    card.embedWidth = embedWidth;
    card.mount.style.setProperty('--embed-width', `${embedWidth}px`);
  }
  const scale = width / embedWidth;
  if (scale !== card.embedScale) {
    card.embedScale = scale;
    card.mount.style.setProperty('--embed-scale', String(scale));
  }
  // offsetHeight is untransformed; getBoundingClientRect would apply scale twice.
  const height = Math.ceil(card.naturalMastodon
    ? card.viewport.getBoundingClientRect().height : card.viewport.offsetHeight * scale);
  if (height !== card.embedHeight) {
    card.embedHeight = height;
    card.mount.style.setProperty('--embed-height', `${height}px`);
  }
  if (widthChanged && card.post.network === 'mastodon') requestMastodonHeight(card);
}

window.addEventListener('message', event => {
  for (const card of frameRecords) {
    if (event.source !== card.frame.contentWindow || event.origin !== card.origin) continue;
    const data = event.data;
    let height;
    if (card.post.embedType === 'misskey') {
      const iframeId = `v1_archie_${card.id}`;
      if (data?.type === 'misskey:embed:ready') {
        card.frame.contentWindow?.postMessage({ type: 'misskey:embedParent:registerIframeId', payload: { iframeId } }, card.origin);
        return;
      }
      if (data?.type === 'misskey:embed:changeHeight' && data.iframeId === iframeId) height = Number(data.payload?.height);
    } else if (card.post.network === 'threads') {
      if (typeof data === 'number' || (typeof data === 'string' && /^\d+(\.\d+)?$/.test(data))) height = Number(data);
    } else if (data && typeof data === 'object' && String(data.id) === String(card.id)) {
      if (card.post.network === 'bluesky' || data.type === 'setHeight') height = Number(data.height);
    }
    if (!Number.isFinite(height) || height < 50 || height > 20000) return;
    card.frame.height = String(Math.ceil(height));
    sizeEmbed(card);
    markReady(card);
    return;
  }
});

function resolveHandle(handle) {
  if (!handleRequests.has(handle)) {
    handleRequests.set(handle, fetch(`https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`, {
      signal: AbortSignal.timeout(15000), credentials: 'omit',
    }).then(async response => {
      if (!response.ok) throw new Error('Handle lookup failed');
      const { did } = await response.json();
      if (typeof did !== 'string' || !did.startsWith('did:')) throw new Error('Invalid DID');
      return did;
    }));
  }
  return handleRequests.get(handle);
}

async function resolveFederatedPost(post) {
  const origin = new URL(post.url).origin;
  const response = await fetch(`${origin}/api/v1/statuses/${post.id}`, {
    signal: AbortSignal.timeout(15000), credentials: 'omit',
  });
  if (!response.ok) throw new Error('Federated post lookup failed');
  const status = await response.json();
  let source = new URL(status.url);
  if (source.hostname === 'fed.brid.gy' && source.pathname.startsWith('/r/https://')) {
    source = new URL(source.pathname.slice(3));
  }
  const original = parsePost(source.href);
  if (!original) throw new Error('No supported native embed for this source');
  return { ...original, category: post.category };
}

// Render either one complete photo card or the standard widget with its own media.
async function loadXPhotoCard(card) {
  const request = new AbortController();
  card.request = request;
  // Bound the optional module download as well as the API and image requests.
  const cancelled = new Promise(resolve => {
    request.signal.addEventListener('abort', () => resolve(null), { once: true });
  });
  const timeout = setTimeout(() => request.abort(), 10000);
  try {
    const article = import('./x-photos.js?v=bluesky-gallery-20261222')
      .then(({ loadPhotoCard }) => loadPhotoCard(card.post, request.signal));
    return await Promise.race([article, cancelled]);
  } catch {
    // Keep the standard widget if the lookup or any photo fails.
    return null;
  } finally {
    clearTimeout(timeout);
    request.abort();
  }
}

async function loadBlueskyPhotos(card, did) {
  const request = new AbortController();
  card.request = request;
  const cancelled = new Promise(resolve => {
    request.signal.addEventListener('abort', () => resolve(null), { once: true });
  });
  const timeout = setTimeout(() => request.abort(), 10000);
  try {
    const article = import('./bluesky-photos.js?v=bluesky-gallery-20261224')
      .then(({ loadBlueskyPhotoCard }) => loadBlueskyPhotoCard(card.post, did, request.signal));
    return await Promise.race([article, cancelled]);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    request.abort();
  }
}

function loadTwitter() {
  if (!twitterRequest) {
    twitterRequest = new Promise((resolve, reject) => {
      if (window.twttr?.widgets) return resolve(window.twttr);
      const timeout = setTimeout(() => reject(new Error('X timed out')), EMBED_TIMEOUT);
      window.twttr = window.twttr || { _e: [], ready(callback) { this._e.push(callback); } };
      window.twttr.ready(twitter => { clearTimeout(timeout); resolve(twitter); });
      const script = document.createElement('script');
      script.src = 'https://platform.twitter.com/widgets.js';
      script.async = true;
      script.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('X script unavailable')); });
      document.head.append(script);
    });
  }
  return twitterRequest;
}

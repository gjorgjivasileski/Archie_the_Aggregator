import { parsePosts, createCard, loadEmbed, disposeCard } from './embeds.js?v=translation-disclosure-20261227';
import { createMasonry } from './layout.js?v=mobile-layout-20261210';
import { enableGrabScroll } from './navigation.js';
import { FILTER_STORAGE_KEY, readFilters, filterPosts } from './filters.js?v=multi-category-20261218';
import { createFeedButtons } from '../Buttons/feed-buttons.js?v=time-feed-20261210';
import { readFeedMode, saveFeedMode, readTimePosition, saveTimePosition } from './feed-state.js?v=time-memory-20261210';

const feed = document.querySelector('#feed');
const controls = createFeedButtons({
  onInteract: setInteraction,
  onShuffle: () => changeFeed(),
  onToggleMode: () => changeFeed(feedMode === 'shuffle' ? 'date' : 'shuffle'),
});
const message = document.querySelector('#feed-message');
const announcement = document.querySelector('#shuffle-status');
const feedIntro = document.querySelector('#feed-intro');
const feedCount = document.querySelector('#feed-count');
const feedSeen = document.querySelector('#feed-seen');
const feedTotal = document.querySelector('#feed-total');
const quoteSection = document.querySelector('#quote');
const quoteAuthor = document.querySelector('#quote-author');
const quoteText = document.querySelector('#quote-text');
const mobile = matchMedia('(max-width: 700px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const BATCH_SIZE = 14;
const PRELOAD_DISTANCE = 200;
const MAX_CONCURRENT_EMBEDS = 3;
let allPosts = [];
let sourcePosts = [];
let postsLoaded = false;
let skippedPosts = 0;
let activeFilters = '';
let unseenPosts = [];
let feedMode = readFeedMode();
controls.setMode(feedMode);
let datedPosts = [];
let dateCursor = 0;
// Returning to a date batch restores this visit's progress; a full reload starts over.
const seenPostKeys = new Set();
let cards = [];
let shuffling = false;
let shuffleCount = 0;
let interactive = false;
const quotes = [];
let currentQuote;
const masonry = createMasonry(feed, () => cards, mobile);
const stopGrab = enableGrabScroll(document.querySelector('.demo'), target =>
  !mobile.matches && !shuffling && !(interactive && target.closest('.post-card')));
let embedsByElement = new Map();
const pendingEmbeds = new Set();
const loadingEmbeds = new Set();
// Keep waiting embeds observed so scrolling away removes them from the queue.
const embedObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const embed = embedsByElement.get(entry.target);
    if (!embed || embed.started || embed.disposed) continue;
    if (entry.isIntersecting) pendingEmbeds.add(embed);
    else pendingEmbeds.delete(embed);
  }
  loadPendingEmbeds();
}, { rootMargin: `${PRELOAD_DISTANCE}px 0px` });

function loadPendingEmbeds() {
  for (const embed of pendingEmbeds) {
    if (loadingEmbeds.size >= MAX_CONCURRENT_EMBEDS) break;
    pendingEmbeds.delete(embed);
    if (embed.disposed || embed.started || embedsByElement.get(embed.element) !== embed) continue;
    // Layout and scroll may have changed since the observer queued this embed.
    const bounds = embed.element.getBoundingClientRect();
    if (bounds.bottom < -PRELOAD_DISTANCE || bounds.top > innerHeight + PRELOAD_DISTANCE
      || bounds.right <= 0 || bounds.left >= document.documentElement.clientWidth) continue;
    embedObserver.unobserve(embed.element);
    loadingEmbeds.add(embed);
    // loadEmbed settles on readiness, failure, timeout, or disposal, not insertion.
    const finished = () => {
      loadingEmbeds.delete(embed);
      loadPendingEmbeds();
    };
    loadEmbed(embed).then(finished, finished);
  }
}

function shuffledCopy(posts) {
  const shuffled = [...posts];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function nextShuffleBatch() {
  const posts = unseenPosts.splice(0, BATCH_SIZE);
  if (posts.length < BATCH_SIZE) {
    // The unseen queue is now empty. Prefer posts outside the current batch.
    const selectedKeys = new Set(posts.map(post => post.key));
    // Keep the original list identity even when a federated embed resolves elsewhere.
    const currentKeys = new Set(cards.map(card => card.element.dataset.post));
    const seenPosts = shuffledCopy(allPosts.filter(post => !selectedKeys.has(post.key)));
    const otherPosts = seenPosts.filter(post => !currentKeys.has(post.key));
    const currentPosts = seenPosts.filter(post => currentKeys.has(post.key));
    // If fewer than 28 posts exist, repeat only as many as needed to fill the batch.
    posts.push(...[...otherPosts, ...currentPosts].slice(0, BATCH_SIZE - posts.length));
  }
  return shuffledCopy(posts);
}

function nextDateBatch() {
  // The last batch stays short; the following click starts again at the newest.
  if (dateCursor >= datedPosts.length) dateCursor = 0;
  const posts = datedPosts.slice(dateCursor, dateCursor + BATCH_SIZE);
  dateCursor += posts.length;
  return posts;
}

function resetDateOrder() {
  // Undated posts count as new, matching the date filter's existing behavior.
  const timestamp = post => post.undated ? Infinity : post.publishedAt ?? -Infinity;
  datedPosts = [...allPosts].sort((a, b) => timestamp(b) - timestamp(a)
    || a.key.localeCompare(b.key));
  dateCursor = 0;
}

function restoreTimePosition() {
  const saved = readTimePosition();
  if (!saved || !Array.isArray(saved.seen)) return;
  const validKeys = new Set(sourcePosts.map(post => post.key));
  saved.seen.forEach(key => { if (validKeys.has(key)) seenPostKeys.add(key); });
  // A changed filter or post collection starts a new chronological traversal.
  if (saved.filters !== activeFilters || !Array.isArray(saved.order)
    || saved.order.length !== datedPosts.length
    || saved.order.some((key, index) => key !== datedPosts[index].key)
    || !Number.isInteger(saved.start) || saved.start < 0 || saved.start % BATCH_SIZE !== 0
    || saved.start >= datedPosts.length) return;
  dateCursor = saved.start;
}

function rememberTimePosition() {
  if (feedMode !== 'date') return;
  saveTimePosition({
    filters: activeFilters,
    order: datedPosts.map(post => post.key),
    start: dateCursor - cards.length,
    seen: [...seenPostKeys],
  });
}

function showNextBatch() {
  const posts = feedMode === 'date' ? nextDateBatch() : nextShuffleBatch();
  embedObserver.disconnect();
  pendingEmbeds.clear();
  cards.forEach(disposeCard);
  cards = posts.map(createCard);
  cards.forEach(card => { card.element.querySelector('.card-surface').inert = !interactive; });
  // Queue each native embed independently while counting and laying out one feed card.
  const embeds = cards.flatMap(card => card.embeds);
  embedsByElement = new Map(embeds.map(embed => [embed.element, embed]));
  feed.replaceChildren(...cards.map(card => card.element));
  posts.forEach(post => seenPostKeys.add(post.key));
  rememberTimePosition();
  updatePositions();
  masonry.observe(cards);
  embeds.forEach(embed => embedObserver.observe(embed.element));
}

function updateFilterPool() {
  const filters = readFilters();
  const signature = JSON.stringify(filters);
  const matchingPosts = filterPosts(sourcePosts, filters);
  // Rolling date ranges can expire even when the saved selection hasn't changed.
  if (signature === activeFilters && matchingPosts.length === allPosts.length
    && matchingPosts.every((post, index) => post.key === allPosts[index].key)) return false;
  activeFilters = signature;
  allPosts = matchingPosts;
  unseenPosts = shuffledCopy(allPosts.filter(post => !seenPostKeys.has(post.key)));
  resetDateOrder();
  return true;
}

function refreshFilters() {
  if (!postsLoaded || shuffling || !updateFilterPool()) return;
  showNextBatch();
  updateFeedStatus();
}

function updateFeedStatus() {
  const count = allPosts.length;
  const seen = allPosts.filter(post => seenPostKeys.has(post.key)).length;
  feedSeen.textContent = seen.toLocaleString();
  feedTotal.textContent = count.toLocaleString();
  feedCount.classList.toggle('is-complete', count > 0 && seen === count);
  const progress = `${seen.toLocaleString()} of ${count.toLocaleString()} matching posts seen during this visit`;
  feedCount.setAttribute('aria-label', progress);
  feedCount.title = progress;
  feedCount.hidden = false;
  feedIntro.hidden = false;
  controls.setAvailable(allPosts.length);
  message.hidden = false;
  if (!sourcePosts.length) {
    message.textContent = 'No posts yet. Add posts to the posts collection in posts.json.';
  } else if (!cards.length) {
    const link = document.createElement('a');
    link.href = 'Sites/ControlPanel.html';
    link.textContent = 'Adjust filters';
    message.replaceChildren('No posts match your filters. ', link);
  } else if (skippedPosts) {
    message.textContent = `${skippedPosts} ${skippedPosts === 1 ? 'link couldn’t' : 'links couldn’t'} be recognized. The other posts are below.`;
  } else {
    message.hidden = true;
  }
}

// Restore the selection even when Back returns a cached feed, or another tab changes it.
window.addEventListener('pageshow', refreshFilters);
window.addEventListener('focus', refreshFilters);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshFilters();
});
window.addEventListener('storage', event => {
  if (event.key === null || event.key === FILTER_STORAGE_KEY) refreshFilters();
});

async function init() {
  try {
    const response = await fetch('./posts.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('posts-unavailable');
    const { posts, skipped } = parsePosts(await response.json());
    sourcePosts = posts;
    skippedPosts = skipped;
    postsLoaded = true;
    updateFilterPool();
    if (feedMode === 'date') restoreTimePosition();
    showNextBatch();
    updateFeedStatus();
  } catch {
    message.textContent = 'The post list couldn’t load. Try refreshing the page, or force a refresh (Ctrl+F5 on Windows/Linux, Cmd+Shift+R on Mac). If the problem persists, check that posts.json is next to index.html and contains valid post data.';
  } finally {
    feed.setAttribute('aria-busy', 'false');
  }
}

async function initQuotes() {
  try {
    const response = await fetch('./quotes.txt', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('quotes-unavailable');
    // Each pair of non-empty lines is the quote text followed by its author.
    const lines = (await response.text()).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    for (let index = 0; index + 1 < lines.length; index += 2) {
      quotes.push({ text: lines[index], author: lines[index + 1] });
    }
    showRandomQuote();
  } catch {
    // Quotes are optional; a missing file must not interrupt the post feed.
  }
}

function showRandomQuote() {
  if (!quotes.length) return;
  // Avoid showing the same pair twice in a row when there is a choice.
  const choices = quotes.filter(quote => quote !== currentQuote);
  currentQuote = choices[Math.floor(Math.random() * choices.length)] || quotes[0];
  quoteAuthor.textContent = currentQuote.author;
  quoteText.textContent = currentQuote.text;
  quoteSection.hidden = false;
  feedIntro.hidden = false;
}

function updatePositions() {
  cards.forEach((card, index) => {
    card.element.setAttribute('aria-posinset', index + 1);
    card.element.setAttribute('aria-setsize', cards.length);
  });
}

function setInteraction(enabled) {
  stopGrab();
  interactive = enabled;
  feed.dataset.interactive = String(interactive);
  cards.forEach(card => { card.element.querySelector('.card-surface').inert = !interactive; });
  document.querySelector('#interaction-hint').textContent = interactive
    ? 'Post interaction is on. Links and media are available.'
    : 'Enable “Interact with posts” in the toolbar to use post links and videos.';
  announcement.textContent = interactive ? 'Post interaction enabled.' : 'Post interaction disabled.';
}

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function fade(hidden) {
  feed.classList.toggle('is-faded', hidden);
  if (reducedMotion.matches) return;
  const duration = parseFloat(getComputedStyle(feed).getPropertyValue('--fade-duration'));
  await pause(duration + 20);
}

async function changeFeed(mode = feedMode) {
  if (shuffling || !allPosts.length) return;
  stopGrab();
  shuffling = true;
  controls.setShuffling(true);
  feed.inert = true;
  feed.setAttribute('aria-busy', 'true');
  feed.style.minHeight = `${feed.getBoundingClientRect().height}px`;
  const modeChanged = mode !== feedMode;
  feedMode = mode;
  controls.setMode(feedMode);
  if (modeChanged) saveFeedMode(feedMode);
  announcement.textContent = feedMode === 'date' ? 'Loading posts, newest first…' : 'Shuffling posts…';
  try {
    await fade(true);
    showRandomQuote();
    updateFilterPool();
    if (modeChanged) {
      if (feedMode === 'date') {
        resetDateOrder();
        restoreTimePosition();
      }
      else unseenPosts = shuffledCopy(allPosts.filter(post => !seenPostKeys.has(post.key)));
    }
    showNextBatch();
    updateFeedStatus();
    if (!reducedMotion.matches) await pause(50);
    await fade(false);
    announcement.textContent = feedMode === 'date'
      ? `Newest first. Showing posts ${cards.length ? dateCursor - cards.length + 1 : 0}–${dateCursor} of ${allPosts.length}.`
      : `Showing ${cards.length} posts. Shuffle ${++shuffleCount}.`;
  } finally {
    feed.classList.remove('is-faded');
    feed.style.removeProperty('min-height');
    feed.inert = false;
    feed.setAttribute('aria-busy', 'false');
    controls.setShuffling(false);
    shuffling = false;
    refreshFilters();
  }
}

initQuotes();
init();

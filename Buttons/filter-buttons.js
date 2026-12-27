import { CATEGORIES, NETWORKS, CONTENT_TYPES, FILTER_STORAGE_KEY, readFilters, saveFilters, filterPosts } from '../CoreJS/filters.js?v=multi-category-20261218';
import { parsePosts } from '../CoreJS/embeds.js?v=translation-disclosure-20261227';

const buttons = [...document.querySelectorAll('[data-filter-group]')];
const dateButtons = [...document.querySelectorAll('[data-date-range]')];
const networkShortcuts = [...document.querySelectorAll('[data-network-selection]')];
const categoryShortcuts = [...document.querySelectorAll('[data-category-selection]')];
const contentShortcuts = [...document.querySelectorAll('[data-content-selection]')];
const status = document.querySelector('#filter-status');
const postCount = document.querySelector('#filter-count');
let filters = readFilters();
let sourcePosts = null;
let countUnavailable = false;

function renderPostCount() {
  let text = 'Loading…';
  let description = 'Loading the number of posts matching your filters.';
  if (countUnavailable) {
    text = '—';
    description = 'Post count unavailable. Reload the page to try again.';
  } else if (sourcePosts !== null) {
    const count = filterPosts(sourcePosts, filters).length;
    text = `${count.toLocaleString()} ${count === 1 ? 'post' : 'posts'}`;
    description = `${text} matching your filters.`;
  }
  if (postCount.textContent !== text) postCount.textContent = text;
  postCount.title = description;
  postCount.setAttribute('aria-label', description);
}

function render(saved = true) {
  networkShortcuts.forEach(button => { button.disabled = false; });
  categoryShortcuts.forEach(button => { button.disabled = false; });
  contentShortcuts.forEach(button => { button.disabled = false; });
  for (const button of buttons) {
    button.disabled = false;
    button.setAttribute('aria-pressed', String(filters[button.dataset.filterGroup].includes(button.dataset.value)));
  }
  for (const button of dateButtons) {
    button.disabled = false;
    button.setAttribute('aria-pressed', String(filters.dateRange === button.dataset.dateRange));
  }
  const categories = filters.categories.length;
  const networks = filters.networks.length;
  const contentTypes = filters.contentTypes.length;
  const dateLabel = dateButtons.find(button => button.dataset.dateRange === filters.dateRange).getAttribute('aria-label');
  const summary = `${categories} ${categories === 1 ? 'category' : 'categories'}, ${networks} ${networks === 1 ? 'network' : 'networks'}, and ${contentTypes} content ${contentTypes === 1 ? 'type' : 'types'} selected. Date: ${dateLabel}.`;
  status.textContent = saved
    ? `${summary} ${categories && networks && contentTypes ? 'Selections are remembered in this browser.' : 'Select at least one category, network, and content type to see posts.'}`
    : `${summary} Your browser couldn’t save these filters. Allow site storage to keep them when returning to the feed.`;
  renderPostCount();
}

for (const button of networkShortcuts) {
  button.addEventListener('click', () => {
    filters.networks = button.dataset.networkSelection === 'all' ? [...NETWORKS] : [];
    render(saveFilters(filters));
  });
}

for (const button of categoryShortcuts) {
  button.addEventListener('click', () => {
    filters.categories = button.dataset.categorySelection === 'all' ? [...CATEGORIES] : [];
    render(saveFilters(filters));
  });
}

for (const button of contentShortcuts) {
  button.addEventListener('click', () => {
    filters.contentTypes = button.dataset.contentSelection === 'all' ? [...CONTENT_TYPES] : [];
    render(saveFilters(filters));
  });
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    const { filterGroup, value } = button.dataset;
    const selected = filters[filterGroup];
    filters[filterGroup] = selected.includes(value)
      ? selected.filter(item => item !== value)
      : [...selected, value];
    render(saveFilters(filters));
  });
}

for (const button of dateButtons) {
  button.addEventListener('click', () => {
    filters.dateRange = button.dataset.dateRange;
    render(saveFilters(filters));
  });
}

function refreshFilters() {
  filters = readFilters();
  render();
}

window.addEventListener('pageshow', refreshFilters);
window.addEventListener('focus', refreshFilters);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshFilters();
});
window.addEventListener('storage', event => {
  if (event.key !== null && event.key !== FILTER_STORAGE_KEY) return;
  refreshFilters();
});

async function loadPostCount() {
  try {
    const response = await fetch('../posts.json', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('posts-unavailable');
    // Use the feed's parser so invalid links and duplicates never inflate this count.
    sourcePosts = parsePosts(await response.json()).posts;
  } catch {
    countUnavailable = true;
  }
  renderPostCount();
}

render();
loadPostCount();

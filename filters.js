export const FILTER_STORAGE_KEY = 'archie.filters.v1';
export const CATEGORIES = ['Satire', 'IT', 'Politics', 'Sport', 'Art', 'Space', ''];
export const NETWORKS = ['x', 'mastodon', 'bluesky', 'threads'];
export const DATE_RANGES = ['day', 'three-days', 'five-days', 'week', 'month', 'all'];
export const CONTENT_TYPES = ['text', 'image', 'video'];
const DAY = 24 * 60 * 60 * 1000;
// Give the existing Last day selection a two-day window for global coverage.
const DATE_WINDOWS = new Map([
  ['day', 2 * DAY], ['three-days', 3 * DAY], ['five-days', 5 * DAY],
  ['week', 7 * DAY], ['month', 30 * DAY],
]);

export function normalizeContent(value) {
  const values = Array.isArray(value) ? value : [value];
  const selected = new Set(values.filter(item => typeof item === 'string').map(item => item.trim().toLowerCase()));
  const media = CONTENT_TYPES.filter(type => type !== 'text' && selected.has(type));
  // Text means text-only; a caption does not turn a media post into a text post.
  return media.length ? media : selected.has('text') ? ['text'] : [];
}

function normalizeFilters(filters) {
  return {
    categories: CATEGORIES.filter(value => !Array.isArray(filters?.categories) || filters.categories.includes(value)),
    networks: NETWORKS.filter(value => !Array.isArray(filters?.networks) || filters.networks.includes(value)),
    dateRange: DATE_RANGES.includes(filters?.dateRange) ? filters.dateRange : 'all',
    contentTypes: CONTENT_TYPES.filter(value => !Array.isArray(filters?.contentTypes) || filters.contentTypes.includes(value)),
  };
}

export function readFilters() {
  try {
    const saved = JSON.parse(localStorage.getItem(FILTER_STORAGE_KEY));
    return normalizeFilters(saved?.version === 1 ? saved : null);
  } catch {
    return normalizeFilters(null);
  }
}

export function saveFilters(filters) {
  try {
    localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({ version: 1, ...normalizeFilters(filters) }));
    return true;
  } catch {
    return false;
  }
}

export function filterPosts(posts, filters, now = Date.now()) {
  const categories = new Set(filters.categories);
  const networks = new Set(filters.networks);
  const contentTypes = new Set(filters.contentTypes ?? CONTENT_TYPES);
  const includeUnclassified = CONTENT_TYPES.every(type => contentTypes.has(type));
  const duration = DATE_WINDOWS.get(filters.dateRange);
  // Undated posts count as new until a publication date is supplied.
  return posts.filter(post => categories.has(post.category) && networks.has(post.network)
    && (post.contentTypes?.length ? post.contentTypes.some(type => contentTypes.has(type)) : includeUnclassified)
    && (duration === undefined || post.undated === true || (Number.isFinite(post.publishedAt)
      && post.publishedAt >= now - duration && post.publishedAt <= now)));
}

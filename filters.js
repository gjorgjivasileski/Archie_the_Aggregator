export const FILTER_STORAGE_KEY = 'archie.filters.v1';
export const CATEGORIES = ['Satire', 'IT', 'Politics', 'Sport', 'Art', 'Space', ''];
export const NETWORKS = ['x', 'mastodon', 'bluesky', 'threads'];
export const DATE_RANGES = ['day', 'week', 'month', 'all'];
const DAY = 24 * 60 * 60 * 1000;
const DATE_WINDOWS = new Map([['day', DAY], ['week', 7 * DAY], ['month', 30 * DAY]]);

function normalizeFilters(filters) {
  return {
    categories: CATEGORIES.filter(value => !Array.isArray(filters?.categories) || filters.categories.includes(value)),
    networks: NETWORKS.filter(value => !Array.isArray(filters?.networks) || filters.networks.includes(value)),
    dateRange: DATE_RANGES.includes(filters?.dateRange) ? filters.dateRange : 'all',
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
  const duration = DATE_WINDOWS.get(filters.dateRange);
  // Undated posts count as new until a publication date is supplied.
  return posts.filter(post => categories.has(post.category) && networks.has(post.network)
    && (duration === undefined || post.undated === true || (Number.isFinite(post.publishedAt)
      && post.publishedAt >= now - duration && post.publishedAt <= now)));
}

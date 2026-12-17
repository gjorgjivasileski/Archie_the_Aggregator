export const FILTER_STORAGE_KEY = 'archie.filters.v1';
export const CATEGORIES = ['Satire', 'IT', 'Politics', 'Sport', 'Art', 'Space', ''];
export const NETWORKS = ['x', 'mastodon', 'bluesky', 'threads'];
export const DATE_RANGES = ['day', 'three-days', 'five-days', 'week', 'month', 'all'];
export const CONTENT_TYPES = ['text', 'image', 'video', 'link'];
const DAY = 24 * 60 * 60 * 1000;
// Give the existing Last day selection a two-day window for global coverage.
const DATE_WINDOWS = new Map([
  ['day', 2 * DAY], ['three-days', 3 * DAY], ['five-days', 5 * DAY],
  ['week', 7 * DAY], ['month', 30 * DAY],
]);

export function normalizeContent(value) {
  const values = Array.isArray(value) ? value : [value];
  const selected = new Set(values.filter(item => typeof item === 'string').map(item => item.trim().toLowerCase()));
  // A link can accompany any format. Only images and videos displace text-only.
  if (selected.has('image') || selected.has('video')) selected.delete('text');
  return CONTENT_TYPES.filter(type => selected.has(type));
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
    // Keep the old "All" selection inclusive without changing narrower choices.
    if (saved?.version === 1 && Array.isArray(saved.contentTypes)
      && ['text', 'image', 'video'].every(type => saved.contentTypes.includes(type))) {
      saved.contentTypes = CONTENT_TYPES;
    }
    return normalizeFilters(saved?.version === 1 || saved?.version === 2 ? saved : null);
  } catch {
    return normalizeFilters(null);
  }
}

export function saveFilters(filters) {
  try {
    localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({ version: 2, ...normalizeFilters(filters) }));
    return true;
  } catch {
    return false;
  }
}

export function filterPosts(posts, filters, now = Date.now()) {
  const categories = new Set(filters.categories);
  const matchesCategory = value => Array.isArray(value)
    ? value.some(category => categories.has(category)) : categories.has(value);
  const networks = new Set(filters.networks);
  const contentTypes = new Set(filters.contentTypes ?? CONTENT_TYPES);
  const includeUnclassified = CONTENT_TYPES.every(type => contentTypes.has(type));
  const duration = DATE_WINDOWS.get(filters.dateRange);
  // Undated posts count as new until a publication date is supplied.
  return posts.filter(post => matchesCategory(post.category) && networks.has(post.network)
    && (post.contentTypes?.length ? post.contentTypes.some(type => contentTypes.has(type)) : includeUnclassified)
    && (duration === undefined || post.undated === true || (Number.isFinite(post.publishedAt)
      && post.publishedAt >= now - duration && post.publishedAt <= now)));
}

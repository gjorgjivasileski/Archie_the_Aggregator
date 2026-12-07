import { CATEGORIES, NETWORKS, CONTENT_TYPES, FILTER_STORAGE_KEY, readFilters, saveFilters } from '../filters.js?v=content-20261207';

const buttons = [...document.querySelectorAll('[data-filter-group]')];
const dateButtons = [...document.querySelectorAll('[data-date-range]')];
const networkShortcuts = [...document.querySelectorAll('[data-network-selection]')];
const categoryShortcuts = [...document.querySelectorAll('[data-category-selection]')];
const contentShortcuts = [...document.querySelectorAll('[data-content-selection]')];
const status = document.querySelector('#filter-status');
let filters = readFilters();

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

window.addEventListener('pageshow', () => {
  filters = readFilters();
  render();
});
window.addEventListener('storage', event => {
  if (event.key !== null && event.key !== FILTER_STORAGE_KEY) return;
  filters = readFilters();
  render();
});

render();

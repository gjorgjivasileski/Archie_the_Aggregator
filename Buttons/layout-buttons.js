import { MOBILE_COLUMNS_STORAGE_KEY, readMobileColumns, saveMobileColumns } from '../CoreJS/layout-preferences.js?v=mobile-layout-20261210';

const buttons = [...document.querySelectorAll('[data-mobile-columns]')];
const status = document.querySelector('#mobile-layout-status');

function render(columns, saved = true) {
  for (const button of buttons) {
    button.disabled = false;
    button.setAttribute('aria-pressed', String(Number(button.dataset.mobileColumns) === columns));
  }
  const label = columns === 1 ? 'One column' : 'Two columns';
  status.textContent = saved
    ? `${label} selected.`
    : `${label} selected. Your browser couldn’t save this layout. Allow site storage to keep it when returning to the feed.`;
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    const columns = Number(button.dataset.mobileColumns);
    render(columns, saveMobileColumns(columns));
  });
}

function refreshLayout() { render(readMobileColumns()); }
window.addEventListener('pageshow', refreshLayout);
window.addEventListener('focus', refreshLayout);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshLayout();
});
window.addEventListener('storage', event => {
  if (event.key === null || event.key === MOBILE_COLUMNS_STORAGE_KEY) refreshLayout();
});

refreshLayout();

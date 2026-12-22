// Layout is a browser preference, separate from which posts match the filters.
export const MOBILE_COLUMNS_STORAGE_KEY = 'archie.mobile-columns.v1';

export function readMobileColumns() {
  try { return localStorage.getItem(MOBILE_COLUMNS_STORAGE_KEY) === '1' ? 1 : 2; }
  catch { return 2; }
}

export function saveMobileColumns(columns) {
  try {
    localStorage.setItem(MOBILE_COLUMNS_STORAGE_KEY, columns === 1 ? '1' : '2');
    return true;
  } catch { return false; }
}

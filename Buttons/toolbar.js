// Clicking the current page keeps the panel in place; its icon is styled by CSS.
for (const link of document.querySelectorAll('.control-panel-button[aria-current="page"]')) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  });
}

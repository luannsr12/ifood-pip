// One coherent 24 px outline set (1.8 px stroke, round joins), drawn for the
// small sizes used in the PiP. Static markup only; no user data is inserted.
const PATHS = {
  expand: '<path d="M14.5 4H20v5.5M20 4l-6.5 6.5M9.5 20H4v-5.5M4 20l6.5-6.5"/>',
  collapse: '<path d="M14 4v6h6M14 10l6.5-6.5M10 20v-6H4M10 14l-6.5 6.5"/>',
  store: '<path d="M4.5 11v9h15v-9"/><path d="M3 10.2 4.8 5h14.4l1.8 5.2a2.6 2.6 0 0 1-4.5 1.6 2.7 2.7 0 0 1-4.5 0 2.7 2.7 0 0 1-4.5 0A2.6 2.6 0 0 1 3 10.2Z"/><path d="M10 20v-4.5h4V20"/>',
  moto: '<circle cx="6" cy="17" r="2.7"/><circle cx="18" cy="17" r="2.7"/><path d="M8.7 17h5.6l2.4-5.8H19M16.7 11.2 15.1 6.8H13"/><rect x="3.2" y="7.6" width="6.6" height="5.2" rx="1.2"/>',
  bicycle: '<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16 9 9.5h6.5L18.5 16M9 9.5l3 6.5h-6.5M14 6.5h2l-.5 3M12 16l3.5-6.5"/>',
  car: '<path d="M4 16.5v-3.6c0-.4.1-.9.4-1.2l2.2-3.5c.4-.5.9-.8 1.6-.8h7.6c.7 0 1.2.3 1.6.8l2.2 3.5c.3.3.4.8.4 1.2v3.6"/><path d="M4 12.5h16M4 16.5h2m12 0h2"/><circle cx="8" cy="16.5" r="1.8"/><circle cx="16" cy="16.5" r="1.8"/>',
  driver: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  bag: '<path d="M5.5 8h13l-.9 12H6.4L5.5 8Z"/><path d="M9 10V6.8a3 3 0 0 1 6 0V10"/>',
  home: '<path d="M4 10.5 12 4l8 6.5V20H4v-9.5Z"/><path d="M10 20v-5.5h4V20"/>',
  check: '<path class="draw" d="m5 12.5 4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  refresh: '<path d="M19.5 10.5A7.7 7.7 0 0 0 5.8 7.2L4.5 8.7M4.5 4.5v4.2h4.2M4.5 13.5a7.7 7.7 0 0 0 13.7 3.3l1.3-1.5M19.5 19.5v-4.2h-4.2"/>',
  arrow: '<path d="M7 17 17 7M8.5 7H17v8.5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.2-8.2M15.5 7.5l2.5 2.5M13.5 9.5l1.8 1.8"/>',
  pin: '<path d="M19 10.2c0 5-7 10.8-7 10.8S5 15.2 5 10.2a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  receipt: '<path d="M6.5 3.5h11v17l-2.7-1.6-2.8 1.6-2.8-1.6-2.7 1.6v-17Z"/><path d="M9.5 8.5h5M9.5 12h5"/>',
  close: '<path d="M7 7l10 10M17 7 7 17"/>',
  settings: '<path d="M4 7h9.5M18.5 7H20M4 17h3.5M12.5 17H20"/><circle cx="16" cy="7" r="2.5"/><circle cx="10" cy="17" r="2.5"/>',
  alert: '<path d="M10.4 4.6 3 17.5A1.8 1.8 0 0 0 4.6 20h14.8a1.8 1.8 0 0 0 1.6-2.5L13.6 4.6a1.8 1.8 0 0 0-3.2 0Z"/><path d="M12 9.5v4M12 16.8h.01"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7.5a3 3 0 0 0 0-6h-7a3 3 0 0 1 0-6H16"/>'
};

// The iFood mark, kept as the brand asset. Filled, not stroked.
const IFOOD_MARK = '<svg class="ifood-mark" role="img" aria-label="iFood" viewBox="0 0 24 24" fill="currentColor"><title>iFood</title><path d="M8.428 1.67c-4.65 0-7.184 4.149-7.184 6.998 0 2.294 2.2 3.299 4.25 3.299l-.006-.006c4.244 0 7.184-3.854 7.184-6.998 0-2.29-2.175-3.293-4.244-3.293zm11.328 0c-4.65 0-7.184 4.149-7.184 6.998 0 2.294 2.2 3.299 4.25 3.299l-.006-.006C21.061 11.96 24 8.107 24 4.963c0-2.29-2.18-3.293-4.244-3.293zM14.172 14.52l2.435 1.834c-2.17 2.07-6.124 3.525-9.353 3.17A8.913 8.913 0 01.23 14.541H0a9.598 9.598 0 008.828 7.758c3.814.24 7.323-.905 9.947-3.13l-.004.007 1.08 2.988 1.555-7.623-7.234-.02Z"/></svg>';

function icon(name, className = '') {
  return `<svg${className ? ` class="${className}"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-icon="${name}">${PATHS[name] || PATHS.bag}</svg>`;
}

module.exports = {icon, IFOOD_MARK, PATHS};

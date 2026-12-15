const {safeImage,displaySnapshot} = require('./order');
const {present} = require('./presenter');
const {icon,IFOOD_MARK} = require('./icons');

// Fixed compact frame: Chromium only resizes a PiP during a user gesture, so
// the compact layout is designed to absorb every later event at this size.
const COMPACT = Object.freeze({width:340, height:98});
const FULL = Object.freeze({width:360, minHeight:180});
// Progressive disclosure when content outgrows the window (lowest value first).
const FIT_LEVELS = 5;

module.exports = function createView(context) {
  const {state,tx,format,readOptionalPageInfo,estimateArrival,actions} = context;

  function model() {
    const extras = readOptionalPageInfo(), data = displaySnapshot(state.snapshot, extras);
    const eta = estimateArrival(data, extras);
    return present({data, extras, eta, state, t:tx, format});
  }

  function buildPipDocument(win) {
    const doc = win.document;
    doc.title = tx("ui_your_order_ifood_pip");
    const meta = doc.createElement('meta');
    meta.name = 'color-scheme'; meta.content = 'light dark';
    const style = doc.createElement('style');
    style.textContent = require('./theme').css + require('./pip.css');
    doc.head.append(meta, style);
    doc.body.innerHTML = `<main class="pip" id="app">
      <div class="badge" id="badge"><span class="badge-icon" id="status-symbol"></span><span class="avatar store-avatar" id="store-avatar"></span></div>
      <div class="headline"><h1 class="status" id="status" role="status" aria-live="polite"></h1><p class="identity"><span class="store" id="restaurant"></span><span class="number" id="order-number"></span></p><p class="headline-note" id="headline-note" aria-live="polite">${icon('alert')}<span id="headline-note-text"></span></p></div>
      <div class="eta" id="eta-box"><strong id="eta"></strong><small id="eta-caption"></small></div>
      <div class="detail" id="detail"><span class="detail-text" id="eta-detail"></span><span class="tags" id="tags"></span></div>
      <div class="segments" id="progress" role="progressbar" aria-valuemin="0" aria-valuemax="4">${[0,1,2,3].map(n=>`<i class="segment" id="segment-${n}"></i>`).join('')}</div>
      <ol class="steps" id="steps">${[0,1,2,3].map(n=>`<li class="step" id="step-${n}"><span class="step-label"></span><time class="step-time"></time></li>`).join('')}</ol>
      <section class="courier" id="driver-card" hidden><span class="avatar courier-avatar" id="driver-avatar"></span><span class="vehicle-badge" id="vehicle-badge"></span><span class="courier-text"><strong id="driver-name"></strong><small id="driver-state"></small></span><span class="courier-facts"><span class="fact" id="vehicle-fact"><span class="fact-icon" id="vehicle-icon"></span><span id="vehicle"></span></span><span class="fact" id="distance-fact">${icon('pin','fact-icon')}<span id="distance"></span></span></span></section>
      <section class="code" id="code-card" hidden><span class="code-label">${icon('key')}<span><b data-i18n="ui_delivery_code"></b><small data-i18n="ui_share_when_receiving_your_order"></small></span></span><span class="digits" id="code"></span></section>
      <div class="notice" id="note" hidden><span class="notice-icon">${icon('alert')}</span><span class="notice-text" id="note-text"></span><button class="notice-action" id="note-action" type="button" hidden></button></div>
      <footer class="bar footer"><p class="meta" id="meta"><i class="live-dot" aria-hidden="true"></i><span id="updated"></span></p>
      <nav class="actions" id="actions">
        <button class="icon-btn" id="settings" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="settings-panel">${icon('settings')}</button>
        <button class="icon-btn ring-btn" id="refresh" type="button"><svg class="ring" viewBox="0 0 28 28" aria-hidden="true"><circle class="ring-fill" cx="14" cy="14" r="12" pathLength="100"/></svg>${icon('refresh','refresh-icon')}</button>
        <button class="icon-btn brand-btn" id="back" type="button">${IFOOD_MARK}</button>
        <button class="icon-btn" id="toggle-mode" type="button"></button>
      </nav></footer>
      <div class="popover" id="settings-panel" role="dialog" hidden>
        <div class="setting"><span class="setting-label" data-i18n="ui_language"></span><div class="segmented" role="radiogroup">${['pt','en','es'].map(l=>`<button type="button" role="radio" data-language="${l}">${l.toUpperCase()}</button>`).join('')}</div></div>
        <div class="setting"><span class="setting-label" data-i18n="ui_theme"></span><div class="segmented" role="radiogroup">${['auto','light','dark'].map(v=>`<button type="button" role="radio" data-theme-option="${v}" data-i18n="ui_theme_${v}"></button>`).join('')}</div></div>
      </div>
    </main>`;
    const $ = id => doc.getElementById(id);
    $('toggle-mode').addEventListener('click', actions.toggleMode);
    $('back').addEventListener('click', actions.focusOrder);
    $('refresh').addEventListener('click', () => actions.pollEvents(true));
    $('note-action').addEventListener('click', event => {
      const action = event.currentTarget.dataset.action;
      if (action === 'reload') actions.reloadOrder(); else actions.reconnect();
    });
    $('settings').addEventListener('click', event => { event.stopPropagation(); togglePopover(doc); });
    doc.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => actions.changeLanguage(button.dataset.language)));
    doc.querySelectorAll('[data-theme-option]').forEach(button => button.addEventListener('click', () => actions.changeTheme(button.dataset.themeOption)));
    doc.addEventListener('click', event => {
      const panel = $('settings-panel');
      if (!panel.hidden && !panel.contains(event.target)) togglePopover(doc, false);
    });
    doc.addEventListener('keydown', event => { if (event.key === 'Escape') togglePopover(doc, false); });
    // A click is the only moment Chromium accepts resizeTo(). If later events
    // made the expanded window too short, the next click restores its fit.
    // Bubbling phase: the clicked control acts before the resize.
    doc.addEventListener('click', event => {
      if (event.target.closest?.('#toggle-mode')) return; // toggleMode sizes the window itself
      if (state.mode === 'full' && doc.body.classList.contains('constrained')) actions.fitWindow();
    });
  }

  function togglePopover(doc, force) {
    const panel = doc.getElementById('settings-panel'), button = doc.getElementById('settings');
    const open = force ?? panel.hidden;
    if (open && state.mode !== 'full') return;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) panel.querySelector('[aria-checked="true"]')?.focus({preventScroll:true});
  }

  function setAvatar(doc, id, url, fallbackIcon, alt) {
    const el = doc.getElementById(id), safe = safeImage(url);
    el.setAttribute('role','img');
    el.setAttribute('aria-label',alt);
    el.querySelector('img')?.setAttribute('alt',alt);
    if (el.dataset.source === safe && el.childElementCount) return;
    el.dataset.source = safe;
    el.innerHTML = icon(fallbackIcon);
    // The local SVG stays until a real HTTPS image has fully loaded.
    if (safe) {
      const img = doc.createElement('img');
      img.alt = alt;
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.addEventListener('load', () => { if (el.dataset.source === safe) el.replaceChildren(img); }, {once:true});
      img.src = safe;
    }
  }

  function setText(el, text, animate) {
    if (el.textContent === text) return false;
    el.textContent = text;
    if (animate && el.isConnected) {
      el.classList.remove('swap');
      void el.offsetWidth; // Restart the CSS animation.
      el.classList.add('swap');
    }
    return true;
  }

  function renderPip() {
    if (!state.pip || state.pip.closed) return;
    const vm = model();
    const signature = JSON.stringify({vm, language:state.language, theme:state.theme, busy:state.pollInFlight, width:state.pip.innerWidth, height:state.pip.innerHeight});
    if (signature === state.previousSignature) return;
    const firstPaint = !state.previousSignature;
    state.previousSignature = signature;
    const doc = state.pip.document, body = doc.body, $ = id => doc.getElementById(id);
    const set = (id, text, animate) => setText($(id), text, animate && !firstPaint);

    doc.documentElement.lang = ({en:'en',pt:'pt-BR',es:'es'})[state.language];
    if (state.theme && state.theme !== 'auto') doc.documentElement.dataset.theme = state.theme; else delete doc.documentElement.dataset.theme;
    doc.title = vm.title;
    doc.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = tx(el.dataset.i18n); });

    body.dataset.mode = vm.mode;
    body.dataset.stage = vm.stage;
    body.dataset.tone = vm.tone;
    body.classList.toggle('terminal', vm.terminal);
    body.classList.toggle('cancelled', vm.stage === 'cancelled');
    body.classList.toggle('late', vm.arrival.late);
    body.classList.toggle('pre-dispatch', vm.arrival.kind === 'window');
    body.classList.toggle('has-courier', Boolean(vm.courier));
    body.classList.toggle('has-code', Boolean(vm.code));
    body.classList.toggle('has-issue', Boolean(vm.notice));
    body.classList.toggle('has-action', Boolean(vm.notice?.action));
    body.classList.toggle('has-eta', Boolean(vm.arrival.main));
    body.classList.toggle('has-detail', Boolean(vm.arrival.detail || vm.arrival.tags.length || vm.arrival.window));

    // Header: stage, status and identity.
    const symbol = $('status-symbol');
    if (symbol.dataset.icon !== vm.status.icon) { symbol.dataset.icon = vm.status.icon; symbol.innerHTML = icon(vm.status.icon); }
    $('badge').classList.toggle('live', vm.status.live);
    set('status', vm.status.text, true);
    $('status').title = vm.status.full;
    set('restaurant', vm.store.name);
    $('restaurant').title = vm.store.name;
    set('order-number', vm.store.number);
    setAvatar(doc, 'store-avatar', vm.store.photo, 'store', tx('ui_restaurant_logo'));

    // Arrival.
    set('eta', vm.arrival.main, true);
    set('eta-caption', vm.arrival.caption);
    $('eta-box').dataset.tone = vm.arrival.tone;
    $('eta-box').dataset.kind = vm.arrival.kind || '';
    $('eta-box').classList.toggle('range', vm.arrival.main.includes('–'));
    $('eta-box').setAttribute('aria-label', [tx('ui_delivery_window'), vm.arrival.main, vm.arrival.caption].filter(Boolean).join(': '));
    set('eta-detail', [vm.arrival.detail, vm.arrival.window ? tx('pip_caption_window') + ' ' + vm.arrival.window : ''].filter(Boolean).join(' · '));
    $('eta-detail').title = $('eta-detail').textContent;
    const tags = $('tags'), tagsKey = JSON.stringify(vm.arrival.tags);
    if (tags.dataset.key !== tagsKey) {
      tags.dataset.key = tagsKey;
      tags.replaceChildren(...vm.arrival.tags.map(tag => { const el = doc.createElement('span'); el.className = 'tag'; el.dataset.tone = tag.tone; el.textContent = tag.text; return el; }));
    }

    // Progress.
    const progress = $('progress');
    progress.setAttribute('aria-label', tx('ui_order_progress'));
    progress.setAttribute('aria-valuenow', String(vm.progress.index));
    progress.setAttribute('aria-valuetext', vm.progress.valueText);
    vm.progress.steps.forEach((step, n) => {
      $(`segment-${n}`).className = 'segment ' + step.state;
      const item = $(`step-${n}`);
      item.className = 'step ' + step.state;
      item.setAttribute('aria-label', [step.label, step.time].filter(Boolean).join(' · '));
      item.title = item.getAttribute('aria-label');
      setText(item.querySelector('.step-label'), step.label);
      setText(item.querySelector('.step-time'), step.time);
    });

    // Courier.
    const courier = vm.courier;
    $('driver-card').hidden = !courier;
    if (courier) {
      set('driver-name', vm.mode === 'compact' ? courier.short : courier.name);
      $('driver-name').title = courier.name;
      $('driver-name').dataset.displayName = courier.short;
      set('driver-state', courier.state);
      set('vehicle', courier.vehicle);
      $('vehicle-fact').hidden = !courier.vehicle;
      const badge = $('vehicle-badge'), vehicleIcon = $('vehicle-icon');
      if (badge.dataset.icon !== courier.vehicleIcon) { badge.dataset.icon = courier.vehicleIcon; badge.innerHTML = icon(courier.vehicleIcon); vehicleIcon.innerHTML = icon(courier.vehicleIcon); }
      badge.hidden = !courier.vehicle;
      badge.title = courier.vehicle;
      set('distance', courier.distance);
      $('distance-fact').hidden = !courier.distance;
      $('distance-fact').title = courier.distanceLabel;
      $('distance-fact').setAttribute('aria-label', courier.distance ? courier.distanceLabel + ': ' + courier.distance : '');
      setAvatar(doc, 'driver-avatar', courier.photo, 'driver', tx('ui_courier_photo'));
    } else {
      set('driver-name', ''); $('driver-name').title = '';
    }

    // Delivery code.
    const codeCard = $('code-card'), digits = $('code');
    codeCard.hidden = !vm.code;
    codeCard.setAttribute('aria-label', tx('ui_delivery_code') + (vm.code ? ': ' + vm.code.text : ''));
    codeCard.title = tx('ui_share_when_receiving_your_order');
    const code = vm.code?.text || '';
    body.classList.toggle('long-code', code.length > 4);
    if (digits.dataset.code !== code) {
      digits.dataset.code = code;
      digits.replaceChildren(...Array.from(code).map(digit => { const span = doc.createElement('span'); span.className = 'digit'; span.textContent = digit; return span; }));
    }

    // Notices and the session recovery action.
    const note = vm.notice;
    $('note').hidden = !note;
    $('note').dataset.tone = note?.tone || '';
    $('note').classList.toggle('busy', Boolean(note?.busy));
    $('note').setAttribute('role', note?.action ? 'alert' : 'status');
    set('note-text', note?.text || '');
    $('note-text').title = note?.text || '';
    // Compact shows the notice in place of the store line, so it is never cut.
    set('headline-note-text', note?.text || '');
    $('headline-note').title = note?.text || '';
    $('headline-note').dataset.tone = note?.tone || '';
    $('headline-note').classList.toggle('busy', Boolean(note?.busy));
    const noteAction = $('note-action');
    noteAction.hidden = !note?.action;
    noteAction.dataset.action = note?.action || '';
    set('note-action', note?.actionLabel || '');
    noteAction.title = note?.actionTitle || '';

    // Freshness and controls.
    set('updated', vm.mode === 'compact' ? vm.meta.short : vm.meta.text);
    $('meta').dataset.live = vm.meta.live;
    $('meta').title = [vm.meta.text, vm.meta.detail].filter(Boolean).join(' · ');
    const refresh = $('refresh');
    refresh.disabled = vm.refresh.disabled;
    refresh.classList.toggle('refreshing', vm.refresh.busy);
    const refreshLabel = [tx('ui_check_for_updates_now'), vm.meta.text, vm.meta.detail].filter(Boolean).join(' · ');
    refresh.title = refreshLabel; refresh.setAttribute('aria-label', refreshLabel);
    if (refresh.dataset.next !== String(vm.refresh.nextPollAt)) {
      refresh.dataset.next = String(vm.refresh.nextPollAt);
      const ring = refresh.querySelector('.ring-fill');
      ring.style.animation = 'none';
      if (vm.refresh.nextPollAt && vm.refresh.delay) {
        const remaining = Math.max(0, vm.refresh.nextPollAt - Date.now());
        void ring.getBoundingClientRect();
        ring.style.animation = `ring-countdown ${vm.refresh.delay}ms linear ${remaining - vm.refresh.delay}ms 1 both`;
      }
      refresh.classList.toggle('counting', Boolean(vm.refresh.nextPollAt));
    }
    $('back').title = tx('ui_view_order'); $('back').setAttribute('aria-label', tx('ui_view_order'));
    const toggleLabel = tx(vm.mode === 'compact' ? 'pip_expand' : 'pip_collapse');
    const toggle = $('toggle-mode');
    toggle.title = toggleLabel; toggle.setAttribute('aria-label', toggleLabel);
    toggle.setAttribute('aria-expanded', String(vm.mode === 'full'));
    if (toggle.dataset.icon !== vm.mode) { toggle.dataset.icon = vm.mode; toggle.innerHTML = icon(vm.mode === 'compact' ? 'expand' : 'collapse'); }
    $('settings').title = tx('ui_settings'); $('settings').setAttribute('aria-label', tx('ui_settings'));
    $('settings-panel').setAttribute('aria-label', tx('ui_settings'));
    if (vm.mode !== 'full') togglePopover(doc, false);
    doc.querySelectorAll('[data-language]').forEach(el => { el.setAttribute('aria-checked', String(el.dataset.language === state.language)); el.title = tx('language_' + el.dataset.language); });
    doc.querySelectorAll('[data-theme-option]').forEach(el => el.setAttribute('aria-checked', String(el.dataset.themeOption === (state.theme || 'auto'))));
    fit(doc);
  }

  // Hide the lowest-priority details until the content fits the window.
  // Levels are cumulative classes (fit-1 … fit-5), defined in pip.css.
  function fit(doc) {
    const body = doc.body, app = doc.getElementById('app');
    let level = 0;
    const setLevel = value => { for (let n = 1; n <= FIT_LEVELS; n++) body.classList.toggle('fit-' + n, n <= value); body.dataset.fit = String(value); };
    setLevel(0);
    // body clips its own overflow, so measure the content box itself.
    const overflows = () => app.getBoundingClientRect().height > state.pip.innerHeight + 1;
    while (state.mode === 'full' && overflows() && level < FIT_LEVELS) setLevel(++level);
    body.classList.toggle('constrained', state.mode === 'full' && level > 0);
    // Compact courier strip: the name outranks the distance.
    body.classList.remove('tight-courier');
    const name = doc.getElementById('driver-name');
    if (state.mode === 'compact' && name.offsetParent && name.scrollWidth > name.clientWidth + 1) body.classList.add('tight-courier');
  }

  // Natural expanded height, measured without the progressive fit.
  function naturalHeight() {
    if (!state.pip || state.pip.closed) return FULL.minHeight;
    const doc = state.pip.document, body = doc.body;
    const fitted = [...body.classList].filter(name => /^fit-\d$/.test(name));
    body.classList.remove(...fitted);
    body.classList.add('measuring');
    const height = Math.ceil(doc.getElementById('app').getBoundingClientRect().height);
    body.classList.remove('measuring');
    body.classList.add(...fitted);
    return Math.max(FULL.minHeight, height);
  }

  return {buildPipDocument, renderPip, naturalHeight, COMPACT, FULL};
};

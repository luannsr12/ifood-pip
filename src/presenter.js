// Pure presentation model: decides WHAT each mode shows, never HOW.
// It receives the reconciled order data and returns plain strings/flags,
// so every rule here is testable in Node without a browser.
const {finiteDistance} = require('./order');
const {message} = require('./i18n');
const visibility = require('./visibility');
const compactStatus = require('./compact-status');
const {courierName} = require('./compact-content');

const STEPS = [
  {label:'ui_confirmed', icon:'check', moment:'confirmed'},
  {label:'ui_preparing', icon:'bag', moment:'preparing'},
  {label:'ui_on_the_way', icon:'moto', moment:'departed'},
  {label:'ui_delivered', icon:'home', moment:'completed'}
];
const STAGE_INDEX = { loading:0, unknown:0, received:0, preparing:1, driver:1, atStore:1, shipping:2, arriving:2, delivered:4, cancelled:0 };
const STAGE_ICON = { loading:'clock', unknown:'clock', received:'receipt', preparing:'bag', driver:'moto', atStore:'store', shipping:'moto', arriving:'pin', delivered:'check', cancelled:'close' };
const VEHICLE_ICON = { ui_motorbike:'moto', ui_bicycle:'bicycle', ui_car:'car' };

function present({data, extras, eta, state, t, format, now = Date.now()}) {
  const mode = state.mode === 'full' ? 'full' : 'compact';
  const permitted = visibility(data);
  const terminal = ['delivered','cancelled'].includes(data.stage);
  const tone = data.stage === 'cancelled' ? 'cancelled' : data.stage === 'delivered' ? 'success'
    : eta.late ? 'late' : ['routeExtended','routeOverdue'].includes(eta.kind) ? 'soft' : ['loading','unknown'].includes(data.stage) ? 'idle' : 'active';

  // Identity -----------------------------------------------------------------
  const storeName = permitted.order ? extras.store || '' : '';
  const store = {
    name: storeName || t('ui_ifood_order'),
    photo: permitted.order ? extras.storePhoto || '' : '',
    number: permitted.order ? (extras.number ? '#' + extras.number : state.activeOrderId ? '#' + state.activeOrderId.slice(0,8) : '') : ''
  };

  // Status -------------------------------------------------------------------
  const fullStatus = t(data.label);
  const shortStatus = t(compactStatus(data.label));
  const status = { text: mode === 'compact' ? shortStatus : fullStatus, full: fullStatus, short: shortStatus, icon: STAGE_ICON[data.stage] || 'bag', live: !terminal && !['loading','unknown'].includes(data.stage) };

  // Arrival ------------------------------------------------------------------
  const arrival = presentArrival(eta, extras, t, format, now);

  // Progress -----------------------------------------------------------------
  const index = STAGE_INDEX[data.stage] ?? 0;
  const started = index > 0 || data.confirmed === true;
  const timeline = data.timeline || {};
  const steps = STEPS.map((step, n) => ({
    label: t(step.label), icon: step.icon,
    state: n < index ? 'done' : n === index && !terminal && started ? 'current' : 'todo',
    // Only received timestamps; missing milestones are never inferred.
    time: n <= index && timeline[step.moment] ? format.time(timeline[step.moment]) : ''
  }));
  const progress = { index, steps, cancelled: data.stage === 'cancelled', terminal, valueText: status.text };

  // Courier ------------------------------------------------------------------
  const driver = permitted.courier ? data.driver || state.orderDetails.driver || '' : '';
  let courier = null;
  if (driver) {
    const modal = data.modal || state.orderDetails.modal || '';
    const meters = [data.routeDistanceMeters,state.orderDetails.routeDistanceMeters,extras.routeDistanceMeters].map(finiteDistance).find(value=>value!==null);
    const phase = data.driverPhase || data.stage;
    courier = {
      name: driver, short: courierName(driver),
      photo: data.driverPhoto || state.orderDetails.driverPhoto || '',
      vehicle: modal ? t(modal) : '', vehicleIcon: VEHICLE_ICON[modal] || 'moto',
      distance: meters === undefined ? '' : format.kilometers(meters).replace('km',' km'),
      distanceLabel: t('ui_store_to_address_distance'),
      // The courier line never repeats the headline status.
      state: t(terminal ? 'ui_delivery_completed' : data.driverLabel && data.driverLabel !== data.label ? data.driverLabel : (phase === 'driver' ? 'ui_heading_to_the_restaurant' : phase === 'atStore' ? 'ui_at_the_restaurant' : ['shipping','arriving'].includes(data.stage) ? 'ui_delivering_your_order' : 'ui_courier_assigned'))
    };
  }

  // Delivery code ----------------------------------------------------------
  const codeValue = permitted.deliveryCode ? data.code || extras.code || '' : '';
  const code = codeValue ? { digits: Array.from(codeValue), text: codeValue } : null;

  // Notices and session ----------------------------------------------------
  const notice = presentNotice({data, state, t, terminal});

  // Refresh / freshness ----------------------------------------------------
  const paused = state.pollCompleted || terminal || state.pollFailures >= 4 || Boolean(state.session);
  const checked = data.checkedAt || state.lastCheckAt || 0;
  const meta = {
    text: state.pollInFlight ? t('ui_updating') : terminal ? t('ui_tracking_finished') : paused ? t('ui_updates_paused')
      : checked ? t(message('pip_updated_at',{time:format.time(checked)})) : t('ui_waiting_for_ifood'),
    short: state.pollInFlight ? t('ui_updating') : terminal ? t('pip_finished') : paused ? t('pip_paused')
      : checked ? t(message('pip_updated_at',{time:format.time(checked)})) : t('ui_waiting_for_ifood'),
    detail: [data.eventTime ? t(message('pip_last_event_at',{time:format.time(data.eventTime)})) : '',
      state.nextPollAt && !paused ? t(message('pip_next_check_in',{count:Math.max(1,Math.ceil((state.nextPollAt - now) / 1000))})) : ''].filter(Boolean).join(' · '),
    live: state.pollInFlight ? 'busy' : terminal ? 'done' : paused ? 'paused' : 'ok'
  };
  const refresh = { disabled: Boolean(state.pollInFlight || paused || state.reconnecting), busy: Boolean(state.pollInFlight), nextPollAt: paused ? 0 : state.nextPollAt || 0, delay: state.pollDelay || 0 };

  const title = [status.short, arrival.main].filter(Boolean).join(' · ') + ' — iFood PiP';
  return { mode, stage:data.stage, tone, terminal, title, store, status, arrival, progress, courier, code, notice, meta, refresh };
}

function presentArrival(eta, extras, t, format, now) {
  const minutes = count => t(message('pip_minutes_short',{count}));
  const exact = count => t(message('pip_minutes',{count}));
  const windowText = eta.window?.text ? compactRange(eta.window.text) : '';
  const late = Boolean(eta.late);
  const tags = [];
  if (eta.otherDelivery) tags.push({text:t('ui_courier_has_another_delivery'), tone:'info'});
  if (eta.storeLateMinutes) tags.push({text:t(message('order_store_late',{count:eta.storeLateMinutes})), tone:'warn'});
  const base = {kind:eta.kind, late, tone: late ? 'late' : '', detail: eta.detail ? t(eta.detail) : '', window: windowText, tags};
  switch (eta.kind) {
    case 'window':
      // The window is the headline itself; no repeated detail line.
      return {...base, detail:'', main: windowText, caption: late ? t(message('pip_late_by',{count:Math.max(1,eta.lateMinutes)})) : t(eta.window.tomorrow ? 'pip_caption_tomorrow' : 'pip_caption_window'), window:''};
    case 'route':
      // Two-digit countdowns only; longer routes fall back to the store window.
      if (eta.minutes > 99) return {...base, main: windowText || format.time(eta.arrivalAt), caption: t(windowText ? 'pip_caption_window' : 'pip_caption_estimated'), window:''};
      return {...base, main: minutes(eta.minutes),
        caption: eta.source === 'ifood' ? t('pip_caption_ifood') : t(message('pip_caption_arrives_at',{time:format.time(eta.arrivalAt)}))};
    case 'routeExtended':
      return {...base, tone:'soft', main: windowText || t(message('order_by',{time:format.time(eta.arrivalAt)})), caption: t(eta.otherDelivery ? 'pip_caption_other_delivery' : 'pip_caption_longer_route'), window:''};
    case 'routeDue':
      return {...base, main: t('pip_now'), caption: t('pip_caption_arriving')};
    case 'routeOverdue':
      return {...base, tone:'soft', main: exact(Math.max(1,eta.onRouteMinutes)), caption: t(eta.otherDelivery ? 'pip_caption_other_delivery' : 'pip_caption_on_route')};
    case 'routeLate':
      return {...base, main: '+' + exact(eta.lateMinutes), caption: t('pip_caption_late')};
    case 'routeWaiting':
      return {...base, main: windowText || '—', caption: late ? t('pip_caption_late') : t(windowText ? 'pip_caption_window' : 'pip_caption_on_route'), window:''};
    case 'arriving':
      return {...base, tone:'success', main: format.time(eta.at) || t('pip_now'), caption: t('pip_caption_courier_here')};
    case 'delivered':
      return {...base, tone:'success', main: format.time(eta.at) || '✓', caption: t('pip_caption_delivered')};
    case 'cancelled':
      return {...base, main: '', caption: ''};
    case 'checking':
      return {...base, main: '', caption: ''};
    default:
      return {...base, main: '—', caption: t('pip_caption_no_estimate')};
  }
}

function compactRange(text) {
  return String(text).trim().replace(/\s*[–—-]\s*/,'–');
}

function presentNotice({data, state, t, terminal}) {
  if (terminal) return null;
  if (state.reconnecting) return {text:t('ui_reconnecting_to_ifood'), tone:'info', action:null, busy:true};
  if (state.session?.needsReload) return {text:t('ui_reload_the_order_page_to_continue'), tone:'warn', action:'reload', actionLabel:t('ui_reload'), actionTitle:t('ui_reload_closes_the_mini_window')};
  if (state.session) return {text:t(state.session.kind === 'challenge' ? 'ui_ifood_requested_a_new_verification' : 'ui_ifood_session_needs_renewal'), tone:'warn', action:'reconnect', actionLabel:t('ui_reconnect'), actionTitle:t('ui_reconnect_hint')};
  if (state.pollFailures >= 4) return {text:t('ui_refresh_paused_open_order'), tone:'warn', action:'reconnect', actionLabel:t('ui_reconnect'), actionTitle:t('ui_reconnect_hint')};
  if (data.issue) return {text:t(data.issue), tone:'info', action:null};
  return null;
}

module.exports = {present, presentArrival, compactRange, STEPS, STAGE_INDEX};

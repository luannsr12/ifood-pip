const {message} = require('./i18n');
const {finiteDistance,geographicRouteMeters} = require('./order');

// A heading-to-destination event this long after the dispatch means the
// courier only started towards this address later (typically after another
// drop-off). Regular single-order flows emit both within a minute or two.
const REANCHOR_GAP = 5 * 60000;
// Tolerance before an exceeded target is called a delay.
const GRACE = 2 * 60000;
const SPEEDS = { ui_motorbike:22, ui_bicycle:12, ui_car:18 };

function parseWindow(text, now) {
  if (!text) return null;
  const times = [...text.matchAll(/(\d{1,2}):(\d{2})/g)];
  if (!times.length) return null;
  const tomorrow = /amanh[aã]/i.test(text);
  const at = match => {
    const date = new Date(now);
    date.setHours(Number(match[1]), Number(match[2]), 0, 0);
    if (tomorrow) date.setDate(date.getDate() + 1);
    else if (date.getTime() < now - 12 * 3600000) date.setDate(date.getDate() + 1);
    return date.getTime();
  };
  const end = at(times[times.length - 1]);
  let start = at(times[0]);
  if (start > end) start -= 86400000;
  return { text: text.replace(/^\s*(?:(?:Hoje|Amanh[aã]|\w+-feira),?\s*)?/i, '').trim(), start, end, tomorrow };
}

module.exports = function createArrival(state,format,t) {
  function estimateArrival(data, extras, now = Date.now()) {
    const window = parseWindow(extras.eta, now);
    if (['loading','unknown'].includes(data.stage)) return {kind:'checking',title:'ui_checking_order_updates',detail:'',source:''};
    if (data.stage === 'delivered') return { kind:'delivered', at:data.timeline?.completed || data.eventTime || 0, title: "ui_order_completed", detail: "ui_your_order_has_been_delivered", source: "ui_completed" };
    if (data.stage === 'cancelled') return { kind:'cancelled', title: "ui_order_canceled", detail: "ui_see_details_on_the_order_page", source: "ui_closed" };
    if (data.stage === 'arriving') return { kind:'arriving', at:data.timeline?.arrived || data.eventTime || 0, title: "ui_your_courier_is_here", detail: "ui_get_ready_to_receive_your_order", source: "ui_courier_at_your_address" };
    if (data.stage === 'shipping') return routeArrival(data,extras,window,now);
    if (window) {
      // Until actual dispatch, the merchant's full delivery window is the
      // source of truth. A single newEta must not replace it with a countdown.
      // A window that ends before dispatch is a store-side delay.
      const late = window.end <= now;
      return { kind:'window', window, title: window.text, detail: window.tomorrow ? "ui_delivery_window_tomorrow" : "ui_delivery_window", source: '', preDispatch: true, late,
        lateMinutes: late ? Math.floor((now - window.end) / 60000) : 0 };
    }
    return { kind:'unknown', title: "ui_tracking_your_order", detail: "ui_the_estimate_appears_when_ifood_provides_it", source: "ui_not_enough_data_for_an_estimate" };
  }

  function routeArrival(data, extras, window, now) {
    const explicitMeters = [data.routeDistanceMeters,state.orderDetails.routeDistanceMeters,extras.routeDistanceMeters]
      .map(finiteDistance).find(value=>value!==null) ?? null;
    const meters = explicitMeters ?? geographicRouteMeters(data.origin || state.orderDetails.origin, data.destination || state.orderDetails.destination);
    const departedAt = data.departedAt || state.orderDetails.departedAt || 0;
    const modal = data.modal || state.orderDetails.modal || '';
    const speed = SPEEDS[modal];
    // Re-anchor only on a distinct, later heading event. Polls, reopening
    // and repeated events never restart the clock.
    const headingAt = data.headingAt || 0;
    const rerouted = Boolean(departedAt && headingAt && headingAt - departedAt >= REANCHOR_GAP && headingAt <= now);
    const anchor = rerouted ? headingAt : departedAt;
    const otherDelivery = rerouted || Boolean(extras.otherDelivery);
    // iFood's own revision, issued after the order left the store.
    const official = data.etaAt && data.etaUpdatedAt && departedAt && data.etaUpdatedAt >= departedAt - 60000 && data.etaAt > departedAt ? data.etaAt : 0;
    const local = meters !== null && speed && anchor && anchor <= now ? anchor + (meters / 1000 / speed * 60 + 2) * 60000 : 0;
    const storeLateMinutes = window && departedAt > window.end ? Math.floor((departedAt - window.end) / 60000) : 0;
    const onRouteMinutes = departedAt && departedAt <= now ? Math.floor((now - departedAt) / 60000) : 0;
    const common = { window, departedAt, anchor, rerouted, otherDelivery, storeLateMinutes, onRouteMinutes, meters, approximate: explicitMeters === null, modal };
    const target = official || local;
    const source = official ? 'ifood' : local ? 'local' : '';
    if (!target) {
      const missing = [];
      if (meters === null) missing.push("ui_store_to_address_distance");
      if (!speed) missing.push("ui_vehicle");
      if (!departedAt || departedAt > now) missing.push("ui_departure_time");
      const late = Boolean(window && now > window.end + GRACE);
      return { ...common, kind:'routeWaiting', title:"ui_out_for_delivery", detail:message('order_waiting',{items:missing.map(t).join(', ')}), source:"ui_not_enough_trip_data_for_an_estimate", late,
        lateMinutes: late ? Math.floor((now - window.end) / 60000) : 0 };
    }
    const routeDetail = meters !== null && speed && departedAt
      ? message('order_route',{distance:(explicitMeters===null?'~':'')+format.kilometers(meters).replace('km',''),vehicle:t(modal),time:format.time(departedAt)})
      : 'ui_ifood_updated_estimate';
    const remaining = Math.ceil((target - now) / 60000);
    if (remaining > 0) {
      return { ...common, kind:'route', source, arrivalAt:target, minutes:remaining,
        // The caption names iFood as the source; the detail keeps the route facts.
        title:message('order_arrives',{count:remaining}), detail: routeDetail,
        sourceLabel: source === 'ifood' ? 'ui_ifood_updated_estimate' : explicitMeters===null ? "ui_local_estimate_geographic_distance_1_3" : "ui_local_estimate_route_distance" };
    }
    // The target has passed. While the store's window still holds, the
    // delivery is simply taking longer (often another drop-off on the way),
    // not late — whether the passed target was ours or iFood's.
    const promiseEnd = window?.end || 0;
    if (promiseEnd > now) {
      return { ...common, kind:'routeExtended', source:'window', arrivalAt:promiseEnd, minutes:Math.ceil((promiseEnd - now) / 60000),
        title:message('order_by',{time:format.time(promiseEnd)}), detail: otherDelivery ? 'ui_courier_has_another_delivery' : 'ui_route_taking_longer', late:false };
    }
    const reference = Math.max(target, promiseEnd);
    if (now <= reference + GRACE) {
      return { ...common, kind:'routeDue', source, arrivalAt:reference, title:'ui_arriving_any_moment', detail: otherDelivery ? 'ui_courier_has_another_delivery' : routeDetail, late:false };
    }
    if (source === 'local' && !promiseEnd) {
      // No promise is known: never call it late from a local estimate alone.
      return { ...common, kind:'routeOverdue', source, arrivalAt:target, title:'ui_arriving_soon',
        detail: otherDelivery ? 'ui_courier_has_another_delivery' : message('order_on_route_for',{count:onRouteMinutes}), late:false };
    }
    const lateMinutes = Math.max(1, Math.floor((now - reference) / 60000));
    return { ...common, kind:'routeLate', source, arrivalAt:reference, lateMinutes, title:"ui_order_delayed",
      detail: storeLateMinutes ? message('order_store_late',{count:storeLateMinutes}) : message('order_late',{count:lateMinutes}), late:true };
  }

  return estimateArrival;
};
module.exports.parseWindow = parseWindow;
module.exports.REANCHOR_GAP = REANCHOR_GAP;
module.exports.GRACE = GRACE;

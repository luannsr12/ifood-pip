const {message} = require('./i18n');
const {KINDS,isSessionIssue,sessionMessage} = require('./session');
const MAX_FAILURES = 4;
module.exports = function createPolling(context) {
  const {state,getOrderId,renderPip,refreshCaptured,POLL_INTERVAL} = context;
  // A refused session (Cloudflare challenge or expired login) stops at once:
  // repeating the same refused request cannot renew it.
  const isStopped = () => state.pollCompleted || state.pollFailures >= MAX_FAILURES || Boolean(state.session);
  function resetFailures() { state.pollFailures = 0; }
  function stopPolling() {
    if (state.pollTimer !== null && state.pip) state.pip.clearTimeout(state.pollTimer);
    state.pollTimer = null;
    state.nextPollAt = 0;
  }

  function queueNextPoll(delay = POLL_INTERVAL) {
    stopPolling();
    // O relógio vive no documento PiP, que permanece visível com a aba em segundo plano.
    if (state.pip && !state.pip.closed && getOrderId() && !isStopped()) {
      state.pollTimer = state.pip.setTimeout(() => { state.pollTimer = null; state.nextPollAt = 0; pollEvents(); }, delay);
      state.nextPollAt = Date.now() + delay;
      state.pollDelay = delay;
      renderPip(); // Restart the countdown ring for the new schedule.
    }
  }

  function recordFailure(kind, reason) {
    if (isSessionIssue(kind)) {
      state.session = {kind, at:Date.now()};
      state.snapshot.issue = sessionMessage(kind);
      return;
    }
    state.pollFailures = (state.pollFailures || 0) + 1;
    state.snapshot.issue = state.pollFailures >= MAX_FAILURES ? 'ui_refresh_paused_open_order'
      : kind === KINDS.waiting ? "ui_waiting_for_ifood_data_reload_the_page_if_needed"
      : kind === KINDS.network ? "ui_could_not_refresh_waiting_for_ifood"
      : message('order_unavailable',{reason});
  }

  async function pollEvents(force = false) {
    if (!state.pip || state.pip.closed || state.pollInFlight || isStopped()) return;
    const requestWindow = state.pip;
    stopPolling();
    const orderId = getOrderId();
    if (!orderId) return;
    // Não duplica consultas enquanto o próprio site já está atualizando.
    if (!force && Date.now() - state.lastPageUpdateAt < POLL_INTERVAL * .85) {
      queueNextPoll();
      return;
    }
    state.pollInFlight = true;
    renderPip();
    let retryAfter = POLL_INTERVAL;
    try {
      const result = await refreshCaptured(orderId);
      if (state.pip !== requestWindow || requestWindow.closed || getOrderId() !== orderId) return;
      if (!result.ok) {
        recordFailure(result.kind || (result.reason === 'waiting' ? KINDS.waiting : KINDS.http), result.reason);
        if (result.reason === 'HTTP 429') retryAfter = 60000;
      } else {
        resetFailures();
        state.session = null;
        state.snapshot.issue = '';
      }
      state.lastCheckAt = Date.now();
      renderPip();
    } catch {
      if (state.pip === requestWindow && !requestWindow.closed && getOrderId() === orderId) {
        recordFailure(KINDS.network);
        state.lastCheckAt = Date.now();
        renderPip();
      }
    } finally {
      state.pollInFlight = false;
      renderPip();
      if (state.pip === requestWindow) queueNextPoll(retryAfter);
    }
  }


  return {stopPolling,queueNextPoll,pollEvents,isStopped,resetFailures};
};

// Classifies replayed responses and coordinates a user-initiated reconnection.
//
// Long orders can outlive the page's Cloudflare clearance or iFood session
// while the order tab is hidden. Repeating a request that was refused does not
// renew anything and, to bot protection, looks like unattended automation.
// Those refusals therefore pause polling at once and offer "Reconnect": the
// person brings the order page forward and the site renews its own session.
// The extension never solves, bypasses or simulates a verification.

const KINDS = Object.freeze({ok:'ok', challenge:'challenge', auth:'auth', rate:'rate', server:'server', http:'http', invalid:'invalid', network:'network', waiting:'waiting'});

function header(response, name) {
  try { return response?.headers?.get?.(name) || ''; } catch { return ''; }
}

function classifyResponse(response) {
  if (!response) return KINDS.network;
  // Documented Cloudflare marker for any challenge page served to fetch/XHR.
  if (header(response,'cf-mitigated').toLowerCase() === 'challenge') return KINDS.challenge;
  const html = /text\/html/i.test(header(response,'content-type'));
  if (response.ok) return html ? KINDS.challenge : KINDS.ok;
  if (response.status === 401 || response.status === 403) return html ? KINDS.challenge : KINDS.auth;
  if (response.status === 429) return KINDS.rate;
  if (response.status >= 500) return KINDS.server;
  return KINDS.http;
}

const isSessionIssue = kind => kind === KINDS.challenge || kind === KINDS.auth;

function sessionMessage(kind) {
  return kind === KINDS.challenge ? 'ui_ifood_requested_a_new_verification' : 'ui_ifood_session_needs_renewal';
}

function createReconnect({state, renderPip, queueNextPoll, refreshCaptured, getOrderId, focusOrderPage, reloadOrderPage, WAIT = 20000, PROBE_AFTER = 4000}) {
  async function reconnect() {
    const pip = state.pip;
    if (!pip || pip.closed || state.reconnecting) return;
    const orderId = getOrderId();
    if (!orderId) return;
    // Called from the click: focusing the order tab needs this user gesture.
    try { focusOrderPage(); } catch { /* The browser may refuse focus. */ }
    state.reconnecting = {startedAt: Date.now()};
    renderPip();
    const sleep = ms => new Promise(resolve => pip.setTimeout(resolve, ms));
    const resolved = () => !state.session && state.pollFailures < 4;
    let probed = false;
    try {
      for (let waited = 0; waited < WAIT && !resolved(); waited += 500) {
        await sleep(500);
        if (state.pip !== pip || pip.closed || getOrderId() !== orderId) return;
        if (!probed && waited >= PROBE_AFTER && !resolved()) {
          // A single check: the visible page may already have renewed cookies.
          probed = true;
          try {
            const result = await refreshCaptured(orderId);
            if (result.ok) { state.session = null; state.pollFailures = 0; state.snapshot.issue = ''; }
          } catch { /* Keep waiting for the page itself. */ }
        }
      }
      if (resolved()) {
        state.snapshot.issue = '';
        queueNextPoll();
      } else {
        // The page did not recover on its own: only a reload renews it.
        state.session = {...(state.session || {kind:KINDS.http}), needsReload:true};
      }
    } finally {
      if (state.pip === pip) { state.reconnecting = null; renderPip(); }
    }
  }
  return {reconnect, reloadOrderPage};
}

module.exports = {KINDS, classifyResponse, isSessionIssue, sessionMessage, createReconnect};

// Cloudflare challenges and expired sessions: detect, pause at once, and let
// the person reconnect. Nothing here solves or bypasses a verification.
const test=require('node:test');
const assert=require('node:assert/strict');
const {classifyResponse,createReconnect,KINDS}=require('../src/session');

const response=(status,headers={},body='[]')=>new Response(status===204?null:body,{status,headers});

test('responses are classified by the documented cf-mitigated marker and status',()=>{
  assert.equal(classifyResponse(response(200,{'content-type':'application/json'})),KINDS.ok);
  assert.equal(classifyResponse(response(403,{'cf-mitigated':'challenge','content-type':'text/html'})),KINDS.challenge);
  assert.equal(classifyResponse(response(200,{'cf-mitigated':'Challenge'})),KINDS.challenge);
  // HTML served where JSON was expected is an interstitial, whatever the status.
  assert.equal(classifyResponse(response(200,{'content-type':'text/html; charset=utf-8'})),KINDS.challenge);
  assert.equal(classifyResponse(response(403,{'content-type':'text/html'})),KINDS.challenge);
  assert.equal(classifyResponse(response(401,{'content-type':'application/json'})),KINDS.auth);
  assert.equal(classifyResponse(response(403,{'content-type':'application/json'})),KINDS.auth);
  assert.equal(classifyResponse(response(429)),KINDS.rate);
  assert.equal(classifyResponse(response(503)),KINDS.server);
  assert.equal(classifyResponse(response(404)),KINDS.http);
  assert.equal(classifyResponse(null),KINDS.network);
});

function harness(results) {
  const timers=new Map();let id=0,calls=0;
  const state={pip:{closed:false,setTimeout:(fn,delay)=>{timers.set(++id,{fn,delay});return id},clearTimeout:id=>timers.delete(id)},snapshot:{},pollFailures:0,pollCompleted:false,session:null,pollTimer:null,lastPageUpdateAt:0};
  const polling=require('../src/polling')({state,getOrderId:()=> 'order',POLL_INTERVAL:60000,renderPip:()=>{},refreshCaptured:async()=>{calls++;return results.shift() || {ok:true}}});
  return {state,polling,timers,calls:()=>calls};
}

test('a challenge or expired session pauses polling at the first refusal',async()=>{
  for(const kind of [KINDS.challenge,KINDS.auth]) {
    const h=harness([{ok:false,reason:'HTTP 403',kind}]);
    await h.polling.pollEvents(true);
    assert.equal(h.calls(),1);assert.equal(h.timers.size,0,'no retry is scheduled');
    assert.equal(h.state.session.kind,kind);assert.equal(h.state.pollFailures,0);
    assert.equal(h.state.snapshot.issue,kind===KINDS.challenge?'ui_ifood_requested_a_new_verification':'ui_ifood_session_needs_renewal');
    // Neither manual refresh nor the scheduler repeats the refused request.
    await h.polling.pollEvents(true);h.polling.queueNextPoll();
    assert.equal(h.calls(),1);assert.equal(h.timers.size,0);
  }
});

test('server and network failures keep the four-attempt budget',async()=>{
  const h=harness([{ok:false,reason:'HTTP 503',kind:KINDS.server},{ok:false,reason:'HTTP 503',kind:KINDS.server}]);
  await h.polling.pollEvents(true);await h.polling.pollEvents(true);
  assert.equal(h.state.pollFailures,2);assert.equal(h.state.session,null);assert.equal(h.timers.size,1);
  assert.match(JSON.stringify(h.state.snapshot.issue),/order_unavailable/);
});

test('the next poll time is exposed for the countdown ring and cleared on stop',()=>{
  const h=harness([]);const before=Date.now();
  h.polling.queueNextPoll(60000);
  assert.ok(h.state.nextPollAt>=before+60000);assert.equal(h.state.pollDelay,60000);
  h.polling.stopPolling();assert.equal(h.state.nextPollAt,0);
});

function reconnectHarness({pageRecovers=false,probe={ok:false,reason:'HTTP 403',kind:KINDS.challenge}}={}) {
  let focused=0,probes=0,queued=0;const pending=[];
  const state={pip:{closed:false,setTimeout:(fn)=>{pending.push(fn);return pending.length}},session:{kind:KINDS.challenge},pollFailures:0,snapshot:{issue:'x'},reconnecting:null};
  const session=createReconnect({state,renderPip:()=>{},queueNextPoll:()=>queued++,getOrderId:()=> 'order',
    refreshCaptured:async()=>{probes++;return probe},
    focusOrderPage:()=>{focused++;if(pageRecovers)setImmediate(()=>{state.session=null})},
    reloadOrderPage:()=>{},WAIT:3000,PROBE_AFTER:1000});
  const flush=async()=>{for(let n=0;n<40;n++){await new Promise(r=>setImmediate(r));const fn=pending.shift();if(fn)fn();}};
  return {state,session,flush,counts:()=>({focused,probes,queued})};
}

test('reconnect focuses the order page and resumes when the site renews itself',async()=>{
  const h=reconnectHarness({pageRecovers:true});
  const running=h.session.reconnect();
  assert.ok(h.state.reconnecting,'shows progress while waiting');
  await h.flush();await running;
  assert.equal(h.counts().focused,1);assert.equal(h.counts().queued,1);
  assert.equal(h.state.session,null);assert.equal(h.state.reconnecting,null);assert.equal(h.state.snapshot.issue,'');
});

test('reconnect probes once and then asks for a reload instead of retrying',async()=>{
  const h=reconnectHarness();
  const running=h.session.reconnect();await h.flush();await running;
  assert.equal(h.counts().probes,1);assert.equal(h.counts().queued,0);
  assert.equal(h.state.session.needsReload,true);assert.equal(h.state.reconnecting,null);
});

test('a successful probe clears the refusal without a reload',async()=>{
  const h=reconnectHarness({probe:{ok:true}});
  const running=h.session.reconnect();await h.flush();await running;
  assert.equal(h.state.session,null);assert.equal(h.counts().queued,1);
});

test('page traffic from the site clears a refusal; a challenged site request asks for reload',async()=>{
  const previous={window:global.window,location:global.location,XMLHttpRequest:global.XMLHttpRequest};
  const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const url=`https://www.ifood.com.br/site-api/v1/customers/me/orders/${id}/events`;
  let reply=()=>new Response(JSON.stringify([{orderId:id,value:'CONFIRMED'}]),{headers:{'content-type':'application/json'}});
  try {
    global.location={href:url,origin:'https://www.ifood.com.br'};
    global.XMLHttpRequest=class{open(){}setRequestHeader(){}send(){}addEventListener(){}};
    global.window={fetch:async()=>reply()};
    const state={orderDetails:{},pip:{closed:false},activeOrderId:id,session:{kind:KINDS.auth},pollFailures:2,snapshot:{}};
    require('../src/traffic')({state,getOrderId:()=>id,renderPip:()=>{},queueNextPoll:()=>{}});
    await window.fetch(url);await new Promise(r=>setTimeout(r,10));
    assert.equal(state.session,null);assert.equal(state.pollFailures,0);
    reply=()=>new Response('<html></html>',{status:403,headers:{'content-type':'text/html','cf-mitigated':'challenge'}});
    await window.fetch(url);await new Promise(r=>setTimeout(r,10));
    assert.deepEqual(state.session,{kind:KINDS.challenge,needsReload:true});
  } finally {
    for(const [key,value] of Object.entries(previous)) if(value===undefined)delete global[key];else global[key]=value;
  }
});

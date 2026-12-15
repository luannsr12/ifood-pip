const deliveryWindow=require('./delivery-window.cjs')();
// Real PiP, synthetic transport and a controlled clock for retry limits,
// Cloudflare challenges and the reconnect/reload recovery paths.
const {launch}=require('./launch.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const results=path.resolve(process.env.IFOOD_RECOVERY_RESULTS || 'test-results');
(async()=>{
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ifood-recovery-'));
  const context=await launch(profile);
  context.setDefaultTimeout(10000);
  const page=await context.newPage(),errors=[];
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  let payload=[{orderId:id,value:'PREPARATION_STARTED',timestamp:new Date().toISOString()}];
  let details={},pageChallenge=false;
  await page.route('https://www.ifood.com.br/**',route=>{
    const url=route.request().url();
    if(url.includes('/site-api/')) {
      if(pageChallenge)return route.fulfill({status:403,headers:{'content-type':'text/html','cf-mitigated':'challenge'},body:'<!doctype html><title>Just a moment...</title>'});
      return route.fulfill({json:url.endsWith('/events')?payload:details});
    }
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><h2 data-testid="merchant-name">Cozinha da Praça</h2><p>Pedido #4421</p><p>Previsão de entrega ${deliveryWindow.label}</p><p>Código de entrega 1234</p>`});
  });
  try {
    await page.goto(`https://www.ifood.com.br/pedido/${id}/acompanhar`);
    await page.evaluate(()=>{const now=Date.now;window.__clock=0;Date.now=()=>now()+window.__clock});
    const feed=()=>page.evaluate(id=>fetch(`/site-api/v1/customers/me/orders/${id}/events`).then(r=>r.text()),id);
    await feed();
    const popup=context.waitForEvent('page');await page.locator('#ifood-pip-companion-root button').click();
    const pip=await popup;await pip.locator('#status').filter({hasText:'Preparando o pedido'}).waitFor();
    assert.equal(await pip.locator('body').getAttribute('data-mode'),'compact');
    // Details can arrive separately while the event history stays identical.
    payload=[{orderId:id,value:'ASSIGN_DRIVER',timestamp:new Date().toISOString()}];await feed();
    details={delivery:{driver:{name:'Mariana Aparecida',modal:'MOTORCYCLE'}}};
    const feedDetails=()=>page.evaluate(id=>fetch(`/site-api/v1/customers/me/orders/${id}`).then(r=>r.json()),id);
    await feedDetails();await pip.locator('#driver-name').filter({hasText:'Mariana A.'}).waitFor();
    details={delivery:{driver:{name:'Matheus Almeida',modal:'BICYCLE'}}};
    await feedDetails();await pip.locator('#driver-name').filter({hasText:'Matheus A.'}).waitFor();
    assert.equal(await pip.locator('#vehicle').textContent(),'Bicicleta');
    assert.equal(await pip.locator('#vehicle-badge').getAttribute('title'),'Bicicleta');
    const bounds=async()=>{
      const b=await pip.evaluate(()=>({height:innerHeight,content:Math.ceil(document.getElementById('app').getBoundingClientRect().height),actions:document.querySelector('.actions').getBoundingClientRect().bottom}));
      assert.ok(b.content<=b.height+1&&b.actions<=b.height,JSON.stringify(b));
    };
    // Controlled transport and timers inside the PiP.
    await pip.evaluate(()=>{
      window.__calls=0;window.__timers=new Map();window.__result='http';
      const schedule=window.setTimeout.bind(window),cancel=window.clearTimeout.bind(window);
      window.setTimeout=(fn,delay)=>{const id=schedule(()=>{window.__timers.delete(id);fn()},delay);window.__timers.set(id,{fn,delay});return id};
      window.clearTimeout=id=>{window.__timers.delete(id);cancel(id)};
      window.__tick=()=>{const entry=[...window.__timers].find(([,t])=>t.delay===60000);window.clearTimeout(entry[0]);entry[1].fn()};
      window.fetch=async()=>{window.__calls++;
        if(window.__result==='network')throw Error('offline');
        if(window.__result==='invalid')return new Response('{',{headers:{'content-type':'application/json'}});
        if(window.__result==='challenge')return new Response('<!doctype html>',{status:403,headers:{'content-type':'text/html','cf-mitigated':'challenge'}});
        if(window.__result==='auth')return new Response('{"error":"unauthorized"}',{status:401,headers:{'content-type':'application/json'}});
        return new Response('',{status:503})};
    });
    await pip.locator('#refresh').click();
    await pip.waitForFunction(()=>!document.querySelector('#refresh.refreshing'));
    await page.evaluate(()=>window.__clock+=120000);
    for(const result of ['network','invalid','http']) {
      assert.equal(await pip.evaluate(()=>[...window.__timers.values()].filter(t=>t.delay===60000).length),1);
      await pip.evaluate(result=>{window.__result=result;window.__tick()},result);
      await pip.waitForFunction(()=>!document.querySelector('#refresh.refreshing'));
    }
    await pip.locator('#headline-note').filter({hasText:'Pausado após 4 falhas'}).waitFor();
    assert.equal(await pip.evaluate(()=>window.__calls),4);
    assert.equal(await pip.evaluate(()=>[...window.__timers.values()].filter(t=>t.delay===60000).length),0);
    assert.equal(await pip.locator('#refresh').isDisabled(),true);
    assert.equal(await pip.locator('#note-action').textContent(),'Reconectar');
    await pip.evaluate(()=>document.getElementById('refresh').click());
    assert.equal(await pip.evaluate(()=>window.__calls),4);
    await bounds();fs.mkdirSync(results,{recursive:true});
    await pip.screenshot({path:path.join(results,'recovery-compact-paused.png'),animations:'disabled'});
    await pip.locator('#toggle-mode').click();await pip.waitForFunction(()=>innerWidth>350);
    await bounds();assert.equal(await pip.locator('#note').isVisible(),true);
    await pip.screenshot({path:path.join(results,'recovery-full-paused.png'),animations:'disabled'});
    // Successful traffic from the site clears the budget and restarts one timer.
    await feed();await pip.waitForFunction(()=>!document.getElementById('refresh').disabled);
    assert.equal(await pip.evaluate(()=>[...window.__timers.values()].filter(t=>t.delay===60000).length),1);
    await pip.locator('#toggle-mode').click();await pip.waitForFunction(()=>Math.abs(innerHeight-98)<=3);
    // Cloudflare challenge and expired session: a single refusal pauses.
    for(const kind of ['challenge','auth']) {
      const before=await pip.evaluate(()=>window.__calls);
      await pip.evaluate(kind=>window.__result=kind,kind);
      await page.evaluate(()=>window.__clock+=120000); // past the page-traffic debounce
      await pip.evaluate(()=>window.__tick());
      await pip.locator('#note-action').filter({hasText:'Reconectar'}).waitFor();
      assert.equal(await pip.evaluate(()=>window.__calls),before+1);
      assert.equal(await pip.evaluate(()=>[...window.__timers.values()].filter(t=>t.delay===60000).length),0,kind+' must not schedule retries');
      assert.match(await pip.locator('#headline-note').textContent(),kind==='challenge'?/verificação/:/Sessão/);
      await bounds();await pip.screenshot({path:path.join(results,`recovery-${kind}.png`),animations:'disabled'});
      await feed();await pip.waitForFunction(()=>!document.getElementById('refresh').disabled);
    }
    // Reconnect when the site itself is still challenged: after the wait, one
    // probe, then the explicit reload action — never an automatic retry loop.
    await pip.evaluate(()=>window.__result='challenge');await page.evaluate(()=>window.__clock+=120000);await pip.evaluate(()=>window.__tick());
    await pip.locator('#note-action').filter({hasText:'Reconectar'}).waitFor();
    pageChallenge=true;
    const callsBeforeReconnect=await pip.evaluate(()=>window.__calls);
    await pip.locator('#note-action').click();
    await pip.locator('#headline-note').filter({hasText:'Reconectando'}).waitFor();
    // The site's own challenged request is noticed as well.
    await feed();
    // Drive the reconnect wait (500 ms steps) with the controlled timers.
    for(let n=0;n<45;n++) await pip.evaluate(()=>{const entry=[...window.__timers].find(([,t])=>t.delay===500);if(entry){window.clearTimeout(entry[0]);entry[1].fn()}});
    await pip.locator('#note-action').filter({hasText:'Recarregar'}).waitFor();
    assert.ok(await pip.evaluate(()=>window.__calls)-callsBeforeReconnect<=1,'reconnect probes at most once');
    assert.match(await pip.locator('#note-action').getAttribute('title'),/mini janela fecha/);
    await bounds();await pip.screenshot({path:path.join(results,'recovery-reload.png'),animations:'disabled'});
    // Recovery through the page itself, then terminal orders stop everything.
    pageChallenge=false;
    payload=[{orderId:id,value:'ASSIGN_DRIVER',timestamp:new Date().toISOString(),metadata:{driverName:'Ana Souza',modal:'MOTORCYCLE'}},{orderId:id,value:'DISPATCHED',timestamp:new Date().toISOString(),metadata:{routeDistanceMeters:2200}}];
    await feed();await pip.waitForFunction(()=>document.getElementById('note').hidden);
    assert.equal(await pip.locator('#code-card').isVisible(),true);
    payload=[{orderId:id,value:'COMPLETED',timestamp:new Date().toISOString()}];await feed();
    await pip.locator('#status').filter({hasText:'Pedido concluído'}).waitFor();
    assert.equal(await pip.evaluate(()=>[...window.__timers.values()].filter(t=>t.delay===60000).length),0);
    assert.equal(await pip.locator('#refresh').isDisabled(),true);
    const finalCalls=await pip.evaluate(()=>window.__calls);
    await pip.evaluate(()=>document.getElementById('refresh').click());
    assert.equal(await pip.evaluate(()=>window.__calls),finalCalls);
    assert.equal(await pip.locator('#code-card').isVisible(),false);
    await bounds();await pip.screenshot({path:path.join(results,'recovery-completed.png'),animations:'disabled'});
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({result:'PASS',consecutiveFailures:4,challengePause:true,authPause:true,reconnectProbeOnce:true,reloadOffered:true,pageRecovery:true,terminalStopped:true,errors}));
  } finally {await context.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200})}
})().catch(e=>{console.error(e);process.exitCode=1});

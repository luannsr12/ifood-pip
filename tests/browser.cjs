const deliveryWindow=require('./delivery-window.cjs')();
// Optional headed integration test (Edge by default, see launch.cjs). Uses
// synthetic data and a temporary profile. NODE_PATH may point to an existing
// Playwright installation; there is no runtime dependency.
const {launch}=require('./launch.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const results=path.resolve(process.env.IFOOD_BROWSER_RESULTS || 'test-results');
const COMPACT={width:340,height:98},FULL_WIDTH=360;
const range=deliveryWindow.range.replace(' – ','–');
(async()=>{
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ifood-pip-test-'));
  const context=await launch(profile);
  context.setDefaultTimeout(10000);
  fs.mkdirSync(results,{recursive:true});
  const page=await context.newPage(); let events=[{orderId:id,value:'PREPARATION_STARTED',metadata:{newEta:new Date(Date.now()+30*60000).toISOString()},timestamp:new Date().toISOString()}];
  let requests=0;
  await page.route('https://www.ifood.com.br/**',route=>{
    if (route.request().url().includes('/site-api/')) {requests++;return route.fulfill({json:events})}
    if(route.request().url().endsWith('/logo.svg'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="8" fill="#a63a20"/><path d="M10 24h20M12 20a8 8 0 0 1 16 0M20 9v3" stroke="white" stroke-width="2" fill="none"/></svg>'});
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html><meta charset="utf-8"><body><h2 data-testid="merchant-name">Cozinha da Praça — Restaurante Artesanal</h2><img data-testid="merchant-logo" src="/logo.svg"><p>Pedido #4421</p><p>Código de entrega 1234</p><p>Previsão de entrega ${deliveryWindow.label}</p></body></html>`});
  });
  const navigations=[];
  page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations.push({url:frame.url(),at:new Date().toISOString()})});
  const errors=[]; context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));page.on('pageerror',e=>errors.push(e.message));
  async function assertLayout(target) {
    const b=await target.evaluate(()=>{
      const app=document.getElementById('app').getBoundingClientRect(),bar=document.querySelector('.actions').getBoundingClientRect();
      return {height:innerHeight,width:innerWidth,content:Math.ceil(app.height),scrollWidth:document.documentElement.scrollWidth,actions:bar.bottom,margin:getComputedStyle(document.body).margin};
    });
    assert.ok(b.content<=b.height+1 && b.scrollWidth<=b.width && b.actions<=b.height,JSON.stringify(b));
    assert.equal(b.margin,'0px');
  }
  const toggle=async(target,mode)=>{
    await target.locator('#toggle-mode').click();
    await target.waitForFunction(({mode,COMPACT,FULL_WIDTH})=>document.body.dataset.mode===mode&&(mode==='compact'?Math.abs(innerHeight-COMPACT.height)<=3:Math.abs(innerWidth-FULL_WIDTH)<=3),{mode,COMPACT,FULL_WIDTH});
  };
  const chooseLanguage=async(target,language)=>{await target.locator('#settings').click();await target.locator(`[data-language=${language}]`).click();await target.keyboard.press('Escape')};
  try {
    await page.goto('https://www.ifood.com.br/');
    assert.equal(await page.locator('#ifood-pip-companion-root').count(),0);
    await page.evaluate(id=>{window.__navigationToken='same-document';history.pushState({},'',`/pedido/${id}/acompanhar`)},id);
    // Confirm actual manifest injection, not an addScriptTag substitute.
    await page.locator('#ifood-pip-companion-root button').waitFor({timeout:1500});
    assert.equal(await page.evaluate(()=>window.__navigationToken),'same-document');
    await page.evaluate(id=>fetch(`/site-api/v1/customers/me/orders/${id}/events`,{headers:{'x-test-session':'synthetic'}}),id);
    await page.evaluate(()=>window.__testRequests=[]);
    await page.screenshot({path:path.join(results,'launcher.png')});
    const popup=context.waitForEvent('page');
    await page.locator('#ifood-pip-companion-root button').click();
    const pip=await popup;await pip.locator('#status').waitFor();
    assert.match(await page.locator('#ifood-pip-companion-root button').textContent(),/Fechar mini janela/);
    // Mock only PiP's transport. Real extension callbacks, Request copies,
    // timers and lifecycle still execute in their actual browser contexts.
    await pip.evaluate(events=>{
      window.__events=events;
      window.fetch=async(input,init)=>{
        const request=new Request(input,init);
        window.opener.__testRequests.push({url:request.url,session:request.headers.get('x-test-session')});
        const status=window.__testStatus || 200,challenge=window.__challenge;
        return new Response(challenge?'<!doctype html><title>Just a moment...</title>':JSON.stringify(window.__events),{status:challenge?403:status,headers:challenge?{'Content-Type':'text/html','cf-mitigated':'challenge'}:{'Content-Type':'application/json'}});
      };
    },events);
    await pip.locator('#status').filter({hasText:'Preparando'}).waitFor();
    assert.equal(await pip.locator('body').getAttribute('data-mode'),'compact');
    assert.deepEqual(await pip.evaluate(()=>({width:innerWidth,height:innerHeight})),COMPACT);
    assert.equal(await pip.locator('#eta').textContent(),range);
    // Images requested by the PiP target are not intercepted by Playwright;
    // the local fallback must therefore be present while no real image loads.
    assert.equal(await pip.locator('#store-avatar svg').count(),1);
    await pip.screenshot({path:path.join(results,'compact.png')});
    await assertLayout(pip);
    await toggle(pip,'full');
    await pip.screenshot({path:path.join(results,'full.png')});
    await assertLayout(pip);
    const position=()=>pip.evaluate(()=>({x:screenX,y:screenY,width:innerWidth,height:innerHeight}));
    const initialPosition=await position();
    await toggle(pip,'compact');
    const compactSize=await pip.evaluate(()=>({width:innerWidth,height:innerHeight}));
    const initialRequests=requests,positions=[initialPosition,await position()];
    for(let n=0;n<8;n++) {await pip.locator('#toggle-mode').click();await pip.waitForTimeout(120);positions.push(await position())}
    assert.equal(requests,initialRequests,'mode changes must not request data');
    assert.ok(positions.every(p=>Math.abs(p.x-initialPosition.x)<=2 && Math.abs(p.y-initialPosition.y)<=2),'The PiP changed screen position: '+JSON.stringify(positions));
    assert.ok(positions.every(p=>Math.abs(p.width-FULL_WIDTH)<=3 || Math.abs(p.width-COMPACT.width)<=3),'Width drifted: '+JSON.stringify(positions));
    if(await pip.locator('body').getAttribute('data-mode')!=='full')await toggle(pip,'full');
    await chooseLanguage(pip,'en');assert.match(await pip.locator('#status').innerText(),/preparing/i);
    await chooseLanguage(pip,'es');assert.match(await pip.locator('#status').innerText(),/preparando/i);
    assert.equal(await page.evaluate(()=>localStorage.getItem('ifood-pip-language')),'es');
    await toggle(pip,'compact');
    events=[{orderId:id,value:'ASSIGN_DRIVER',metadata:{driverName:'Ana',modal:'MOTORCYCLE'},timestamp:new Date().toISOString()},
      {orderId:id,value:'DISPATCHED',metadata:{routeDistanceMeters:2200},timestamp:new Date().toISOString()}];
    await pip.evaluate(events=>window.__events=events,events);
    await pip.locator('#refresh').click();
    await pip.locator('#eta').filter({hasText:'~8 min'}).waitFor();
    assert.match(await pip.locator('#eta-caption').textContent(),/^llega ~/);
    await pip.screenshot({path:path.join(results,'compact-shipping-es.png')});
    await assertLayout(pip);
    // Keep the opener in the background for an entire polling interval.
    await pip.bringToFront();const before=await page.evaluate(()=>window.__testRequests.length);
    assert.equal(await pip.locator('#refresh.counting').count(),1,'countdown ring is running');
    await page.waitForFunction(before=>window.__testRequests.length>before,before,{timeout:65000});
    await pip.waitForFunction(()=>{const m=document.getElementById('eta').textContent.match(/~(\d+) min/);return m && Number(m[1])<8});
    assert.ok(await page.evaluate(()=>window.__testRequests.every(r=>r.session==='synthetic')));
    // HTTP 429 is a transient failure with a visible notice.
    await pip.evaluate(()=>{window.__events=[];window.__testStatus=429});
    await pip.locator('#refresh').click();
    await pip.locator('#headline-note').filter({hasText:'429'}).waitFor();
    await assertLayout(pip);
    await pip.screenshot({path:path.join(results,'compact-error-es.png')});
    // A departure long ago with the store window still ahead: longer route, not late.
    await pip.evaluate(id=>{window.__testStatus=200;window.__events=[{orderId:id,value:'DISPATCHED',timestamp:new Date(Date.now()-3600000).toISOString(),metadata:{routeDistanceMeters:2200}},{orderId:id,value:'ASSIGN_DRIVER',metadata:{driverName:'Ana',modal:'MOTORCYCLE'}}]},id);
    await pip.locator('#refresh').click();
    await pip.locator('#eta').filter({hasText:range}).waitFor();
    assert.equal(await pip.locator('body').evaluate(el=>el.classList.contains('late')),false);
    assert.equal(await pip.locator('#eta-box').getAttribute('data-tone'),'soft');
    await assertLayout(pip);
    await pip.screenshot({path:path.join(results,'compact-longer-route-es.png')});
    await pip.evaluate(id=>window.__events=[{orderId:id,value:'DISPATCHED'}],id);
    await pip.locator('#refresh').click();
    await pip.waitForFunction(()=>document.getElementById('driver-card').hidden && !document.querySelector('#refresh.refreshing'));
    assert.equal(await pip.locator('#eta').textContent(),range);
    assert.equal(await pip.locator('#code-card').isVisible(),true,'code is visible once dispatched, even without a courier');
    await assertLayout(pip);
    await page.evaluate(()=>document.querySelector('h2').textContent='Restaurante Artesanal da Praça com um nome muito longo para testar a janela compacta');
    await pip.evaluate(()=>window.__events=[]);
    await pip.locator('#refresh').click();
    await pip.locator('#status').filter({hasText:'Esperando'}).waitFor();
    assert.equal(await pip.locator('#code-card').isVisible(),false);
    await pip.screenshot({path:path.join(results,'compact-long-name-es.png')});
    await assertLayout(pip);
    await pip.evaluate(id=>window.__events=[{orderId:id,value:'ASSIGN_DRIVER',metadata:{driverName:'Ana Souza',modal:'MOTORCYCLE'}},{orderId:id,value:'ARRIVED_AT_DESTINATION'}],id);
    await pip.locator('#refresh').click();
    await pip.locator('#code-card').waitFor();
    assert.equal(await pip.locator('#code').innerText(),'1\n2\n3\n4');
    await assertLayout(pip);
    await pip.screenshot({path:path.join(results,'compact-arriving-es.png')});
    // Cloudflare challenge: one refusal pauses everything, no retries.
    await pip.evaluate(events=>{window.__events=events;window.__challenge=true},events);
    const beforeChallenge=await page.evaluate(()=>window.__testRequests.length);
    await pip.locator('#refresh').click();
    await pip.locator('#note-action').filter({hasText:'Reconectar'}).waitFor();
    assert.equal(await pip.locator('#refresh').isDisabled(),true);
    assert.equal(await page.evaluate(()=>window.__testRequests.length),beforeChallenge+1);
    await assertLayout(pip);
    await pip.screenshot({path:path.join(results,'compact-challenge-es.png')});
    // Reconnect: the order page comes forward and renews itself; fresh page
    // traffic resumes the PiP without a reload.
    await pip.evaluate(()=>window.__challenge=false);
    await pip.locator('#note-action').click();
    await pip.locator('#headline-note').filter({hasText:/Reconectando/}).waitFor();
    await page.evaluate(id=>fetch(`/site-api/v1/customers/me/orders/${id}/events`,{headers:{'x-test-session':'synthetic'}}),id);
    await pip.waitForFunction(()=>document.getElementById('note').hidden && !document.getElementById('refresh').disabled,null,{timeout:25000});
    await pip.locator('#eta').filter({hasText:/~\d+ min/}).waitFor();
    await pip.close();const stopped=await page.evaluate(()=>window.__testRequests.length);
    const popup2=context.waitForEvent('page');await page.locator('#ifood-pip-companion-root button').click();
    const reopened=await popup2;await reopened.locator('#toggle-mode').waitFor();
    assert.equal(await reopened.locator('body').getAttribute('data-mode'),'compact');
    assert.equal(await reopened.evaluate(()=>document.documentElement.lang),'es');
    await toggle(reopened,'full');
    await reopened.screenshot({path:path.join(results,'full-shipping-es.png')});
    await assertLayout(reopened);
    const fullSize=await reopened.evaluate(()=>({width:innerWidth,height:innerHeight}));
    assert.ok(Math.abs(fullSize.width-FULL_WIDTH)<=3 && Math.abs(compactSize.width-COMPACT.width)<=3 && fullSize.height>compactSize.height);
    await chooseLanguage(reopened,'pt');
    // Theme choice is stored; "Sistema" returns control to the OS.
    await reopened.locator('#settings').click();await reopened.locator('[data-theme-option=dark]').click();await reopened.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>localStorage.getItem('ifood-pip-theme')),'dark');
    await page.evaluate(()=>document.querySelector('h2').textContent='Cozinha da Praça');
    await reopened.locator('#restaurant').filter({hasText:'Cozinha da Praça'}).waitFor();
    await reopened.screenshot({path:path.join(results,'product-complete-dark.png')});
    await toggle(reopened,'compact');
    await assertLayout(reopened);
    await reopened.screenshot({path:path.join(results,'product-compact-dark.png')});
    await toggle(reopened,'full');
    await reopened.locator('#settings').click();await reopened.locator('[data-theme-option=auto]').click();await reopened.keyboard.press('Escape');
    await reopened.screenshot({path:path.join(results,'product-complete.png')});
    // A refused resize must still switch layout and preserve readable content.
    await reopened.evaluate(()=>window.resizeTo=()=>{throw new Error('Resize denied by test')});
    await reopened.locator('#toggle-mode').click();
    assert.equal(await reopened.locator('body').getAttribute('data-mode'),'compact');
    assert.ok(await reopened.locator('#status').isVisible());
    // Four transient failures pause; reopening cannot bypass the pause; a real
    // page response resumes it.
    for(let n=0;n<4;n++) {
      await reopened.evaluate(()=>window.fetch=async()=>new Response('',{status:503}));
      await reopened.locator('#refresh').click();
      await reopened.waitForFunction(()=>!document.querySelector('#refresh.refreshing'));
    }
    await reopened.locator('#headline-note').filter({hasText:'Pausado após 4 falhas'}).waitFor();
    assert.equal(await reopened.locator('#refresh').isDisabled(),true);
    assert.equal(await reopened.locator('#note-action').textContent(),'Reconectar');
    await reopened.screenshot({path:path.join(results,'compact-paused-pt.png')});
    events=[{orderId:id,value:'DELIVERED',timestamp:new Date().toISOString()}];
    await page.evaluate(id=>fetch(`/site-api/v1/customers/me/orders/${id}/events`).then(r=>r.json()),id);
    await reopened.locator('#status').filter({hasText:'concluído'}).waitFor();
    assert.equal(await reopened.locator('#refresh').isDisabled(),true);
    assert.equal(await reopened.locator('#code-card').isVisible(),false);
    assert.equal(await reopened.locator('#note').isVisible(),false);
    await reopened.screenshot({path:path.join(results,'compact-delivered-pt.png')});
    await reopened.close();await page.waitForTimeout(31000);await page.waitForTimeout(31000);
    const finalRequests=await page.evaluate(()=>window.__testRequests?.length);
    assert.notEqual(finalRequests,undefined,'Opener document changed: '+JSON.stringify(navigations));
    assert.equal(finalRequests,stopped);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({result:'PASS',manifestInjection:true,compactSize,fullSize,positions,pageRequests:requests,pipTransportRequests:stopped,challengePause:true,reconnect:true,errors},null,2));
  } finally {
    await context.close();
    // Only the profile created by this run is removed.
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200});
  }
})().catch(error=>{console.error(error);process.exitCode=1});

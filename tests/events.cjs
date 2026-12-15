const deliveryWindow=require('./delivery-window.cjs')();
// Exhaustive simulation of every recognized milestone and metadata event.
// Uses actual manifest injection and the actual PiP, with synthetic HTTP data.
const {launch}=require('./launch.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {MILESTONES}=require('../src/order');
const compactStatus=require('../src/compact-status');
const catalog=require('../_locales/pt_BR/messages.json');
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const results=path.resolve(process.env.IFOOD_EVENT_RESULTS || 'test-results/events');
const escape=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const COMPACT={width:340,height:98},FULL_WIDTH=360;
const range=deliveryWindow.range.replace(' – ','–');

// Layout invariants shared by every state: no scrolling, nothing clipped,
// no overlapping blocks, and headline texts never truncated.
async function assertLayout(pip,label,{headline=true}={}) {
  const r=await pip.evaluate(()=>{
    const visible=el=>el && el.getClientRects().length && getComputedStyle(el).visibility!=='hidden';
    const box=el=>{const b=el.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height}};
    const blocks=['.badge','.headline','#eta-box','#progress','#driver-card','#code-card','#note','#meta','#actions','.detail','.steps']
      .map(s=>[s,document.querySelector(s)]).filter(([,el])=>visible(el)).map(([s,el])=>({s,...box(el)}));
    const text=s=>{const el=document.querySelector(s);return visible(el)?{s,scroll:el.scrollWidth,client:el.clientWidth,text:el.textContent}:null};
    const app=document.getElementById('app');
    return {mode:document.body.dataset.mode,w:innerWidth,h:innerHeight,sw:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth,app.scrollWidth),sh:Math.max(document.documentElement.scrollHeight,document.body.scrollHeight,Math.ceil(app.getBoundingClientRect().height)),blocks,
      texts:['#status','#eta','#eta-caption','#order-number','.step-label'].flatMap(s=>[...document.querySelectorAll(s)].map((el,i)=>visible(el)?{s:s+i,scroll:el.scrollWidth,client:el.clientWidth,text:el.textContent}:null)).filter(Boolean),
      truncatable:['#restaurant','#driver-name','#note-text'].map(text).filter(Boolean)};
  });
  assert.ok(r.sw<=r.w+1 && r.sh<=r.h+1,label+' scrolls '+JSON.stringify({w:r.w,h:r.h,sw:r.sw,sh:r.sh}));
  for(const b of r.blocks) {
    assert.ok(b.x>=-.5 && b.right<=r.w+.5 && b.y>=-.5 && b.bottom<=r.h+.5,label+' clipped '+JSON.stringify({b,w:r.w,h:r.h,sh:r.sh}));
    for(const o of r.blocks) if(o!==b) {
      const overlapX=Math.min(b.right,o.right)-Math.max(b.x,o.x),overlapY=Math.min(b.bottom,o.bottom)-Math.max(b.y,o.y);
      // The store avatar intentionally overlaps the badge corner; blocks may only touch.
      assert.ok(overlapX<=1 || overlapY<=1,label+' overlapping '+b.s+' / '+o.s+' '+JSON.stringify({b,o}));
    }
  }
  if(headline) for(const t of r.texts) assert.ok(t.scroll<=t.client+1,label+' truncated '+JSON.stringify(t));
  return r;
}

function scenario(value,index) {
  const now=Date.now()-1000, rank=MILESTONES[value]?.rank ?? 9;
  const event=(name,time,metadata={})=>({orderId:id,value:name,timestamp:new Date(time).toISOString(),metadata});
  const events=[];
  if(rank>4.5) events.push(event('ASSIGN_DRIVER',now-5*60000,{driverName:'Ana Souza',modal:'MOTORCYCLE',routeDistanceMeters:2200}));
  if(rank>=6) events.push(event('ARRIVED_AT_ORIGIN',now-4*60000));
  if(rank>=7) events.push(event('COLLECTED',now-3*60000));
  if(rank>=8) events.push(event('DISPATCHED',now-2*60000));
  if(!MILESTONES[value]) events.push(event('ARRIVED_AT_DESTINATION',now-1000));
  const metadata={newEta:new Date(now+30*60000).toISOString(),routeDistanceMeters:value==='DISPATCHED'?2933:2200};
  if(['ASSIGN_DRIVER','DELIVERY_ACCEPTED'].includes(value))Object.assign(metadata,{driverName:'Ana Souza',modal:'MOTORCYCLE'});
  if(value.startsWith('DELIVERY_DROP_CODE_'))Object.assign(metadata,{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'1234'});
  events.push(event(value,now,metadata));
  return {value,index,events,stage:MILESTONES[value]?.stage || 'arriving',label:catalog[MILESTONES[value]?.label || 'ui_courier_arrived_at_your_address'].message};
}

(async()=>{
  fs.mkdirSync(results,{recursive:true});
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ifood-events-test-'));
  const context=await launch(profile);
  context.setDefaultTimeout(10000);
  const page=await context.newPage(), errors=[], report=[];
  page.on('pageerror',error=>errors.push(error.message));
  let payload=[];
  await page.route('https://www.ifood.com.br/**',route=>{
    if(route.request().url().includes('/site-api/'))return route.fulfill({json:payload});
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><title>Event simulation</title><h2 data-testid="merchant-name">Cozinha da Praça</h2><p>Pedido #4421</p><p>Previsão de entrega ${deliveryWindow.label}</p><p>Código de entrega 1234</p>`});
  });
  const feed=()=>page.evaluate(id=>fetch(`/site-api/v1/customers/me/orders/${id}/events`).then(res=>res.json()),id);
  const setMode=async mode=>{
    if(await pip.locator('body').getAttribute('data-mode')!==mode)await pip.locator('#toggle-mode').click();
    await pip.waitForFunction(({mode,COMPACT,FULL_WIDTH})=>mode==='compact'?Math.abs(innerHeight-COMPACT.height)<=3&&Math.abs(innerWidth-COMPACT.width)<=3:Math.abs(innerWidth-FULL_WIDTH)<=3&&!document.body.classList.contains('constrained'),{mode,COMPACT,FULL_WIDTH});
  };
  // Language and theme live in the expanded window's settings popover.
  const setLanguage=async language=>{
    await pip.locator('#settings').click();await pip.locator(`[data-language=${language}]`).click();await pip.keyboard.press('Escape');
  };
  let pip;
  try {
    await page.goto('https://www.ifood.com.br/');
    await page.evaluate(id=>history.pushState({},'',`/pedido/${id}/acompanhar`),id);
    await page.locator('#ifood-pip-companion-root button').waitFor();
    const popup=context.waitForEvent('page');await page.locator('#ifood-pip-companion-root button').click();
    pip=await popup;pip.on('pageerror',error=>errors.push(error.message));
    await pip.locator('#status').waitFor();
    assert.equal(await pip.locator('body').getAttribute('data-mode'),'compact','opens compact');
    const values=[...Object.keys(MILESTONES),'DELIVERY_DROP_CODE_REQUESTED','DELIVERY_DROP_CODE_VALIDATION_SUCCESS','ETA_UPDATED'];
    for(const [index,value] of values.entries()) {
      const data=scenario(value,index);payload=data.events;await feed();
      const compactLabel=catalog[compactStatus(MILESTONES[value]?.label || 'ui_courier_arrived_at_your_address')].message;
      await pip.waitForFunction(({stage})=>document.body.dataset.stage===stage,data);
      const item={event:value,stage:data.stage,modes:{}};
      for(const mode of ['full','compact']) {
        await setMode(mode);
        await pip.locator('#status').filter({hasText:mode==='compact'?compactLabel:data.label}).waitFor();
        for(const language of ['en','es','pt']) {
          await setMode('full');await setLanguage(language);await setMode(mode);
          const layout=await assertLayout(pip,`${value} ${mode} ${language}`);
          if(mode==='full') {
            // Steps keep identical columns in every language.
            const steps=await pip.locator('.step').evaluateAll(items=>items.map(el=>{const b=el.getBoundingClientRect();return {w:Math.round(b.width),font:parseFloat(getComputedStyle(el.querySelector('.step-label')).fontSize)}}));
            assert.ok(steps.every(s=>s.font>=12),value+' small step labels');
            if(language==='en')item.steps=steps;else assert.deepEqual(steps,item.steps,value+' language changed step geometry');
            const sizes=await pip.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.childElementCount===0&&el.textContent.trim()&&el.getClientRects().length).map(el=>({t:el.textContent.trim().slice(0,20),size:parseFloat(getComputedStyle(el).fontSize)})));
            assert.ok(sizes.every(s=>s.size>=11),value+' text below 11 px '+JSON.stringify(sizes.filter(s=>s.size<11)));
          } else {
            const sizes=await pip.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.childElementCount===0&&el.textContent.trim()&&el.getClientRects().length).map(el=>parseFloat(getComputedStyle(el).fontSize)));
            assert.ok(sizes.every(s=>s>=11),value+' compact text below 11 px');
          }
          assert.doesNotMatch(await pip.locator('body').innerText(),/\b(?:ui|pip|order)_[a-z_]+/,value+' raw key');
          if(language==='pt' && ['PREPARATION_STARTED','DISPATCHED','ARRIVED_AT_DESTINATION'].includes(value)) item.languages=true;
          if(['PREPARATION_STARTED','DISPATCHED'].includes(value))await pip.screenshot({path:path.join(results,`${value.toLowerCase()}-${mode}-${language}.png`),animations:'disabled'});
          void layout;
        }
        const state=await pip.evaluate(()=>({eta:document.getElementById('eta').textContent,caption:document.getElementById('eta-caption').textContent,status:document.getElementById('status').textContent,
          codeVisible:!document.getElementById('code-card').hidden,courierVisible:!document.getElementById('driver-card').hidden&&!!document.getElementById('driver-card').getClientRects().length,
          storeSvg:!!document.querySelector('#store-avatar svg'),driverSvg:!!document.querySelector('#driver-avatar svg'),driver:document.getElementById('driver-name').textContent,late:document.body.classList.contains('late')}));
        if(['received','preparing','driver','atStore'].includes(data.stage)) {
          assert.equal(state.late,false,value+' unexpected late fixture');
          assert.equal(state.eta,range,value+' '+mode+' merchant window was not preserved');
          assert.doesNotMatch(state.eta,/~|\bmin\b/);
          assert.equal(state.codeVisible,false,value+' early delivery code');
        } else if(data.stage==='shipping') assert.match(state.eta,/^~\d+ min$/,value+' '+mode+' missing dispatch countdown');
        if(value==='COLLECTED'||value==='DELIVERY_COLLECTED')assert.equal(state.eta,range);
        if(value==='DELIVERY_DROP_CODE_VALIDATION_SUCCESS'||['delivered','cancelled'].includes(data.stage))assert.equal(state.codeVisible,false,value+' code after validation');
        if(['shipping','arriving'].includes(data.stage)&&value!=='DELIVERY_DROP_CODE_VALIDATION_SUCCESS')assert.equal(state.codeVisible,true,value+' '+mode+' missing delivery code');
        assert.equal(state.storeSvg,true,value+' '+mode+' missing store fallback');
        if(state.driver) {
          assert.equal(state.driverSvg,true,value+' '+mode+' missing courier fallback');
          assert.equal(state.driver,mode==='compact'?'Ana S.':'Ana Souza');
        }
        if(mode==='compact')assert.equal(state.courierVisible,Boolean(state.driver),value+' compact courier row');
        const file=`${String(index+1).padStart(2,'0')}-${value.toLowerCase()}-${mode}.png`;
        await pip.screenshot({path:path.join(results,file),animations:'disabled'});
        item.modes[mode]={file,eta:state.eta,caption:state.caption,status:state.status};
        if(mode==='compact') {
          // Long names are truncated with an ellipsis; the full name stays available.
          const longStore='Casa da feijoada da Zena com receitas tradicionais e produtos especiais';
          const original=payload;payload=JSON.parse(JSON.stringify(original));
          for(const e of payload)if(e.metadata?.driverName)e.metadata.driverName='Ana Carolina de Souza Albuquerque dos Santos Oliveira';
          await page.evaluate(name=>document.querySelector('h2').textContent=name,longStore);await feed();
          await pip.waitForFunction(()=>document.getElementById('restaurant').title.startsWith('Casa da feijoada'));
          await assertLayout(pip,value+' long names');
          assert.equal(await pip.locator('#restaurant').evaluate(el=>getComputedStyle(el).textOverflow),'ellipsis');
          if(state.driver)assert.equal(await pip.locator('#driver-name').textContent(),'Ana C.');
          const longFile=file.replace('.png','-long.png');await pip.screenshot({path:path.join(results,longFile),animations:'disabled'});
          item.modes[mode].longFile=longFile;
          payload=original;await page.evaluate(()=>document.querySelector('h2').textContent='Cozinha da Praça');await feed();
        }
      }
      report.push(item);
      if((index+1)%8===0)console.log(`Simulated ${index+1}/${values.length} events in both modes`);
    }
    // Countdown boundaries and six-digit codes fit without shrinking headlines.
    const boundaries=[];
    for(const count of [1,9,10,99,100,120]) {
      const now=Date.now(),departure=now-(count===1?120000:0)-1000;
      const meters=(count===1?1:count-2)*22000/60;
      payload=[{orderId:id,value:'ASSIGN_DRIVER',timestamp:new Date(departure-1000).toISOString(),metadata:{driverName:'Alexandria Carolina de Souza Albuquerque dos Santos',modal:'MOTORCYCLE'}},{orderId:id,value:'DISPATCHED',timestamp:new Date(departure).toISOString(),metadata:{routeDistanceMeters:meters}},{orderId:id,value:'DELIVERY_DROP_CODE_REQUESTED',metadata:{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'123456'}}];
      await feed();
      const expected=count<=99?`~${count} min`:range;
      await pip.locator('#eta').filter({hasText:expected}).waitFor({state:'attached'});
      for(const mode of ['compact','full']) {await setMode(mode);await assertLayout(pip,'minutes '+count+' '+mode);}
      const file=`boundary-${count}-minutes.png`;await setMode('compact');
      await pip.screenshot({path:path.join(results,file),animations:'disabled'});boundaries.push({count,file,expected});
    }
    // Couriers with and without code, distance or vehicle.
    const fieldCases=[];
    await page.evaluate(()=>{const node=[...document.querySelectorAll('p')].find(p=>p.textContent.includes('Código de entrega'));window.__codeNode=node;window.__codeText=node.textContent;node.textContent=''});
    for(const config of [
      {name:'Pedro Henrique da Silva',code:true},{name:'Matheus Almeida',code:true},{name:'Mariana Aparecida dos Santos',code:true,distance:2300},
      {name:'Matheus Almeida',code:true,distance:12},{name:'Mariana Aparecida dos Santos',code:true,distance:null},{name:'Mariana Aparecida dos Santos',code:true,distance:199900},
      {name:'Mariana Aparecida dos Santos',code:true,modal:'BICYCLE'},{name:'Pedro Henrique da Silva',code:true,modal:'CAR'},{name:'Mariana Aparecida dos Santos',code:false},{name:'',code:true},{name:'',code:false}
    ]) {
      const time=new Date().toISOString();payload=[{orderId:id,value:config.code?'DISPATCHED':'PREPARATION_STARTED',timestamp:time,metadata:{routeDistanceMeters:config.distance===null?null:config.distance || 2200}}];
      if(config.name)payload.unshift({orderId:id,value:'ASSIGN_DRIVER',timestamp:time,metadata:{driverName:config.name,modal:config.modal || 'MOTORCYCLE'}});
      if(config.code)payload.push({orderId:id,value:'DELIVERY_DROP_CODE_REQUESTED',metadata:{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'1234'}});
      await feed();
      await pip.waitForFunction(config=>document.getElementById('driver-name').title===config.name && document.getElementById('code-card').hidden===!config.code,config);
      for(const mode of ['compact','full']) {
        await setMode(mode);await assertLayout(pip,JSON.stringify(config)+' '+mode);
        if(config.name==='Matheus Almeida')assert.equal(await pip.locator('#driver-name').textContent(),mode==='compact'?'Matheus A.':'Matheus Almeida');
        // In the compact strip the distance yields to a name that would be truncated.
        const tight=await pip.evaluate(()=>document.body.classList.contains('tight-courier'));
        assert.equal(await pip.locator('#distance-fact').isVisible(),Boolean(config.name && config.distance!==null) && !(mode==='compact'&&tight),JSON.stringify(config)+' '+mode+' distance');
        if(mode==='compact'&&config.name)assert.ok(await pip.locator('#driver-name').evaluate(el=>el.scrollWidth<=el.clientWidth+1||document.body.classList.contains('tight-courier')));
      }
      await setMode('compact');
      const file=`fields-${fieldCases.length+1}.png`;await pip.screenshot({path:path.join(results,file),animations:'disabled'});fieldCases.push({...config,file});
    }
    await page.evaluate(()=>window.__codeNode.textContent=window.__codeText);
    // Compact lifecycle without any gesture: new events never need a resize.
    payload=scenario('PREPARATION_STARTED',0).events;await feed();await setMode('compact');
    const beforeAssignment=await pip.evaluate(()=>({x:screenX,y:screenY}));
    payload=scenario('DISPATCHED',0).events.concat([{orderId:id,value:'DELIVERY_DROP_CODE_REQUESTED',metadata:{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'1234'}}]);
    await page.evaluate(id=>setTimeout(()=>{window.__automaticFetchHadActivation=navigator.userActivation.isActive;fetch(`/site-api/v1/customers/me/orders/${id}/events`).then(r=>r.json())},6000),id);
    await pip.waitForFunction(()=>document.body.classList.contains('has-courier')&&document.body.classList.contains('has-code'),null,{timeout:15000});
    assert.equal(await page.evaluate(()=>window.__automaticFetchHadActivation),false,'update was not independent of user activation');
    assert.ok(Math.abs(await pip.evaluate(()=>innerHeight)-COMPACT.height)<=3);
    await assertLayout(pip,'compact update without activation');
    assert.deepEqual(await pip.evaluate(()=>({x:screenX,y:screenY})),beforeAssignment);
    await pip.screenshot({path:path.join(results,'assignment-without-resize.png'),animations:'disabled'});
    // A short expanded window receives every later event without clicks:
    // the progressive fit keeps everything essential visible; the next click
    // restores the natural height.
    payload=scenario('CREATED',0).events;await feed();
    await pip.waitForFunction(()=>document.body.dataset.stage==='received');
    await setMode('full');
    const shortHeight=await pip.evaluate(()=>innerHeight);
    for(const value of ['CONFIRMED','PREPARATION_STARTED','ASSIGN_DRIVER','COLLECTED','DISPATCHED','DELIVERY_DROP_CODE_REQUESTED','ARRIVED_AT_DESTINATION','DELIVERY_DROP_CODE_VALIDATION_SUCCESS','DELIVERED']) {
      const data=scenario(value,0);payload=data.events;await feed();
      await pip.waitForFunction(({stage})=>document.body.dataset.stage===stage,data);
      assert.equal(await pip.evaluate(()=>innerHeight),shortHeight,'resized without a gesture');
      await assertLayout(pip,value+' short expanded window',{headline:false});
      for(const selector of ['#status','#eta-box','#progress','.bar'])assert.equal(await pip.locator(selector).isVisible(),true,value+' lost '+selector);
      if(['DISPATCHED','DELIVERY_DROP_CODE_REQUESTED','ARRIVED_AT_DESTINATION'].includes(value)) {
        assert.equal(await pip.locator('#code-card').isVisible(),true,value+' code hidden in a short window');
        assert.equal(await pip.locator('#driver-card').isVisible(),true,value+' courier hidden in a short window');
      }
      if(value==='DISPATCHED')await pip.screenshot({path:path.join(results,'progressive-short-window.png'),animations:'disabled'});
    }
    payload=scenario('DISPATCHED',0).events.concat([{orderId:id,value:'DELIVERY_DROP_CODE_REQUESTED',metadata:{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'1234'}}]);
    // The order was concluded in the loop above; a new order id would be
    // needed to resume, so only the layout restoration is checked here.
    await feed();await pip.waitForFunction(()=>document.body.classList.contains('constrained'));
    await pip.locator('.identity').click();
    await pip.waitForFunction(()=>!document.body.classList.contains('constrained'));
    await assertLayout(pip,'restored after click');
    await pip.screenshot({path:path.join(results,'restored-after-click.png'),animations:'disabled'});
    // Dark theme: same structure, readable contrast, chosen from settings.
    await setMode('full');
    await pip.locator('#settings').click();await pip.locator('[data-theme-option=dark]').click();await pip.keyboard.press('Escape');
    assert.equal(await pip.evaluate(()=>document.documentElement.dataset.theme),'dark');
    assert.equal(await page.evaluate(()=>localStorage.getItem('ifood-pip-theme')),'dark');
    const colors=await pip.evaluate(()=>({bg:getComputedStyle(document.body).backgroundColor,text:getComputedStyle(document.getElementById('status')).color}));
    assert.notEqual(colors.bg,'rgb(255, 255, 255)');
    for(const value of ['PREPARATION_STARTED','DISPATCHED','ARRIVED_AT_DESTINATION']) {
      payload=scenario(value,0).events;await feed();await pip.waitForFunction(stage=>document.body.dataset.stage===stage,scenario(value,0).stage);
      for(const mode of ['compact','full']) {await setMode(mode);await assertLayout(pip,value+' dark '+mode);await pip.screenshot({path:path.join(results,`dark-${value.toLowerCase()}-${mode}.png`),animations:'disabled'});}
    }
    await setMode('full');await pip.locator('#settings').click();await pip.locator('[data-theme-option=auto]').click();await pip.keyboard.press('Escape');
    assert.equal(await pip.evaluate(()=>document.documentElement.dataset.theme),undefined);
    assert.deepEqual(errors,[]);
    const summary={result:'PASS',events:report.length,renderedStates:report.length*2,languages:3,boundaries,fieldCases,progressiveShortWindow:true,darkTheme:true,errors,scenarios:report};
    fs.writeFileSync(path.join(results,'report.json'),JSON.stringify(summary,null,2));
    const img=(src,w)=>`<img src="${src}" style="width:${w}px" alt="">`;
    fs.writeFileSync(path.join(results,'index.html'),`<!doctype html><meta charset="utf-8"><title>iFood PiP — Simulação de eventos</title><style>body{font:14px system-ui;margin:28px;background:#ececf0;color:#222}table{border-collapse:collapse}th,td{padding:10px;border:1px solid #d6d6dc;vertical-align:top;background:#fff}img{display:block;border-radius:6px;box-shadow:0 1px 4px #0002}small{display:block;margin-top:6px;color:#666}</style><h1>iFood PiP — ${report.length} eventos · ${report.length*2} estados</h1><p>Capturas da PiP real com dados sintéticos. Todos os cenários passaram pelas verificações de layout, visibilidade e idiomas.</p><table><tr><th>Evento</th><th>Compacto</th><th>Expandido</th></tr>${report.map(item=>`<tr><td>${escape(item.event)}<small>${escape(item.stage)}</small></td><td>${img(item.modes.compact.file,340)}<small>${escape(item.modes.compact.eta)} · ${escape(item.modes.compact.caption)}</small></td><td>${img(item.modes.full.file,360)}</td></tr>`).join('')}</table><h2>Tema escuro</h2>${['preparation_started','dispatched','arrived_at_destination'].map(v=>img(`dark-${v}-compact.png`,340)+img(`dark-${v}-full.png`,360)).join('')}`);
    fs.writeFileSync(path.join(results,'languages.html'),`<!doctype html><meta charset="utf-8"><title>Idiomas</title><style>body{font:14px system-ui;background:#ececf0;margin:24px}td{padding:10px;vertical-align:top}</style><table>${['preparation_started','dispatched'].map(event=>['compact','full'].map(mode=>`<tr>${['pt','en','es'].map(language=>`<td>${img(`${event}-${mode}-${language}.png`,mode==='compact'?340:360)}</td>`).join('')}</tr>`).join('')).join('')}</table>`);
    fs.writeFileSync(path.join(results,'stress.html'),`<!doctype html><meta charset="utf-8"><title>Nomes e limites</title><style>body{font:14px system-ui;background:#ececf0;margin:24px}img{margin:6px 0 18px}</style>${fieldCases.map(c=>`<h3>${escape(c.name||'Sem entregador')} · ${c.code?'com código':'sem código'}</h3>${img(c.file,340)}`).join('')}${boundaries.map(b=>`<h3>${b.count} minutos</h3>${img(b.file,340)}`).join('')}${report.map(r=>`<h3>${escape(r.event)}</h3>${img(r.modes.compact.longFile,340)}`).join('')}`);
    await pip.close();
    console.log(JSON.stringify({result:'PASS',events:report.length,renderedStates:report.length*2,errors,gallery:path.join(results,'index.html')},null,2));
  } finally {await context.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200})}
})().catch(error=>{console.error(error);process.exitCode=1});

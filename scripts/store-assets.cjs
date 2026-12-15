// Regenerates the store images from the real extension UI (development only).
//   NODE_PATH=<playwright install> node scripts/store-assets.cjs
// Requires Playwright and a Chromium browser (see tests/launch.cjs for the
// IFOOD_PIP_CHANNEL / IFOOD_PIP_EXECUTABLE options). Every capture uses
// synthetic data in a temporary profile; nothing contacts the real iFood.
// Output: store-assets/{screenshot,promo,ui}-<lang>-*.png and matching .svg
// wrappers (the SVG embeds the PNG so both formats always agree).
const {chromium}=require('playwright');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {launchOptions,root}=require('../tests/launch.cjs');
const out=path.join(root,'store-assets');
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const min=60000;
// Show a plausible lunch time whatever the machine clock says.
const zone=(()=>{const offset=((Math.round(12.6-new Date().getUTCHours()-new Date().getUTCMinutes()/60)%24)+36)%24-12;return offset===0?'Etc/GMT':`Etc/GMT${offset>0?'-':'+'}${Math.abs(offset)}`})();
process.env.TZ=zone;

const COPY={
  pt:{store:'Bistrô da Esquina',brand:'iFood PiP',foot:'Dados ilustrativos · Extensão independente, sem vínculo com o iFood.',
    s1:['Seu pedido.','Sempre à vista.'],s1b:'Uma janela do tamanho de uma notificação, com status, previsão e progresso — enquanto você usa o computador.',
    chips:['Compacta de verdade','Tema claro e escuro','PT · EN · ES'],
    s2:['Mais detalhes,','quando quiser.'],s2b:'Expanda para ver as etapas com horários, o entregador e o código de entrega.',
    s3:['Previsão que','entende o trajeto.'],s3b:'Entregador com outra entrega na rota? A estimativa é recalculada sem acusar atraso falso.',
    s4:['Claro ou escuro,','como o seu sistema.'],s4b:'O tema acompanha o sistema operacional. Prefere fixar um? É só escolher nos ajustes.',
    s5:['Português, English,','Español.'],s5b:'A mini janela fala o seu idioma, com os mesmos detalhes e o mesmo tamanho.',
    small:['Seu pedido,','em uma mini janela.'],smallFoot:'STATUS · PREVISÃO · CÓDIGO',
    labels:['Compacto','Expandido','Escuro']},
  en:{store:'Corner Bistro',brand:'iFood PiP',foot:'Illustrative data · Independent extension, not affiliated with iFood.',
    s1:['Your order.','Always in view.'],s1b:'A notification-sized window with status, arrival and progress — while you keep using your computer.',
    chips:['Truly compact','Light and dark themes','PT · EN · ES'],
    s2:['More details,','when you want them.'],s2b:'Expand it to see each step with times, your courier and the delivery code.',
    s3:['Estimates that','understand the route.'],s3b:'Courier dropping another order first? The estimate is recalculated instead of flagging a false delay.',
    s4:['Light or dark,','like your system.'],s4b:'The theme follows your operating system. Want to pin one? Pick it in the settings.',
    s5:['Português, English,','Español.'],s5b:'The mini window speaks your language, with the same details at the same size.',
    small:['Your order,','in a mini window.'],smallFoot:'STATUS · ARRIVAL · CODE',
    labels:['Compact','Expanded','Dark']},
  es:{store:'Bistró de la Esquina',brand:'iFood PiP',foot:'Datos ilustrativos · Extensión independiente, sin vínculo con iFood.',
    s1:['Tu pedido.','Siempre a la vista.'],s1b:'Una ventana del tamaño de una notificación, con estado, llegada y progreso — mientras usas tu computadora.',
    chips:['Realmente compacta','Tema claro y oscuro','PT · EN · ES'],
    s2:['Más detalles,','cuando quieras.'],s2b:'Amplíala para ver cada etapa con horarios, el repartidor y el código de entrega.',
    s3:['Previsiones que','entienden la ruta.'],s3b:'¿El repartidor hace otra entrega antes? La estimación se recalcula sin marcar un retraso falso.',
    s4:['Claro u oscuro,','como tu sistema.'],s4b:'El tema sigue tu sistema operativo. ¿Prefieres fijar uno? Elígelo en los ajustes.',
    s5:['Português, English,','Español.'],s5b:'La miniventana habla tu idioma, con los mismos detalles y el mismo tamaño.',
    small:['Tu pedido,','en una miniventana.'],smallFoot:'ESTADO · LLEGADA · CÓDIGO',
    labels:['Compacta','Ampliada','Oscuro']}
};

const hm=date=>new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'}).format(date);
function states(now) {
  const ev=(value,offset,metadata={})=>({orderId:id,value,timestamp:new Date(now+offset).toISOString(),metadata});
  const courier=ev('ASSIGN_DRIVER',-14*min,{driverName:'Rafael Martins',modal:'MOTORCYCLE',routeDistanceMeters:2200});
  const code=ev('DELIVERY_DROP_CODE_REQUESTED',-3*min,{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'4826'});
  const base=[ev('CREATED',-24*min),ev('CONFIRMED',-23*min),ev('PREPARATION_STARTED',-21*min)];
  return {
    preparing:{events:base.slice(),window:[18,28]},
    shipping:{events:[...base,courier,ev('COLLECTED',-4*min),ev('DISPATCHED',-3*min),code],window:[8,18]},
    grouped:{events:[...base,courier,ev('DISPATCHED',-17*min),ev('GOING_TO_DESTINATION',-2*min),code],window:[2,12]}
  };
}

async function capture() {
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'ifood-store-'));
  const opts=launchOptions({env:{...process.env,TZ:zone}});
  opts.args.push('--force-device-scale-factor=2');
  const context=await chromium.launchPersistentContext(profile,opts);
  context.setDefaultTimeout(10000);
  const shots={};
  try {
    const page=await context.newPage();let payload=[],store='',windowText='';
    await page.route('https://www.ifood.com.br/**',route=>route.request().url().includes('/site-api/')?route.fulfill({json:payload}):route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><h2 data-testid="merchant-name">${store}</h2><p>Pedido #1042</p><p id="w">Previsão de entrega ${windowText}</p>`}));
    await page.goto(`https://www.ifood.com.br/pedido/${id}/acompanhar`);
    await page.locator('#ifood-pip-companion-root button').waitFor();
    const popup=context.waitForEvent('page');await page.locator('#ifood-pip-companion-root button').click();
    const pip=await popup;await pip.locator('#status').waitFor();
    // A still image cannot show the countdown ring animating; leave it out.
    await pip.addStyleTag({content:'.ring{display:none!important}'});
    const mode=async target=>{if(await pip.locator('body').getAttribute('data-mode')!==target)await pip.locator('#toggle-mode').click();await pip.waitForTimeout(500)};
    const settings=async(selector)=>{await mode('full');await pip.locator('#settings').click();await pip.locator(selector).click();await pip.keyboard.press('Escape')};
    for(const language of Object.keys(COPY)) {
      await settings(`[data-language=${language}]`);
      store=COPY[language].store;
      for(const theme of ['light','dark']) {
        await settings(`[data-theme-option=${theme}]`);
        const now=Date.now();
        for(const [name,state] of Object.entries(states(now))) {
          if(theme==='dark'&&name!=='shipping')continue;
          windowText=`Hoje, ${hm(new Date(now+state.window[0]*min))} – ${hm(new Date(now+state.window[1]*min))}`;
          await page.evaluate(([s,w])=>{document.querySelector('h2').textContent=s;document.getElementById('w').textContent='Previsão de entrega '+w},[store,windowText]);
          payload=state.events;
          await page.evaluate(id=>fetch(`/site-api/v1/customers/me/orders/${id}/events`).then(r=>r.json()),id);
          await pip.waitForTimeout(400);
          for(const m of ['compact','full']) {
            await mode(m);
            const file=path.join(profile,`${language}-${name}-${theme}-${m}.png`);
            await pip.screenshot({path:file,animations:'disabled'});
            shots[`${language}-${name}-${theme}-${m}`]='data:image/png;base64,'+fs.readFileSync(file).toString('base64');
          }
        }
      }
      await settings('[data-theme-option=auto]');
    }
  } finally {await context.close();fs.rmSync(profile,{recursive:true,force:true})}
  return shots;
}

// The extension icon itself (icons/icon.svg), inlined without its fixed size.
const LOGO=fs.readFileSync(path.join(root,'icons/icon.svg'),'utf8').replace(/ width="128" height="128"/,'');
const CSS=`*{box-sizing:border-box;margin:0}body{width:var(--w);height:var(--h);overflow:hidden;font-family:"Segoe UI Variable Display","Segoe UI",Inter,Roboto,Arial,sans-serif;color:#17171b;background:#f6f5f3}
.stage{position:absolute;top:0;bottom:0;right:0;width:var(--stage,52%);background:#fdeced}
.brand{display:flex;align-items:center;gap:12px;font-weight:750;font-size:25px;letter-spacing:-.01em}.brand svg{width:46px;height:46px}
h1{font-size:54px;line-height:1.04;letter-spacing:-.035em;font-weight:780}h1 span{display:block}h1 span+span{color:#ea1d2c}
p.lead{font-size:20px;line-height:1.45;color:#55555f;max-width:440px}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{font-size:14px;font-weight:650;padding:8px 13px;border-radius:99px;background:#fff;color:#3e3e46;box-shadow:0 1px 2px rgba(0,0,0,.06),0 0 0 1px rgba(20,20,30,.07)}
.foot{position:absolute;left:0;right:0;bottom:0;padding:14px 64px;font-size:13px;color:#77777f;border-top:1px solid #e6e4e0;background:#fbfaf9}
.win{position:absolute;border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 30px 70px rgba(30,20,30,.22),0 4px 14px rgba(30,20,30,.12),0 0 0 1px rgba(20,20,30,.08)}
.win.dark{background:#141417;box-shadow:0 30px 70px rgba(0,0,0,.4),0 0 0 1px rgba(255,255,255,.08)}
.bar{height:30px;display:flex;align-items:center;justify-content:space-between;padding:0 12px;background:#202124;color:#c9c9cf;font:500 12px "Segoe UI",Inter,sans-serif}.bar i{display:flex;gap:12px;font-style:normal;letter-spacing:.1em;opacity:.8}
.win img{display:block}
.night{position:absolute;top:0;bottom:0;right:0;width:52%;background:#1b1b20}
.promo{background:linear-gradient(135deg,#f0303e 0%,#d70f1f 100%)}.promo .stage{display:none}
.promo::before{content:'';position:absolute;right:-12%;top:-30%;width:70%;height:160%;border-radius:50%;background:rgba(255,255,255,.08)}
.mark{position:absolute;filter:drop-shadow(0 18px 30px rgba(80,0,8,.35))}.mark svg{display:block;width:100%;height:100%}.tag{position:absolute;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#b51322}`;
const win=(src,{x,y,scale=1,width,dark=false})=>`<div class="win${dark?' dark':''}" style="left:${x}px;top:${y}px;width:${width*scale}px"><div class="bar"><span>www.ifood.com.br</span><i><span>⤢</span><span>✕</span></i></div><img src="${src}" style="width:${width*scale}px"></div>`;
const page=(w,h,body,stage='52%')=>`<!doctype html><html><head><meta charset="utf-8"><style>:root{--w:${w}px;--h:${h}px;--stage:${stage}}${CSS}</style></head><body><div class="stage"></div>${body}</body></html>`;

function compose(shots,language) {
  const c=COPY[language],s=(name,theme,mode)=>shots[`${language}-${name}-${theme}-${mode}`];
  const textBlock=(title,lead,extra='')=>`<div style="position:absolute;left:64px;top:56px;display:grid;gap:34px">${`<div class="brand">${LOGO}${c.brand}</div>`}<h1>${title.map(t=>`<span>${t}</span>`).join('')}</h1><p class="lead">${lead}</p>${extra}</div>`;
  return {
    'screenshot-01':page(1280,800,textBlock(c.s1,c.s1b,`<div class="chips">${c.chips.map(t=>`<span class="chip">${t}</span>`).join('')}</div>`)
      +win(s('shipping','light','compact'),{x:640,y:150,scale:1.62,width:340})
      +win(s('preparing','light','compact'),{x:700,y:420,scale:1.3,width:340})
      +`<div class="foot">${c.foot}</div>`),
    'screenshot-02':page(1280,800,textBlock(c.s2,c.s2b)
      +win(s('shipping','light','full'),{x:620,y:70,scale:1.62,width:360})
      +`<div class="foot">${c.foot}</div>`),
    'screenshot-03':page(1280,800,textBlock(c.s3,c.s3b)
      +win(s('grouped','light','full'),{x:600,y:60,scale:1.32,width:360})
      +win(s('shipping','dark','compact'),{x:820,y:540,scale:1.24,width:340,dark:true})
      +`<div class="foot">${c.foot}</div>`),
    'screenshot-04':page(1280,800,textBlock(c.s4,c.s4b)
      +'<div class="night"></div>'
      +win(s('shipping','dark','full'),{x:690,y:56,scale:1.5,width:360,dark:true})
      +win(s('shipping','light','compact'),{x:560,y:560,scale:1.12,width:340})
      +`<div class="foot">${c.foot}</div>`),
    'screenshot-05':page(1280,800,textBlock(c.s5,c.s5b)
      +win(shots['pt-shipping-light-compact'],{x:690,y:80,scale:1.4,width:340})
      +win(shots['en-shipping-light-compact'],{x:690,y:300,scale:1.4,width:340})
      +win(shots['es-shipping-light-compact'],{x:690,y:520,scale:1.4,width:340})
      +`<div class="foot">${c.foot}</div>`),
    // Promo tiles follow the store guidance: no text, saturated colour,
    // full bleed, readable at half size. They are the same in every locale.
    'promo-large':page(1400,560,`<div class="mark" style="left:120px;top:150px;width:260px;height:260px">${LOGO}</div>`
      +win(shots['pt-shipping-light-full'],{x:520,y:60,scale:1.2,width:360})
      +win(shots['pt-shipping-dark-compact'],{x:930,y:300,scale:1.25,width:340,dark:true})).replace('<body>','<body class="promo">'),
    'promo-small':page(440,280,`<div class="mark" style="left:30px;top:70px;width:140px;height:140px">${LOGO}</div>`
      +win(shots['pt-shipping-light-compact'],{x:194,y:98,scale:.66,width:340})).replace('<body>','<body class="promo">'),
    'ui-preparing':page(700,620,`<div style="position:absolute;inset:0;display:grid;place-items:center">${win(s('preparing','light','full'),{x:170,y:150,scale:1,width:360}).replace('position:absolute;','position:relative;').replace(/left:\d+px;top:\d+px;/,'')}</div>`,'0%'),
    'ui-shipping':page(700,620,`<div style="position:absolute;inset:0;display:grid;place-items:center">${win(s('shipping','light','full'),{x:0,y:0,width:360}).replace('position:absolute;','position:relative;').replace(/left:\d+px;top:\d+px;/,'')}</div>`,'0%'),
    'ui-delayed':page(700,620,`<div style="position:absolute;inset:0;display:grid;place-items:center">${win(s('grouped','light','full'),{x:0,y:0,width:360}).replace('position:absolute;','position:relative;').replace(/left:\d+px;top:\d+px;/,'')}</div>`,'0%')
  };
}

(async()=>{
  const shots=await capture();
  const browser=await chromium.launch(process.env.IFOOD_PIP_EXECUTABLE?{executablePath:process.env.IFOOD_PIP_EXECUTABLE,args:process.getuid?.()===0?['--no-sandbox']:[]}:{channel:process.env.IFOOD_PIP_CHANNEL||'msedge'});
  try {
    for(const language of Object.keys(COPY)) for(const [name,html] of Object.entries(compose(shots,language))) {
      const [w,h]=html.match(/--w:(\d+)px;--h:(\d+)px/).slice(1).map(Number);
      const tab=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
      await tab.setContent(html);await tab.waitForTimeout(150);
      const [kind,...rest]=name.split('-');
      const base=`${kind}-${language}-${rest.join('-')}`;
      const file=path.join(out,base+'.png');
      await tab.screenshot({path:file});await tab.close();
      // The SVG keeps the historical asset path and points at its PNG.
      if(kind!=='ui') fs.writeFileSync(path.join(out,base+'.svg'),`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image width="${w}" height="${h}" xlink:href="${base}.png"/></svg>\n`);
      console.log('wrote',base);
    }
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

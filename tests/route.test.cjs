// Route estimates after dispatch: official revisions, grouped deliveries and
// the separation between store-side and route-side delays.
const test=require('node:test');
const assert=require('node:assert/strict');
const {summarizeEvents,readOtherDelivery}=require('../src/order');
const {createI18n}=require('../src/i18n');
const createArrival=require('../src/arrival');
const catalog=require('../_locales/pt_BR/messages.json');
const {t,locale}=createI18n({pt:catalog},()=> 'pt');
const format=require('../src/format')(locale);
const estimate=createArrival({orderDetails:{}},format,t);
const now=new Date(2026,11,15,13,0).getTime();
const min=60000;
const event=(value,offset=0,metadata={})=>({orderId:'o',value,timestamp:new Date(now+offset).toISOString(),metadata});
const assigned=event('ASSIGN_DRIVER',-20*min,{driverName:'Ana',modal:'MOTORCYCLE',routeDistanceMeters:2200});
const time=offset=>{const d=new Date(now+offset);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const windowAround=(startOffset,endOffset)=>({eta:`Hoje, ${time(startOffset)} – ${time(endOffset)}`});

test('summaries keep when iFood revised the ETA and the latest heading event',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-10*min),event('ETA_UPDATED',-4*min,{newEta:new Date(now+9*min).toISOString()}),event('GOING_TO_DESTINATION',-3*min)],'o');
  assert.equal(data.etaAt,now+9*min);assert.equal(data.etaUpdatedAt,now-4*min);
  assert.equal(data.departedAt,now-10*min);assert.equal(data.headingAt,now-3*min);
  assert.equal(data.timeline.assigned,now-20*min);
});

test('a single-order route keeps the dispatch anchor and plain countdown',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-min),event('GOING_TO_DESTINATION',-min+20000)],'o');
  const result=estimate(data,windowAround(10*min,20*min),now);
  assert.equal(result.kind,'route');assert.equal(result.rerouted,false);assert.equal(result.otherDelivery,false);
  assert.equal(result.minutes,7);assert.equal(result.source,'local');assert.equal(result.late,undefined);
});

test('a heading event well after dispatch re-anchors the route (another drop-off first)',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-16*min),event('GOING_TO_DESTINATION',-2*min)],'o');
  const result=estimate(data,windowAround(-5*min,5*min),now);
  assert.equal(result.rerouted,true);assert.equal(result.otherDelivery,true);
  assert.equal(result.kind,'route');assert.equal(result.minutes,6);
  assert.equal(result.anchor,now-2*min);assert.equal(result.departedAt,now-16*min);
});

test('iFood revisions after dispatch replace the local estimate; earlier ones do not',()=>{
  const revised=summarizeEvents([assigned,event('DISPATCHED',-5*min),event('ETA_UPDATED',-2*min,{newEta:new Date(now+15*min).toISOString()})],'o');
  const official=estimate(revised,{},now);
  assert.equal(official.source,'ifood');assert.equal(official.minutes,15);assert.equal(official.sourceLabel,'ui_ifood_updated_estimate');
  assert.equal(t(official.detail),`2,2 km · Moto · saiu às ${time(-5*min)}`);
  const stale=summarizeEvents([event('CREATED',-30*min,{newEta:new Date(now+15*min).toISOString()}),assigned,event('DISPATCHED',-5*min)],'o');
  assert.equal(estimate(stale,{},now).source,'local');
});

test('an exceeded local estimate inside the store window is a longer route, not a delay',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-20*min)],'o');
  const result=estimate(data,windowAround(-10*min,8*min),now);
  assert.equal(result.kind,'routeExtended');assert.equal(result.late,false);
  assert.equal(result.minutes,8);assert.equal(result.detail,'ui_route_taking_longer');
  const page=estimate(data,{...windowAround(-10*min,8*min),otherDelivery:true},now);
  assert.equal(page.detail,'ui_courier_has_another_delivery');assert.equal(page.otherDelivery,true);
});

test('without any promise a local estimate never declares a delay',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-30*min)],'o');
  const result=estimate(data,{},now);
  assert.equal(result.kind,'routeOverdue');assert.equal(result.late,false);
  assert.equal(t(result.detail),'Em rota há 30 min');
});

test('delays are measured against the latest promise, with a short grace',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-20*min)],'o');
  const due=estimate(data,windowAround(-20*min,-min),now);
  assert.equal(due.kind,'routeDue');assert.equal(due.late,false);
  const late=estimate(data,windowAround(-20*min,-6*min),now);
  assert.equal(late.kind,'routeLate');assert.equal(late.late,true);assert.equal(late.lateMinutes,6);
  assert.equal(t(late.detail),'Há 6 min de atraso');
});

test('a dispatch after the window ended is attributed to the store, separately',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-3*min)],'o');
  const onRoute=estimate(data,windowAround(-30*min,-10*min),now);
  assert.equal(onRoute.storeLateMinutes,7);
  assert.equal(onRoute.kind,'route');assert.equal(onRoute.late,undefined);
  const later=estimate(data,windowAround(-30*min,-10*min),now+12*min);
  assert.equal(later.kind,'routeLate');assert.equal(t(later.detail),'Saiu da loja 7 min após a previsão');
});

test('the page wording for grouped routes is recognized conservatively',()=>{
  assert.equal(readOtherDelivery('O entregador está fazendo outra entrega antes da sua'),true);
  assert.equal(readOtherDelivery('Entregas agrupadas'),true);
  assert.equal(readOtherDelivery('O entregador está realizando a sua entrega'),false);
  assert.equal(readOtherDelivery('Seu pedido está a caminho'),false);
});

test('window text is normalized with or without a day prefix',()=>{
  const {parseWindow}=require('../src/arrival');
  assert.equal(parseWindow(' 13:20 – 13:30',now).text,'13:20 – 13:30');
  assert.equal(parseWindow('Hoje, 13:20 – 13:30',now).text,'13:20 – 13:30');
  const tomorrow=parseWindow('Amanhã, 00:10 – 00:20',now);
  assert.equal(tomorrow.tomorrow,true);assert.ok(tomorrow.end>now+10*3600000);
});

test('an exceeded iFood revision also yields to a store window that still holds',()=>{
  const data=summarizeEvents([assigned,event('DISPATCHED',-20*min),event('ETA_UPDATED',-10*min,{newEta:new Date(now-3*min).toISOString()})],'o');
  const result=estimate(data,windowAround(-10*min,6*min),now);
  assert.equal(result.kind,'routeExtended');assert.equal(result.late,false);assert.equal(result.minutes,6);
  const after=estimate(data,windowAround(-10*min,-4*min),now);
  assert.equal(after.kind,'routeLate');assert.equal(after.lateMinutes,3);
});

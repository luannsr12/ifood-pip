// The presentation model decides what each mode shows. Pure and browser-free.
const test=require('node:test');
const assert=require('node:assert/strict');
const {present}=require('../src/presenter');
const {summarizeEvents,displaySnapshot}=require('../src/order');
const {createI18n}=require('../src/i18n');
const catalogs={pt:require('../_locales/pt_BR/messages.json'),en:require('../_locales/en/messages.json'),es:require('../_locales/es/messages.json')};
let language='pt';
const {t,locale}=createI18n(catalogs,()=>language);
const format=require('../src/format')(locale);
const estimate=require('../src/arrival')({orderDetails:{}},format,t);
const now=new Date(2026,11,15,13,0).getTime();
const min=60000;
const event=(value,offset=0,metadata={})=>({orderId:'o',value,timestamp:new Date(now+offset).toISOString(),metadata});
const hm=offset=>{const d=new Date(now+offset);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const extras={store:'Cozinha da Praça',number:'4421',eta:`Hoje, ${hm(20*min)} – ${hm(30*min)}`,code:''};
function view(events,{mode='compact',state={},page=extras}={}) {
  const data=displaySnapshot(summarizeEvents(events,'o'),page);
  return present({data,extras:page,eta:estimate(data,page,now),state:{mode,orderDetails:{},activeOrderId:'aaaaaaaa-bbbb',pollFailures:0,...state},t,format,now});
}
const assigned=event('ASSIGN_DRIVER',-10*min,{driverName:'Mariana Aparecida dos Santos',modal:'MOTORCYCLE',routeDistanceMeters:2200});

test('compact uses the short status; expanded keeps the event wording',()=>{
  const events=[event('CONFIRMED',-5*min),event('PREPARATION_STARTED',-4*min)];
  assert.equal(view(events).status.text,'Preparando o pedido');
  assert.equal(view([assigned,event('DISPATCHED',-min)]).status.text,'Saiu para entrega');
  assert.equal(view([assigned,event('DISPATCHED',-min)],{mode:'full'}).status.text,'Pedido saiu para entrega');
});

test('before dispatch the arrival column is the merchant window, never a countdown',()=>{
  const vm=view([event('CONFIRMED',-5*min),event('ETA_UPDATED',-min,{newEta:new Date(now+5*min).toISOString()})]);
  assert.equal(vm.arrival.main,`${hm(20*min)}–${hm(30*min)}`);
  assert.equal(vm.arrival.caption,'previsão');assert.doesNotMatch(vm.arrival.main,/min/);
  assert.equal(vm.arrival.detail,'','no repeated detail line');
});

test('after dispatch the arrival column counts down with the arrival time as caption',()=>{
  const vm=view([assigned,event('DISPATCHED',-min)]);
  assert.equal(vm.arrival.main,'~7 min');assert.equal(vm.arrival.caption,'chega ~'+hm(7*min));
  assert.equal(vm.tone,'active');assert.equal(vm.arrival.late,false);
});

test('a delayed route shows the delay itself, and a longer route stays calm',()=>{
  const late=view([assigned,event('DISPATCHED',-60*min)],{page:{...extras,eta:`Hoje, ${hm(-30*min)} – ${hm(-20*min)}`}});
  assert.equal(late.arrival.main,'+20 min');assert.equal(late.arrival.caption,'de atraso');assert.equal(late.tone,'late');
  const longer=view([assigned,event('DISPATCHED',-15*min)]);
  assert.equal(longer.arrival.kind,'routeExtended');assert.equal(longer.tone,'soft');
  assert.equal(longer.arrival.caption,'trajeto mais longo');assert.equal(longer.arrival.late,false);
});

test('progress steps show only received times and the current step',()=>{
  const vm=view([event('CREATED',-9*min),event('PREPARATION_STARTED',-4*min)]);
  assert.deepEqual(vm.progress.steps.map(s=>s.state),['done','current','todo','todo']);
  assert.deepEqual(vm.progress.steps.map(s=>s.time),['',hm(-4*min),'','']);
});

test('courier identity is shortened for compact and never repeats the status',()=>{
  const vm=view([assigned,event('DISPATCHED',-min)]);
  assert.equal(vm.courier.short,'Mariana A.');assert.equal(vm.courier.name,'Mariana Aparecida dos Santos');
  assert.equal(vm.courier.vehicle,'Moto');assert.equal(vm.courier.vehicleIcon,'moto');assert.equal(vm.courier.distance,'2,2 km');
  assert.notEqual(vm.courier.state,vm.status.full);
});

test('the delivery code appears in transit only and disappears after validation',()=>{
  const code=event('DELIVERY_DROP_CODE_REQUESTED',-min,{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'8042'});
  assert.equal(view([assigned,event('COLLECTED',-2*min),code]).code,null);
  assert.deepEqual(view([assigned,event('DISPATCHED',-min),code]).code.digits,['8','0','4','2']);
  const validated=event('DELIVERY_DROP_CODE_VALIDATION_SUCCESS',0,{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'8042'});
  assert.equal(view([assigned,event('DISPATCHED',-min),code,validated]).code,null);
});

test('session notices carry their action; reconnecting replaces them',()=>{
  const events=[event('PREPARATION_STARTED',-min)];
  const challenge=view(events,{state:{session:{kind:'challenge'}}});
  assert.equal(challenge.notice.action,'reconnect');assert.equal(challenge.notice.text,'iFood pediu verificação');
  assert.equal(challenge.refresh.disabled,true);assert.equal(challenge.meta.live,'paused');
  assert.equal(view(events,{state:{session:{kind:'challenge',needsReload:true}}}).notice.action,'reload');
  assert.equal(view(events,{state:{reconnecting:{},session:{kind:'auth'}}}).notice.busy,true);
  assert.equal(view(events,{state:{pollFailures:4}}).notice.action,'reconnect');
  assert.equal(view([event('DELIVERED')],{state:{session:{kind:'auth'}}}).notice,null,'finished orders need nothing');
});

test('every language renders the same structure without raw keys',()=>{
  for(language of ['pt','en','es']) {
    const vm=view([assigned,event('DISPATCHED',-min),event('DELIVERY_DROP_CODE_REQUESTED',-min,{HANDSHAKE_TYPE:'DELIVERY',HANDSHAKE_CODE:'1234'})],{mode:'full'});
    assert.doesNotMatch(JSON.stringify(vm),/\b(?:ui|pip|order)_[a-z_]+\b/);
  }
  language='pt';
});

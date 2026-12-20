'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const Point=require('./helpers/f4-point.cjs'),Site=require('./helpers/f4-site-port.cjs'),Chain=require('./helpers/f4-site-chain.cjs');
const {digest}=require('../cotizador/labor-guard');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const main={scope:'domicilio',groupKey:'demoSites',clientKey:'demoMain'};
const group='sisventas/clientes_unificados/demoSites';
async function start(t){
 let options;
 const x=await fixture(t,{setup,afterSeed:async({file,initial,current,sessionId})=>{
  options={file,kind:'v4-fictional',session:()=>({uid:current().uid,authUid:current().uid,accessVersion:current().svAccessVersion,sessionId})};
  const opts={...options,initial:structuredClone(initial)};
  await Point.install(opts);await Site.prepareSites(opts);await Chain.install(opts);
  const plan=Point.open({...opts,readOC:id=>x.readOC(id)});
  options.prepare=async()=>{try{return await plan.refreshPrepared({receiptId:'receipt01'});}finally{plan.close();}};
 }});
 await x.receive();
 const prior=await options.prepare();delete options.prepare;
 const view=()=>Object.fromEntries(JSON.parse(x.db.point('_local_f4/plan/demoSites')).paths.map(p=>[p,x.db.point(p)]));
 const before=view();
 const outside=['sisventas/clientes/c','sisventas/ventas/s','sisventas/pagos/p','sisventas/ordenes_trabajo/ot','sisventas/ordenes/'+x.orderKey,
 'sisventas/inventario_operativo/p0','sv_sale_delete_relations/v1/coverage','sv_sale_financial_dependencies/v1/coverage',
 'sv_client_history/v1/state','sv_sale_payment_history/v1/current/s','sv_client_accounts/v1/coverage/all'];
 const other=()=>digest(outside.map(x.db.point)),original=other();
 let journal;
 const storage={getItem:()=>journal??null,setItem:(_,v)=>journal=v,removeItem:()=>{journal=null;}};
 const one=Site.open({...options,clientKey:'demoMain',storage});
 const api=Controller.create(one.port);
 let receipt;
 try{receipt=await api.confirm(await api.preview(api.request(main)));}finally{api.dispose();one.close();}
 a.equal(receipt.status,'committed');
 a.equal(other(),original);
 a.equal(x.db.point(group).cantidadSedes,2);
 const stale=Point.open(options);
 try{a.throws(()=>stale.preview());a.throws(()=>stale.confirm(prior));}finally{stale.close();}
 return {x,options,view,prior,before,receipt,original,other};
}
test('F4 recepción, retiro principal, grupo, anulación y recuperación en orden inverso',async t=>{
 const {x,options,view,prior,before,receipt,original,other}=await start(t);
 const reads=new Set();
 options.storeFactory=(file,base)=>{
  const store=Store.open(file,base);
  const wrap=v=>({...v,read:p=>{
   reads.add(p);
   a.ok(!['sisventas','sv_labor_receipts','sv_permisos','sv_chat_roles','sv_access_resets'].includes(p));
   if(p.startsWith('sisventas/'))a.ok(p.split('/').length>=3);
   return v.read(p);
  }});
  return {...store,snapshot:()=>wrap(store.snapshot()),atomic:fn=>store.atomic(tx=>fn(wrap(tx)))};
 };
 const next=await Chain.renew(options,receipt);
 a.notEqual(next.id,prior.id);
 a.deepEqual([next.counts.clientes,next.counts.domicilios,next.counts.credenciales],[3,2,2]);
 const middle=view();
 a.equal(Object.keys(middle).length,19);
 const writer=Chain.open({...options,checkpoint:p=>{if(p==='committed')throw Error('acuse perdido');}});
 try{
  a.deepEqual(writer.preview(),next);
  a.throws(()=>writer.confirm(prior));
  a.throws(()=>writer.confirm(next),/acuse perdido/);
 }finally{writer.close();}
 for(const p of Object.keys(before))a.equal(x.db.point(p),null,p);
 a.equal(other(),original);
 const count=x.db.count();
 await x.annul();
 a.ok(x.recover('receipt').committed&&x.recover('annul').committed);
 const recovered=await Chain.recover(options,Controller.ticket(receipt),next);
 a.deepEqual(recovered.receipt,receipt);
 a.deepEqual(recovered.beforeGroup,middle);
 a.deepEqual(recovered.beforeSite,before);
 a.equal(x.db.count(),count+1);
 a.equal(x.db.point(group),null);
 t.diagnostic('Puntos distintos de revisión, baja y recuperación '+reads.size);
});

test('F4 revisión vencida por un cambio posterior, incluso si se repone el valor',async t=>{
 const {x,options,receipt,prior}=await start(t);
 await a.rejects(Chain.renew(options,{...receipt,backupHash:'0'.repeat(64)}));
 await a.rejects(Chain.renew({...options,session:()=>({...options.session(),authUid:'otra'})},receipt));
 const before=x.db.count();
 x.db.mutate('sisventas/ventas/nueva',{id:'V2',clienteFbKey:'demoKeep'});
 x.db.mutate('sisventas/ventas/nueva',null);
 await a.rejects(Chain.renew(options,receipt));
 a.equal(x.db.count(),before);
 a.equal(x.db.point(group).cantidadSedes,2);
 a.equal(x.db.point('_local_f4/valid'),false);
 a.equal(JSON.parse(x.db.point('_local_f4/plan/demoSites')).id,prior.id);
});
test('F4 constancia de principal dañada después de renovar impide el segundo commit',async t=>{
 const {x,options,receipt}=await start(t);
 const next=await Chain.renew(options,receipt);
 await a.rejects(Chain.renew(options,receipt));
 const writer=Chain.open(options);
 try{
  const path='_local_f4/site/archives/'+receipt.id;
  const bad=JSON.parse(x.db.point(path));bad.review.target.clientKey='demoSecond';
  x.db.mutate(path,JSON.stringify(bad));
  a.throws(()=>writer.confirm(next));
  a.equal(x.db.one(next.id),null);
  a.equal(x.db.point(group).cantidadSedes,2);
 }finally{writer.close();}
});
test('F4 segunda baja abortada conserva la primera y permite resolver sin repetir',async t=>{
 const {x,options,receipt,view}=await start(t);
 const next=await Chain.renew(options,receipt),middle=view();
 const writer=Chain.open({...options,checkpoint:phase=>{if(phase==='staged')throw Error('interrupción');}});
 try{a.throws(()=>writer.confirm(next),/interrupción/);}finally{writer.close();}
 a.deepEqual(view(),middle);a.equal(x.db.one(next.id),null);
 const again=Chain.open(options);
 try{
  const result=again.confirm(next);
  a.deepEqual(again.confirm(next),result);
  a.deepEqual(again.resolve(next),result);
  a.deepEqual((await Chain.recover(options,receipt,next)).beforeGroup,middle);
  x.db.mutate('sv_access_resets/u/required',true);
  await a.rejects(Chain.recover(options,receipt,next));
 }finally{again.close();}
});

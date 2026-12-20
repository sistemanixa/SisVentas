'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{getEventListeners}=require('node:events');
const {openTrial}=require('../cotizador/claim-sale-read-trial-v4');
const {saleRow}=require('../cotizador/commercial-pages-model');
const api=vm.runInNewContext(fs.readFileSync('test/helpers/claim-sale-view-trial.js','utf8')+';SVClaimSaleViewTrialV4');
function setup(uid='a',role='vendedor'){
 const context={uid,role,base:'demo',session:'one',access:1,revision:4,saleRevision:2,claimRevision:3};
 const sale={fbKey:'s',id:'V1',origen:'reclamo',reclamoKey:'r',reclamoId:'R1',responsableUid:'b',creadorOriginalUid:'a',fecha:'2026-12-19',total:100.07,clienteFbKey:'client',empleadoUid:'tech'};
 const claim={fbKey:'r',id:'R1',ventaFbKey:'s',ventaKey:'s',ventaId:'V1',tecnicoUid:'tech',clienteFbKey:'client'};
 const creation={kind:'sale-created',actorUid:'a',saleKey:'s',saleId:'V1',claimKey:'r',claimId:'R1'};
 const permissions={indiceVersion:2,indiceRevision:4,indiceModulos:{detalle:true,venta:true}};
 const cut={context,claimAuthorized:true,profile:{activo:true,rol:role,uid},reset:{version:1,required:false},permissions,
 sale,claim,creation,summary:saleRow('s',sale,[],{ownerUid:'b'})};
 const events=new EventTarget(),region={isConnected:true,hidden:true,textContent:''},local={...claim};
 let request=0,cuts=0,hook,alter;
 const current=()=>context;
 const service=openTrial({kind:'v4-fictional',current,readCut:async()=>{cuts++;if(hook)hook();return cut}});
 const port={read:async input=>{request++;const wire=structuredClone(input);a.deepEqual(wire,{action:'claim.sale.read',claimKey:'r',saleKey:'s'});const row=await service.read(wire);return alter?alter(row):row}};
 const view=api.create({kind:'v4-fictional',port,current,selected:()=>local,events,region});
 return {view,region,events,context,local,cut,count:()=>[request,cuts],hook:f=>hook=f,change:f=>alter=f};
}
test('Sin puerto no instala ni sustituye el visor habitual',()=>{
 a.equal(api.create(),null);a.throws(()=>api.create({port:{read:a.fail}}));
});
for(const [uid,role] of [['a','vendedor'],['b','administrativo'],['root','admin']])test('Ficha mínima '+role,async()=>{
 const f=setup(uid,role),prior=structuredClone(f.cut),pending=f.view.open();
 a.equal(f.view.open(),pending);a.equal(await pending,true);
 a.equal(f.region.textContent,'Venta V1 · Reclamo R1 · 19/12/2026 · Total $ 100,07');
 a.deepEqual(f.count(),[1,2]);a.deepEqual(f.cut,prior);
 f.events.dispatchEvent(new Event('sisventas:role-changed'));a.equal(f.region.hidden,true);a.equal(f.region.textContent,'');
 a.equal(getEventListeners(f.events,'sisventas:role-changed').length,0);
});
test('Asignado sin titularidad ni creación acreditada no accede',async()=>{
 const f=setup('tech','tecnico');a.equal(await f.view.open(),false);a.equal(f.region.textContent,'Venta de reclamo no disponible.');
 f.view.close();a.equal(f.region.hidden,true);a.deepEqual(f.count(),[1,1]);
});
for(const field of ['revision','claimRevision','saleRevision','role','base','session','uid','access','route','ventaKey','ventaId','conversionId','otKey'])test('Cambio en curso '+field,async()=>{
 const f=setup();f.hook(()=>{const o=['ventaKey','ventaId','conversionId','otKey'].includes(field)?f.local:f.context;o[field]='otro'});
 a.equal(await f.view.open(),false);a.equal(f.region.textContent,'');a.equal(f.region.hidden,true);a.equal(f.count()[0],1);
});
test('Retiro al cambiar de sede y cierre ante baja del anfitrión',async()=>{
 const f=setup();a.equal(await f.view.open(),true);f.local.clienteFbKey='other';f.events.dispatchEvent(new Event('sisventas:data-state-changed'));
 a.equal(f.region.hidden,true);f.view.dispose();a.equal(await f.view.open(),false);a.deepEqual(f.count(),[1,2]);
});
test('Respuesta ampliada o ajena se rechaza, sólo otro gesto reintenta',async()=>{
 const f=setup();for(const extra of [{claimId:'otro'},{saleKey:'otra'},{pagos:[10]},{date:'2026-02-30'}]){
 f.change(row=>({...row,...extra}));a.equal(await f.view.open(),false);a.equal(f.region.textContent,'Venta de reclamo no disponible.')}
 a.deepEqual(f.count(),[4,8]);f.change(null);a.equal(await f.view.open(),true);
});
test('Cerrar y reabrir en pleno acuse no permite que la respuesta anterior reemplace la ficha',async()=>{
 const f=setup();let next;
 f.hook(()=>{f.hook(null);f.view.close();next=f.view.open()});
 a.equal(await f.view.open(),false);a.equal(await next,true);a.deepEqual(f.count(),[2,4]);
 a.match(f.region.textContent,/100,07/);
 a.equal(getEventListeners(f.events,'sisventas:data-state-changed').length,1);
 f.view.dispose();
 for(const e of ['visibilitychange','sisventas:data-state-changed','sisventas:page-changed','sisventas:permissions-changed'])a.equal(getEventListeners(f.events,e).length,0);
});
test('Retirar permiso de detalle en el proveedor impide mostrar importes',async()=>{
 const f=setup();f.cut.permissions.indiceModulos.detalle=false;
 a.equal(await f.view.open(),false);a.equal(f.region.textContent,'Venta de reclamo no disponible.');
});
for(const [uid,role] of [['a','vendedor'],['b','administrativo'],['root','admin']]){
 test('Reclamo de alta sin número conserva vínculo por clave para '+role,async()=>{
  const f=setup(uid,role);
  delete f.local.id;
  delete f.cut.claim.id;
  f.cut.sale.reclamoId=f.cut.creation.claimId='r';
  const prior=structuredClone(f.cut);
  a.equal(await f.view.open(),true);
  a.match(f.region.textContent,/Venta V1 · Reclamo vinculado · /);
  a.deepEqual(f.count(),[1,2]);
  a.deepEqual(f.cut,prior);
 });
}
test('Sin número no se acepta otra clave, otro comprobante ni un identificador vacío',async()=>{
 for(const change of [
  f=>f.cut.sale.reclamoId='other',
  f=>f.cut.creation.claimId='other',
  f=>f.cut.claim.id='',
  f=>f.cut.claim.numero='R2',
  f=>f.cut.claim.ventaKey='other',
  f=>f.cut.sale.reclamoKey='other'
 ]){
  const f=setup();
  delete f.local.id;
  delete f.cut.claim.id;
  f.cut.sale.reclamoId=f.cut.creation.claimId='r';
  change(f);
  a.equal(await f.view.open(),false);
  a.doesNotMatch(f.region.textContent,/V1|100,07/);
 }
});
test('Número presente en lugar del id exige la misma referencia y se retira al cambiar',async()=>{
 const f=setup();
 delete f.local.id;
 delete f.cut.claim.id;
 f.local.numero=f.cut.claim.numero='R1';
 a.equal(await f.view.open(),true);
 a.match(f.region.textContent,/Reclamo R1/);
 f.local.numero='R2';
 f.events.dispatchEvent(new Event('sisventas:data-state-changed'));
 a.equal(f.region.hidden,true);
 a.equal(f.region.textContent,'');
});

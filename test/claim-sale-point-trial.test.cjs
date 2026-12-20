'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {openPointTrial}=require('../cotizador/claim-sale-point-trial-v4');
const {saleRow}=require('../cotizador/commercial-pages-model');
const request={action:'claim.sale.read',claimKey:'r',saleKey:'s'};
const claimPath='sisventas/reclamos/r',salePath='sisventas/ventas/s',summaryPath='sv_commercial_pages/v1/records/sales/s';
const view={saleKey:'s',saleId:'V1',claimKey:'r',claimId:'R1',date:'2026-12-19',totalCents:10000};
function fixture(uid='b',role='vendedor'){
 const live={uid,role,base:'demo',session:'one',access:1,revision:4,saleRevision:2,claimRevision:3};
 const current=()=>structuredClone(live);
 const sale={id:'V1',origen:'reclamo',reclamoKey:'r',reclamoId:'R1',responsableUid:'b',
  creadorOriginalUid:'a',fecha:view.date,total:100,obs:'privado'};
 const claim={id:'R1',ventaFbKey:'s',ventaId:'V1',creadorUid:'third'};
 const permissions={indiceVersion:2,indiceRevision:4,indiceModulos:{detalle:true,venta:true,soporte:true}};
 const data={
  ['sv_chat_roles/'+uid]:{activo:true,rol:role},['sv_access_resets/'+uid]:{version:1,required:false},
  ['sv_permisos/'+role]:permissions,[salePath]:sale,[claimPath]:claim,
  [summaryPath]:saleRow('s',sale,[],{ownerUid:'b'})
 };
 const f={live,data,permissions,claim,sale,paths:[],turn:0,valid:true,authorized:true,claimRevision:3,saleRevision:2};
 async function withSnapshot(context,read){
  const n=++f.turn;
  f.before?.(n);
  const rows=structuredClone(data);
  const point=path=>{
   f.paths.push(path);
   if(!Object.hasOwn(rows,path))throw Error('Fuera del conjunto de prueba');
   return rows[path];
  };
  return read({base:'demo',context:current(),
   readPoint:path=>{if(path===claimPath)throw Error('Se requiere autorización puntual');return point(path);},
   readClaimAsUser:(path,actor)=>({value:point(path),authorized:f.authorized&&path===claimPath&&
    actor.uid===uid&&context.uid===uid,revision:f.claimRevision}),
   revisionOf:path=>path===salePath?f.saleRevision:null,
   isCurrent:()=>{f.after?.(n);return f.valid;}
  });
 }
 f.api=openPointTrial({kind:'v4-fictional',current,withSnapshot});
 return f;
}
async function denied(f,input=request){
 await a.rejects(f.api.read(input),e=>e.code==='SV_CLAIM_SALE_DENIED'&&e.statusCode===403&&!e.message.includes('privado'));
}
test('Responsable y admin, sólo puntos y respuesta mínima',async()=>{
 for(const f of [fixture(),fixture('admin','admin')]){
  a.deepEqual(Object.keys(f.api),['read']);
  a.deepEqual(await f.api.read(request),view);
  a.equal(f.turn,2);
  a.deepEqual(f.paths,Object.keys(f.data).slice(0,3).concat(claimPath,salePath,summaryPath,
   Object.keys(f.data).slice(0,3),claimPath,salePath,summaryPath));
 }
});
for(const [reason,change] of Object.entries({
 soporte:f=>f.permissions.indiceModulos.soporte=false,detalle:f=>f.permissions.indiceModulos.detalle=false,
 bloqueado:f=>f.permissions.bloqueados=['soporte'],reclamo:f=>f.authorized=false,
 alias:f=>f.claim.ventaKey='otra',perfil:f=>f.data['sv_chat_roles/b'].activo=false,
 acceso:f=>f.data['sv_access_resets/b'].required=true,rol:f=>f.live.role='tecnico',
 permisos:f=>f.permissions.indiceRevision++,venta:f=>f.saleRevision++,revision:f=>f.claimRevision++,
 base:f=>f.live.base='otra'
}))test('Antes del original se rechaza '+reason,async()=>{
 const f=fixture();change(f);await denied(f);a.ok(!f.paths.includes(salePath));
});
for(const [name,change] of Object.entries({
 acl:f=>f.authorized=false,revision:f=>f.saleRevision++,vinculo:f=>f.sale.reclamoKey='otro',
 resumen:f=>f.data[summaryPath].ownerUid='anterior',datos:f=>f.sale.obs='otro',
 sesion:f=>f.live.session='otro',cuenta:f=>f.live.uid='otro',base:f=>f.live.base='otra'
}))test('Segundo corte diferente '+name,async()=>{
 const f=fixture();f.before=n=>{if(n===2)change(f);};await denied(f);a.equal(f.turn,2);
});
test('Se descarta el segundo corte invalidado tras leer',async()=>{
 const f=fixture();f.after=n=>{if(n===2)f.valid=false;};await denied(f);a.equal(f.turn,2);
});
test('Nombre, edición, comisión y técnico no son autoría',async()=>{
 const f=fixture('third');Object.assign(f.sale,{creadaPor:'third',editadoPorUid:'third',empleadoUid:'third',tecnicoFbKey:'third'});
 await denied(f);a.ok(!f.paths.includes(summaryPath));
});
test('Sin acciones de otros dominios ni claves múltiples',async()=>{
 const f=fixture();
 for(const action of ['payment.read','sale.edit','sale.list','claim.edit'])await denied(f,{...request,action});
 await denied(f,{...request,saleKey:'s/otra'});a.equal(f.turn,0);
});
test('Rol fuera de política y técnico sin detalle incluso con relación',async()=>{
 const deniedRole=fixture('b','externo'),tech=fixture('b','tecnico');
 tech.permissions.indiceModulos.detalle=false;
 for(const f of [deniedRole,tech]){
  await denied(f);a.ok(!f.paths.includes(claimPath));a.ok(!f.paths.includes(salePath));
 }
});
test('Admin sin autorización puntual o con módulo revocado',async()=>{
 const f=fixture('admin','admin');f.authorized=false;await denied(f);
 f.authorized=true;f.permissions.indiceModulos.soporte=false;await denied(f);
 a.ok(!f.paths.includes(salePath));
});
test('Fallo de fuente antes de la segunda respuesta no reutiliza la primera',async()=>{
 const f=fixture();f.before=n=>{if(n===2)delete f.data[summaryPath];};
 await denied(f);a.equal(f.turn,2);
});
async function created(sinId=false){
 const creator=await require('./helpers/claim-sale-creation-demo.cjs').fixture({sinId});
 await creator.open().create(creator.command);
 a.equal((await creator.verify()).actorUid,'u');
 // El autor se consulta después como vendedor, sin privilegios de admin.
 const f=fixture('u'),state=f.data;
 const evidence='sv_claim_sale_creation/v1/bySale/s',receipt='sv_labor_receipts/'+creator.command.id;
 for(const path of [claimPath,salePath,evidence,receipt])state[path]=structuredClone(creator.b.get(path));
 // Corte posterior a una reasignación ya confirmada, sin alterar el evento de alta.
 state[salePath].responsableUid='b';
 state[summaryPath]=saleRow('s',state[salePath],[],{ownerUid:'b'});
 return {f,evidence,receipt};
}
test('Alta por Guard y lectura puntual tras reasignación con comprobante independiente',async()=>{
 const {f,evidence,receipt}=await created();
 a.deepEqual(await f.api.read(request),view);
 for(const path of [evidence,receipt])a.equal(f.paths.filter(p=>p===path).length,2);
 const saved=structuredClone(f.data);
 for(const change of [
  d=>d[evidence]=null,d=>d[receipt]=null,d=>d[receipt].actorUid='editor',
  d=>d[evidence].base='otra',d=>d[salePath].creadaPorUid='editor',
  d=>d[salePath].conversionId='otro'
 ]){
  Object.assign(f.data,structuredClone(saved));change(f.data);await denied(f);
 }
 Object.assign(f.data,structuredClone(saved));f.turn=0;
 f.before=n=>{if(n===2)f.data[receipt]=null;};await denied(f);a.equal(f.turn,2);
});
test('Creador declarado sin identidad de alta no habilita lectura ni consulta de resumen',async()=>{
 const f=fixture('a');await denied(f);a.ok(!f.paths.includes(summaryPath));
});
test('No acepta referencias cruzadas entre claves del mismo documento',async()=>{
 const f=fixture();f.sale.fbKey='otra';await denied(f);
 delete f.sale.fbKey;f.claim.fbKey='otro';await denied(f);
});
for(const [label,fields,expected] of [
 ['sin número',{},'r'],['sólo número',{numero:'R2'},'R2']
])test('Original sin claves incrustadas '+label,async()=>{
 const f=fixture();delete f.claim.id;Object.assign(f.claim,fields);
 f.sale.reclamoId=expected;
 const before=structuredClone(f.data);
 a.deepEqual(await f.api.read(request),{...view,claimId:expected});
 a.deepEqual(f.data,before);
 f.sale.reclamoId=expected==='r'?'R2':'r';await denied(f);
});
for(const [name,change] of Object.entries({
 empty:f=>f.claim.id='',null:f=>f.claim.numero=null,contradiction:f=>Object.assign(f.claim,{id:'r',numero:'R2'}),
 unrelated:f=>f.sale.reclamoKey='otro',missing:f=>delete f.claim.ventaFbKey,
 mismatched:f=>f.sale.reclamoFbKey='otra',unverified:f=>f.claim.fbKey='otro'
}))test('Sin id no se admite '+name,async()=>{
 const f=fixture();delete f.claim.id;f.sale.reclamoId='r';change(f);await denied(f);
});
test('Reclamo sin id ni numero desde el alta hasta la ficha mínima',async()=>{
 const {f}=await created(true);
 const original=structuredClone(f.data);
 const selected={...original[claimPath],fbKey:'r'};
 a.equal(Object.hasOwn(selected,'id'),false);a.equal(Object.hasOwn(selected,'numero'),false);
 const script=require('node:fs').readFileSync(require.resolve('./helpers/claim-sale-view-trial.js'),'utf8');
 const api=require('node:vm').runInNewContext(script+';SVClaimSaleViewTrialV4');
 const region={isConnected:true,hidden:true,textContent:''};
 const screen=api.create({kind:'v4-fictional',current:()=>f.live,selected:()=>selected,region,
  events:new EventTarget(),port:{read:async input=>{const row=await f.api.read(structuredClone(input));a.equal(row.claimId,'r');return row;}}});
 try{
  a.equal(await screen.open(),true);a.equal(f.turn,2);
  a.equal(region.textContent,'Venta V1 · Reclamo vinculado · 19/12/2026 · Total $ 100,00');
  a.deepEqual(f.data,original);
 }finally{screen.dispose();}
 a.equal(region.textContent,'');
});

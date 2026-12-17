'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {actor,scope,seed,snapshot}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {createPreview}=require('../cotizador/legacy-client-delete-service-v4');
const review={code:'SV_CLIENT_DELETE_REVIEW'},input={clientKey:'old'};
async function setup(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 const live={actor:{...actor},databaseId:scope.databaseId,cutId:scope.cutId,epoch:1};
 const current=()=>live,port=bridge({db,current});
 const state=()=>['originals','derived','requests','receipts'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 return {db,live,port,state,current};
}
test('Agregados de administrador sin originales, sin reserva y sin propuesta reutilizable',async t=>{
 const {port,state}=await setup(t),before=state();
 const h=await port.prepare(input);
 const v=await port.preview(input);
 a.deepEqual(v,{readOnly:true,amountsVerified:true,summary:{ventas:{count:1,arsCents:2500},pagos:{count:1,arsCents:2500}},
  docs:{ordenes_trabajo:1,remitos:0,presupuestos:1,ordenes:0},groups:0,shared:{},ambiguous:{},blocks:[]});
 for(const data of [v,{...input,operationId:h.operationId}])await a.rejects(port.confirm(data),review);
 for(const data of [{...input,actor},{...input,snapshot:{}},{...input,operationId:h.operationId}])await a.rejects(port.preview(data),review);
 a.deepEqual(state(),before);
});
test('Grupo USD compartido sólo informa el importe propio en ARS, sin inferir el monto ajeno',async t=>{
 const {db,port,state}=await setup(t);
 const put=(key,val)=>db.prepare('INSERT OR REPLACE INTO originals VALUES(?,?)').run('sisventas/'+key,JSON.stringify(val));
 put('ventas/secretSale',{clienteKey:'other',total:999});
 put('pagos/p',{ventaKey:'v',moneda:'USD',montoOriginal:1.25,tipoCambio:20,monto:25,grupoPago:'privateGroup'});
 put('pagos/third',{ventaKey:'secretSale',monto:999,grupoPago:'privateGroup'});
 put('cobros_grupos/privateGroup',{pagoKeys:{p:true,third:true},cantidadImputaciones:2,monto:1024});
 const before=state(),v=await port.preview(input);
 a.deepEqual(state(),before);a.deepEqual(v.shared,{grupos:1});a.equal(v.amountsVerified,false);
 a.deepEqual(v.summary.pagos,{count:1,arsCents:2500});
 a.doesNotMatch(JSON.stringify(v),/secretSale|third|privateGroup|999|1024|Otro|other|cliente de prueba/i);
 put('pagos/third',{ventaKey:'secretSale',monto:456,grupoPago:'privateGroup'});
 a.deepEqual(await port.preview(input),v);
 put('pagos/p',{ventaKey:'v',moneda:'USD',monto:1.25,grupoPago:'privateGroup'});
 a.equal((await port.preview(input)).summary.pagos.arsCents,null);
});
for(const change of [x=>x.actor.role='administrativo',x=>x.actor.canDeleteClient=false,x=>x.actor.impersonating=true,
 x=>x.actor.permissionRevision++,x=>x.actor.uid='other',x=>x.epoch++,x=>x.cutId='new',x=>x.databaseId='other']){
 test('Retiro definitivo durante consulta: '+change,async t=>{
  const {port,state,live}=await setup(t),before=state(),original=structuredClone(live);
  const pending=port.preview(input);change(live);await a.rejects(pending,review);
  Object.assign(live,original);await a.rejects(port.preview(input),review);a.deepEqual(state(),before);
 });
}
test('Sin autorización no se lee. Otro corte o error privado no devuelve resultados',async t=>{
 const {db,current,live}=await setup(t);let reads=0;
 const inspect=({roots})=>{reads++;return {...snapshot(db,roots).snapshot,cutId:'oldCut'};};
 const preview=createPreview({current,inspect});
 await a.rejects(preview(input),review);a.equal(reads,1);
 await a.rejects(createPreview({current,inspect(){throw Error('private-data');}})(input),e=>e.code===review.code&&!e.message.includes('private-data'));
 live.actor.canDeleteClient=false;await a.rejects(preview(input),review);a.equal(reads,1);
});

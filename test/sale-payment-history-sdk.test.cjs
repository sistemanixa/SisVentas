'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../js/core/sale-payment-history.v1.js');
function setup(){
 const app={},detail={style:{}},record={fbKey:'s',id:'V-demo',responsableUid:'u',creadorOriginalUid:'u',conversionId:'cycle',total:100,totalPagado:20};
 const marker={complete:true,saleId:record.id,conversionId:'cycle',revision:1,generation:'g'};
 const history={schema:1,complete:true,source:'global',count:2,paidAmount:20,payments:[{fbKey:'a',monto:20,hasReceipt:true},{fbKey:'b',monto:80,anulado:true,hasReceipt:false}]};
 const row={...marker,schema:1,saleKey:'s',paymentHistory:history},calls=[],base='sv_sale_payment_history/v1/';
 const data={[base+'records/s']:row,'sisventas/ventas/s':record,[base+'current/s']:marker};
 const env={SVSalePaymentHistorySDK:true,fbDB:{app},fbAuth:{app,currentUser:{uid:'u'}},currentRole:'vendedor',currentUserUid:'u',
 PERMISOS_ROLES:{vendedor:{indiceRevision:3}},permisoModulo:()=>true,location:{hash:'#/detalle'},_ventaDetalleActual:record,
 document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>detail}),
 fbRef:(db,path)=>path,fbGet:async path=>{calls.push(path);return{val:()=>structuredClone(data[path])}},
 SVCommercialOwnership:{request(){calls.push('http');throw Error('unexpected')}}};
 return {api:create(env),calls,env,record,row,history,marker,data};
}
for(const mode of ['global','embedded','legacy','empty'])test('SDK opening '+mode,async()=>{
 const {api,env,history,record,calls,data}=setup();
 if(mode==='embedded'){history.source=mode;delete history.payments[0].fbKey;}
 if(mode==='legacy'||mode==='empty'){history.source=mode==='empty'?'global':mode;history.count=0;delete history.payments;if(mode==='empty')history.paidAmount=record.totalPagado=0;}
 env._ventaDetalleActual=null;
 const opening=api.opening(()=>true),sale=await opening.read('s');opening.commit(sale);env._ventaDetalleActual=sale;
 const result=await api.ensure(sale);assert.equal(result.status,'ready');assert.equal(result.paidAmount,history.paidAmount);
 assert.deepEqual(result.payments,history.payments||[]);assert.deepEqual(calls,Object.keys(data));api.dispose();
});
for(const [name,change] of Object.entries({
 wrongBalance:f=>f.history.paidAmount=0,conflict:f=>f.marker.revision++,rotation:f=>f.marker.generation='changed',incomplete:f=>f.row.complete=false,
 missing:f=>delete f.history.payments,cycle:f=>f.record.conversionId='new',sale:f=>f.record.id='other',
 denied:f=>f.env.fbGet=async()=>{throw Error('denied')},offline:f=>f.env.navigator={onLine:false},
 other:f=>f.record.responsableUid='somebody',duplicate:f=>f.history.payments[1].fbKey='a',
 revoked:f=>{const get=f.env.fbGet;f.env.fbGet=async p=>{const value=await get(p);f.env.PERMISOS_ROLES.vendedor.indiceRevision++;return value}}
}))test('SDK rejects '+name,async()=>{
 const f=setup();change(f);await f.api.ensure(f.record);const s=f.api.state(f.record);
 assert.notEqual(s.status,'ready');assert.equal(s.payments,null);assert.ok(!f.calls.includes('http'));f.api.dispose();
});
for(const [name,mutate] of Object.entries({
 cycle:f=>f.record.conversionId='otra',identity:f=>f.record.id='otra',revision:f=>f.record._svReadRevision=9,
 person:f=>f.record.responsableUid='otra',permission:f=>f.env.permisoModulo=m=>m==='venta',
 source:f=>f.env.SVSalePaymentHistorySDK=false,offline:f=>f.env.navigator={onLine:false}
}))test('SDK retira historial ya mostrado por '+name,async()=>{
 const f=setup();await f.api.ensure(f.record);assert.equal(f.api.state(f.record).status,'ready');
 mutate(f);assert.equal(f.api.state(f.record).payments,null);f.api.dispose();
});
test('SDK rechaza otra conversión recibida para la misma clave',async()=>{
 const f=setup();
 f.data['sisventas/ventas/s']={...f.record,conversionId:'nueva'};
 f.marker.conversionId=f.row.conversionId='nueva';
 assert.equal((await f.api.ensure(f.record)).status,'error');f.api.dispose();
});
test('SDK rechaza identidad histórica ambigua',async()=>{
 const f=setup();for(const x of [f.marker,f.row,f.record])x.conversionId='';
 assert.equal((await f.api.ensure(f.record)).status,'error');f.api.dispose();
});
test('SDK una autorización retirada no revive la respuesta anterior',async()=>{
 const f=setup();await f.api.ensure(f.record);
 f.env.permisoModulo=()=>false;assert.equal(f.api.state(f.record).payments,null);
 f.env.permisoModulo=()=>true;assert.equal(f.api.state(f.record).payments,null);
 f.marker.revision++;assert.equal((await f.api.ensure(f.record)).status,'error');
 assert.equal(f.calls.length,6);f.api.dispose();
});
for(const amount of [true,' ',[],{}])test('SDK saldo histórico inválido '+JSON.stringify(amount),async()=>{
 const f=setup();f.history.source='legacy';f.history.count=0;delete f.history.payments;
 f.record.totalPagado=amount;f.history.paidAmount=Number(amount)||0;
 assert.equal((await f.api.ensure(f.record)).status,'error');f.api.dispose();
});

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

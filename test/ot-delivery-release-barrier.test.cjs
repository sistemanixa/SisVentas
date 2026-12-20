'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {fixture}=require('./helpers/ot-material-state-fixture.cjs');
const {createOTLifecycle}=require('../cotizador/ot-lifecycle');
const {digest}=require('../cotizador/labor-guard');
const {createLaborWriteGateway}=require('../cotizador/labor-write-gateway');
const query={kind:'delivery',otKey:'ot'};
function strict(f){
 return createOTLifecycle({db:{ref:path=>({get:async()=>({val:()=>f.get(path)})})},
  store:f.store,guard:f.guard,commercialPages:true,enabled:true,requireDeliveryStockProof:true});
}
async function prepared(f,api){
 const info=await api.available(f.identity,query);
 return {...f.body(),stockProof:{0:info.stockProof[0]}};
}
test('servicio sin exigencia conserva V3 sin marcador',async()=>{
 const f=await fixture();
 delete f.state.sv_labor_config.otDeliveryStockVersion;
 a.equal((await f.api.execute(f.identity,f.body())).committed,true);
 a.equal(f.commits.length,1);
});
for(const version of [undefined,'1',2])test('corte estricto rechaza marcador '+typeof version+' antes de iniciar',async()=>{
 const f=await fixture(),api=strict(f);
 const original=structuredClone(f.state.sisventas);
 if(version===undefined)delete f.state.sv_labor_config.otDeliveryStockVersion;
 else f.state.sv_labor_config.otDeliveryStockVersion=version;
 await a.rejects(api.available(f.identity,query),{statusCode:503,code:'SV_OT_DELIVERY_NOT_READY'});
 await a.rejects(api.execute(f.identity,f.body()),{statusCode:503,svLaborAttempted:false});
 a.deepEqual(f.state.sisventas,original);
 a.equal(f.commits.length,0);
});
test('corte estricto exige prueba y conserva el acuse tras retirar marcador',async()=>{
 const f=await fixture(),api=strict(f);
 f.state.sv_labor_config.otDeliveryStockVersion=1;
 await a.rejects(api.execute(f.identity,f.body()),{code:'SV_OT_DELIVERY_CONFLICT',svLaborAttempted:false});
 a.equal(f.commits.length,0);
 const body=await prepared(f,api);
 a.equal((await api.execute(f.identity,body)).committed,true);
 delete f.state.sv_labor_config.otDeliveryStockVersion;
 const gateway=createLaborWriteGateway({guard:f.guard,store:f.store,enabled:true});
 const result=await gateway.resolve(f.identity,{id:body.id,digest:digest(body)});
 a.equal(result.status,'confirmed');
 a.equal(f.commits.length,1);
});
test('retiro de marcador bajo guarda antes de aplicar conserva originales',async()=>{
 const f=await fixture(),api=strict(f);
 f.state.sv_labor_config.otDeliveryStockVersion=1;
 const body=await prepared(f,api),before=structuredClone(f.state.sisventas);
 let reads=0;
 f.onRead(path=>{
  if(path==='sv_labor_config'&&++reads===3)delete f.state.sv_labor_config.otDeliveryStockVersion;
 });
 await a.rejects(api.execute(f.identity,body),{code:'SV_OT_DELIVERY_NOT_READY'});
 a.ok(reads>=3);
 a.equal(f.commits.length,0);
 a.deepEqual(f.state.sisventas,before);
});

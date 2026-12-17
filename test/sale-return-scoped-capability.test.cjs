'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {boot}=require('./helpers/ot-delete-stock-index-http.cjs');
const Client=require('../js/core/sale-return-capability.v1');
const {load}=require('./helpers/app-functions.cjs');
const url='/laboral/capacidades',accept='application/vnd.sisventas.sale-return.v1+json, application/json';
async function fixture(allowed=true,enabled=true){
 const calls={auth:0,order:0};
 const b=await boot({capTest:{env:{K_REVISION:'fixture',SALE_RETURN_ECONOMICS_READY:String(enabled),SALE_RETURN_RULES_DIGEST:'a'.repeat(64)},
  authorize:async()=>{calls.auth++;if(!allowed)throw Object.assign(Error('denied'),{statusCode:403});return {uid:'fixture'};},
  order:async()=>{calls.order++;return false;}
 }});
 return {...b,calls,stats:b.f.backend.transportStats};
}
test('full and scoped responses give identical fresh sale-return decisions without OT or order probes',async()=>{
 for(const enabled of [true,false]){
  const old=await fixture(true,enabled),fresh=await fixture(true,enabled);
  const a=await old.request(url),b=await fresh.request(url,{},'POST',{accept});
  console.log(JSON.stringify({enabled,full:old.stats,scoped:fresh.stats,fullBody:Buffer.byteLength(JSON.stringify(a.body)),scopeBody:Buffer.byteLength(JSON.stringify(b.body))}));
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.deepEqual(b.body,{ok:true,saleReturn:a.body.saleReturn,revision:a.body.revision});
  assert.equal(b.headers['Cache-Control'],'private, no-store');
  assert.equal(a.body.otDeletePrepared.enabled,true);assert.ok(old.stats.gets>0);
  assert.equal(fresh.stats.gets,0);assert.equal(fresh.stats.businessCommits,0);
  assert.deepEqual(old.calls,{auth:1,order:1});assert.deepEqual(fresh.calls,{auth:1,order:0});
  if(enabled)assert.equal(Client.validate(b.body).originalBudget,true);
  else assert.throws(()=>Client.validate(b.body),{code:'SV_SALE_RETURN_UPDATE_REQUIRED'});
  assert.equal((await fresh.request(url,{},'POST',{accept:'application/json'})).body.otDeletePrepared.enabled,true);
  assert.deepEqual(fresh.calls,{auth:2,order:1});
 }
});
test('scope never bypasses authority or request shape',async()=>{
 const denied=await fixture(false),invalid=await fixture();
 assert.equal((await denied.request(url,{},'POST',{accept})).status,403);
 assert.equal((await invalid.request(url,{saleReturn:true},'POST',{accept})).status,400);
 assert.equal(denied.calls.auth,1);assert.equal(invalid.calls.auth,1);
});
test('actual return caller requests scoped capability and refuses a changed session before reservation',async()=>{
 const b=await fixture(),calls=[],actor={uid:'a'};
 const own={captureWriteContext:()=>({...actor}),isWriteContext:x=>x.uid===actor.uid};
 const ctx=load({window:{tienePermiso:()=>true,fbDB:{},SVCommercialOwnership:own,SVSaleReturnCapability:Client,
  SVLaborWrites:{atomic:async()=>calls.push('write')},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},
  SVServiceAuth:{headers:async base=>({...base,Authorization:'Bearer fictional-token'})},
  fetch:async(path,options)=>{
   calls.push([path,options.method,options.headers.Accept,options.body,options.cache]);
   const response=await b.request(url,{},'POST',{accept:options.headers.Accept});
   return {ok:true,json:async()=>{actor.uid='b';return response.body;}};
  }},console:{warn(){}},_svResolverVentaRegistro:()=>({fbKey:'sale-ficticia'}),svConfirm:async()=>true,
  reservarSiguientePptoId:async()=>calls.push('reserve'),notify:()=>calls.push('notice')},['_svCargaOperacion_moverVentaAPresupuesto']);
 await ctx._svCargaOperacion_moverVentaAPresupuesto('sale-ficticia');
 assert.deepEqual(calls,[['https://fixture.invalid'+url,'POST',accept,'{}','no-store'],'notice']);
 assert.equal(b.stats.gets,0);assert.equal(b.calls.auth,1);
});

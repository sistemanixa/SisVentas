'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const crypto=require('node:crypto');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const H=require(path.join(root,'test/helpers/purchase-native-runtime.cjs'));
const Raw=require(path.join(root,'test/helpers/purchase-raw-loader.cjs'));

module.exports=async function assertOldWriterDenied(f,oldRoot){
 const {native}=f,old=Raw.create(oldRoot);
 assert.notEqual(old.root,f.raw.root,'Se necesita el backend histórico genuino');
 assert.equal(fs.existsSync(path.join(old.root,'purchase-exterior-source-shape-authority.js')),false);
 const origin=new URL(native.base).origin;
 assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
 const attempts=[];
 async function fetchImpl(input,options={}){
  const url=new URL(input);
  assert.equal(url.origin,origin,'El backend histórico sólo puede acceder al emulador');
  const encoded=url.searchParams.get('auth_variable_override'),headers=new Headers(options.headers);
  let identity;
  if(encoded){
   identity=JSON.parse(encoded);
   const base64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
   const issuedAt=Math.floor(Date.now()/1000);
   url.searchParams.delete('auth_variable_override');
   url.searchParams.set('auth',base64({alg:'none',typ:'JWT'})+'.'+base64({
    iss:'https://securetoken.google.com/'+native.ns,aud:native.ns,sub:identity.uid,user_id:identity.uid,
    iat:issuedAt,exp:issuedAt+300,...identity.token,firebase:{sign_in_provider:'custom'}
   })+'.');
   headers.delete('Authorization');
  }
  const response=await fetch(url,{...options,headers});
  if(options.method==='PATCH')attempts.push({identity,status:response.status,patch:JSON.parse(options.body)});
  return response;
 }
 const legacy=old.require('./labor-runtime').createLaborRuntime({
  db:{},databaseURL:native.base+'/?ns='+native.ns,accessToken:async()=>'owner',fetchImpl,
  enabled:true,operationalSummaries:true,commercialPages:true,clientAccounts:true,clientHistory:false,
  saleFinancialDependencies:false,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true,
  dashboardActivity:false,dashboardBudgets:false,dashboardPolicyRenewal:false,deliveryEnvironment:{},deleteEnvironment:{}
 });
 const gateway=old.require('./labor-write-gateway').createLaborWriteGateway({
  db:{ref:key=>({async get(){const value=await native.get(key);return {val:()=>value};}})},
  guard:legacy.guard,store:legacy.store,enabled:true,purchaseCommercialWrites:true
 });
 const sale='sisventas/ventas/sale',list='sisventas/listas_materiales/list';
 const Shape=f.raw.require('./purchase-exterior-source-shape');
 const shapePath=Shape.recordPath(sale),shape=await native.get(shapePath);
 assert.deepEqual(shape,Shape.image(sale,await native.get(sale)));
 assert.ok(Number.isSafeInteger(shape.canonicalCostMicro));
 const originalList=await native.get(list);
 const uid='fixture_admin',opId='legacy_source_shape_denial_fixture';
 const before=await Promise.all(['sisventas','sv_sale_delete_relations',shapePath].map(key=>native.get(key)));
 const body={id:opId,kind:'atomic',path:'',
  value:{[list+'/numero']:'LM-20202',[shapePath]:{...shape,canonicalCostMicro:shape.canonicalCostMicro+1}},
  expectedHashes:{[list]:old.require('./labor-guard').digest(originalList)}};
 await assert.rejects(gateway.write({uid,claims:{uid}},body),
  {code:'SV_LABOR_COMMIT_UNCONFIRMED',statusCode:409});
 const attempted=attempts.filter(item=>Object.hasOwn(item.patch,shapePath)||
  Object.hasOwn(item.patch,shapePath+'/canonicalCostMicro'));
 assert.equal(attempted.length,1,'La escritura debe alcanzar Firebase, sin rechazo previo');
 const {patch,status,identity}=attempted[0];
 assert.ok(status===401||status===403,'Firebase debe rechazar el PATCH');
 assert.equal(identity.uid,uid);
 assert.equal(identity.token.opId,opId);
 assert.equal(identity.token.mode,'commit');
 assert.equal(identity.token.svSaleDeleteRelationsWriterVersion,1);
 assert.equal(Object.hasOwn(identity.token,'svPurchaseCommercialSourceShapeWriterVersion'),false);
 assert.equal(patch[list+'/numero']??patch[list]?.numero,'LM-20202');
 assert.equal(patch[shapePath]?.canonicalCostMicro??patch[shapePath+'/canonicalCostMicro'],shape.canonicalCostMicro+1);
 assert.ok(Object.keys(patch).some(key=>key.startsWith('sv_sale_delete_relations/v1/')));
 assert.deepEqual(await Promise.all(['sisventas','sv_sale_delete_relations',shapePath].map(key=>native.get(key))),before);
 assert.equal(await native.get('sv_labor_receipts/'+opId),null);
};

if(require.main===module){
 const runtime=H.prerequisites(),oldRoot=process.env.SV_PURCHASE_LEGACY_BACKEND_ROOT;
 const rulesSha=process.env.SV_PURCHASE_RULES_SHA256;
 if(!oldRoot||!fs.existsSync(oldRoot))runtime.missing.push('SV_PURCHASE_LEGACY_BACKEND_ROOT requerido');
 if(!/^[a-f0-9]{64}$/.test(rulesSha||''))runtime.missing.push('SV_PURCHASE_RULES_SHA256 requerido');
 test('Firebase rechaza un SourceShape inválido del backend histórico sin guardar la lista',
  {timeout:240000,skip:runtime.missing.join('; ')||false},async t=>{
   assert.equal(crypto.createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex'),rulesSha);
   const originals=require(path.join(root,'test/helpers/purchase-preparation-native-data.cjs'))(false);
   const fixture=await H.create({runtime,originals});
   try{
    const {native}=fixture,sale='sisventas/ventas/sale';
    const Shape=fixture.raw.require('./purchase-exterior-source-shape');
    const image=Shape.image(sale,await native.get(sale));assert.ok(image);
    assert.equal((await native.request('sv_purchase_protocol/config/exteriorDirectSchema','PUT',1)).status,200);
    assert.equal((await native.request(Shape.recordPath(sale),'PUT',image)).status,200);
    await module.exports(fixture,oldRoot);
   }finally{t.diagnostic(JSON.stringify(await fixture.close()));}
  });
}
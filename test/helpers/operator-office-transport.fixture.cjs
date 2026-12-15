'use strict';
const path=require('node:path'),Index=require('../../js/core/permission-index'),Office=require('../../cotizador/office-stock');
const {normalizeWithEditor}=require('../../scripts/lib/v4-role-editor-fixture.cjs');
async function createOfficeFixture(local,{office=true,sourceRoot=path.resolve(__dirname,'../..')}={}){
 const original=structuredClone(local.backend.get('sv_permisos'));
 const checks=[...Index.modules,'stockoficina'].map(mod=>({dataset:{rol:'admin',mod},checked:mod==='stockoficina'?office:original.admin.indiceModulos?.[mod]===true}));
 const proposal=await normalizeWithEditor(sourceRoot,original,checks);
 // Only fixture metadata; no Roles writer, business mutation or authority bypass.
 local.backend.state.sv_permisos=structuredClone(proposal);
 local.backend.state.sv_operational_read_config={schema:1,ready:true};
 local.backend.state.sv_labor_config.officeStockVersion=1;
 const reads=[],api=Office.create({enabled:true,store:{read:async p=>{reads.push(p);return local.backend.store.read(p);}},queryPage:async()=>{throw Error('Unexpected catalog query in empty Office fixture');}});
 async function handle({method,path:requestPath,headers={},body={}}){
  if(method!=='POST')return{status:405,body:{ok:false,svLaborAttempted:false,mensaje:'Fixture sólo permite POST de lectura'}};
  const methodName={'/stock-oficina/listar':'list','/stock-oficina/detalle':'detail'}[requestPath];
  if(!methodName)return{status:405,body:{ok:false,svLaborAttempted:false,mensaje:'Escritura no habilitada en este recorrido'}};
  try{const actor=await local.backend.gateway.authorize({method,url:requestPath,headers});return{status:200,body:{ok:true,...await api[methodName](actor,body)}};}
  catch(error){return{status:error.statusCode||500,body:{ok:false,code:error.code,mensaje:error.message,svLaborAttempted:false}};}
 }
 function startup(text){const needle='aplicarPermisosRolesGuardados('+JSON.stringify(original)+')';if(text.split(needle).length!==2)throw Error('Missing exact original Roles setup');return text.replace(needle,'aplicarPermisosRolesGuardados('+JSON.stringify(proposal)+')');}
 return{original,proposal,reads,handle,startup};
}
async function installOfficeFixture(page,local,options){
 const f=await createOfficeFixture(local,options);
 await page.route('**/fixture-start.js',async route=>{const response=await route.fetch();await route.fulfill({response,body:f.startup(await response.text())});});
 await page.route('**/stock-oficina/**',async route=>{const request=route.request();let body={};try{body=request.postDataJSON()||{};}catch{}const result=await f.handle({method:request.method(),path:new URL(request.url()).pathname,headers:request.headers(),body});await route.fulfill({status:result.status,contentType:'application/json',body:JSON.stringify(result.body)});});
 return f;
}
module.exports={createOfficeFixture,installOfficeFixture};

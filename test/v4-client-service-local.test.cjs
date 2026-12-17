'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {exercise,scenarios,sha}=require('./helpers/client-contract-local.cjs');
for(const mode of scenarios)test('Clientes · contrato HTTP interceptado '+mode,async()=>{
 const result=await exercise(mode);
 if(mode==='domicilio'){
  a.equal(result.blocked,true);a.deepEqual(result.targets,[]);
  a.equal(Object.keys(result.plan).length,17);
  const id=result.plan['sisventas/ordenes_trabajo/o/_svOTFieldsOperation'];
  a.equal(result.plan['sv_ot_fields_audit/o/'+id].uid,'u');return;
 }
 const {source,expected,targets}=result;a.equal(expected.length,3);
 for(const path of source){
  a.ok(targets.includes(path));
  a.ok(expected.some(base=>path===base||path.startsWith(base+'/')));
  a.doesNotMatch(path,/\/(activo|activoRevision)$/);
 }
 a.ok(targets.includes('sv_labor_guard'));
 a.equal(targets.filter(p=>p.startsWith('sv_labor_receipts/')).length,1);
 if(['alta','sede'].includes(mode)){
  a.ok(targets.includes('sv_client_accounts/v1/directory/clients/n1'));
  a.ok(targets.includes('sv_client_accounts/v1/directory/index/n1'));
 }
 if(mode==='personalizada')a.ok(!targets.some(k=>k.includes('ordenes_trabajo')));
});
test('Clientes · el arnés de Seguridad no admite otro conjunto ni destino externo',async()=>{
 const sdk=require('./helpers/client-contract-sdk.cjs');
 await a.rejects(sdk({rulesHash:'incorrecta'}),{code:'ERR_ASSERTION'});
 await a.rejects(sdk({rulesHash:sha,em:{base:'https://fixture.invalid'}}),{code:'ERR_ASSERTION'});
});

'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/ot-lifecycle-fixture.cjs');
const {digest}=require('../cotizador/labor-guard');
for(const value of ['con_obs','con_observaciones','no_conforme'])test('close accepts '+value+' with immutable request and one receipt',async()=>{
 const f=fixture();
 const command=f.body('close',{conformidadCliente:value,observacionesCierre:'Detalle ficticio'});
 const original=structuredClone(command),stock=f.get('sisventas/inventario_operativo'),payments=f.get('sisventas/pagos');
 f.failAfterCommit();
 await a.rejects(f.api.execute(f.identity,command),/Respuesta perdida/);
 const result=await f.api.execute(f.identity,command);
 a.deepEqual(command,original);
 a.equal(result.ot.conformidadCliente,value==='con_obs'?'con_observaciones':value);
 a.equal(result.ot.estado,'con_observaciones');
 a.equal(result.ot.cierreConObservaciones,true);
 a.equal(result.saleStatus.estadoInst,'en_instalacion');
 a.equal(f.get('sv_labor_receipts/'+command.id).digest,digest(original));
 a.deepEqual(f.get('sisventas/pagos'),payments);
 a.deepEqual(f.get('sisventas/inventario_operativo'),stock);
 a.equal(f.commits.length,1);
});
for(const value of ['con_obs_extra','CON_OBS','con obs','',true])test('close rejects invalid choice '+JSON.stringify(value),async()=>{
 const f=fixture(),before=f.get('sisventas');
 await a.rejects(f.api.execute(f.identity,f.body('close',{conformidadCliente:value})),{statusCode:409});
 a.deepEqual(f.get('sisventas'),before);
 a.equal(f.commits.length,0);
});

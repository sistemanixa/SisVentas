'use strict';const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');const root=path.resolve(process.env.SV_V4_SOURCE_ROOT||path.join(__dirname,'..')),Index=require(path.join(root,'js/core/permission-index')),Office=require(path.join(root,'cotizador/office-stock')),{normalizeWithEditor}=require('../scripts/lib/v4-role-editor-fixture.cjs');
function original(){return Index.build({admin:{bloqueados:[],permitidos:[],acciones:{}}});}
function service(cfg){const values={'sv_labor_config/officeStockVersion':1,sv_operational_read_config:{schema:1,ready:true},'sv_chat_roles/u':{rol:'admin',activo:true},'sv_permisos/admin':cfg,'sisventas/compras_resumen/inventario_operativo':{}},reads=[];return {api:Office.create({enabled:true,store:{read:async p=>{reads.push(p);return structuredClone(values[p]??null);}},guard:{},authorize:async()=>{throw Error('No autorización simulada de escritura');}}),reads};}
const actor={uid:'u',claims:{uid:'u'}},checks=checked=>[{dataset:{rol:'admin',mod:'productos'},checked:true},{dataset:{rol:'admin',mod:'stockoficina'},checked}];
test('índice default sin stockoficina conserva403 del servicio genuino',async()=>{const before=original(),f=service(before.admin);await assert.rejects(f.api.list(actor,{}),e=>e.statusCode===403);assert.equal(Object.hasOwn(before.admin.indiceModulos,'stockoficina'),false);});
test('propuesta del editor real con stockoficina marcado admite lectura sin guardar Roles',async()=>{const before=original(),copy=structuredClone(before),after=await normalizeWithEditor(root,before,checks(true));assert.deepEqual(before,copy);assert.equal(after.admin.indiceModulos.stockoficina,true);assert.ok(after.admin.permitidos.includes('stockoficina'));assert.equal(after.admin.indiceRevision,before.admin.indiceRevision+1);const f=service(after.admin),result=await f.api.list(actor,{});assert.ok(Array.isArray(result.rows));assert.equal(result.rows.length,0);assert.ok(f.reads.includes('sisventas/compras_resumen/inventario_operativo'));});
test('el mismo editor con stockoficina desmarcado conserva403',async()=>{const after=await normalizeWithEditor(root,original(),checks(false));assert.equal(after.admin.indiceModulos.stockoficina,false);await assert.rejects(service(after.admin).api.list(actor,{}),e=>e.statusCode===403);});
test('diagnóstico reusable de cobertura diferencia las tres configuraciones sin mutar Roles',async()=>{const roles=original(),before=structuredClone(roles),{diagnose}=require('../scripts/lib/v4-office-role-diagnostics.cjs'),values={'sv_labor_config/officeStockVersion':1,sv_operational_read_config:{schema:1,ready:true},'sv_chat_roles/u':{rol:'admin',activo:true},'sisventas/compras_resumen/inventario_operativo':{}};const output=await diagnose({sourceRoot:root,roles,read:async p=>structuredClone(values[p]??null)});assert.deepEqual(output.results.map(r=>[r.name,r.status]),[['stored-fixture',403],['editor-checked',200],['editor-unchecked',403]]);assert.deepEqual(roles,before);});
test('La pantalla exige los mismos permisos de Oficina y Productos que el servicio',async()=>{
 const cfg=await normalizeWithEditor(root,original(),checks(true));
 const app={currentRole:'admin',PERMISOS_ROLES:cfg,SVOfficeStockAdapter:{}};
 app.window=app;
 require('./helpers/app-functions.cjs').load(app,['permisoModulo']);
 const visible=()=>app.permisoModulo('stockoficina');
 assert.equal(visible(),true);
 app._impersonacionOriginal={};assert.equal(visible(),false);
 app._impersonacionOriginal=null;
 for(const entry of [original().admin,{...cfg.admin,acciones:{stock:{ajustar:false}}},
  {...cfg.admin,indiceModulos:{stockoficina:true}},{...cfg.admin,bloqueados:['stockoficina']},
  {...cfg.admin,bloqueados:['productos']}]){
  app.PERMISOS_ROLES={admin:entry};
  assert.equal(visible(),false);
  await assert.rejects(service(entry).api.list(actor,{}),e=>e.statusCode===403);
 }
});

test('V4-44 el mismo servicio exige la revisión vigente tras retirar Oficina y volver a concederla',async()=>{
 const app={currentRole:'admin',PERMISOS_ROLES:original(),SVOfficeStockAdapter:{}};
 app.window=app;
 require('./helpers/app-functions.cjs').load(app,['permisoModulo']);
 const current={},f=service(current);
 const path='sisventas/compras_resumen/inventario_operativo';
 for(const checked of [true,false,true]){
  const previous=app.PERMISOS_ROLES;
  const next=await normalizeWithEditor(root,previous,checks(checked));
  assert.equal(next.admin.indiceRevision,previous.admin.indiceRevision+1);
  for(const key of Object.keys(current))delete current[key];
  Object.assign(current,structuredClone(next.admin));
  app.PERMISOS_ROLES=next;
  assert.equal(app.permisoModulo('stockoficina'),checked);
  const offset=f.reads.length;
  if(checked)assert.deepEqual((await f.api.list(actor,{})).rows,[]);
  else await assert.rejects(f.api.list(actor,{}),e=>e.statusCode===403);
  assert.equal(f.reads.slice(offset).includes(path),checked);
 }
});

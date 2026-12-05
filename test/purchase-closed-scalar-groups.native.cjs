'use strict';
// Admission tests with privileged, fictitious approvals. Business calculations
// and projection are covered independently by the real-planner pipeline.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),N=require('./helpers/ot-fields-native-rules-fixture.cjs'),Graph=require('../cotizador/sale-delete-target-index');
const runtime=N.prerequisites();runtime.rulesBase=process.env.SV_PURCHASE_COMPLETE_RULES;runtime.missing=runtime.missing.filter(x=>!x.startsWith('SV_OT_FIELDS_RULES_BASE='));if(!runtime.rulesBase||!fs.existsSync(runtime.rulesBase))runtime.missing.push('SV_PURCHASE_COMPLETE_RULES requerido');
const dep=require('node:module').createRequire('C:/SisVentas/tmp/firebase-security-tools/package.json'),App=dep('firebase/app'),DB=dep('firebase/database');
function put(root,p,v){let n=root;const parts=p.split('/');for(const k of parts.slice(0,-1)){if(!Object.hasOwn(n,k))Object.defineProperty(n,k,{value:{},writable:true,enumerable:true,configurable:true});n=n[k];}if(v===null)delete n[parts.at(-1)];else Object.defineProperty(n,parts.at(-1),{value:structuredClone(v),writable:true,enumerable:true,configurable:true});}
const get=(root,p)=>p.split('/').reduce((v,k)=>v?.[k],root)??null;
test('closed scalar groups preserve exact paths, types and deletion boundaries',{timeout:180000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
 const f=JSON.parse(fs.readFileSync(path.join(__dirname,'helpers/purchase-approved-v3.fixture.json'))),op=f.approval.operationId,uid=f.approval.actorUid;
 const native=await N.create({sourceRoot:path.resolve(__dirname,'..'),state:{},runtime,exactRules:true}),app=App.initializeApp({projectId:native.ns,databaseURL:'https://'+native.ns+'.firebaseio.com'},'closed-groups-'+Date.now()),db=DB.getDatabase(app);DB.connectDatabaseEmulator(db,'127.0.0.1',Number(new URL(native.base).port),{mockUserToken:{sub:uid,user_id:uid}});
 async function attempt({field,value,before,side,allow,mutate,source='sisventas/listas_materiales/list'}){
  const s={...structuredClone(f.state),sv_labor_config:{schema:1,ready:true},sv_chat_roles:{[uid]:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true,productos:true,venta:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_approvals:{[op]:structuredClone(f.approval)}};
  const a=s.sv_purchase_approvals[op],patch=structuredClone(f.patch),targetPath=source+'/'+field;
  if(before!==undefined)put(s,targetPath,before);a.createdAt=Date.now();a.expiresAt=a.createdAt+60000;
  mutate?.(s,a,patch);
  const slot=String(a.targets.length),target={path:targetPath,present:value!==null,previousSlot:a.lastTargetSlot,...(value===null?{}:{value})};a.targets.push(target);a.lastTargetSlot=slot;put(a.targetsByPath,targetPath,{slot,present:target.present,...(target.present?{value}:{} )});patch['sv_purchase_receipts/'+op].proofs.targets[slot]=true;patch[targetPath]=value;
  const record=a.records.find(r=>r.path===source),image=Graph.image(record.path,get(s,record.path));s.sv_sale_delete_relations.v1.records[record.graphKey]=image;record.beforeSourceHash=image.sourceHash;patch['sv_purchase_changes/'+op].records[a.records.indexOf(record)].beforeSourceHash=image.sourceHash;
  if(side)for(const[p,v]of Object.entries(side))patch[p]=v;
  const after=structuredClone(s);for(const[p,v]of Object.entries(patch))put(after,p,v);record.afterSourceHash=Graph.image(record.path,get(after,record.path)).sourceHash;patch['sv_purchase_changes/'+op].records[a.records.indexOf(record)].afterSourceHash=record.afterSourceHash;
  await native.seed(s);const original=await native.get('sisventas');
  if(allow){await DB.update(DB.ref(db),patch);assert.deepEqual(await native.get(targetPath),value);}else{await assert.rejects(DB.update(DB.ref(db),patch));assert.deepEqual(await native.get('sisventas'),original);assert.equal(await native.get('sv_purchase_receipts/'+op),null);}
 }
 const archive='preparacionExteriorEliminada/simulador/parameters/shippingUSD';
 try{
  for(const [name,options]of [
   ['historical archive scalar is approved exactly',{field:archive,value:20.125,allow:true}],
   ['cancellation quote audit supports existing map history',{source:'sisventas/ventas/sale',field:'audit/purchase_cancel_fixture123/productos/0/cotizacionFuente',value:'a'.repeat(64),allow:true}],
   ['quote audit hash remains typed even when approved',{source:'sisventas/ventas/sale',field:'audit/0/productos/0/cotizacionFuente',value:'not-a-hash'}],
   ['approved scalar deletion is allowed',{field:archive,before:20.125,value:null,allow:true}],
   ['object cannot be deleted through a scalar grant',{field:archive,before:{unapproved:'retain'},value:null}],
   ['active simulator cannot use historical shipping alias',{field:'simuladorParaguay/parameters/shippingUSD',value:20.125}],
   ['unknown archive scalar is rejected',{field:'preparacionExteriorEliminada/simulador/parameters/shippingUSDX',value:1}],
   ['container deletion is rejected',{field:'preparacionExteriorEliminada',before:{unapproved:1},value:null}],
   ['provider array bound is enforced',{field:'items/0/proveedores/30/costo',value:1}],
   ['matching approval does not waive scalar type',{field:'items/0/proveedores/0/costo',value:'not-a-number'}],
   ['matching approval cannot introduce an object',{field:archive,value:{arbitrary:1}}],
   ['archive is not writable through summary mirror',{field:archive,value:1,side:{['sisventas/compras_resumen/listas_materiales/list/'+archive]:1}}],
   ['wrong depth is rejected',{field:'preparacionExteriorEliminada/simulador/parameters/shippingUSD/value',value:1}],
   ['reserved dynamic array key is rejected',{field:'items/0/proveedores/constructor/costo',value:1}],
   ['new historical archive leaf is allowed',{field:'recuperacionesCompra/legacy_generation_'+'a'.repeat(64)+'/schema',value:1,allow:true}],
   ['existing archive scalar cannot be overwritten',{field:'recuperacionesCompra/legacy_generation_'+'a'.repeat(64)+'/schema',before:2,value:1}],
   ['existing archive scalar cannot be deleted',{field:'recuperacionesCompra/legacy_generation_'+'a'.repeat(64)+'/schema',before:1,value:null}],
   ['pending journal scalar deletion is allowed',{field:'aplicacionExteriorPendiente/id',before:'fixture-1',value:null,allow:true}],
   ['pending journal delete grant cannot create data',{field:'aplicacionExteriorPendiente/id',value:'fixture-1'}],
   ['retained split base rejects an unrelated approved write',{field:archive,value:1,mutate:s=>{s.sisventas.listas_materiales.list.splitBase={schema:1,kind:'sale',jointKey:'joint',operationId:'split_fixture_123',revision:5,sourceIndex:'0'};}}],
   ['referenced split parent remains immutable',{field:archive,value:1,mutate:s=>{const lists=s.sisventas.listas_materiales;lists.list.sources=[{listId:'A'},{listId:'B'}];lists.list.splitManifest={schema:1,operationId:'split_fixture_123',revision:5,children:{A:'0',B:'1'}};lists.A={splitBase:{schema:1,kind:'sale',jointKey:'list',operationId:'split_fixture_123',revision:5,sourceIndex:'0'}};lists.B={};}}],
   ['split parent can change in a later operation after all references are gone',{field:archive,value:1,allow:true,mutate:s=>{const lists=s.sisventas.listas_materiales;lists.list.sources=[{listId:'A'},{listId:'B'}];lists.list.splitManifest={schema:1,operationId:'split_fixture_123',revision:5,children:{A:'0',B:'1'}};lists.A={};lists.B={};}}]
  ])await t.test(name,()=>attempt(options));
 }finally{DB.goOffline(db);await App.deleteApp(app);await native.close();}
});

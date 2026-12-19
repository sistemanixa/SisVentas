'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),M=require('../js/core/ot-checklist-model'),{create}=require('../js/modules/ot-checklist-direct'),{fixture}=require('./helpers/ot-lifecycle-fixture.cjs');
const base=()=>({fbKey:'fictional',id:'OT-FICTICIA',estado:'pendiente',checks:M.checks({}),progreso:0,materiales:[{cod:'FIC',vendida:2}],audit:[{accion:'Creación'}],_svListRevision:3});
function setup(){let state=null;const calls=[],root={fbAuth:{currentUser:{uid:'person'}},currentUserUid:'person',currentRole:'admin',fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,tienePermiso:()=>true,crypto:require('node:crypto'),document:{addEventListener(){}},fetch(){throw Error('No HTTP service allowed');}};const sdk={ref:(db,path)=>{a.equal(db,root.fbDB);a.equal(path,'sv_ot_checklists/fictional');return path;},get:async path=>{calls.push(['get',path]);return{val:()=>structuredClone(state)};},serverTimestamp:()=>1000,update:async(path,patch)=>{calls.push(['update',path]);if(patch.revision!==(state?.revision||0)+1)throw Object.assign(Error('conflict'),{code:'PERMISSION_DENIED'});const audit={...(state?.audit||{})};for(const [key,value]of Object.entries(patch))if(key.startsWith('audit/'))audit[key.slice(6)]=structuredClone(value);state={schema:patch.schema,checks:structuredClone(patch.checks),revision:patch.revision,lastChange:structuredClone(patch.lastChange),audit};}};const api=create(root,M);api.install(sdk);return{root,sdk,api,calls,state:()=>state,seed:value=>{state=structuredClone(value);}};}
test('one checklist control uses exactly one direct Firebase update and no OT write',async()=>{const f=setup(),before=base(),row=await f.api.load(before);f.calls.length=0;const saved=await f.api.save(row,{phase:'preparacion',index:2,value:true});a.deepEqual(f.calls,[['update','sv_ot_checklists/fictional'],['get','sv_ot_checklists/fictional']]);a.equal(saved.checks.preparacion[2],true);a.equal(saved.progreso,7);a.deepEqual(before,base());a.deepEqual(f.api.original(saved),before);a.equal(Object.keys(f.state().audit).length,1);});
test('phase bulk write is one update; independent changes and raw originals survive',async()=>{const f=setup(),raw=base();let row=await f.api.load(raw);row=await f.api.save(row,{phase:'preparacion',value:true});row=await f.api.save(row,{phase:'instalacion',index:1,value:true});a.equal(row.progreso,43);a(row.checks.preparacion.every(Boolean));a.equal(row.checks.instalacion[1],true);a.deepEqual(f.api.original(row),raw);a.deepEqual(row.materiales,raw.materiales);a.deepEqual(row.audit,raw.audit);a.equal(f.api.history(row).length,2);});
test('a new action merges the latest confirmed Firebase document rather than the displayed snapshot',async()=>{const f=setup(),row=await f.api.load(base());await f.api.save(row,{phase:'verificacion',index:5,value:true});const current=await f.api.save(row,{phase:'preparacion',index:0,value:true});a.equal(current.checks.verificacion[5],true);a.equal(current.checks.preparacion[0],true);a.equal(f.state().revision,2);});
for(const change of ['permission','role','auth','closed'])test('no checklist write after '+change,async()=>{const f=setup(),row=await f.api.load(base());f.calls.length=0;if(change==='permission')f.root.tienePermiso=()=>false;if(change==='role')f.root.permisoModulo=()=>false;if(change==='auth')f.root.fbAuth.currentUser=null;if(change==='closed')f.root.otEstaCerrada=()=>true;await a.rejects(f.api.save(row,{phase:'preparacion',index:0,value:true}));a.equal(f.calls.length,0);});
test('late response after a session change is not accepted or cached',async()=>{const f=setup(),row=await f.api.load(base()),original=f.sdk.update;f.sdk.update=async(...args)=>{const result=await original(...args);f.root.currentUserUid='other';return result;};await a.rejects(f.api.save(row,{phase:'instalacion',index:1,value:true}),/sesión/);});
test('completed direct checklist is consumed by the genuine close command, not a client flag',async()=>{const f=fixture(),raw=f.get('sisventas/ordenes_trabajo/ot');raw.checks=M.checks({});raw.progreso=0;f.set('sisventas/ordenes_trabajo/ot',raw);let state=null;for(const phase of Object.keys(M.counts))state=M.plan(state,raw,{phase,index:null,value:true,id:'fixture-'+phase,uid:'person',at:1000});f.set('sv_ot_checklists/ot',state);await f.api.execute(f.identity,f.body());a.equal(f.commits.length,1);a.equal(f.get('sisventas/ordenes_trabajo/ot').estado,'completada');a.equal(f.get('sv_ot_checklists/ot').revision,3);});
test('incomplete direct checklist cannot borrow complete legacy flags to close',async()=>{const f=fixture(),raw=f.get('sisventas/ordenes_trabajo/ot'),state=M.plan(null,raw,{phase:'verificacion',index:1,value:false,id:'fixture-incomplete',uid:'person',at:1000});f.set('sv_ot_checklists/ot',state);await a.rejects(f.api.execute(f.identity,f.body()),/checklist/);a.equal(f.commits.length,0);});
test('browser and server checklist models have exactly the same bytes',()=>a.deepEqual(require('node:fs').readFileSync('js/core/ot-checklist-model.js'),require('node:fs').readFileSync('cotizador/ot-checklist-model.js')));
test('point-view identity survives checklist projection while general saves retain raw flags',async()=>{const f=setup(),row=base(),raw=structuredClone(row);a.equal(await f.api.load(row,{retainIdentity:true}),row);a.equal(await f.api.save(row,{phase:'preparacion',index:0,value:true}),row);a.equal(row.checks.preparacion[0],true);a.deepEqual(f.api.original(row),raw);a.equal(f.api.cached(row),row);});
test('a concurrent edit is merged with one bounded retry, preserving the other control',async()=>{const f=setup(),row=await f.api.load(base());f.seed(M.plan(null,base(),{phase:'verificacion',index:5,value:true,id:'foreign-change-1',uid:'other',at:1000}));f.calls.length=0;const saved=await f.api.save(row,{phase:'preparacion',index:0,value:true});a.equal(saved.checks.verificacion[5],true);a.equal(saved.checks.preparacion[0],true);a.equal(f.calls.filter(x=>x[0]==='update').length,2);a.equal(f.state().revision,2);});
test('a lost acknowledgement is confirmed by its immutable change ID without repeating the update',async()=>{const f=setup(),row=await f.api.load(base()),update=f.sdk.update;f.sdk.update=async(...args)=>{await update(...args);throw Error('fictional acknowledgement lost');};f.calls.length=0;const saved=await f.api.save(row,{phase:'preparacion',index:1,value:true});a.equal(saved.checks.preparacion[1],true);a.equal(f.calls.filter(x=>x[0]==='update').length,1);a.equal(f.state().revision,1);});
test('a confirmed write followed by a read failure remains confirmed and requires reopening',async()=>{const f=setup(),row=await f.api.load(base());f.sdk.get=async()=>{throw Error('fictional read unavailable');};const saved=await f.api.save(row,{phase:'preparacion',index:1,value:true});a.equal(saved.checklistHistoryPending,true);a.equal(saved.checks.preparacion[1],true);a.equal(f.state().revision,1);await a.rejects(f.api.save(saved,{phase:'preparacion',index:2,value:true}),/abrir/);a.equal(f.state().revision,1);});
test('checkbox persistence does not traverse or serialize attachments or materials',async()=>{const f=setup(),row=base();row.fotos={toJSON(){throw Error('Attachment serialization is forbidden');}};const loaded=await f.api.load(row),saved=await f.api.save(loaded,{phase:'instalacion',index:0,value:true});a.equal(saved.fotos,row.fotos);a.equal(saved.materiales,row.materiales);a.equal(saved.checks.instalacion[0],true);});
for(const action of ['remove','legacy-check-edit'])test('genuine Guard cannot discard direct checklist activity through '+action,async()=>{const G=require('../cotizador/labor-guard');let state={sv_labor_config:{schema:1,ready:true},sv_ot_checklists:{ot:M.plan(null,base(),{phase:'preparacion',index:0,value:true,id:'fictional-direct-change',uid:'person',at:1000})},sisventas:{ordenes_trabajo:{ot:{id:'OT-FICTICIA',estado:'pendiente',checks:M.checks({}),materiales:[]}}}},commits=0;const read=p=>G.child(state,G.parts(p)),store={read:async p=>read(p),readAsUser:async p=>read(p),acquire:async v=>{state.sv_labor_guard=v;},abort:async()=>{delete state.sv_labor_guard;},commit:async()=>{commits++;}};const guard=G.createLaborGuard({store}),patch=action==='remove'?{'sisventas/ordenes_trabajo/ot':null}:{'sisventas/ordenes_trabajo/ot/checks/preparacion/0':true};await a.rejects(guard.run({uid:'person',mode:'user',opId:'fictional-guard-checklist',operation:'legacy-atomic',input:patch},scope=>scope.update(patch)),e=>e.code===(action==='remove'?'SV_OT_CHECKLIST_ACTIVITY':'SV_OT_CHECKLIST_SEPARATE'));a.equal(commits,0);a.equal(read('sv_ot_checklists/ot').revision,1);});
for(const archived of [false,true])test('V4-07 confirmación de checklist conserva una versión posterior, archivada '+archived,async()=>{
 const {functionSource}=require('./helpers/app-functions.cjs'),vm=require('node:vm');
 const f=setup(),row=await f.api.load(base()),newer={...base(),eliminado:archived,notasTecnico:{n:{texto:'nueva'}},adjuntos:{a:'documento'},remitosEntrega:{r:{id:'r'}},firmaClienteUrl:'firma',materiales:[{cod:'FIC',vendida:2,entregada:1}],custodiaIniciada:true};
 const before=structuredClone(newer),badges=[];
 const c={...f.root,SVOTChecklist:f.api,otActualId:row.fbKey,otData:[row],CHECKLISTS:{preparacion:[1]},otEstaCerrada:()=>false,notify(){},svCapturarContextoOperacion:()=>()=>true,normalizarChecklistOT(){},_otChecklistGuardando:{},otChecklistMostrarGuardado:(_,busy)=>badges.push(busy),otHuellaDetalle:()=>''};
 c.window=c;vm.runInNewContext(functionSource('otGuardarChecklistDirecto'),c);
 const update=f.sdk.update;f.sdk.update=async(...args)=>{await update(...args);c.otData[0]=newer;};
 await c.otGuardarChecklistDirecto(row,'preparacion',0,true);
 a.equal(f.state().revision,1);
 if(archived)a.deepEqual(c.otData[0],before);
 else{
  a.equal(c.otData[0].checks.preparacion[0],true);a.deepEqual(f.api.original(c.otData[0]),before);
 }
});
test('14 controles confirmados sobreviven reapertura con OT en progreso, revisión 3 y progreso original cero',async()=>{
 const f=setup(), raw={...base(),estado:'en_progreso'}, row=await f.api.load(structuredClone(raw),{retainIdentity:true});
 for(const phase of Object.keys(M.counts))await f.api.save(row,{phase,value:true});
 a.deepEqual(f.api.original(row),raw);
 const reopened=create(f.root,M);reopened.install(f.sdk);
 const result=await reopened.load(structuredClone(raw));
 a.equal(result.progreso,100);
 a.equal(Object.values(result.checks).flat().filter(Boolean).length,14);
 a.equal(f.state().revision,3);
 a.equal(f.calls.filter(([kind])=>kind==='update').length,3);
});
for(const replace of [false,true])test('acuse confirmado con historial inaccesible, reabrir sin reenvío, reemplazo '+replace,async()=>{
 const f=setup(), row=await f.api.load(base(),{retainIdentity:true}), get=f.sdk.get;
 const {source}=require('./helpers/active-app.js').readActiveApp(), status={},button={}, data=[row];
 const ctx={window:{SVOTChecklist:f.api,tienePermiso:()=>true},otData:data,otActualId:row.fbKey,
 document:{getElementById:id=>id==='page-ordentrabajo'?{classList:{contains:()=>true}}:id==='ot-checklist-status'?status:button,
 querySelectorAll:()=>[]},CHECKLISTS:M.counts,svCapturarContextoOperacion:()=>()=>true,
 otEstaCerrada:()=>false,normalizarChecklistOT(){},renderChecklist(){},actualizarProgreso(){},notify(){},otHuellaDetalle:()=>''};
 require('node:vm').runInNewContext(source.slice(source.indexOf('var _otChecklistGuardando ='),source.indexOf('function toggleChecklistFase(')),ctx);
 f.sdk.get=async()=>{if(replace)data[0]={...base(),_svListRevision:4};throw Error('lectura');};
 await ctx.otGuardarChecklistDirecto(row,'preparacion',0,true);
 a.equal(data[0].checklistHistoryPending,true);
 a.match(status.textContent,/guardado.*reabr/i);
 a.equal(button.disabled,true);
 f.sdk.get=get;
 const restored=await f.api.load(data[0],{retainIdentity:true});
 a.equal(restored.checklistHistoryPending,undefined);
 a.equal(restored.checks.preparacion[0],true);
 a.equal(restored._svListRevision,replace?4:3);
 a.equal(f.state().revision,1);
});

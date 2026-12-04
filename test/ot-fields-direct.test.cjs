'use strict';const test=require('node:test'),a=require('node:assert/strict'),{create}=require('../js/modules/ot-fields-direct'),M=require('../js/core/ot-fields-model');const clone=x=>x==null?x:structuredClone(x);
function fixture(){let serial=0,hook=null,readHook=null;const state={sisventas:{ordenes_trabajo:{ot:{id:'OT-FICTITIOUS',estado:'completada',obs:'Antes',fecha:'2026-12-03',hora:'09:00',duracion:'2 horas',_svListRevision:1,materiales:[{cod:'P1',entregada:1,instalada:1}]}},listados_resumen:{ordenes_trabajo:{ot:{_svListSummary:true,_svListRevision:1}}}},sv_ot_fields_audit:{}};const get=p=>p.split('/').filter(Boolean).reduce((v,k)=>v?.[k],state)??null;function put(p,v){const keys=p.split('/'),last=keys.pop();let n=state;for(const k of keys)n=n[k]??={};n[last]=clone(v);}const reads=[],writes=[],queries=[],root={currentUserUid:'u',currentUser:'Admin ficticio',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,tienePermiso:()=>true,otEstaCerrada:r=>r.estado==='completada',crypto:{randomUUID:()=> 'operation_fictitious_'+String(++serial)},document:{addEventListener:()=>{}}};const api=create(root,M),sdk={ref:(_,p='')=>p,get:async ref=>{const p=typeof ref==='string'?ref:ref.path;reads.push(p);if(typeof ref==='object')queries.push(ref);if(readHook)return readHook(p,ref);return{val:()=>clone(get(p))};},update:async(_,patch)=>{writes.push(clone(patch));if(hook)return hook(patch,()=>Object.entries(patch).forEach(([k,v])=>put(k,v)));Object.entries(patch).forEach(([k,v])=>put(k,v));},query:(p,...parts)=>Object.assign({path:p},...parts),orderByChild:field=>({field}),limitToLast:last=>({last}),serverTimestamp:()=>Date.now()};api.install(sdk);return{api,root,state,reads,writes,queries,get,put,setHook:f=>hook=f,setReadHook:f=>readHook=f};}
test('initialization performs no IO; explicit load reads only selected OT',async()=>{const f=fixture();a.equal(f.reads.length,0);a.equal(f.writes.length,0);await f.api.load({fbKey:'ot'});a.deepEqual(f.reads,['sisventas/ordenes_trabajo/ot']);});
test('field save uses one native SDK multipatch and never rewrites OT/materials/financial data',async()=>{const f=fixture(),raw=clone(f.get('sisventas/ordenes_trabajo/ot'));await f.api.load({fbKey:'ot'});const result=await f.api.save('ot','prioridad',{prioridad:true});a.equal(f.writes.length,1);a.equal(f.reads.length,1);a(!Object.keys(f.writes[0]).some(k=>k==='sisventas/ordenes_trabajo/ot'||/materiales|checks|inventario|sisventas\/ventas/.test(k)));a.equal(result.prioridad,true);a.deepEqual(result.materiales,raw.materiales);a.equal(f.api.snapshotStatus(result),'confirmed');});
test('queued same-field changes coalesce before sending and share one promise',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});const one=f.api.save('ot','obs',{obs:'Primera'}),two=f.api.save('ot','obs',{obs:'Segunda'});a.equal(one,two);await one;a.equal(f.writes.length,1);a.equal(f.get('sisventas/ordenes_trabajo/ot/obs'),'Segunda');});
test('independent groups serialize revisions without dropping the other change',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});await Promise.all([f.api.save('ot','obs',{obs:'Nueva'}),f.api.save('ot','prioridad',{prioridad:true})]);a.equal(f.writes.length,2);a.equal(f.get('sisventas/ordenes_trabajo/ot/_svOTFieldsRevision'),2);a.equal(f.get('sisventas/ordenes_trabajo/ot/obs'),'Nueva');a.equal(f.get('sisventas/ordenes_trabajo/ot/prioridad'),true);});
test('lost ACK is resolved by its immutable audit event without another write',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});f.setHook(async(p,apply)=>{apply();throw Error('FICTITIOUS lost ACK');});const result=await f.api.save('ot','obs',{obs:'Nueva'});a.equal(result.obs,'Nueva');a.equal(f.writes.length,1);a(f.reads.some(p=>p.startsWith('sv_ot_fields_audit/ot/operation_')));});
test('a concurrent different field is preserved by one bounded rebase',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});f.setHook(async(p,apply)=>{if(f.writes.length===1){f.put('sisventas/ordenes_trabajo/ot/_svListRevision',2);f.put('sisventas/ordenes_trabajo/ot/prioridad',true);throw Error('FICTITIOUS denied revision');}apply();});const result=await f.api.save('ot','obs',{obs:'Nueva'});a.equal(result.prioridad,true);a.equal(result.obs,'Nueva');a.equal(f.writes.length,2);});
test('a concurrent edit to the same field is never overwritten',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});f.setHook(async()=>{f.put('sisventas/ordenes_trabajo/ot/_svListRevision',2);f.put('sisventas/ordenes_trabajo/ot/obs','De otra persona');throw Error('FICTITIOUS conflict');});await a.rejects(f.api.save('ot','obs',{obs:'Mía'}),e=>e.code==='SV_OT_FIELDS_CONFLICT');a.equal(f.writes.length,1);a.equal(f.get('sisventas/ordenes_trabajo/ot/obs'),'De otra persona');});
test('failed write with unchanged revision is not retried indefinitely',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});f.setHook(async()=>{throw Error('FICTITIOUS permission denied');});await a.rejects(f.api.save('ot','prioridad',{prioridad:true}));a.equal(f.writes.length,1);});
test('no-op field change does not create an operation',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});await f.api.save('ot','obs',{obs:'Antes'});a.equal(f.writes.length,0);});
for(const kind of ['role','uid','auth','db','revision','viewAs'])test('retired '+kind+' cannot save the loaded OT',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});if(kind==='role')f.root.currentRole='tecnico';if(kind==='uid')f.root.currentUserUid='other';if(kind==='auth')f.root.fbAuth={currentUser:{uid:'u'}};if(kind==='db')f.root.fbDB={};if(kind==='revision')f.root.PERMISOS_ROLES.admin.indiceRevision++;if(kind==='viewAs')f.root._impersonacionOriginal={};await a.rejects(f.api.save('ot','obs',{obs:'No'}));a.equal(f.writes.length,0);});

test('a late point read cannot replace newer acknowledged metadata in the cache',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});const old=clone(f.get('sisventas/ordenes_trabajo/ot'));let release;f.setReadHook(async()=>{await new Promise(r=>release=r);return{val:()=>old};});const late=f.api.load({fbKey:'ot'});const saved=await f.api.save('ot','obs',{obs:'Confirmada'});release();const read=await late;a.equal(read.obs,'Confirmada');a.equal(f.api.current('ot')._svListRevision,saved._svListRevision);a.equal(f.writes.length,1);});

test('an unrelated later write is not classified as an own field acknowledgement',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});const saved=await f.api.save('ot','prioridad',{prioridad:true});a.equal(f.api.snapshotStatus(saved),'confirmed');a.equal(f.api.snapshotStatus({...saved,_svListOperation:'unrelated_business_operation'}),null);});

test('field audit history reads only the latest 50 revisions of the selected OT',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});await f.api.save('ot','obs',{obs:'Nota'});const rows=await f.api.loadHistory({fbKey:'ot'});a.deepEqual(f.queries,[{path:'sv_ot_fields_audit/ot',field:'revision',last:50}]);a.equal(rows.length,1);a.match(rows[0].accion,/notas administrativas/);a.equal(f.writes.length,1);});
test('a delayed history response retains a newer acknowledged change',async()=>{const f=fixture();await f.api.load({fbKey:'ot'});await f.api.save('ot','obs',{obs:'Nota'});const old=clone(f.get('sv_ot_fields_audit/ot'));let release;f.setReadHook(async()=>{await new Promise(r=>release=r);return{val:()=>old};});const history=f.api.loadHistory({fbKey:'ot'});await f.api.save('ot','prioridad',{prioridad:true});release();const rows=await history;a.equal(rows.length,2);a(rows.some(r=>r.accion.includes('prioridad')));a.equal(f.writes.length,2);});

test('acta saves via one SDK update and reconciles a lost acknowledgement without touching evidence',async()=>{
 const f=fixture(),key='sisventas/ordenes_trabajo/ot';
 f.put(key+'/firmaClienteUrl','firma ficticia');f.put(key+'/nombreConformidad','Anterior');
 await f.api.load({fbKey:'ot'});
 f.setHook(async(_patch,apply)=>{apply();throw Error('ACK perdido');});
 const saved=await f.api.save('ot','acta',{nombreConformidad:'Corregido',observacionesCierre:'Observación'},1);
 a.equal(f.writes.length,1);a.equal(saved.nombreConformidad,'Corregido');
 a.equal(saved.firmaClienteUrl,'firma ficticia');
 a(!Object.keys(f.writes[0]).some(path=>/firmaClienteUrl|materiales|inventario|sisventas\/ventas/.test(path)));
 const event=Object.values(f.get('sv_ot_fields_audit/ot'))[0];
 a.equal(event.previous.nombreConformidad,'Anterior');
});

test('acta rejects a stale revision without retrying an overwrite',async()=>{
 const f=fixture(),key='sisventas/ordenes_trabajo/ot';
 await f.api.load({fbKey:'ot'});
 f.setHook(async()=>{f.put(key+'/_svListRevision',2);f.put(key+'/nombreConformidad','Cambio paralelo');throw Error('conflicto');});
 await a.rejects(f.api.save('ot','acta',{nombreConformidad:'Otra',observacionesCierre:'Observación'},1),/cambió/);
 a.equal(f.writes.length,1);a.equal(f.get(key+'/nombreConformidad'),'Cambio paralelo');
});

test('new work note uses one direct atomic write and only the point acknowledgement',async()=>{
 const f=fixture(),key='sisventas/ordenes_trabajo/ot';f.put(key+'/estado','en_curso');
 await f.api.load({fbKey:'ot'});
 const saved=await f.api.addWorkNote({fbKey:'ot'},{texto:'Texto de prueba',_firebaseKey:'nota_ficticia'});
 a.equal(saved.autorUid,'u');a.equal(saved.texto,'Texto de prueba');a.equal(f.writes.length,1);
 a.deepEqual(f.reads,[key,key+'/notasTecnico/nota_ficticia']);
 a.equal((await f.api.addWorkNote({fbKey:'ot'},{texto:'Texto de prueba',_firebaseKey:'nota_ficticia'})).ts,saved.ts);
 a.equal(f.writes.length,1);a.equal(f.writes[0][key+'/materiales'],undefined);
});

test('direct work-note edit and removal recover a lost response with one event per change',async()=>{
 const f=fixture(),key='sisventas/ordenes_trabajo/ot';
 f.put(key+'/estado','en_curso');
 await f.api.load({fbKey:'ot'});
 const old=await f.api.addWorkNote({fbKey:'ot'},{texto:'Antes',_firebaseKey:'notatest'});
 f.setHook(async(_patch,apply)=>{apply();throw Error('ACK perdido');});
 const edit={};
 await f.api.changeWorkNote({fbKey:'ot'},'notatest',old,{texto:'Después'},edit);
 a.equal(f.get(key+'/notasTecnico/notatest/texto'),'Después');
 await f.api.changeWorkNote({fbKey:'ot'},'notatest',old,{texto:'Después'},edit);
 const edited=f.get(key+'/notasTecnico/notatest');
 const remove={};
 await f.api.changeWorkNote({fbKey:'ot'},'notatest',edited,null,remove);
 await f.api.changeWorkNote({fbKey:'ot'},'notatest',edited,null,remove);
 a.equal(f.get(key+'/notasTecnico/notatest'),null);
 a.equal(f.writes.length,3);
});

test('lost acknowledgement of a direct manual close is resolved by its Firebase audit record',async()=>{
 const f=fixture(),path='sisventas/ordenes_trabajo/ot';f.put(path+'/estado','en_progreso');f.put(path+'/origen','manual');f.put(path+'/materiales',null);
 await f.api.load({fbKey:'ot'});
 f.setHook(async(_patch,apply)=>{apply();throw Error('ACK perdido');});
 const values={estado:'completada',progreso:100,cierreConObservaciones:false,conformidadCliente:'conforme',nombreConformidad:'Cliente',observacionesCierre:'Revisión realizada',fechaCierre:'2026-12-04',fechaCompletada:'2026-12-04'};
 const saved=await f.api.save('ot','cierreManual',values,1);
 a.equal(saved.estado,'completada');a.equal(f.writes.length,1);
 a(f.reads.some(path=>path.startsWith('sv_ot_fields_audit/ot/')));
 a(!Object.keys(f.writes[0]).some(path=>/inventario|\/ventas\/|remitos/.test(path)));
});

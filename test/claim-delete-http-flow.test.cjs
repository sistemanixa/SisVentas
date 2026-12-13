'use strict';const {test}=require('node:test'),a=require('node:assert/strict'),G=require('../cotizador/labor-guard');
const row=()=>({cod:'SERVICE-FAKE',desc:'Ficticio',vendida:1,qty:1,esManoDeObra:true,punit:100,sub:100,costoUnitarioCompra:20,entregada:0,instalada:0,devueltaPendiente:0,devuelta:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false});
const input=()=>({ventas:{sale:{id:'SP-FICTICIO',origen:'reclamo',reclamoKey:'claim',otId:'ot',total:100,responsableUid:'u',clienteFbKey:'client',items:[]}},reclamos:{claim:{id:'R-FICTICIO',ventaKey:'sale',otKey:'ot',descripcion:'Ficticio'}},ordenes_trabajo:{ot:{id:'OT-FICTICIA',origen:'reclamo',reclamoKey:'claim',ventaFbKey:'sale',clienteFbKey:'client',materiales:[row()],fecha:'2026-12-02'}},agenda:{event:{origen:'reclamo',tipo:'reclamo',reclamoKey:'claim',otKey:'ot',ventaFbKey:'sale',fecha:'2026-12-02',descripcion:'Ficticio'}}});
async function fixture(i=input()){const f=await require('./helpers/sale-delete-native-http-lab.cjs').create({mode:'targeted',input:i,claimDelete:true});f.set('sv_permisos/admin/indiceModulos/soporte',true);f.set('sv_permisos/admin/acciones/soporte/eliminar',true);const original=f.get('sisventas/reclamos/claim');return{...f,claimBody:()=>({id:'delete-claim-fictitious',reclamoKey:'claim',expectedHash:G.digest(original)})};}
function completedDocumentaryOrder(){return {estado:'completada',progreso:100,checks:{preparacion:Array(5).fill(true),instalacion:Array(3).fill(true),verificacion:Array(6).fill(true)},fechaCierre:'2026-12-02',fechaCompletada:'2026-12-02',cerrada:true,firmaClienteUrl:'data:image/png;base64,FICTITIOUS',fotos:{photo:{url:'https://example.invalid/fictitious.jpg'}},notasTecnico:{note:{texto:'Trabajo ficticio registrado'}}};}
for(const kind of ['sale','ot'])test('admin individual '+kind+' removal accepts documentary completion without changing checks first',async()=>{const i=input();Object.assign(i.ordenes_trabajo.ot,completedDocumentaryOrder());i.pagos={};i.presupuestos={};const f=await fixture(i);try{const before=structuredClone(f.get('sisventas')),key=kind==='sale'?'sale':'ot',domain=kind==='sale'?'ventas':'ordenes_trabajo',body={...f.claimBody(),mode:'detach-'+kind,targetKey:key,targetHash:G.digest(f.get('sisventas/'+domain+'/'+key))},r=await f.request(body);a.equal(r.status,200,JSON.stringify(r));a.equal(f.get('sisventas/'+domain+'/'+key),null);a(f.get('sisventas/reclamos/claim'));a.equal(f.commits.length,1);a.deepEqual(f.commits[0].before.sisventas.ordenes_trabajo.ot.checks,i.ordenes_trabajo.ot.checks);for(const d of ['stock','inventario_operativo','pagos'])a.deepEqual(f.get('sisventas/'+d),before[d]??null);a.equal((await f.request(body)).status,200);a.equal(f.commits.length,1);}finally{await f.close();}});
function checklistFor(ot){return require('../cotizador/ot-checklist-model').plan(null,ot,{phase:'preparacion',index:0,value:true,id:'checklist-fictitious',uid:'u',at:1});}
for(const kind of ['sale','ot'])test('retired documentary '+kind+' preserves separate checklist RAW with an exact audit reference',async()=>{const i=input();Object.assign(i.ordenes_trabajo.ot,completedDocumentaryOrder());i.pagos={};i.presupuestos={};const f=await fixture(i);try{const checklist=checklistFor(i.ordenes_trabajo.ot);f.set('sv_ot_checklists/ot',checklist);const domain=kind==='sale'?'ventas':'ordenes_trabajo',key=kind==='sale'?'sale':'ot',r=await f.request({...f.claimBody(),mode:'detach-'+kind,targetKey:key,targetHash:G.digest(f.get('sisventas/'+domain+'/'+key))});a.equal(r.status,200,JSON.stringify(r));a.deepEqual(f.get('sv_ot_checklists/ot'),checklist);a.deepEqual(Object.values(f.get('sisventas/reclamos/claim/historial')).at(-1).evidenciaOTRetirada,[{otKey:'ot',numero:'OT-FICTICIA',checklist:{revision:checklist.revision,sha256:G.digest(checklist)}}]);a(!Object.keys(f.commits[0].patch).some(p=>p.startsWith('sv_ot_checklists')));a.equal(f.get('sisventas/ordenes_trabajo/ot'),null);}finally{await f.close();}});
for(const kind of ['malformed-checks','unknown-phase','physical-in-photo','physical-quantity','no-permission','forged-option'])test('documentary deletion still refuses '+kind,async()=>{const i=input();Object.assign(i.ordenes_trabajo.ot,completedDocumentaryOrder());i.pagos={};i.presupuestos={};if(kind==='malformed-checks')i.ordenes_trabajo.ot.checks.instalacion[0]='true';if(kind==='unknown-phase')i.ordenes_trabajo.ot.checks.stock=[true];if(kind==='physical-in-photo')i.ordenes_trabajo.ot.fotos.photo.stockRegistro='FICTITIOUS';if(kind==='physical-quantity')i.ordenes_trabajo.ot.materiales[0].instalada=1;const f=await fixture(i);try{if(kind==='no-permission')f.set('sv_permisos/admin/acciones/ot/eliminar',false);const before=f.get('sisventas'),r=await f.request({...f.claimBody(),mode:'detach-sale',targetKey:'sale',targetHash:G.digest(f.get('sisventas/ventas/sale')),...(kind==='forged-option'?{allowDocumentary:true}:{})});a.equal(r.body.ok,false);a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);}finally{await f.close();}});
test('a checklist changed during final validation prevents documentary retirement',async()=>{const i=input();Object.assign(i.ordenes_trabajo.ot,completedDocumentaryOrder());i.pagos={};i.presupuestos={};const f=await fixture(i);try{const initial=checklistFor(i.ordenes_trabajo.ot);f.set('sv_ot_checklists/ot',initial);let count=0;f.control.beforeRead=async path=>{if(path==='sv_ot_checklists/ot'&&++count===2)f.set(path,require('../cotizador/ot-checklist-model').plan(initial,i.ordenes_trabajo.ot,{phase:'preparacion',index:0,value:false,id:'late-checklist-fictitious',uid:'u',at:2}));};const r=await f.request({...f.claimBody(),mode:'detach-sale',targetKey:'sale',targetHash:G.digest(f.get('sisventas/ventas/sale'))});a.equal(r.status,409,JSON.stringify(r));a.equal(f.commits.length,0);a(f.get('sisventas/ventas/sale'));a(f.get('sisventas/ordenes_trabajo/ot'));}finally{await f.close();}});
test('genuine claim HTTP/Guard/Store deletes generated claim, sale, OT and owned calendar event atomically',async()=>{const f=await fixture();try{const other={inventario:f.get('sisventas/inventario_operativo'),stock:f.get('sisventas/stock'),comisiones:f.get('sisventas/comisiones')},r=await f.request(f.claimBody());a.equal(r.status,200,JSON.stringify(r));for(const p of ['reclamos/claim','ventas/sale','ordenes_trabajo/ot','agenda/event'])a.equal(f.get('sisventas/'+p),null,p);a.equal(f.commits.length,1);a.deepEqual({inventario:f.get('sisventas/inventario_operativo'),stock:f.get('sisventas/stock'),comisiones:f.get('sisventas/comisiones')},other);a.equal((await f.request(f.claimBody())).status,200);a.equal(f.commits.length,1);}finally{await f.close();}});
test('closed unresolved repair keeps the original claim and confirms one atomic removal and replay',async()=>{
 const i=input();
 i.reclamos.claim={...i.reclamos.claim,estado:'cerrado',resolucion:'sin_resolver',cerradoEn:100,
  historial:[{texto:'Alta ficticia'},{texto:'Reclamo cerrado sin resolver'}]};
 i.pagos={};i.presupuestos={};
 const f=await fixture(i);
 try{
  const body={...f.claimBody(),mode:'close-unresolved'},r=await f.request(body);
  a.equal(r.status,200,JSON.stringify(r));a.equal(r.body.closedUnresolved,true);
  const claim=f.get('sisventas/reclamos/claim');a.equal(claim.estado,'cerrado');a.equal(claim.cerradoEn,100);
  a.equal(claim.descripcion,'Ficticio');a.equal(claim.otKey,undefined);a.equal(claim.ventaKey,undefined);
  a.deepEqual(claim.historial.slice(0,2),i.reclamos.claim.historial);
  for(const path of ['ventas/sale','ordenes_trabajo/ot','agenda/event'])a.equal(f.get('sisventas/'+path),null);
  a.equal(f.commits.length,1);
  a.deepEqual(await f.request(body),r);a.equal(f.commits.length,1);
  a.equal((await f.request(f.claimBody())).status,409);a.equal(f.commits.length,1);
 }finally{await f.close();}
});
test('unresolved close never removes a recorded payment or a material delivery',async()=>{
 for(const physical of [false,true]){
  const i=input();i.presupuestos={};
  if(physical){i.pagos={};i.ordenes_trabajo.ot.materiales[0].entregada=1;}
  const f=await fixture(i);
  try{
   const before=f.get('sisventas'),r=await f.request({...f.claimBody(),mode:'close-unresolved'});
   a.equal(r.status,409,JSON.stringify(r));a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);
  }finally{await f.close();}
 }
});
test('close-unresolved rejects an inverse OT that appears during final validation',async()=>{
 const i=input();i.pagos={};i.presupuestos={};
 const f=await fixture(i);
 try{
  let reads=0;
  const path='sisventas/ordenes_trabajo',extra={id:'OT-EXTRA',reclamoKey:'claim',ventaFbKey:'sale',materiales:[]};
  const query=f.runtime.store.query;
  f.runtime.store.query=async(...args)=>{
   if(args[0]===path&&args[1]==='reclamoKey'&&args[2]==='claim'&&++reads===2)f.set(path+'/extra',extra);
   return query(...args);
  };
  const before=f.get('sisventas');
  const result=await f.request({...f.claimBody(),mode:'close-unresolved'});
  a.equal(result.status,409,JSON.stringify(result));
  a.equal(reads,2);
  a.equal(f.commits.length,0);
  const expected=structuredClone(before);expected.ordenes_trabajo.extra=extra;
  a.deepEqual(f.get('sisventas'),expected);
 }finally{await f.close();}
});
test('a genuinely standalone claim uses one guarded commit without invented sales or OTs',async()=>{const f=await fixture({ventas:{},ordenes_trabajo:{},reclamos:{claim:{id:'R-FICTICIO',estado:'nuevo'}},agenda:{},pagos:{},presupuestos:{}});try{const r=await f.request(f.claimBody());a.equal(r.status,200,JSON.stringify(r));a.equal(f.get('sisventas/reclamos/claim'),null);a.equal(r.body.ventaKey,null);a.equal(f.commits.length,1);}finally{await f.close();}});
for(const [name,mutate] of [['foreign claim',s=>s.ordenes_trabajo.ot.reclamoKey='foreign'],['foreign sale',s=>s.ordenes_trabajo.ot.ventaKey='foreign'],['manual calendar',s=>s.agenda.event.origen='manual'],['installed work',s=>s.ordenes_trabajo.ot.materiales[0].instalada=1],['missing reciprocal origin',s=>delete s.ventas.sale.reclamoKey]])test('claim cascade refuses '+name+' without changing any original',async()=>{const i=input();mutate(i);const f=await fixture(i);try{const before=f.get('sisventas'),r=await f.request(f.claimBody());a.equal(r.body.ok,false,JSON.stringify(r));a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);}finally{await f.close();}});
test('a second OT found by the sale plan cannot escape the proven claim-root child set',async()=>{const i=input();i.ordenes_trabajo.extra={id:'OT-OTHER',ventaFbKey:'sale',materiales:[]};const f=await fixture(i);try{const before=f.get('sisventas'),r=await f.request(f.claimBody());a.equal(r.body.ok,false);a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);}finally{await f.close();}});
test('a legacy Agenda technical-key alias is discovered, proved and included once',async()=>{const i=input();i.agenda.event.ordenTrabajoKey='ot';delete i.agenda.event.otKey;const f=await fixture(i);try{const r=await f.request(f.claimBody());a.equal(r.status,200,JSON.stringify(r));a.equal(f.get('sisventas/agenda/event'),null);a.equal(f.commits.length,1);}finally{await f.close();}});
test('revocation during the last user-visible recheck prevents the entire commit',async()=>{const f=await fixture();try{const read=f.runtime.store.readAsUser;let calls=0;f.runtime.store.readAsUser=async(...args)=>{const value=await read(...args);if(++calls===4)f.set('sv_permisos/admin/acciones/soporte/eliminar',false);return value;};const before=f.get('sisventas'),r=await f.request(f.claimBody());a.equal(r.body.ok,false);a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);}finally{await f.close();}});
test('a denied inverse query never becomes an empty cascade',async()=>{const f=await fixture();try{f.control.beforeRead=async path=>{if(path==='sisventas/ordenes_trabajo')throw Object.assign(Error('Fictitious denied query'),{code:'permission-denied',statusCode:403});};const before=f.get('sisventas'),r=await f.request(f.claimBody());a.equal(r.body.ok,false);a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);}finally{await f.close();}});
test('inverse queries shared by claim and sale plans run once per fresh phase, never across operations',async()=>{const f=await fixture();try{const original=f.runtime.store.query,counts=new Map();f.runtime.store.query=async(...args)=>{const k=JSON.stringify(args);counts.set(k,(counts.get(k)||0)+1);return original(...args);};const r=await f.request(f.claimBody());a.equal(r.status,200,JSON.stringify(r));a(counts.size>0);a([...counts.values()].every(n=>n===2),JSON.stringify([...counts.values()]));const before=[...counts];a.equal((await f.request(f.claimBody())).status,200);a.deepEqual([...counts],before);a.equal(f.commits.length,1);}finally{await f.close();}});

test('admin may remove the OT first and then the sale, keeping the claim and its history',async()=>{
 const i=input();i.reclamos.claim.estado='ot_activa';i.reclamos.claim.historial=[{texto:'Alta'}];i.pagos={};i.presupuestos={};
 const f=await fixture(i);
 try{
  const selected=(kind,id)=>({...f.claimBody(),id:'detached-claim-'+kind,mode:'detach-'+kind,targetKey:id,
    expectedHash:G.digest(f.get('sisventas/reclamos/claim')),
    targetHash:G.digest(f.get('sisventas/'+(kind==='ot'?'ordenes_trabajo':'ventas')+'/'+id))});
  const otBody=selected('ot','ot');
  const reply=await f.request(otBody);
  a.equal(reply.status,200,JSON.stringify(reply));a.equal(reply.body.detachedKind,'ot');
  a.equal(f.get('sisventas/ordenes_trabajo/ot'),null);a.equal(f.get('sisventas/agenda/event'),null);
  const sale=f.get('sisventas/ventas/sale');a.equal(sale.total,100);a.equal(sale.otId,undefined);
  const claim=f.get('sisventas/reclamos/claim');a.equal(claim.ventaKey,'sale');a.equal(claim.otKey,undefined);a.equal(claim.estado,'visita');
  a.deepEqual(await f.request(otBody),reply);a.equal(f.commits.length,1);
  const removed=await f.request(selected('sale','sale'));
  a.equal(removed.status,200,JSON.stringify(removed));a.equal(removed.body.detachedKind,'sale');
  a.equal(f.get('sisventas/ventas/sale'),null);a.equal(f.get('sisventas/reclamos/claim').ventaKey,undefined);
  a.equal(f.get('sisventas/reclamos/claim').historial.length,3);a.equal(f.commits.length,2);
 }finally{await f.close();}
});

test('admin may remove a linked sale first and the generated OT and Agenda follow, with the claim retained',async()=>{
 const i=input();i.pagos={};i.presupuestos={};const f=await fixture(i);
 try{
  const body={...f.claimBody(),mode:'detach-sale',targetKey:'sale',targetHash:G.digest(i.ventas.sale)};
  const r=await f.request(body);a.equal(r.status,200,JSON.stringify(r));
  for(const path of ['ventas/sale','ordenes_trabajo/ot','agenda/event'])a.equal(f.get('sisventas/'+path),null);
  a.equal(f.get('sisventas/reclamos/claim').descripcion,'Ficticio');a.equal(f.commits.length,1);
 }finally{await f.close();}
});

for(const hard of ['wrong-target','recorded-work','permission','foreign-agenda'])test('individual OT removal protects '+hard,async()=>{
 const i=input();i.pagos={};i.presupuestos={};
 if(hard==='recorded-work')i.ordenes_trabajo.ot.materiales[0].instalada=1;
 if(hard==='foreign-agenda')i.agenda.event.origen='manual';
 const f=await fixture(i);
 try{
  if(hard==='permission')f.set('sv_permisos/admin/acciones/ot/eliminar',false);
  const before=f.get('sisventas');
  const r=await f.request({...f.claimBody(),mode:'detach-ot',targetKey:hard==='wrong-target'?'other':'ot',targetHash:G.digest(i.ordenes_trabajo.ot)});
  a.notEqual(r.status,200);a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),before);
 }finally{await f.close();}
});

test('removing an OT preserves a recorded payment and prevents the later deletion of its sale',async()=>{
 const i=input();i.pagos={paid:{ventaFbKey:'sale',monto:35,fecha:'2026-12-02'}};i.presupuestos={};
 const f=await fixture(i);
 try{
  const initialPayment=f.get('sisventas/pagos/paid');
  const ot=await f.request({...f.claimBody(),mode:'detach-ot',targetKey:'ot',targetHash:G.digest(i.ordenes_trabajo.ot)});
  a.equal(ot.status,200,JSON.stringify(ot));a.deepEqual(f.get('sisventas/pagos/paid'),initialPayment);
  const sale=f.get('sisventas/ventas/sale');a.equal(sale.total,100);
  const before=f.get('sisventas');
  const removed=await f.request({id:'detach-sale-with-existing-payment',reclamoKey:'claim',mode:'detach-sale',targetKey:'sale',
    expectedHash:G.digest(f.get('sisventas/reclamos/claim')),targetHash:G.digest(sale)});
  a.equal(removed.status,409,JSON.stringify(removed));a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,1);
 }finally{await f.close();}
});

for(const scenario of ['stable-inverse','late-inverse','no-coordinator','permission-revoked'])test('screen close without resolution: '+scenario,{timeout:5000},async()=>{
 const i=input();i.pagos={};i.presupuestos={};
 if(scenario==='no-coordinator'){delete i.reclamos.claim.otKey;delete i.reclamos.claim.ventaKey;}
 const f=await fixture(i);
 try{
  const before=structuredClone(f.get('sisventas')),messages=[],confirmations=[],posts=[];
  const path='sisventas/ordenes_trabajo',extra={id:'OT-EXTRA',reclamoKey:'claim',ventaFbKey:'sale',materiales:[]};
  let reads=0,permitted=scenario!=='no-coordinator';
  const query=f.runtime.store.query;
  f.runtime.store.query=async(...args)=>{
   if(args[0]===path&&args[1]==='reclamoKey'&&args[2]==='claim'&&++reads===2&&scenario==='late-inverse')f.set(path+'/extra',extra);
   return query(...args);
  };
  let onUnknown; const unknown=new Promise(resolve=>{onUnknown=resolve;});
  const role=permitted?'admin':'administrativo';
  const root={currentUserUid:'u',currentRole:role,fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{[role]:{indiceRevision:1}},
   CustomEvent,document:{dispatchEvent:event=>{if(event.detail?.status==='unknown')onUnknown();}},
   crypto:require('node:crypto').webcrypto,fbDB:{},location:{hash:'#/soporte'},tienePermiso:()=>permitted,
   svCapturarContextoOperacion:()=>()=>true,fbRef:(_,p)=>p,fbGet:async p=>({val:()=>f.get(p)}),
   SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async()=>({Authorization:'Bearer fixture'})},
   async fetch(url,options){
    if(url.endsWith('/laboral/capacidades'))return Response.json({ok:true,payments:{enabled:false,version:1},adminExpense:{enabled:false,version:1},saleDelete:{enabled:true,version:1}});
    if(url.endsWith('/laboral/operacion')){
     const actor=await f.gateway.authorize({method:'POST',url:'/laboral/operacion',headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}});
     return Response.json(await f.gateway.resolve(actor,JSON.parse(options.body)));
    }
    a.equal(url,'https://fixture.invalid/comerciales/reclamos/eliminar');
    const body=JSON.parse(options.body),reply=await f.request(body);
    posts.push({body,status:reply.status,reply:reply.body});
    return Response.json(reply.body,{status:reply.status});
   }};
  const storage=new Map();
  root.sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  root.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(root);
  root.SVFinancialCommands=require('../js/core/financial-commands').create(root);
  const vm=require('node:vm'),{functionSource}=require('./helpers/app-functions.cjs');
  const context=vm.createContext({window:root,currentRole:role,SP_MODAL_KEY:'claim',SP_DATA:{claim:i.reclamos.claim},setTimeout,
   svConfirm:async message=>{confirmations.push(message);if(scenario==='permission-revoked')permitted=false;return true;},
   notify:message=>messages.push(message),spRenderLista(){},spActualizarMetricas(){},spAbrirModal(){},
   spCambiarEstado:()=>a.fail('no coordinated proof in a direct state write')});
  for(const name of ['spTieneDerivadosCierre','spCerrarSinResolver'])vm.runInContext(functionSource(name),context);
  const closing=context.spCerrarSinResolver();
  let receiptStatus;
  if(scenario==='late-inverse'){
   await Promise.race([closing,unknown]);
   if(root.SVLaborWriteRecovery.state())receiptStatus=(await root.SVLaborWriteRecovery.check()).status;
  }
  await closing;
  if(scenario==='stable-inverse'){
   a.match(confirmations[0],/Agenda/);a.equal(posts.length,1);a.equal(posts[0].body.mode,'close-unresolved');a.equal(posts[0].status,200,JSON.stringify(posts));
   a.equal(reads,2);a.equal(f.commits.length,1);a.equal(f.get('sisventas/reclamos/claim/resolucion'),'sin_resolver');
   for(const p of ['ventas/sale','ordenes_trabajo/ot','agenda/event'])a.equal(f.get('sisventas/'+p),null);
   for(const k of ['stock','inventario_operativo','pagos','comisiones'])a.deepEqual(f.get('sisventas/'+k),before[k]??null);
   a.match(messages.at(-1),/^Reclamo cerrado sin resolver/);
  }else{
   if(scenario==='late-inverse'){
    a.equal(posts.length,1);a.equal(posts[0].status,409);a.equal(reads,2);a.equal(receiptStatus,'rejected');
    before.ordenes_trabajo.extra=extra;a.match(messages.at(-1),/^No se pudo cerrar/);
   }else{
    a.equal(posts.length,0);a.equal(reads,0);
    a.match(messages.at(-1),/administrador|Cambió tu permiso/);
   }
   a.equal(f.commits.filter(commit=>Object.keys(commit.patch).some(p=>p.startsWith('sisventas/'))).length,0);a.deepEqual(f.get('sisventas'),before);
  }
 }finally{await f.close();}
});

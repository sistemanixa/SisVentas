'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{webcrypto}=require('node:crypto');
const {fixture}=require('./helpers/ot-lifecycle-fixture.cjs');
const {load}=require('./helpers/app-functions.cjs');
const {createLaborGuard,digest}=require('../cotizador/labor-guard');
const {createLaborWriteGateway}=require('../cotizador/labor-write-gateway');
const Checklist=require('../js/core/ot-checklist-model');
const Recovery=require('../js/core/labor-write-recovery');
const Lifecycle=require('../js/modules/ot-lifecycle');
const M=require('../cotizador/record-list-model');
const source=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const option=source.match(/<select id="ot-acta-conf"[^>]*>([\s\S]*?)<\/select>/)[1]
 .match(/value="([^"]+)">Conforme con observaciones/)[1];
const otPath='sisventas/ordenes_trabajo/ot', checkPath='sv_ot_checklists/ot';

async function lab({choice=option,loss=false}={}){
 let gateway;
 const f=fixture('tecnico',{createLaborGuard(options){
   const guard=createLaborGuard(options);
   // El store de esta fixture acepta exclusivamente el token OT. El comprobante
   // negativo se registra en el mismo árbol RAM por el guard del gateway.
   const resolver=createLaborGuard({...options,store:{...options.store,async commit(patch){
     for(const [k,v] of Object.entries(patch)){
       assert.match(k,/^(sv_labor_receipts\/[^/]+|sv_labor_guard)$/);
       f.set(k,v);
     }
   }}});
   gateway=createLaborWriteGateway({guard:resolver,enabled:true});
   return guard;
 }});
 const ot=structuredClone(f.get(otPath));
 delete ot.firmada;delete ot.firmaClienteUrl;delete ot.conformidadCliente;
 Object.assign(ot,{cliente:"Cliente ficticio",tecnico:"Técnico ficticio",_svListRevision:3,checks:Checklist.checks({}),progreso:0});
 f.set(otPath,ot);
 f.set('sisventas/listados_resumen/ordenes_trabajo/ot',M.summary('ordenes_trabajo',ot));
 const requests=[], notices=[], storage=new Map(), errors=[];
 const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});
 const prompts=[],updates=[];
 const c={crypto:webcrypto,currentUserUid:'person',currentRole:'tecnico',currentUser:'Demo',fbAuth:{currentUser:{uid:'person'}},
   fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>structuredClone(f.get(p))}),
   SVLaborWrites:{hash:async v=>digest(v)},SVServiceAuth:{headers:async()=>({})},
   sessionStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)},
   SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://local.invalid'},notify:m=>notices.push(m),
   otData:[{...structuredClone(ot),fbKey:'ot'}],otActualId:'ot',
   otEstaCerrada:()=>false,_svResolverClienteRegistro:()=>null,_otResolverDireccionCliente:()=>"",_firmaGuardando:false,
   otNotasNormalizadas:()=>[],svConfirm:async text=>{prompts.push(text);return true;},SVOTSaleOrigin:{state:()=>({status:'restricted'})},
   SVOTMaterialRows:require('../js/core/ot-material-rows-model'),
   SVCommercialMoney:require('../js/core/commercial-money.v1'),
   svCrearProgresoBoton:()=>({actualizar(){},finalizar(){}}),volverListaOT(){},_svResolverVentaRegistro:()=>null,
   document:{getElementById:id=>({'ot-acta-conf':{value:choice},'ot-acta-obs':{value:'Observación ficticia'},'ot-acta-firma':{value:''}})[id]},
   async fetch(raw,init){
     const url=new URL(raw),body=init.body&&JSON.parse(init.body);
     requests.push({route:init.method+' '+url.pathname,body});
     if(url.pathname==='/ot/ciclo/disponible')return response(await f.api.available(f.identity,Object.fromEntries(url.searchParams)));
     if(url.pathname==='/laboral/operacion')return response(await gateway.resolve(f.identity,body));
     assert.equal(url.pathname,'/ot/ciclo');
     let result;
     try{result=await f.api.execute(f.identity,body);}
     catch(e){
       errors.push([e.message,e.statusCode,e.svLaborAttempted]);
       return response({ok:false,mensaje:e.message,code:e.code,...(e.svLaborAttempted===false?{svLaborAttempted:false}:{})},e.statusCode||503);
     }
     if(loss)throw Error('Acuse interrumpido tras persistir');
     return response(result);
   }
 };
 c.window=c;c.SVLaborWriteRecovery=Recovery.create(c);c.SVOTLifecycle=Lifecycle.create(c);

 const app=require('./helpers/active-app').readActiveApp().source;
 const fields={'page-ordentrabajo':{classList:{contains:s=>s==='active'}},
   'ot-checklist-status':{},'ot-progreso-pct':{style:{}}};
 for(const phase of Object.keys(Checklist.counts)){
   fields['checklist-'+phase]={};
   fields['checklist-'+phase+'-todos']={};
 }
 const lookup=c.document.getElementById;
 c.document.getElementById=id=>fields[id]||lookup(id);
 c.document.querySelectorAll=()=>[];
 Object.assign(c,{_otChecklistGuardando:{},_otChecklistFoco:{},escapeHTML:String,otHuellaDetalle:digest,
   tienePermiso:p=>p==='ot.editar',permisoModulo:m=>m==='ordentrabajo'});
 load(c,['auditarIntegridadOT','otFirmaUrl','otResolverOrigen','otBuscarVentaOrigen','completarOT','svFechaLocalISO','normalizarChecklistOT','toggleChecklistFase','otGuardarChecklistDirecto',
   'otChecklistMostrarGuardado','actualizarProgreso','renderChecklist','svCapturarContextoOperacion']);
 require('node:vm').runInContext(app.match(/var CHECKLISTS = \{[\s\S]*?\n\};/)[0],c);
 require('node:vm').runInContext(fs.readFileSync(path.resolve(__dirname,'../js/modules/ot-material-custody.js'),'utf8'),c);
 async function open(){
   const direct=require('../js/modules/ot-checklist-direct').create(c,Checklist);
   c.SVOTChecklist=direct;
   direct.install({ref:c.fbRef,get:c.fbGet,serverTimestamp:()=>Date.now(),
     async update(p,patch){
       assert.equal(p,checkPath);
       updates.push(structuredClone(patch));
       for(const [k,v] of Object.entries(patch))f.set(p+'/'+k,structuredClone(v));
     }});
   c.otData[0]=await direct.load({...structuredClone(f.get(otPath)),fbKey:'ot'},{retainIdentity:true});
 }
 await open();
 assert.equal(c.auditarIntegridadOT(c.otData[0]).checklist.completos,0);
 await c.completarOT();
 assert.match(notices.pop(),/Faltan 14 controles/);
 assert.deepEqual(requests,[]);
 assert.equal(prompts.length,0);
 for(const phase of Object.keys(Checklist.counts)){
   await c.toggleChecklistFase(phase);
   assert.equal(fields['ot-checklist-status'].textContent,'Guardado',JSON.stringify(notices));
   assert.equal((fields['checklist-'+phase].innerHTML.match(/type="checkbox" checked/g)||[]).length,Checklist.counts[phase]);
 }
 assert.equal(fields['ot-progreso-pct'].textContent,'100%');
 assert.equal(updates.length,3);
 assert.equal(f.get(checkPath).revision,3);
 assert.equal(Object.keys(f.get(checkPath).audit).length,3);
 assert.equal(f.get(otPath).progreso,0);
 await open();
 assert.equal(c.otData[0].progreso,100);

 return {c,f,requests,notices,errors,storage,prompts,updates};
}

for(const [label,opts] of [
 ['valor de la opción HTML con 14/14 separados',{}],
 ['sólo 14/14 locales y 0/14 persistidos',{separate:false}],
 ['control canónico sin firma ni fotos',{choice:'con_observaciones'}],
 ['opción HTML con acuse perdido',{loss:true}]
]){
 test('Cierre OT · '+label,async t=>{
   const {c,f,requests,notices,errors,storage,prompts,updates}=await lab(opts);
   // Se retira la fuente entre apertura y confirmación sólo en el control negativo.
   if(opts.separate===false)f.set(checkPath,null);
   const checklist=structuredClone(f.get(checkPath));
   const before=structuredClone(f.get('sisventas'));
   assert.equal(Object.values(f.get(otPath).checks).flat().filter(Boolean).length,0);
   assert.equal(Object.values(c.otData[0].checks).flat().filter(Boolean).length,14);
   const audit=c.auditarIntegridadOT(c.otData[0]);
   assert.equal(audit.listaParaCerrar,true,JSON.stringify(audit.bloqueos));
   assert.equal(audit.checklist.completos,14);
   assert.equal(audit.firma,false);
   assert.equal(audit.fotos,0);
   const operation=c.completarOT();
   // Dejar terminar la cadena de promesas de los puertos en memoria.
   await new Promise(resolve=>setImmediate(resolve));
   const recovery=c.SVLaborWriteRecovery;
   const pending=recovery.state();
   const routes=()=>requests.map(r=>r.route);
   const initial=['GET /ot/ciclo/disponible','POST /ot/ciclo'];
   assert.deepEqual(routes(),initial);
   const command=requests[1].body;
   assert.equal(prompts.length,1);
   assert.match(prompts[0],/ninguna foto/);
   assert.equal(command.kind,'close');
   assert.equal(command.otKey,'ot');
   assert.equal(command.changes.observacionesCierre,'Observación ficticia');
   assert.equal(command.changes.nombreConformidad,'');
   assert.equal(Object.hasOwn(command.changes,'checks'),false);
   let status;
   if(pending){
     assert.equal(pending.status,'unknown');
     assert.equal(pending.id,command.id);
     assert.equal(pending.digest,digest(command));
     assert.throws(()=>recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
     assert.equal(storage.size,1);
     ({status}=await recovery.check());
     assert.deepEqual(requests[2].body,{id:command.id,digest:pending.digest});
     assert.deepEqual(await recovery.check(),{status:'none'});
     assert.deepEqual(routes(),[...initial,'POST /laboral/operacion']);
   }
   await operation;
   assert.equal(recovery.state(),null);
   assert.equal(storage.size,0);
   const current=f.get(otPath);
   t.diagnostic(JSON.stringify({checkWrites:updates.length,checkRevision:checklist?.revision,displayed:audit.checklist.completos,sourceBefore:before.ordenes_trabajo.ot.progreso,saleAfter:f.get('sisventas/ventas/sale').estadoInst,sent:command.changes.conformidadCliente,errors,notices,
     paths:routes(),pending:pending?.status,status,commits:f.commits.length,estado:current.estado}));
   assert.equal(routes().filter(x=>x==='POST /ot/ciclo').length,1);
   assert.equal(updates.length,3);
   assert.deepEqual(f.get(checkPath),checklist);
   if(!f.commits.length)assert.deepEqual(f.get('sisventas'),before);
   if(opts.separate===false){
     assert.equal(pending,null,'El rechazo de validación local es definitivo');
     assert.deepEqual(routes(),initial);
     assert.deepEqual(errors,[['Falta completar el checklist.',409,false]]);
     assert.equal(f.commits.length,0);
     assert.match(notices.at(-1),/checklist/i);
     return;
   }
   assert.equal(f.commits.length,1,'La conformidad con observaciones del acta debe permitir el cierre con 14/14 persistidos');
   if(opts.loss)assert.equal(status,'confirmed');
   assert.equal(f.get('sisventas/listados_resumen/ordenes_trabajo/ot').estado,'con_observaciones');
   assert.equal(f.get('sisventas/ventas/sale').estadoInst,'en_instalacion');
   assert.equal(current.ventaFbKey,'sale');
   assert.equal(current.conformidadCliente,'con_observaciones');
   assert.equal(current.estado,'con_observaciones');
   assert.equal(current.observacionesCierre,'Observación ficticia');
   assert.equal(current.audit.length,before.ordenes_trabajo.ot.audit.length+1);
   assert.equal(c.otData[0].estado,current.estado);
   assert.deepEqual(f.get('sisventas/pagos'),before.pagos);
   assert.deepEqual(f.get('sisventas/inventario_operativo'),before.inventario_operativo);
 });
}

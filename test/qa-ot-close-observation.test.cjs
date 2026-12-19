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

function lab({separate=true,choice=option,loss=false}={}){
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
 Object.assign(ot,{_svListRevision:3,checks:Checklist.checks({}),progreso:0});
 f.set(otPath,ot);
 f.set('sisventas/listados_resumen/ordenes_trabajo/ot',M.summary('ordenes_trabajo',ot));
 let state=null;
 for(const phase of Object.keys(Checklist.counts))
   state=Checklist.plan(state,ot,{phase,index:null,value:true,uid:'person',id:webcrypto.randomUUID(),at:Date.now()});
 if(separate)f.set(checkPath,state);
 const requests=[], notices=[], storage=new Map(), errors=[];
 const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});
 const c={crypto:webcrypto,currentUserUid:'person',currentRole:'tecnico',currentUser:'Demo',fbAuth:{currentUser:{uid:'person'}},
   fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>structuredClone(f.get(p))}),
   SVLaborWrites:{hash:async v=>digest(v)},SVServiceAuth:{headers:async()=>({})},
   sessionStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)},
   SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://local.invalid'},notify:m=>notices.push(m),
   otData:[{...Checklist.effective(structuredClone(ot),state),fbKey:'ot'}],otActualId:'ot',
   otEstaCerrada:()=>false,normalizarChecklistOT(){},auditarIntegridadOT:()=>({bloqueos:[]}),_firmaGuardando:false,
   otNotasNormalizadas:()=>[],svConfirm:async()=>true,otCustodiaValidarCierre:()=>({ok:true,conObservaciones:false}),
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
 load(c,['completarOT','svFechaLocalISO']);
 return {c,f,requests,notices,errors,storage};
}

for(const [label,opts] of [
 ['valor de la opción HTML con 14/14 separados',{}],
 ['sólo 14/14 locales y 0/14 persistidos',{separate:false}],
 ['control canónico sin firma ni fotos',{choice:'con_observaciones'}],
 ['control canónico con acuse perdido',{choice:'con_observaciones',loss:true}]
]){
 test('Cierre OT · '+label,async t=>{
   const {c,f,requests,notices,errors,storage}=lab(opts);
   const before=structuredClone(f.get('sisventas'));
   assert.equal(Object.values(f.get(otPath).checks).flat().filter(Boolean).length,0);
   assert.equal(Object.values(c.otData[0].checks).flat().filter(Boolean).length,14);
   const operation=c.completarOT();
   // Dejar terminar la cadena de promesas de los puertos en memoria.
   await new Promise(resolve=>setImmediate(resolve));
   const recovery=c.SVLaborWriteRecovery;
   const pending=recovery.state();
   const routes=()=>requests.map(r=>r.route);
   const initial=['GET /ot/ciclo/disponible','POST /ot/ciclo'];
   assert.deepEqual(routes(),initial);
   const command=requests[1].body;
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
   t.diagnostic(JSON.stringify({sent:command.changes.conformidadCliente,errors,notices,
     paths:routes(),pending:pending?.status,status,commits:f.commits.length,estado:current.estado}));
   assert.equal(routes().filter(x=>x==='POST /ot/ciclo').length,1);
   if(!f.commits.length)assert.deepEqual(f.get('sisventas'),before);
   if(opts.separate===false){
     assert.equal(status,'rejected');
     assert.equal(f.commits.length,0);
     assert.match(notices.at(-1),/checklist/i);
     return;
   }
   assert.equal(f.commits.length,1,'La conformidad con observaciones del acta debe permitir el cierre con 14/14 persistidos');
   if(opts.loss)assert.equal(status,'confirmed');
   assert.equal(current.estado,'con_observaciones');
   assert.equal(current.observacionesCierre,'Observación ficticia');
   assert.equal(current.audit.length,before.ordenes_trabajo.ot.audit.length+1);
   assert.equal(c.otData[0].estado,current.estado);
   assert.deepEqual(f.get('sisventas/pagos'),before.pagos);
   assert.deepEqual(f.get('sisventas/inventario_operativo'),before.inventario_operativo);
 });
}

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{webcrypto}=require('node:crypto');
const {load}=require('./helpers/app-functions.cjs');
const {digest}=require('../cotizador/labor-guard');
const Checklist=require('../js/core/ot-checklist-model');
const Recovery=require('../js/core/labor-write-recovery');
const Lifecycle=require('../js/modules/ot-lifecycle');
const M=require('../cotizador/record-list-model');
const source=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const option=source.match(/<select id="ot-acta-conf"[^>]*>([\s\S]*?)<\/select>/)[1]
 .match(/value="([^"]+)">Conforme con observaciones/)[1];
const otPath='sisventas/ordenes_trabajo/ot', checkPath='sv_ot_checklists/ot';

const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const Lists=require('../cotizador/record-list-model');

const {createOTLifecycle}=require('../cotizador/ot-lifecycle');
const salePath='sisventas/ventas/s',claimPath='sisventas/reclamos/r';
async function lab(role,{choice=option,versioned=false}={}){
 const link={origen:'reclamo',reclamoKey:'r',reclamoFbKey:'r',reclamoId:'R-DEMO'};
 const claim={id:'R-DEMO',clienteFbKey:'c',estado:'ot_activa',ventaKey:'s',ventaFbKey:'s',ventaId:'V-DEMO',
  otKey:'ot',otId:'OT-DEMO',descripcion:'Visita',historial:[{texto:'Alta'}]};
 const ot={...link,reclamoFBKey:'r',ventaKey:'s',id:'OT-DEMO',ventaFbKey:'s',ventaId:'V-DEMO',clienteFbKey:'c',estado:'en_progreso',
  _svListRevision:3,progreso:0,checks:Checklist.checks({}),tecnicoFbKey:'e',cliente:'Cliente demo',tecnico:'Persona ficticia',materiales:[],audit:[{accion:'Inicio'}]};
 const sale={...link,...(versioned?{_svReadRevision:6,_svReadOperation:'demo-prev'}:{}),id:'V-DEMO',clienteFbKey:'c',responsableUid:'u',estadoInst:'pendiente_inst',estadoPago:'pendiente_pago',totalPagado:0,
  fecha:'2026-11-04',total:100,subtotal:100,iva:0,conIva:false,items:[{cod:'S',qty:1,punit:100,sub:100,costoTotalCompra:30}]};
 const f=await createCoordinatedBackend({reclamos:{r:claim},ventas:{s:sale},pagos:{},ordenes_trabajo:{ot},comisiones:{other:{monto:7}}});
 const {ventas,gastos,ctaemp}=f.state.sisventas;
 apply(f.state,(await F.prepare({ventas,gastos,ctaemp,comisiones_generacion:{},sv_commission_generation:{}},{generation:'ot-fin'})).patch);
 apply(f.state,{'sv_chat_roles/u/rol':role,'sv_empleado_uid/u':{perfilFbKey:'profile'},'sv_usuarios/profile':{uid:'u',empleadoFbKey:'e',activo:true},sv_operational_read_config:{schema:1,ready:true,generation:'op'},
  sv_record_list_config:{schema:1,ready:true,generation:'list'},'sv_labor_config/otLifecycleVersion':1,
  ['sv_permisos/'+role]:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{editar:true}}},
  [Lists.index+'/ordenes_trabajo']:{_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:digest({ot})},ot:Lists.summary('ordenes_trabajo',ot)}});
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const api=createOTLifecycle({db,store:f.store,guard:f.guard,enabled:true,commercialPages:true});
 Object.assign(f,{api,identity:{uid:'u',claims:{uid:'u'}},set:(p,v)=>apply(f.state,{[p]:v})});
 const requests=[], notices=[], storage=new Map(), errors=[];
 const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});
 const prompts=[],updates=[];
 const c={crypto:webcrypto,currentUserUid:'u',currentRole:role,currentUser:'Demo',fbAuth:{currentUser:{uid:'u'}},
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
     assert.equal(url.pathname,'/ot/ciclo');
     let result;
     try{result=await f.api.execute(f.identity,body);}
     catch(e){
       errors.push([e.message,e.statusCode,e.svLaborAttempted]);
       return response({ok:false,mensaje:e.message,code:e.code,...(e.svLaborAttempted===false?{svLaborAttempted:false}:{})},e.statusCode||503);
     }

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

for(const versioned of [false,true])for(const role of ['admin','tecnico'])test('C3 UI claim without materials '+role+' revision '+versioned,async()=>{
 const {f,c,requests,errors,notices}=await lab(role,{versioned});
 const before=structuredClone(f.state);
 assert.equal(c.auditarIntegridadOT(c.otData[0]).checklist.completos,14);
 await c.completarOT();
 await new Promise(r=>setImmediate(r));
 assert.equal(f.commits.length,1,JSON.stringify({errors,notices,routes:requests.map(x=>x.route)}));
 const sale=await f.store.read(salePath);
 assert.equal(sale.estadoInst,'en_instalacion');
 assert.equal(sale.estadoPago,'pendiente_pago');
 assert.equal(f.get(F.ROOT+'/sales/s/sourceHash'),F.sourceDigest(sale));
 assert.equal(f.get('sv_client_history/v1/sources/ventas/s/row/status'),sale.estadoInst);
 assert.equal(f.get(otPath).estado,'con_observaciones');
 assert.equal(f.get(otPath).progreso,100);
 for(const k of ['inventario_operativo','comisiones','pagos','reclamos','gastos','ctaemp'])assert.deepEqual(f.state.sisventas[k],before.sisventas[k]);
 assert.deepEqual(requests.map(x=>x.route),['GET /ot/ciclo/disponible','POST /ot/ciclo']);
 const cmd=requests[1].body;
 assert.equal(cmd.changes.conformidadCliente,'con_observaciones');
 assert.equal(cmd.expectedOTHash,digest(before.sisventas.ordenes_trabajo.ot));
 assert.equal(Object.hasOwn(cmd.changes,'checks'),false);
 const saved=await f.store.readAsUser(otPath,f.identity);
 assert.equal(saved._svListRevision,4);
 assert.equal(saved._svListOperation,cmd.id);
 assert.equal(f.get(Lists.index+'/ordenes_trabajo/ot')._svListRevision,4);
 assert.deepEqual(saved.materiales,[]);
 assert.equal(sale._svReadRevision,versioned?6:undefined);
 assert.equal(sale._svReadOperation,versioned?'demo-prev':undefined);
 assert.deepEqual(f.get(checkPath),before.sv_ot_checklists.ot);
 assert.equal(f.get('sv_labor_receipts/'+cmd.id).result.committed,true);
 assert.equal(f.get('sv_commercial_pages/v1/records/sales/s/balanceCents'),10000);
 assert.deepEqual(Object.keys(f.commits[0]).filter(k=>/stock|inventario|comision|commission/i.test(k)),[]);
});

for(const role of ['tecnico','admin'])test('C3 UI stale OT before POST '+role,async()=>{
 const {f,c,requests,errors}=await lab(role);
 const send=c.fetch;
 c.fetch=async(url,init)=>{
  if(init.method==='POST')f.set(otPath+'/_svListRevision',4);
  return send(url,init);
 };
 // A 409 under the lease stays unresolved until a receipt is checked.
 // Do not issue a resolution write as part of this diagnostic.
 void c.completarOT();
 await new Promise(r=>setImmediate(r));
 assert.equal(f.commits.length,0);
 const pending=c.SVLaborWriteRecovery.state();
 assert.equal(pending?.status,'unknown');
 assert.equal(pending.id,requests[1].body.id);
 assert.throws(()=>c.SVLaborWriteRecovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
 assert.equal(errors[0][1],409);
 assert.equal(requests.filter(x=>x.route==='POST /ot/ciclo').length,1);
 assert.equal(f.get(salePath).estadoInst,'pendiente_inst');
 assert.equal(f.get(otPath).estado,'en_progreso');
});

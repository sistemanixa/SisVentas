'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),{create}=require('../js/modules/ot-lifecycle'),{load}=require('./helpers/app-functions.cjs'),{digest}=require('../cotizador/labor-guard');
function fixture(){
 let snapshot,release,fail=false,ot={id:'OT-FICTION',_svListRevision:1,estado:'en_curso',materiales:[],checks:{fase:[false]}};
 const notice={style:{display:'none'}},detail={style:{display:'block'}},nodes={'ot-aviso-cambio-externo':notice,'ot-detalle-view':detail},user={uid:'u'};
 const c={console,Date,otActualId:'ot',otData:[{...structuredClone(ot),fbKey:'ot'}],CHECKLISTS:{fase:['uno']},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:user},fbDB:{},FB_PATHS:{ordenesTrabajo:'sisventas/ordenes_trabajo'},PERMISOS_ROLES:{admin:{indiceRevision:1}},svPuedeLeerDominio:()=>true,svCapturarContextoOperacion:()=>()=>true,_suscribirModuloUnaVez:(_,p,cb)=>snapshot=cb,document:{getElementById:id=>nodes[id]||null},_chequearCambioHistCliente(){},crypto:webcrypto,fbRef:(_,p)=>p,fbGet:async()=>({val:()=>structuredClone(ot)}),SVLaborWrites:{hash:async x=>digest(x)},SVLaborWriteRecovery:{assertAvailable(){},execute:async(_,send,check)=>{const result=await send();check();return result;}},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fiction.invalid'}};
 c.window=c;vm.createContext(c);load(c,['normalizarChecklistOT','otHuellaDetalle','fbCargarOTs']);c.SVOTLifecycle=create(c);c._otDetalleHuella=c.otHuellaDetalle(c.otData[0]);c.fbCargarOTs();
 const emit=value=>snapshot({val:()=>({ot:structuredClone(value)})});
 c.fetch=async(url,args)=>{const body=JSON.parse(args.body);ot={...ot,_svListRevision:2,conformidadCliente:'conforme'};await new Promise(r=>release=r);if(fail)return{ok:false,status:409,json:async()=>({mensaje:'Cambio concurrente',svLaborAttempted:false})};return{ok:true,status:200,json:async()=>({ok:true,committed:true,operationId:body.id,ot:structuredClone(ot)})};};
 return{c,notice,emit,ot:()=>structuredClone(ot),release:()=>release(),reject:()=>fail=true,wait:async()=>{while(!release)await new Promise(r=>setImmediate(r));}};
}
test('own listener echo before and long after confirmation does not produce an external-edit warning',async()=>{const f=fixture(),task=f.c.SVOTLifecycle.save(f.c.otData[0],{conformidadCliente:'conforme'},{kind:'close'});await f.wait();f.c._otGuardandoLocalHasta=0;f.emit(f.ot());assert.equal(f.notice.style.display,'none');f.release();await task;assert.equal(f.notice.style.display,'none');f.c._otGuardandoLocalHasta=0;f.emit(Object.fromEntries(Object.entries(f.ot()).reverse()));assert.equal(f.notice.style.display,'none');assert.equal(f.c._otDetalleHuella,f.c.otHuellaDetalle(f.c.otData[0]));});
test('same user on another device is still a real change, even inside the old grace period',async()=>{const f=fixture(),task=f.c.SVOTLifecycle.save(f.c.otData[0],{conformidadCliente:'conforme'},{kind:'close'});await f.wait();f.release();await task;f.c._otGuardandoLocalHasta=Date.now()+60000;f.emit({...f.ot(),_svListRevision:3,observacionesCierre:'Otra edición'});assert.equal(f.notice.style.display,'flex');});
test('concurrent data arriving during a rejected operation is shown after failure, not discarded',async()=>{const f=fixture(),task=f.c.SVOTLifecycle.save(f.c.otData[0],{conformidadCliente:'conforme'},{kind:'close'});await f.wait();f.emit({...f.ot(),_svListRevision:3,observacionesCierre:'Otra edición'});assert.equal(f.notice.style.display,'none');f.reject();f.release();await assert.rejects(task);assert.equal(f.notice.style.display,'flex');});
test('a newer listener revision wins over the acknowledged older snapshot',async()=>{const f=fixture(),task=f.c.SVOTLifecycle.save(f.c.otData[0],{conformidadCliente:'conforme'},{kind:'close'});await f.wait();f.emit({...f.ot(),_svListRevision:3,observacionesCierre:'Preservar'});f.release();await task;assert.equal(f.c.otData[0]._svListRevision,3);assert.equal(f.notice.style.display,'flex');});
for(const kind of ['session','auth','db','role','permission','viewAs'])test('confirmed feedback cannot cross '+kind,()=>{const f=fixture(),ot=f.c.otData[0];f.c.SVOTLifecycle.rememberSnapshot(ot);if(kind==='session')f.c._svOperacionesSesionEpoch=1;if(kind==='auth')f.c.fbAuth.currentUser={uid:'u'};if(kind==='db')f.c.fbDB={};if(kind==='role')f.c.currentRole='tecnico';if(kind==='permission')f.c.PERMISOS_ROLES.admin.indiceRevision++;if(kind==='viewAs')f.c._impersonacionOriginal={};assert.equal(f.c.SVOTLifecycle.snapshotStatus(ot),null);});
test('remembering a confirmed OT never creates reads, writes or polling',()=>{const f=fixture();f.c.fetch=()=>assert.fail('No IO');f.c.fbGet=()=>assert.fail('No IO');f.c.SVOTLifecycle.rememberSnapshot(f.c.otData[0]);assert.equal(f.c.SVOTLifecycle.snapshotStatus(f.c.otData[0]),'confirmed');});

test('la OT confirmada sin ramas vacías limpia el aviso, sin perder cambios válidos',()=>{
 const f=fixture(),row=f.c.otData[0];
 row.opcional={nota:null,fotos:[]};
 f.c._otDetalleHuella=f.c.otHuellaDetalle(row);
 f.c.SVOTLifecycle.rememberSnapshot(row);
 const echo=f.ot();delete echo.materiales;
 f.emit(echo);assert.equal(f.notice.style.display,'none');
 f.emit({...echo,prioridad:false});assert.equal(f.notice.style.display,'flex');
 f.emit(echo);assert.equal(f.notice.style.display,'none');
 f.emit({...echo,importe:0});assert.equal(f.notice.style.display,'flex');
});

test('una nota ya pintada no pide actualizar, un cambio de estado simultáneo sí',()=>{
 const f=fixture(),get=f.c.document.getElementById;
 f.c.document.getElementById=id=>id==='ot-notas-lista'?{}:get(id);
 let count=0;f.c.otRenderNotas=()=>count++;
 f.emit({...f.ot(),notasTecnico:{n:{texto:'visible'}}});
 assert.equal(count,1);assert.equal(f.notice.style.display,'none');
 f.emit({...f.ot(),estado:'completada',notasTecnico:{n:{texto:'actualizada'}}});
 assert.equal(f.notice.style.display,'flex');
});

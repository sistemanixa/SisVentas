'use strict';const{test}=require('node:test'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto'),{create}=require('../js/core/ot-sale-origin.v1');
function fixture(){const events={},reads=[],user={uid:'u'},r={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:user},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},document:{hidden:false,addEventListener:(n,f)=>events[n]=f},svPuedeLeerDominio:()=>true,crypto:webcrypto,fbRef:(_,p)=>p,fbGet:async p=>{reads.push(p);return{val:()=>({id:'V-FICTICIA',total:999})};}};return{r,reads,events,api:create(r),ot:{id:'OT-FICTICIA',ventaFbKey:'sale-fiction'}};}
test('origen OT ausente de caché se consulta por clave, sin descargar historial',async()=>{const f=fixture();assert.equal(f.api.state(f.ot).status,'unrequested');await f.api.ensure(f.ot);assert.equal(f.api.state(f.ot).status,'ready');assert.equal(f.api.state(f.ot).record.id,'V-FICTICIA');assert.deepEqual(f.reads,['sisventas/ventas/sale-fiction']);await f.api.ensure(f.ot);assert.equal(f.reads.length,1);});
test('técnico sin lectura comercial no obtiene datos ni se marca venta inexistente',async()=>{const f=fixture();f.r.svPuedeLeerDominio=()=>false;await f.api.ensure(f.ot);assert.equal(f.api.state(f.ot).status,'restricted');assert.equal(f.api.state(f.ot).record,null);assert.deepEqual(f.reads,[]);});
test('venta inexistente sólo se confirma tras la lectura, permiso denegado es error distinto',async()=>{const f=fixture();f.r.fbGet=async()=>({val:()=>null});await f.api.ensure(f.ot);assert.equal(f.api.state(f.ot).status,'missing');f.api.reset();f.r.fbGet=async()=>{throw Error('PERMISSION_DENIED');};await f.api.ensure(f.ot);assert.equal(f.api.state(f.ot).status,'error');});
test('respuesta tardía de otra sesión no queda disponible',async()=>{const f=fixture();let resolve;f.r.fbGet=()=>new Promise(r=>resolve=r);const task=f.api.ensure(f.ot);f.r.currentUserUid='other';resolve({val:()=>({total:999})});await task;assert.equal(f.api.state(f.ot).record,null);assert.notEqual(f.api.state(f.ot).status,'ready');});
test('referencia histórica ambigua se distingue de una clave no encontrada',async()=>{const f=fixture();delete f.ot.ventaFbKey;f.ot.ventaId='V-FICTICIA';f.r.fbGet=async()=>({val:()=>({a:true,b:true})});await f.api.ensure(f.ot);assert.equal(f.api.state(f.ot).status,'ambiguous');assert.equal(f.api.state(f.ot).record,null);});
test('cambiar OT o cerrarla retira la escucha anterior y un error puede reintentarse al abrir',async()=>{const f=fixture();let stops=0;f.r.fbOnValue=()=>()=>stops++;await f.api.open(f.ot);await f.api.open({id:'OT-OTRA',ventaFbKey:'other'});assert.equal(stops,1);f.events['sisventas:ot-closed']();assert.equal(stops,2);f.r.fbGet=async()=>{throw Error('red ficticia');};await f.api.open(f.ot);assert.equal(f.api.state(f.ot).status,'error');f.r.fbGet=async()=>({val:()=>({id:'V-FICTICIA'})});await f.api.open(f.ot);assert.equal(f.api.state(f.ot).status,'ready');});
test('ocultar la ventana retira la lectura y no conserva un origen listo',async()=>{const f=fixture();let stops=0;f.r.fbOnValue=()=>()=>stops++;await f.api.open(f.ot);f.r.document.hidden=true;f.events.visibilitychange();assert.equal(stops,1);assert.equal(f.api.state(f.ot).record,null);});

for(const role of ['administrativo','vendedor','tecnico_vendedor'])test('historical OT origin uses authorized point read, never a private raw listener: '+role,async()=>{
 const f=fixture();f.r.currentRole=role;f.r.PERMISOS_ROLES[role]={indiceRevision:1};let requests=0,listener;
 f.r.fbGet=async path=>{f.reads.push(path);assert.equal(path,'sv_commercial_pages/v1/coverage');return{val:()=>({schema:1,ready:true,generation:'fixture',revision:1})};};
 f.r.SVCommercialOwnership={request:async(domain,path)=>{assert.equal(domain,'ventas');assert.equal(path,'registro/sale-fiction');requests++;return{record:{id:'V-LEGACY',fbKey:'sale-fiction',items:[{qty:1}]}};}};
 f.r.fbOnValue=(ref,callback)=>{assert.equal(ref,'sv_commercial_pages/v1/coverage');listener=callback;return()=>{};};
 await f.api.open(f.ot);assert.equal(f.api.state(f.ot).status,'ready');assert.equal(requests,1);
 listener({val:()=>({generation:'fixture',revision:1})});assert.equal(requests,1);
 listener({val:()=>({generation:'fixture',revision:2})});await new Promise(r=>setImmediate(r));assert.equal(requests,2);assert.equal(f.api.state(f.ot).status,'ready');
 f.r.SVCommercialOwnership.request=async()=>{throw Object.assign(Error('Denied'),{status:404});};listener({val:()=>({generation:'fixture',revision:3})});await new Promise(r=>setImmediate(r));assert.equal(f.api.state(f.ot).status,'restricted');assert.equal(f.api.state(f.ot).record,null);
});

test('late authorized OT response after role revocation is discarded',async()=>{
 const f=fixture();f.r.currentRole='administrativo';f.r.PERMISOS_ROLES.administrativo={indiceRevision:1};let resolve;
 f.r.SVCommercialOwnership={request:()=>new Promise(r=>resolve=r)};const task=f.api.open(f.ot);await new Promise(r=>setImmediate(r));f.r.PERMISOS_ROLES.administrativo.indiceRevision++;resolve({record:{id:'V-LEGACY'}});await task;assert.notEqual(f.api.state(f.ot).status,'ready');assert.equal(f.api.state(f.ot).record,null);
});
test('an already ready OT origin is unavailable after permission removal or offline',async()=>{const f=fixture();await f.api.open(f.ot);assert.equal(f.api.state(f.ot).status,'ready');f.r.svPuedeLeerDominio=()=>false;assert.equal(f.api.state(f.ot).status,'restricted');assert.equal(f.api.state(f.ot).record,null);f.r.svPuedeLeerDominio=()=>true;f.r.navigator={onLine:false};assert.equal(f.api.state(f.ot).status,'error');assert.equal(f.api.state(f.ot).record,null);});
test('control real de OT no confunde pendiente o restringido con inexistente',()=>{const{load}=require('./helpers/app-functions.cjs');for(const status of ['unrequested','loading','error','restricted','missing','ambiguous']){const c=load({_svResolverClienteRegistro:()=>({}),otResolverOrigen:()=> 'venta',otBuscarVentaOrigen:()=>null,_otResolverDireccionCliente:()=> 'Dirección ficticia',otNotasNormalizadas:()=>[],otFotoUrlDeNota:()=>'',otFirmaUrl:()=>'',otEstaCerrada:()=>false,SVOTSaleOrigin:{state:()=>({status,message:'Fallo ficticio'})},document:{getElementById:()=>null},otCustodiaValidarCierre:()=>({ok:true})},['auditarIntegridadOT']);const result=c.auditarIntegridadOT({cliente:'Cliente ficticio',tecnico:'Persona ficticia',checks:{uno:[true]}});assert.equal(result.bloqueos.some(b=>b.area==='Venta'),['missing','ambiguous'].includes(status));if(['unrequested','loading','error'].includes(status))assert.equal(result.listaParaCerrar,false);}});

test('Administrativo material access is scoped to the technical OT and refresh revalidates it',async()=>{const f=fixture();f.ot.fbKey='ot-fiction';f.r.currentRole='administrativo';f.r.PERMISOS_ROLES.administrativo={indiceRevision:1};f.r.tienePermiso=()=>true;let n=0;f.r.SVCommercialOwnership={request:async(domain,path)=>{assert.equal(path,'registro/sale-fiction?para=materiales-ot&ot=ot-fiction');n++;return{record:{id:'V-FICTICIA'},projection:'ot-material-origin-v1'};}};await f.api.open(f.ot);assert.equal(f.api.state(f.ot).status,'ready');await f.api.refresh(f.ot);assert.equal(n,2);f.r.SVCommercialOwnership.request=async()=>({record:{id:'V-FICTICIA'}});await f.api.refresh(f.ot);assert.equal(f.api.state(f.ot).record,null);});
test('abrir OT archivada retira la escucha vigente y no vuelve a consultar su venta',async()=>{
 const f=fixture();let stops=0;
 f.r.fbOnValue=()=>()=>stops++;
 await f.api.open(f.ot);
 const archived={...f.ot,eliminado:true};
 f.events['sisventas:ot-opened']({detail:{ot:archived}});
 assert.equal(stops,1);
 for(const method of ['ensure','open','refresh']){
  assert.deepEqual(await f.api[method](archived),{status:'unrequested',record:null});
 }
 assert.deepEqual(f.reads,['sisventas/ventas/sale-fiction']);
 assert.equal(f.api.state(archived).record,null);
});

'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {create}=require('../cotizador/office-stock'),{createBackend,apply}=require('./helpers/labor-ui-flow.cjs');
const {digest}=require('../cotizador/labor-guard'),Recovery=require('../js/core/labor-write-recovery');
const productKey='p',body={id:'office-test-0001',productKey,quantity:8,reason:'Conteo de prueba'};
function fixture(){
 const inv={general:7,enCompra:3,stockFlowRevision:4,_svReadRevision:2,costoReferenciaStock:{unit:12,order:'old'}};
 const f=createBackend({inventario_operativo:{p:inv},productos:{p:{codigo:'P',nombre:'Producto',unidad:'Unidad'}}});
 apply(f.state,{'sv_operational_read_config':{schema:1,ready:true},'sv_labor_config/officeStockVersion':1,
  'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{stockoficina:true,productos:true},acciones:{stock:{ajustar:true}}}});
 const identity={uid:'u',claims:{uid:'u'}},calls=[];
 const service=create({store:f.store,guard:f.guard,queryPage:async(p,q)=>{calls.push([p,q]);return {};},enabled:true});
 return {...f,identity,service,calls};
}
function client(f,storage,inject){
 const root={fbDB:{app:{options:{databaseURL:'https://fake.invalid'}}},fbAuth:{currentUser:{uid:'u'}},currentRole:'admin',currentUserUid:'u',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  permisoModulo:()=>true,tienePermiso:()=>true,sessionStorage:storage,SVLaborWrites:{hash:async value=>digest(value)},
  SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'}};
 const calls=[];
 root.fetch=async(url,opt)=>{
  const req=JSON.parse(opt.body),method=url.split('/').pop();calls.push(method);
  const data=method==='operacion'?await f.gateway.resolve(f.identity,req):await f.service[method==='ajustar'?'save':'detail'](f.identity,req);
  return {ok:true,json:async()=>{if(inject)return inject(root,data);return {ok:true,...data};}};
 };
 root.SVLaborWriteRecovery=Recovery.create(root);
 vm.runInNewContext(fs.readFileSync('js/modules/office-stock-adapter.js','utf8'),{window:root,AbortSignal});
 return {root,calls,adapter:root.SVOfficeStockAdapter.create(),recovery:root.SVLaborWriteRecovery};
}
function storage(){
 const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m};
}
for(const [field,change] of [['base',r=>r.fbDB={...r.fbDB}],['permisos',r=>r.PERMISOS_ROLES.admin.indiceRevision++],['auth',r=>r.fbAuth={...r.fbAuth}],['servicio',r=>r.SISVENTAS_FUNCTIONS.cotizadorProveedor='https://otra.invalid']]){
 test('descarta detalle si cambia '+field+' durante JSON',async()=>{
  const f=fixture(),c=client(f,storage(),(root,data)=>{change(root);return {ok:true,...data};});
  await a.rejects(c.adapter.detail(productKey),/sesión|permisos/);
  a.equal(c.calls.length,1);a.equal(f.commits.length,0);
 });
}
test('no convierte lectura indefinida en alta de inventario',async()=>{
 const f=fixture(),read=f.store.read;
 f.store.read=p=>p==='sisventas/inventario_operativo/p'?undefined:read(p);
 await a.rejects(f.service.detail(f.identity,{productKey}),{statusCode:503});
});
test('clave válida de 128 caracteres no selecciona otra fila por truncamiento',async()=>{
 const f=fixture(),id='p'.repeat(128);
 apply(f.state,{['sisventas/productos/'+id]:{nombre:'Largo'},['sisventas/inventario_operativo/'+id]:{general:9,stockFlowRevision:2},['sisventas/inventario_operativo/'+id.slice(0,120)]:{general:88,stockFlowRevision:2}});
 await a.rejects(f.service.detail(f.identity,{productKey:id}),{code:'SV_OFFICE_STOCK_AMBIGUOUS'});
});
test('la misma consulta exacta se comparte sólo dentro de la página',async t=>{
 const f=fixture(),inventory={general:1,stockFlowRevision:1,codigo:123};
 apply(f.state,{'sisventas/compras_resumen/inventario_operativo':{'123':inventory,other:inventory}});
 await f.service.list(f.identity);
 const n=f.calls.length,unique=new Set(f.calls.map(x=>JSON.stringify(x))).size;
 t.diagnostic(JSON.stringify({n,unique}));
 a.equal(n,unique);
 await f.service.list(f.identity);a.equal(f.calls.length,n*2);
});
test('doble confirmación de la misma orden comparte resultado y guarda una sola vez',async()=>{
 const f=fixture(),c=client(f,storage()),{expectedHash}=await c.adapter.detail(productKey);
 const cmd={...body,expectedHash};
 const x=c.adapter.save(cmd),y=c.adapter.save({...cmd});
 a.equal(x,y);
 const result=await x;a.equal(result.committed,true);
 a.deepEqual(c.calls,['detalle','ajustar']);a.equal(f.commits.length,1);
});
for(const type of ['lost','empty','wrong-id'])test('recuperación al recrear Oficina '+type,async()=>{
 const f=fixture(),s=storage(),{expectedHash}=await f.service.detail(f.identity,{productKey});
 let notify;
 const unknown=new Promise(resolve=>notify=resolve);
 const c=client(f,s,(_,data)=>{
  if(type==='lost')throw Error('acuse perdido');
  return type==='empty'?{ok:true}:{...data,operationId:'otro'};
 });
 c.root.CustomEvent=class{constructor(name,{detail}){this.detail=detail;}};
 c.root.document={dispatchEvent:e=>{if(e.detail?.status==='unknown')notify('pending');}};
 const result=c.adapter.save({...body,expectedHash}).then(()=> 'accepted',()=> 'rejected');
 a.equal(await Promise.race([result,unknown]),'pending');
 const saved=s.getItem(c.recovery.STORAGE_KEY);
 a.equal(JSON.parse(saved)[0].id,body.id);
 a.equal(f.commits.length,1);
 const before=structuredClone(f.get('sisventas'));
 const d=client(f,s);d.recovery.restore();
 await a.rejects(d.adapter.save({...body,id:'other-attempt',expectedHash}),{code:'SV_LABOR_PENDING_OPERATION'});
 a.equal((await d.recovery.check()).status,'confirmed');a.equal(d.recovery.state(),null);
 a.deepEqual(d.calls,['operacion']);a.equal(f.commits.length,1);
 a.deepEqual(f.get('sisventas'),before);
 const item=before.inventario_operativo.p;
 a.equal(item.general,8);a.equal(item.enCompra,3);a.equal(item.stockFlowRevision,5);
 a.equal(Object.keys(item.ajustesConteo).length,1);
 a.equal(Object.hasOwn(item,'reservado'),false);
 a.equal(before.compras_resumen.inventario_operativo.p.stockFlowRevision,5);
});
const Count=require('../js/core/inventory-count-model.v1');
const original={general:3,enCompra:8,stockFlowRevision:6};
const intent={uid:'u',user:'Operador',ts:150,id:'cuenta01',expectedRevision:6,expectedGeneral:3,count:7,reason:'Conteo de oficina'};
for(const field of ['confirmacionesOT','regularizacionesOT','cancelacionesOT','correccionesOT'])test('recuento directo y Oficina bloquean registro mixto '+field,()=>{
 const mixed={...original,[field]:{old:true}},before=structuredClone(mixed);
 a.equal(require('../cotizador/office-stock-read-model').project(mixed).inventoryState,'legacy');
 a.throws(()=>Count.plan(mixed,intent));a.deepEqual(mixed,before);
});
for(const mutation of [{fecha:151},{cantidadAnterior:5},{diferencia:7},{tipo:'otro'},{reservadoAlContar:0}]){
 test('el ID solo no prueba el mismo recuento '+Object.keys(mutation)[0],()=>{
  const done=Count.plan(original,intent);
  Object.assign(done.ajustesConteo.cuenta01,mutation);
  a.throws(()=>Count.plan(done,intent));
 });
}
test('un evento anterior válido no deshace conteos posteriores',()=>{
 const done=Count.plan(original,intent);
 const other=Count.plan(done,{...intent,id:'otro',ts:180,expectedRevision:7,expectedGeneral:7,count:2});
 a.deepEqual(Count.plan(other,intent),other);
 a.equal(other.general,2);a.equal(other.stockFlowRevision,8);
 a.throws(()=>Count.plan({...done,stockFlowRevision:6},intent));
});
test('una segunda cantidad no reemplaza el intento mientras se calcula su huella',async()=>{
 const f=fixture(),c=client(f,storage()),{expectedHash}=await c.adapter.detail(productKey);
 const cmd={...body,expectedHash};
 const first=c.adapter.save(cmd);await a.rejects(c.adapter.save({...cmd,quantity:5}),/curso/);
 a.equal((await first).committed,true);a.equal(f.commits.length,1);
 a.equal(f.get('sisventas/inventario_operativo/p/general'),8);
});
test('reapertura del módulo con el mismo coordinador no reemplaza promesa en vuelo',async()=>{
 const f=fixture(),c=client(f,storage()),{expectedHash}=await c.adapter.detail(productKey);
 const reopened=c.root.SVOfficeStockAdapter.create(),cmd={...body,expectedHash};
 const one=c.adapter.save(cmd),other=reopened.save({...cmd});
 await a.rejects(other,/curso/);a.equal((await one).committed,true);
 a.deepEqual(c.calls,['detalle','ajustar']);a.equal(f.commits.length,1);
});
test('dos intenciones distintas sobre el mismo inventario sólo aplican una revisión',async()=>{
 const f=fixture(),{expectedHash}=await f.service.detail(f.identity,{productKey});
 const results=await Promise.allSettled([8,9].map(quantity=>f.service.save(f.identity,{...body,id:body.id+quantity,quantity,expectedHash})));
 a.equal(results.filter(r=>r.status==='fulfilled').length,1);
 a.equal(results.find(r=>r.status==='rejected').reason.code,'SV_OFFICE_STOCK_CONFLICT');
 a.equal(f.commits.length,1);
 const stock=f.get('sisventas/inventario_operativo/p');
 a.equal(stock.stockFlowRevision,5);a.equal(stock.enCompra,3);
 a.equal(Object.keys(stock.ajustesConteo).length,1);
});

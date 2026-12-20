'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./helpers/app-functions.cjs');
const {createBudgetSaveFixture} = require('./helpers/budget-save-fixture.cjs');
const {normalizeRtdb} = require('../cotizador/payment-membership-index');
const key = 'manual-1', path = 'sisventas/presupuestos/' + key;
const title = 'pp-titulo-solucion';

function row({desc,qty,punit,disc}) {
  const fields = {
    '.desc-txt-clean': {textContent:desc}, '.qty,.ppqty': {value:String(qty)},
    '.price,.ppprice': {value:String(punit),dataset:{}}, '.disc': {value:String(disc)}
  };
  return {dataset:{},querySelector:s=>fields[s] || null};
}

async function session(saved) {
  const f = await createBudgetSaveFixture();
  const {c,nodes,records,clone,calls} = f;
  const query = c.document.querySelectorAll, allowed = c.tienePermiso, service = c.fetch;
  const rows = [];
  nodes['pp-numero'] = {value:''};
  nodes['pp-cli-id'] = {value:''};
  nodes['pp-descuento'].removeAttribute = ()=>{};
  nodes['btn-guardar-principal-ppto'].setAttribute = function(k,v){this[k]=v;};
  nodes['pp-total'].textContent = '2420';
  nodes['pp-iva'].textContent = '420';
  c.document.querySelectorAll = s=>s==='#pp-body tr'?rows:query(s);
  c.svDrafts.begin = ()=>{};
  Object.assign(c,{
    permisoModulo:m=>m==='presupuesto',
    tienePermiso:p=>p==='presupuestos.editar'||allowed(p),
    toggleImagenComprobante(){},iaMarcarPresupuesto(){},togglePptoDetalle(){},
    actualizarAccesoVentasClientePpto(){},mostrarDomicilioOperacionSeleccionado(){},
    calcVencimiento(){},calcPpTotales(){},_svResolverClienteRegistro:c.clienteSeleccionadoPpto,
    addPpRow(){rows.length=0;},
    pptoCargarItemsEnEditor(p){rows.push(...p.items.map(row));}
  });
  load(c,['pptoPuedeEditar','puedeEditarPresupuestoPermiso','pptoNumeroGuardado',
    'abrirNuevoPresupuesto','abrirEditorPpto','getPpItems']);
  f.pushes=[]; f.rest=[]; f.tx=[];
  c.fbPush = async(ref,value)=>{
    assert.equal(ref.path,'sisventas/presupuestos');
    f.pushes.push(clone(value));
    records[key]=normalizeRtdb(clone(value));
    return {key};
  };
  c.fbRunTransaction = async(ref,update,options)=>{
    assert.equal(ref.path,path);
    assert.equal(options.applyLocally,false);
    const next=update(clone(records[key]));
    f.tx.push(clone(next));
    if(next===undefined)return {committed:false};
    records[key]=normalizeRtdb(clone(next));
    calls.commits.push(clone(records[key]));
    return {committed:true,snapshot:{val:()=>clone(records[key])}};
  };
  c.fetch = async(input,options={})=>{
    const url=new URL(String(input));
    if(url.origin==='https://service.fixture.invalid')return service(input,options);
    f.rest.push(options.method||'GET');
    assert.equal(url.origin+url.pathname,'https://db.fixture.invalid/'+path+'.json');
    assert.equal(f.rest.at(-1),'GET');
    return {ok:true,status:200,headers:{get:()=>'"version"'},json:async()=>clone(records[key])};
  };
  if(saved){
    Object.assign(records,clone(saved));
    await c.SVCommercialOwnership.refresh('presupuestos');
  }else{
    c.abrirNuevoPresupuesto();
    nodes['pp-venc'].value=nodes['pp-fecha'].value;
    nodes['pp-cli'].value='Cliente ficticio';
    nodes['pp-cli-id'].value='cliente-ficticio';
    nodes[title].value='Original';
    rows.push(row({desc:'Manual',qty:2,punit:1000,disc:0}));
    await c.guardarPresupuesto('borrador');
    assert.equal(f.pushes.length,1,JSON.stringify(calls.notices));
    for(const k of ['autorizacionDescuento','aprobadoPor','aprobadoEn','aprobadoUid']){
      assert.equal(f.pushes[0][k],null);
      assert.equal(Object.hasOwn(records[key],k),false);
    }
    assert.equal(nodes['ppto-list-view'].style.display,'block');
    assert.equal(records[key].estado,'borrador');
    assert.equal(records[key].total,2420);
    assert.equal(records[key].subtotal,2000);
    assert.equal(records[key].items.length,1);
    assert.equal(records[key].items[0].desc,'Manual');
    assert.equal(records[key].items[0].cod,'');
    assert.equal(Object.hasOwn(records[key],'fbKey'),false);
  }
  c.abrirEditorPpto(key);
  assert.equal(c._pptoEditandoFbKey,key,JSON.stringify(calls.notices));
  assert.equal(nodes[title].value,'Original');
  f.rename=async value=>{
    nodes[title].value=value;
    await c.guardarPresupuesto('borrador');
  };
  return f;
}

for(const cold of [false,true]){
  test('Borrador manual → sólo título '+(cold?'en sesión nueva':'sin recargar la lista'),async()=>{
    const first=await session();
    const f=cold?await session(first.records):first;
    const before=f.clone(f.records);
    await f.rename('Nuevo título');
    assert.equal(f.calls.commits.length,1,JSON.stringify(f.calls.notices));
    assert.equal(first.pushes.length,1);
    assert.equal(f.pushes.length,cold?0:1);
    assert.equal(f.calls.reads.length,cold?2:1);
    assert.equal(f.tx.length,1);
    assert.deepEqual(f.rest,[]);
    const record=f.records[key];
    assert.equal(record.audit.length,2);
    assert.equal(record.audit[1].accion,'Presupuesto guardado como borrador');
    // El editor inicializa estos cuatro campos vacíos al persistir una edición.
    assert.deepEqual(f.records,{...before,[key]:{...before[key],tituloSolucion:'Nuevo título',
      audit:[...before[key].audit,record.audit[1]],costosTrasladoExteriorARS:0,empleadoId:'',empFbKey:'',ventaId:''}});
    assert.deepEqual(f.list().filter(p=>p.fbKey===key),[{...record,fbKey:key}]);
    assert.equal(f.nodes['ppto-list-view'].style.display,'block');
  });
}

test('Dos editores abiertos sobre el alta → el rezagado conserva el formulario y no sobrescribe',async()=>{
  const a=await session();
  const b=await session(a.records);
  await b.rename('Cambio confirmado');
  assert.equal(b.calls.commits.length,1);
  assert.equal(b.records[key].tituloSolucion,'Cambio confirmado');
  // Se publica el commit en el almacenamiento de A sin refrescar su lista ni el editor.
  Object.assign(a.records,a.clone(b.records));
  const before=a.clone(a.records), completed=a.calls.complete;
  await a.rename('Mi propuesta');
  assert.deepEqual(a.tx,[undefined]);
  assert.deepEqual(a.rest,['GET']);
  assert.equal(a.calls.commits.length,0);
  assert.equal(a.pushes.length,1);
  assert.equal(a.calls.complete,completed);
  assert.match(a.calls.notices.at(-1).message,/Otro usuario modificó/);
  assert.equal(a.nodes['ppto-form-view'].style.display,'block');
  assert.equal(a.nodes[title].value,'Mi propuesta');
  assert.deepEqual(a.records,before);
});

function visualizar(c,event={records:[]}){
  const vm=require('node:vm'),fs=require('node:fs');
  load(c,['buscarPptoPorRef']);
  let snapshot;
  c.isAuthenticated=true;
  c.addEventListener=c.document.addEventListener=()=>{};
  c.svDrafts.subscribe=notify=>{
    notify({ownerUid:c.currentUserUid,ready:true,...event});
    return ()=>{};
  };
  c.SVBudgetPresentationView={create:()=>({render:value=>{snapshot=value;},close(){}})};
  c.SVBudgetLivePresentationModel=require('../js/core/budget-presentation-model.js');
  const file='modules/budget-presentation';
  vm.runInContext(fs.readFileSync(require.resolve('../js/'+file+'.js'),'utf8'),c);
  c.SVBudgetPresentation.open(key);
  c.SVBudgetPresentation.close();
  return snapshot?.title;
}

test('V4-01 Volver y Visualizar respeta el último confirmado local hasta refrescar',async()=>{
  const a=await session(),b=await session(a.records);
  await b.rename('Confirmado B');
  assert.equal(visualizar(b.c),'Confirmado B');
  Object.assign(a.records,a.clone(b.records));
  await a.rename('Rechazado A');
  assert.match(a.calls.notices.at(-1).message,/Otro usuario modificó/);
  assert.equal(a.nodes[title].value,'Rechazado A');
  const draft={id:'local',schema:1,kind:'presupuesto',updated:Date.now(),original:a.clone(a.c.buscarPptoPorRef(key)),
    data:{edit:key,fields:[{id:title,value:a.nodes[title].value}]}};
  const source=require('node:fs').readFileSync(require.resolve('../js/modules/commercial-drafts.js'),'utf8');
  // El borrador ya está en memoria. Reutilizamos la salida y el evento de la versión activa.
  const leave=source.match(/leave: (function \(kind\) \{[\s\S]*?\}) \};/)[1];
  const observer=source.match(/function observerSnapshot\(\) \{[\s\S]*?\n  \}/)[0];
  const owner=a.c.currentUserUid;
  const drafts=require('node:vm').runInNewContext('({leave:'+leave+',snapshot:'+observer+'})',{
    flush(){},sessions:{presupuesto:{id:draft.id}},localScope:()=>true,records:()=>[draft],
    leftBudgets:new Map(),notifyObservers(){},owner,user:()=>owner,canSync:()=>true,
    prefix:()=>'',localStorage:{},cloudReady:true,cloudOwner:owner
  });
  a.c.svDrafts.leave=drafts.leave;
  await a.c.volverListaPpto();
  assert.equal(a.c._pptoEditandoFbKey,null);
  assert.equal(visualizar(a.c),'Original');
  const event=drafts.snapshot();
  assert.equal(visualizar(a.c,event),'Original');
  assert.deepEqual([...event.leftBudgetIds],['local']);
  assert.equal(visualizar(a.c,{records:[draft]}),'Rechazado A');
  await a.c.SVCommercialOwnership.refresh('presupuestos');
  assert.equal(visualizar(a.c,event),'Confirmado B');
  assert.equal(a.calls.commits.length,0);
  assert.deepEqual(a.records,b.records);
});


test('V4-01 edición por acción y módulo, veto al convertido o vinculado',()=>{
  const c={document:{addEventListener(){}},setTimeout(){},permisoModulo:m=>m==='presupuesto'};
  c.window=c;
  load(c,['pptoPuedeEditar','puedeEditarPresupuestoPermiso']);
  require('node:vm').runInContext(require('node:fs').readFileSync(require.resolve('../js/modules/action-permissions.js'),'utf8'),c);
  for(const role of ['admin','administrativo','vendedor','tecnico_vendedor','tecnico']){
    c.currentRole=role;
    const config={bloqueados:[]};
    c.PERMISOS_ROLES={[role]:config};
    const edit=c.puedeEditarPresupuestoPermiso;
    assert.equal(edit({estado:'borrador'}),['admin','administrativo'].includes(role),role);
    config.acciones={presupuestos:{editar:true}};
    assert.equal(edit({estado:'borrador'}),true,role);
    assert.equal(edit({estado:'convertido'}),false,role);
    assert.equal(edit({estado:'borrador',ventaId:'VE-demo'}),false,role);
    config.bloqueados=['presupuesto'];
    assert.equal(edit({estado:'borrador'}),false,role);
    config.bloqueados=[];
    config.acciones.presupuestos.editar=false;
    assert.equal(edit({estado:'borrador'}),false,role);
  }
});

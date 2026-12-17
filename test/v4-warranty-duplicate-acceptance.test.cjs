'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {load}=require('./helpers/app-functions.cjs');
const data={serie:'SERIE-FICTICIA',equipoCodigo:'P',productoFbKey:'p',clienteFbKey:'c',ventaFbKey:'v',fechaInst:'2026-12-01',meses:12,fechaVenc:'2027-12-01'};
function fixture(){
 const db=new Map(),attempts=[];
 const page=()=>{
  const c={fbDB:db,currentUser:'Prueba',currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},permisoModulo:k=>k==='garantias',garantiasRegistradasData:[],SVDataReadiness:{status(keys){assert.deepEqual([...keys],['garantias']);return {ready:true,errors:[]};}},
   notify(){},fbRef:(_,path)=>path,SVLaborWrites:{hash:async v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex')},
   svTransaccionConEstadoActual:async(path,transform)=>{
    assert.match(path,/^sisventas\/garantias\/g4_[a-f0-9]{64}$/);
    const next=transform(db.get(path)??null);
    if(next!==undefined){attempts.push({path,record:structuredClone(next)});db.set(path,structuredClone(next));}
    return {committed:next!==undefined,snapshot:{val:()=>db.get(path)}};
   }};
  c.window=c;return load(c,['guardarGarantia','svCapturarContextoOperacion']);
 };
 return {page,attempts,db};
}
test('V4-30 dos altas simultáneas de la misma serie y venta guardan una cobertura',async()=>{
 const {page,attempts}=fixture();
 await Promise.all([page().guardarGarantia({...data}),page().guardarGarantia({...data})]);
 assert.equal(attempts.length,1);
 for(const key of Object.keys(data))assert.equal(attempts[0].record[key],data[key]);
});
test('V4-30 recuperación tras confirmación perdida y conflicto de duración',async()=>{
 const {page,attempts}=fixture(),c=page(),save=c.svTransaccionConEstadoActual;
 c.svTransaccionConEstadoActual=async(...args)=>{await save(...args);throw Error('corte');};
 await assert.rejects(c.guardarGarantia(data),/corte/);
 assert.equal(await page().guardarGarantia({...data,serie:' serie-ficticia '}),true);
 await assert.rejects(page().guardarGarantia({...data,meses:6}),/distinta/);
 assert.equal(attempts.length,1);assert.equal(attempts[0].record.meses,12);
});
test('V4-30 respeta un registro histórico y separa dos ventas',async()=>{
 const {page,attempts}=fixture(),c=page();c.garantiasRegistradasData=[data];
 await c.guardarGarantia(data);assert.equal(attempts.length,0);
 await c.guardarGarantia({...data,ventaFbKey:'v2'});assert.equal(attempts.length,1);
});
test('V4-30 cambio de sesión antes de guardar no crea cobertura',async()=>{
 const {page,attempts}=fixture(),c=page(),promise=c.guardarGarantia(data);
 c.currentUserUid='otro';assert.equal(await promise,false);assert.equal(attempts.length,0);
});

test('V4-30 el formulario ng2 conserva serie, cliente, equipo, venta, meses e instalación',async()=>{
 const f=fixture(),c=f.page(),values={cli:'Cliente',venta:'V-1',eq:'Equipo 1',serie:'ABC-42',inst:'2026-12-13',meses:'6'};
 const nodes={};for(const [id,value] of Object.entries(values))nodes['ng2-'+id]={value};
 nodes['ng2-cli'].dataset={clienteKey:'c'};
 nodes['ng2-venta']._svGarantiaCurrent=()=>true;nodes['ng2-venta'].selectedOptions=[{dataset:{fbKey:'v'}}];
 nodes['ng2-eq'].selectedOptions=[{dataset:{productoKey:'p',codigo:'P'}}];
 let closed=0;
 Object.assign(c,{_modalTipo:'garantia',document:{getElementById:id=>nodes[id]},FORMS_CFG:{garantia:{fields:Object.keys(nodes).map(id=>({id}))}},cerrarModalNuevoGenerico:()=>closed++});
 load(c,['_garantiaFechaLocal','_garantiaVencimientoEquipo','guardarNuevoGenerico']);
 await c.guardarNuevoGenerico();assert.equal(closed,1);
 const r=f.attempts[0].record;
 assert.deepEqual([r.serie,r.cliente,r.equipo,r.venta,r.meses,r.fechaInst,r.fechaVenc],['ABC-42','Cliente','Equipo 1','V-1','6','2026-12-13','2027-06-13']);
 await c.guardarNuevoGenerico();assert.equal(f.attempts.length,1);
});

test('V4-30 no registra si la lectura está pendiente o falló',async()=>{
 const {page,attempts}=fixture(),c=page();
 for(const state of [{ready:false,errors:[]},{ready:true,errors:['garantias']}]){
  c.SVDataReadiness.status=()=>state;
  await assert.rejects(c.guardarGarantia(data),/carguen las garantías/);
 }
 assert.equal(attempts.length,0);
});
test('V4-30 conserva la garantía histórica que llegó durante la preparación',async()=>{
 const {page,attempts}=fixture(),c=page();
 c.SVLaborWrites.hash=async()=>{c.garantiasRegistradasData.push({...data,fbKey:'legacy'});return 'a'.repeat(64);};
 assert.equal(await c.guardarGarantia(data),true);
 assert.equal(attempts.length,0);
});
test('Alta sin serie identifica el mismo formulario tras pérdida de acuse y separa otra unidad',async()=>{
 const f=fixture(),c=f.page(),tx=c.svTransaccionConEstadoActual,record={...data,serie:''};
 const intent={},other={};let count=0;
 c.fbPush=()=>{throw Error('No se admite alta ciega');};
 c.crypto=crypto.webcrypto;
 c.svTransaccionConEstadoActual=async(...args)=>{const result=await tx(...args);if(++count===1)throw Error('sin acuse');return result;};
 await assert.rejects(c.guardarGarantia(record,intent),/sin acuse/);
 assert.equal(await c.guardarGarantia(record,intent),true);assert.equal(f.attempts.length,1);
 await assert.rejects(c.guardarGarantia({...record,equipoCodigo:'P2'},intent),/distinta/);
 assert.equal(await c.guardarGarantia(record,other),true);assert.equal(f.attempts.length,2);
});
test('Sin clave de venta, sin permiso o con sesión retirada no despacha garantía',async()=>{
 const f=fixture(),c=f.page();let pushes=0;c.fbPush=()=>pushes++;
 await assert.rejects(c.guardarGarantia({...data,ventaFbKey:''}),/venta/);
 c.permisoModulo=()=>false;assert.equal(await c.guardarGarantia(data),false);
 assert.equal(pushes,0);assert.equal(f.attempts.length,0);
});
test('Navegar a equipo exige permiso y conserva la identidad hasta abrir su ficha',()=>{
 const calls=[],c=fixture().page();let next;
 Object.assign(c,{svNavegarDirecto:(id,cb)=>{calls.push(id);next=cb;},abrirFichaEquipo:id=>calls.push(id)});
 load(c,['abrirEquipoDesdeGarantia']);c.abrirEquipoDesdeGarantia('eq');assert.deepEqual(calls,[]);
 c.permisoModulo=()=>true;c.abrirEquipoDesdeGarantia('eq');c.fbDB={};next();assert.deepEqual(calls,['equipos']);
 c.abrirEquipoDesdeGarantia('eq');next();assert.deepEqual(calls,['equipos','equipos','eq']);
});

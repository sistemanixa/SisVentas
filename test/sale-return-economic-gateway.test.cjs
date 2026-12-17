const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createLaborGuard,child,parts,put,digest}=require('../cotizador/labor-guard');
const {createLaborWriteGateway}=require('../cotizador/labor-write-gateway');
const Transition=require('../js/core/sale-budget-transition.v1.js'),Payments=require('../cotizador/payment-membership-index');
function fixture(conIva,reopen=false){
 const sale={id:'VENTA-FICTICIA',items:[{cod:'P',qty:2,punit:100,disc:10,sub:180,costoUnitarioCompra:25,costoTotalCompra:50,costoOrigen:'stock_ultimo_ingreso_final'},{desc:'Cero',qty:1,punit:0,sub:0,costoUnitarioCompra:0,costoVersion:1}],subtotal:162,descuento:38,descuentoGeneral:10,iva:conIva?34.02:0,total:conIva?196.02:162,conIva};
 let data={sv_labor_config:{schema:1,ready:true},sv_chat_roles:{u:{activo:true,rol:'admin'}},sv_permisos:{admin:{acciones:{ventas:{moverPresupuesto:true}}}},sisventas:{ventas:{s:sale}}},sequence=0,commits=0;
 const read=path=>child(data,parts(path)),set=(path,value)=>{data=put(data,parts(path),value);};
 set('sv_permisos/admin/indiceVersion',2);set('sv_permisos/admin/indiceModulos',{venta:true,presupuesto:true});
 for(const [path,value]of Object.entries(Payments.buildIndex({},{generation:'ficticia',ready:true}).patch))set(path,value);
 const store={read:async path=>read(path),readAsUser:async path=>read(path),query:async()=>({}),acquire:async lease=>set('sv_labor_guard',lease),abort:async()=>set('sv_labor_guard',null),commit:async patch=>{commits++;for(const [path,value]of Object.entries(patch))set(path,value);}};
 const guard=createLaborGuard({store,uuid:()=> 'fixture-'+(++sequence),delay:async()=>{}}),gateway=createLaborWriteGateway({auth:{verifyIdToken:async()=>({uid:'u'})},db:{ref:path=>({get:async()=>({val:()=>read(path)})})},guard,store,enabled:true});
 const original={id:'PP-ORIGINAL',estado:'convertido',ventaFbKey:'s',ventaId:sale.id,total:199,items:[{cod:'ORIGINAL'}],audit:[{accion:'Creado'}],ts:42};
 if(reopen){Object.assign(sale,{presupuestoFbKey:'original',pptoOrigen:original.id});set('sisventas/ventas/s',sale);set('sisventas/presupuestos/original',original);}
 const budget=reopen?Transition.reopenOriginal(sale,original,'s','u',100):{...Transition.toBudget(sale,{sourceFormat:'sale'}),id:'PP-FICTICIO',ventaOrigenFbKey:'s',ts:1},path=reopen?'sisventas/presupuestos/original':'sisventas/presupuestos/desde_venta_s';
 const command={id:'economic-fixture',kind:'atomic',purpose:'sale-return-to-budget',path:'',value:{'sisventas/ventas/s':null,[path]:budget},expectedHashes:{'sisventas/ventas/s':digest(sale),[path]:digest(reopen?original:null)}};
 return {gateway,store,set,command,budget,sale,read,original,get commits(){return commits;}};
}
for(const iva of [false,true])test('real gateway commits normalized discount and VAT with ACK '+iva,async()=>{const f=fixture(iva),result=await f.gateway.write({uid:'u',claims:{uid:'u'}},f.command);assert.equal(result.committed,true);assert.equal(f.commits,1);const saved=f.read('sisventas/presupuestos/desde_venta_s');assert.equal(saved.descuento,10);assert.equal(saved.descuentoAmt,18);assert.equal(saved.subtotal,180);assert.equal(saved.total,f.sale.total);assert.deepEqual(saved.items,f.sale.items);assert.equal(f.read('sisventas/ventas/s'),null);});
test('real gateway rejects altered discount or cost without commit',async()=>{for(const change of ['discount','cost']){const f=fixture(false);if(change==='discount')f.budget.descuentoGeneral=38;else f.budget.items[0].costoUnitarioCompra=0;await assert.rejects(f.gateway.write({uid:'u',claims:{uid:'u'}},f.command));assert.equal(f.commits,0);assert.equal(f.read('sisventas/ventas/s').total,162);}});
test('server packaged helpers exactly match browser canonical sources',()=>{for(const name of ['commercial-money.v1.js','sale-budget-transition.v1.js'])assert.equal(fs.readFileSync(require.resolve('../cotizador/commercial-models/'+name),'utf8').replace(/\r\n/g,'\n'),fs.readFileSync(require.resolve('../js/core/'+name),'utf8').replace(/\r\n/g,'\n'));});

test('real gateway rejects forged canonical transition metadata before commit',async()=>{
 for(const change of [{neto:89},{descuentoGeneralPorcentaje:99},{subtotalItems:1},{schema:2},{sourceFormat:'budget'},{porcentajeDerivado:true},null]){
  const f=fixture(false);if(change===null)delete f.budget.transicionEconomica;else Object.assign(f.budget.transicionEconomica,change);
  await assert.rejects(f.gateway.write({uid:'u',claims:{uid:'u'}},f.command),/metadatos económicos/);
  assert.equal(f.commits,0);assert.equal(f.read('sisventas/ventas/s').total,162);assert.equal(f.read('sisventas/presupuestos/desde_venta_s'),null);
 }
});

test('real gateway reopens the original record with its original amounts exactly once',async()=>{
 const f=fixture(true,true),actor={uid:'u',claims:{uid:'u'}};
 await f.gateway.write(actor,f.command);
 await f.gateway.write(actor,f.command);
 const saved=f.read('sisventas/presupuestos/original');
 assert.equal(f.commits,1);
 assert.equal(f.read('sisventas/ventas/s'),null);
 assert.equal(f.read('sisventas/presupuestos/desde_venta_s'),null);
 assert.equal(saved.total,f.original.total);
 assert.deepEqual(saved.items,f.original.items);
 assert.equal(saved.id,f.original.id);
 assert.deepEqual(saved.audit.slice(0,-1),f.original.audit);
});
for(const conversion of [true,false])for(const failure of ['none','denied','stale']){
 test('originals of '+(conversion?'conversion':'reopen')+' are independently authorized and joined '+failure,async()=>{
  const f=fixture(false,true),sale='sisventas/ventas/s',budget='sisventas/presupuestos/original';
  if(conversion){
   f.set(sale,null);
   f.set(budget,{id:'P',conversionEnCurso:{token:'fixture'}});
   f.command={id:'conversion-fixture',kind:'atomic',path:'',
    value:{[sale]:f.sale,[budget+'/estado']:'convertido',[budget+'/conversionEnCurso']:null},
    expectedHashes:{[sale]:digest(null),[budget]:digest(f.read(budget))}};
  }
  if(failure==='stale')f.command.expectedHashes[budget]=digest('different');
  const calls=[],read=f.store.readAsUser;
  let active=0,peak=0;
  f.store.readAsUser=async(path,actor)=>{
   calls.push(path);peak=Math.max(peak,++active);
   try{
    const original=await read(path,actor);
    if(failure==='denied'&&path===budget)throw Error('fixture denied');
    return original;
   }finally{active--;}
  };
  const before=structuredClone(f.read('sisventas'));
  const run=()=>f.gateway.write({uid:'u',claims:{uid:'u'}},f.command);
  if(failure==='none'){
   assert.equal((await run()).committed,true);assert.equal(f.commits,1);
  }else{
   await assert.rejects(run(),failure==='denied'?/fixture denied/:{code:'SV_CAS_CONFLICT'});
   assert.equal(f.commits,0);assert.deepEqual(f.read('sisventas'),before);
  }
  assert.equal(active,0);assert.equal(peak,2);assert.deepEqual(calls,[sale,budget]);
 });
}
test('retorno por Guard con SQLite exige cobertura en el commit o usa consultas históricas',async t=>{
 for(const scenario of ['ok','late','legacy']){
  const f=fixture(false);
  const db=require('../cotizador/commercial-sqlite-v4').open({kind:'v4-fictional',
   originals:{ventas:{s:f.sale},listas_materiales:{},agenda:{},ordenes:{},ordenesTrabajo:{},ordenes_trabajo:{},comisiones_generacion:{}}});
  t.after(()=>db.close());
  let queries=0;
  f.store.query=async()=>{queries++;return {};};
  f.store.readReturnIndex=db.readReturnIndex;
  if(scenario!=='legacy')f.store.commitReturnConditional=async(patch,lease,actor,coverage)=>{
   assert.equal(f.read('sv_labor_guard').fence,lease.fence);
   if(scenario==='late')db.apply(db.coverage(),{'sisventas/ordenes/late':{ventaFbKey:'s'}});
   const receipt=db.appendReturn(coverage,patch);
   const confirmed=db.confirmed(receipt.revision);
   assert.deepEqual(confirmed,{...patch});
   await f.store.commit(confirmed,lease,actor);
  };
  const result=f.gateway.write({uid:'u',claims:{uid:'u'}},f.command);
  if(scenario==='late'){
   await assert.rejects(result,{code:'SV_COMMERCIAL_STORAGE'});
   assert.equal(f.commits,0);
   assert.equal(db.confirmed(2),null);
   assert.equal(f.read('sisventas/ventas/s').id,f.sale.id);
  }else{
   assert.equal((await result).committed,true);
   assert.equal(f.commits,1);
  }
  if(scenario==='legacy'){
   assert.ok(queries>0);
   assert.equal(db.stats().returnStatements,0);
  }else{
   assert.equal(queries,0);
   assert.equal(db.stats().returnStatements,2);
  }
 }
});

'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/arca-period-fixture.cjs');
const {load}=require('./helpers/app-functions.cjs');
function setup(link){
 const f=create(),c=f.ctx,app={options:{databaseURL:'https://local.invalid'}};
 c.Date=Date;c.fbApp=c.fbAuth.app=c.fbDB.app=app;
 c.SVV4Session=require('../js/core/v4/session');
 c.document.removeEventListener=()=>{};
 load(c,['svCapturarContextoOperacion','_leerImporteFiscalFactura']);
 require('node:vm').runInContext(require('node:fs').readFileSync('js/modules/action-permissions.js','utf8'),c);
 const writes=[],asks=[],notes=[];
 const sale={fbKey:'saleA',factura:{cae:'12345000123450',numero:51},pagos:{p:{monto:20}},costoTotal:9};
 const rows={cf:[{fecha:'2026-11-01',totalIVA:21,archivoAdjunto:{ref:'local-only'}}],
 fv:[{fecha:'2026-11-02',totalIVA:42,...link},{fecha:'2026-10-01',totalIVA:4.15}]};
 Object.assign(c,{structuredClone,SVGuardedWrites:require('../js/core/guarded-writes'),ventasList:[sale],
  tienePermiso:key=>['creditofiscal.eliminarPeriodo','facturas.eliminarPeriodo'].includes(key),
  svConfirm:async m=>{asks.push(m);return true;},notify:m=>notes.push(m),fbRemove:a.fail,
  fbRef:(_,path)=>path,fbRunTransaction:async(path,update,options)=>{
   a.equal(options.applyLocally,false);
   const domain=path.endsWith('Venta')?'fv':'cf';
   const next=update(structuredClone(tree[domain]));
   if(next===undefined)return {committed:false};
   writes.push(path);tree[domain]=structuredClone(next);return {committed:true};
  }});
 c.cfCargar();c.fvCargar();f.emit('cf',rows.cf);f.emit('fv',rows.fv);c.factSelPeriodo('2026-11');
 const raw=arr=>Object.fromEntries(arr.map(({fbKey,...doc})=>[fbKey,structuredClone(doc)]));
 const tree={cf:raw(c.CF_DATA),fv:raw(c.FV_DATA),sale};
 return {tree,c,writes,asks,notes};
}
for(const link of [{ventaKey:'saleA'},{cae:'12345000123450'},{ventaConciliadaFbKey:'saleA'}]){
 test('V4-28/29 preservar IVA, adjunto y documento enlazado por '+Object.keys(link)[0],async()=>{
  const {tree,c,writes,asks}=setup(link),before=structuredClone(tree);
  const month='2026-11',balance=()=>structuredClone(c.calcularCompensacionIVA(month));
  a.deepEqual(balance(),{credito:21,debito:42,saldo:21});
  a.equal(c.fvVentaDelComprobante(c.FV_DATA.find(d=>d.fecha==='2026-11-02')).fbKey,'saleA');
  const cf=await c.cfEliminarPeriodo(month),fv=await c.fvEliminarPeriodo(month);
  a.deepEqual({cf,fv,transactions:writes.length,prompts:asks.length},{cf:false,fv:false,transactions:0,prompts:0});
  a.deepEqual(tree,before);a.deepEqual(balance(),{credito:21,debito:42,saldo:21});
 });
}
for(const change of ['cancelar','cambiar sesión'])test('V4-29 no escribe al '+change+' durante confirmación',async()=>{
 const {tree,c,writes}=setup({}),before=structuredClone(tree);
 let prompts=0;c.svConfirm=async()=>{prompts++;if(change==='cancelar')return false;c.fbAuth.currentUser={uid:'otro'};return true;};
 const first=c.fvEliminarPeriodo('2026-11');a.equal(c.fvEliminarPeriodo('2026-11'),first);
 a.equal(await first,false);a.equal(prompts,1);a.deepEqual(writes,[]);a.deepEqual(tree,before);
});
for(const link of [{ventaKey:'notLoaded'},{cae:'00001234567890'},{ventaEliminadaId:'old'}]){
 test('Lista parcial no autoriza borrar '+Object.keys(link)[0],async()=>{
  const {tree,c,writes,asks}=setup(link),before=structuredClone(tree);
  c.ventasList=[];
  a.equal(await c.fvEliminarPeriodo('2026-11'),false);
  a.deepEqual([asks,writes],[[],[]]);a.deepEqual(tree,before);
 });
}
test('Pérdida de acuse después de aplicar: no confirma ni repite y conserva otro período',async()=>{
 const {tree,c,writes,notes}=setup({}),before=structuredClone(tree);
 const tx=c.fbRunTransaction;
 c.fbRunTransaction=async(...args)=>{const r=await tx(...args);if(r.committed)throw Error('ACK perdido');return r;};
 a.equal(await c.fvEliminarPeriodo('2026-11'),false);
 a.match(notes.at(-1),/No se pudo confirmar/);
 delete before.fv.f0;a.deepEqual(tree,before);
 a.equal(await c.fvEliminarPeriodo('2026-11'),false);
 a.equal(writes.length,1);a.deepEqual(tree,before);
});
test('Permiso retirado en la decisión final no permite borrar',async()=>{
 const {tree,c,writes}=setup({}),before=structuredClone(tree),tx=c.fbRunTransaction;
 c.fbRunTransaction=(...args)=>{c.tienePermiso=()=>false;return tx(...args);};
 a.equal(await c.fvEliminarPeriodo('2026-11'),false);
 a.deepEqual(writes,[]);a.deepEqual(tree,before);
});
test('Vínculo por punto y número aparece entre lectura y escritura',async()=>{
 const {tree,c,writes,asks}=setup({ptoVta:1,nroDoc:51}),before=structuredClone(tree);
 c.ventasList=[];
 const tx=c.fbRunTransaction;
 let checked=false;
 c.fbRunTransaction=(...args)=>{
  c.ventasList=[{fbKey:'new',factura:{puntoVenta:1,numero:51,tipo:'A'}}];
  checked=c.fvVentaDelComprobante(tree.fv.f0)?.fbKey==='new';
  return tx(...args);
 };
 a.equal(await c.fvEliminarPeriodo('2026-11'),false);
 a.equal(checked,true);a.equal(asks.length,1);a.deepEqual(writes,[]);a.deepEqual(tree,before);
});
test('Dominio desconocido no hereda autorización de Facturas',async()=>{
 const {tree,c,writes,asks}=setup({}),before=structuredClone(tree);
 a.equal(await c.factEliminarPeriodo('otro','2026-11'),false);
 a.deepEqual([asks,writes],[[],[]]);a.deepEqual(tree,before);
});

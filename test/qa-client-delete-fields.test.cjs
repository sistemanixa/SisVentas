'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {create}=require('../cotizador/legacy-client-delete-service-v4');
const {provider,seed,image,derive,publish,snapshot}=require('./helpers/client-delete-sqlite.cjs');
const input={clientKey:'old'},review={code:'SV_CLIENT_DELETE_REVIEW'};
const originals=db=>snapshot(db).snapshot.originals;
const cut=db=>({data:originals(db),indexes:image(db),receipts:db.prepare('SELECT * FROM receipts').all()});
async function change(db,rows){
 db.exec('BEGIN IMMEDIATE');
 for(const [path,row] of Object.entries(rows))db.prepare('INSERT OR REPLACE INTO originals VALUES (?,?)').run('sisventas/'+path,JSON.stringify(row));
 await publish(db);db.exec('COMMIT');
}
async function setup(t,mode='both'){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 await change(db,{
  'clientes/old':{nombre:'Cliente de prueba',activo:false,...(mode==='currency'?{}:{activoRevision:5})},
  'ventas/v':{clienteKey:'old',total:25,...(mode==='revision'?{}:{monedaOperativa:'ARS'})},
  'clientes/other':{nombre:'Otro',activo:true,activoRevision:7},
  'ventas/second':{clienteKey:'other',total:90,monedaOperativa:'ARS'},
  'pagos/secondPay':{ventaKey:'second',monto:40},
  'comisiones_generacion/secondCommission':{ventaFbKey:'second',estado:'completada',monto:4},
  'gastos/secondExpense':{ventaFbKey:'second',tipo:'comision',monto:4}
 });
 return {db,api:create({provider:provider(db)})};
}
for(const mode of ['currency','revision','both'])test('Borrado limitado al cliente elegido · '+mode,async t=>{
 const {api,db}=await setup(t,mode),expected=originals(db);
 for(const [domain,key] of Object.entries({clientes:'old',ventas:'v',pagos:'p',presupuestos:'b',ordenes_trabajo:'ot'}))delete expected['sisventas/'+domain][key];
 const handle=await api.prepare(input);
 a.equal((await api.commit(handle)).committed,true);
 a.deepEqual(originals(db),expected);a.deepEqual(image(db),await derive(db));
 const done=cut(db);a.equal(done.receipts.length,1);
 await a.rejects(api.commit(handle),review);a.deepEqual(cut(db),done);
});
const commission={'comisiones_generacion/linked':{ventaFbKey:'v',monto:2,estado:'completada'}};
for(const [label,rows] of [
 ['reactivación',{'clientes/old':{activo:true,activoRevision:6,nombre:'Cliente de prueba'}}],
 ['nueva revisión mismo estado',{'clientes/old':{activo:false,activoRevision:7,nombre:'Cliente de prueba'}}],
 ['comisión posterior',commission]
])test('Cambio tras preparar · '+label,async t=>{
 const {api,db}=await setup(t),handle=await api.prepare(input);
 await change(db,rows);const before=cut(db);
 await a.rejects(api.commit(handle),review);
 a.deepEqual(cut(db),before);a.deepEqual(image(db),await derive(db));
 a.equal(db.prepare('SELECT count(*) n FROM requests').get().n,1);
});
test('Comisión propia impide reservar la eliminación',async t=>{
 const {api,db}=await setup(t);await change(db,commission);const before=cut(db);
 await a.rejects(api.prepare(input),e=>{a.equal(e.code,review.code);a.equal(e.reason,'external:sisventas/comisiones_generacion');return true;});
 a.deepEqual(cut(db),before);a.equal(db.prepare('SELECT count(*) n FROM requests').get().n,0);
});
test('Fallo tras el segundo hijo revierte originales, derivados y recibos',async t=>{
 const {db}=await setup(t),before=cut(db);
 let second=0;
 const api=create({provider:provider(db,step=>{
  if(step==='second'){second++;throw Error('Corte sintético');}
 })});
 const handle=await api.prepare(input);
 await a.rejects(api.commit(handle),{code:'SV_CLIENT_DELETE_UNCONFIRMED',operationId:handle.operationId});
 a.equal(second,1);a.equal(db.isTransaction,false);
 a.deepEqual(cut(db),before);a.deepEqual(image(db),await derive(db));
 a.deepEqual(db.prepare('SELECT id FROM requests').all().map(x=>x.id),[handle.operationId]);
 await a.rejects(api.commit(handle),review);a.equal(second,1);a.deepEqual(cut(db),before);
});
for(const [reason,path,fields] of [
 ['currency','ventas/v',{moneda:'USD',monedaOperativa:'ARS'}],
 ['status-revision','clientes/old',{activoRevision:0}]
])test('Metadatos no acreditados · '+reason,async t=>{
 const {api,db}=await setup(t),[domain,key]=path.split('/');
 await change(db,{[path]:{...originals(db)['sisventas/'+domain][key],...fields}});
 const before=cut(db);
 await a.rejects(api.prepare(input),{...review,reason});
 a.deepEqual(cut(db),before);a.equal(db.prepare('SELECT count(*) n FROM requests').get().n,0);
});

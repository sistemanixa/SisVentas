'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {open,base}=require('./helpers/oc-integral-sqlite.cjs');
const {meter}=require('./helpers/point-store-meter.cjs');
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'cost-v4-'));
 let active;
 t.after(()=>{active?.close();rmSync(dir,{recursive:true,force:true});});
 const file=join(dir,'trial.sqlite');
 const seed=open(file,{sisventas:{clientes:{ficha:{nombre:'Ficción'}}}});
 seed.close();
 const m=meter(),store=m.storeFactory(file,base);
 active=store;
 return {...m,store};
}
test('La traza no almacena valores, conserva costo de lecturas repetidas y distingue rollback',t=>{
 const {store,report}=fixture(t);
 const p='sisventas/clientes/ficha/nombre';
 a.throws(()=>store.atomic(tx=>{tx.write(p,'otro');throw Error('corte');}),/corte/);
 const view=store.snapshot();
 try{
  a.equal(view.read(p),'Ficción');a.equal(view.read(p),'Ficción');
  a.equal(view.one('ausente'),null);
 }finally{view.close();}
 const [rollback,snap]=report();
 a.equal(rollback.outcome,'rolled-back');a.equal(rollback.writes,1);
 a.equal(snap.reads,3);a.equal(snap.distinct,2);
 a.equal(snap.readBytes,2*Buffer.byteLength('"Ficción"')+4);
 a.equal(snap.outcome,'closed');
 a.doesNotMatch(JSON.stringify(report()),/Ficción|otro|ficha|ausente/);
 snap.groups.oc_ack.reads=99;
 a.equal(report()[1].groups.oc_ack.reads,1);
});
test('La traza rechaza solicitudes globales antes de recuperar datos',t=>{
 const {store,report}=fixture(t),v=store.snapshot();
 try{
  for(const p of ['','/','shared/data','sisventas','sisventas/clientes','sv_labor_receipts','archive/uno','constructor/item']){
   a.throws(()=>v.read(p),/point-/);
  }
 }finally{v.close();}
 a.equal(report()[0].reads,0);
 store.atomic(tx=>{tx.write('sisventas/clientes/ficha/nombre','nuevo');tx.insert({operationId:'op1'});});
 const event=report()[1];
 a.equal(event.receipts,1);a.equal(event.writes,2);a.equal(event.outcome,'committed');
});

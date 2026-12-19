'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {state,prepare}=require('./helpers/client-delete-native-lab.cjs');
function dir(t){
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'demo-native-client-'));
 t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;
}
test('lote exacto, respaldo y conservación de tercero',t=>{
 const before=state(),plan=prepare(before,dir(t),'demo-ot-fields-ui');
 a.equal(Object.keys(plan.patch).length,7);
 a.deepEqual(JSON.parse(fs.readFileSync(plan.file)).source,before);
 a.deepEqual(plan.after.sisventas.credencialesPorCliente.otro,before.sisventas.credencialesPorCliente.otro);
 a.equal(plan.after.sisventas.clientes.principal,undefined);
 a.equal(plan.after.sisventas.clientes.segunda,undefined);
});
for(const path of ['credenciales','credencialesPorCliente'])test('rechaza titular ajeno '+path,t=>{
 const before=state(),d=dir(t);
 if(path==='credenciales')before.sisventas.credenciales['102'].demoB.owner='principal';
 else before.sisventas.credencialesPorCliente.principal.demoA.owner='segunda';
 a.throws(()=>prepare(before,d,'demo-ot-fields-ui'));
 a.deepEqual(fs.readdirSync(d),[]);
});

const conditional=require('./helpers/client-delete-conditional.cjs');
function start(t){
 const source=state(),plan=prepare(source,dir(t),'demo-ot-fields-ui');
 const ref=conditional.journal(plan);
 let tree=source.sisventas,calls=0;
 const port={ref,after:plan.after.sisventas,read:async()=>structuredClone(tree),valid:()=>true,
  transaction:async update=>{
   calls++;
   const next=update(structuredClone(tree));
   if(!next)return {committed:false};
   tree=next;return {committed:true,snapshot:{val:()=>tree}};
  }};
 return {port,calls:()=>calls,source,edit(){tree.clientes.segunda.activoRevision++;}};
}
test('el cambio llega dentro de la transacción y conserva los dos domicilios',async t=>{
 const f=start(t),run=f.port.transaction;
 f.port.transaction=async update=>{
  a.ok(update(await f.port.read()));f.edit();
  return run(update);
 };
 a.equal(await conditional.commit(f.port),'stale');
 const row=await f.port.read();
 a.equal(row.clientes.segunda.activoRevision,3);
 a.equal(row.clientes.principal.activo,false);
 a.deepEqual(row.credenciales,state().sisventas.credenciales);
 a.equal(f.calls(),1);
});
test('sin acuse no atribuye autoría ni repite aunque coincida el resultado',async t=>{
 const f=start(t),send=f.port.transaction;
 f.port.transaction=async update=>{await send(update);throw Error('sin acuse');};
 await a.rejects(conditional.commit(f.port),/sin acuse/);
 const reopened=structuredClone(f.port.ref);
 a.deepEqual(conditional.load(reopened).source,f.source);
 a.equal(conditional.recover(reopened,await f.port.read()),'unknown');
 a.equal(await conditional.commit({...f.port,ref:reopened}),'unknown');
 a.equal(f.calls(),1);
});
test('decisión confirmada persiste al perder respuesta a la vista',async t=>{
 const f=start(t);
 await conditional.commit(f.port);
 a.equal(conditional.recover(structuredClone(f.port.ref),await f.port.read()),'committed');
 a.equal(await conditional.commit(f.port),'committed');a.equal(f.calls(),1);
});
test('rechaza respaldo alterado antes de escribir',async t=>{
 const f=start(t);fs.writeFileSync(f.port.ref.file,'{}');
 await a.rejects(conditional.commit(f.port));a.equal(f.calls(),0);
});
test('revocación durante la lectura impide cualquier envío',async t=>{
 const f=start(t);let allowed=true;
 f.port.valid=()=>allowed;
 const read=f.port.read;f.port.read=()=>{allowed=false;return read();};
 await a.rejects(conditional.commit(f.port));a.equal(f.calls(),0);
});

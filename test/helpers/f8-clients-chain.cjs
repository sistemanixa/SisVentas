'use strict';
const a=require('node:assert/strict');
const {open}=require('./client-shared-tree.cjs');
const {account}=require('./f8-linked-purchase.cjs');
const {apply}=require('./labor-ui-flow.cjs');
const {digest}=require('../../cotizador/labor-guard');
const Directory=require('../../cotizador/client-account-directory');
const members=['demoMain','demoSecond','demoKeep'];
async function setup(initial){
 const raw=initial.sisventas;
 const group={esquema:1,nombre:'Grupo',principalLegacyFbKey:'demoMain',legacyFbKeys:[...members],cantidadSedes:3,sedes:{}};
 raw.clientes_unificados??={};raw.clientes_unificados_indice??={};
 a.ok(!raw.clientes_unificados.demoSites);
 raw.clientes_unificados.demoSites=group;
 for(const k of members){
  a.ok(!raw.clientes[k]&&!raw.clientes_unificados_indice[k]);
  const id=k==='demoSecond'?'102':k,sedeKey='sede_'+k;
  raw.clientes[k]={id,activo:false,activoRevision:2,nombre:'Grupo',dir:k,direccion:k,...(k==='demoMain'?{}:{clientePrincipalFbKey:'demoMain'})};
  raw.clientes_unificados_indice[k]={clienteKey:'demoSites',sedeKey};
  group.sedes[sedeKey]={legacyFbKey:k,legacyId:id,activo:false,direccion:k};
 }
 const proof=(owner,count)=>({owner,count,exclusive:true,revision:'a'.repeat(64)});
 a.ok(!raw.credencialesPorCliente&&!raw.credenciales);
 raw.credencialesPorCliente={demoMain:proof('demoMain',1)};
 raw.credenciales={'102':proof('demoSecond',2)};
 const directory=Directory.prepare({clients:raw.clientes,index:raw.clientes_unificados_indice,structures:raw.clientes_unificados});
 apply(initial,directory);
 account(initial,100);
}
function restore(ticket,copy,receipt){
 const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
 a.equal(receipt.actorUid,ticket.actor.uid);a.equal(receipt.digest,ticket.hash);
 a.equal(receipt.result.operationId,ticket.id);a.deepEqual(receipt.result.counts,ticket.counts);
 a.equal(digest(copy),ticket.source);
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'f8-demo-'));
 const file=path.join(dir,'revision.sqlite');
 try{
  const db=new DatabaseSync(file);
  try{
   db.exec('CREATE TABLE snapshot(id TEXT PRIMARY KEY,rev INTEGER,receipt TEXT,tree TEXT)');
   db.prepare('INSERT INTO snapshot VALUES(?,?,?,?)').run(ticket.id,ticket.revision,JSON.stringify(receipt),JSON.stringify(copy));
  }finally{db.close();}
  const reader=new DatabaseSync(file,{readOnly:true});
  try{
   a.equal(reader.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   const row=reader.prepare('SELECT * FROM snapshot WHERE id=?').get(ticket.id);
   a.equal(row.rev,ticket.revision);a.deepEqual(JSON.parse(row.receipt),receipt);
   const tree=JSON.parse(row.tree);
   a.equal(digest(tree),ticket.source);return tree;
  }finally{reader.close();}
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
async function final({lab,current,keys,other,saved,steps}){
 a.equal(steps.length,7);a.equal(saved.revision,8);
 const session=()=>({uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:current().svAccessVersion});
 const operator=(channel=lab)=>open({kind:'v4-fictional',current,pairs:keys,session,lab:channel});
 let commits=0;
 const api=operator({...lab,commit:async packet=>{
  a.equal(++commits,1);await lab.commit(packet);throw Error('acuse perdido');
 }});
 const stale=await api.prepareManifestGroup(),ticket=await api.prepareManifestGroup();
 a.equal(ticket.revision,8);a.equal(ticket.source,digest(saved.data));
 const n=ticket.counts;
 a.deepEqual([n.clientes,n.domicilios,n.credenciales],[3,3,3]);
 a.equal((await api.confirm(ticket)).status,'committed');
 const end=await other(()=>lab.read());
 a.equal(end.revision,9);
 await a.rejects(api.confirm(stale),{code:'ERR_ASSERTION',actual:9,expected:8});
 a.equal(await lab.recover(stale.id),null);
 const fresh=operator();
 const copy=await other(()=>fresh.backup(ticket));
 a.deepEqual(copy,saved.data);
 a.equal((await other(()=>fresh.recover(ticket))).status,'committed');
 a.equal((await fresh.confirm(ticket)).status,'committed');
 const receipt=end.data.sv_labor_receipts[ticket.id];
 const restored=restore(ticket,copy,receipt);
 a.deepEqual(restored,saved.data);
 const raw=end.data.sisventas;
 for(const k of members){
  a.equal(raw.clientes[k],undefined);a.equal(raw.clientes_unificados_indice?.[k],undefined);
  a.equal(restored.sisventas.clientes[k].activo,false);
 }
 a.equal(restored.sisventas.clientes_unificados.demoSites.principalLegacyFbKey,'demoMain');
 a.equal(restored.sisventas.credenciales['102'].owner,'demoSecond');
 a.equal(restored.sisventas.credencialesPorCliente.demoMain.owner,'demoMain');
 a.equal(raw.clientes_unificados?.demoSites,undefined);
 a.equal(raw.credenciales?.['102'],undefined);a.equal(raw.credencialesPorCliente?.demoMain,undefined);
 for(const k of ['ventas','pagos','ordenes','ordenes_trabajo','inventario_operativo','compras_resumen'])
  a.deepEqual(raw[k],saved.data.sisventas[k]);
 for(const k of ['sv_client_history','sv_sale_financial_dependencies','sv_sale_delete_relations','sv_sale_payment_history','sv_labor_indexes','sv_commercial_pages'])
  a.deepEqual(end.data[k],saved.data[k]);
 a.deepEqual(raw.clientes.c,saved.data.sisventas.clientes.c);
 for(const data of [end.data,restored]){
  account(data,100);
  a.equal(data.sv_sale_payment_history.v1.current.s.complete,false);
  a.equal(data.sv_sale_payment_history.v1.coverage.ready,true);
 }
 const directory=Directory.prepare({clients:raw.clientes,index:raw.clientes_unificados_indice||{},structures:raw.clientes_unificados||{}});
 const expected={};apply(expected,directory);
 a.deepEqual(end.data.sv_client_accounts.v1.directory,expected.sv_client_accounts.v1.directory);
 const rows=await other(()=>lab.recoverMany(end.revision,steps.map(step=>step.operationId)));
 a.equal(rows.length,steps.length);
 for(const row of rows)a.ok(row?.receipt&&row.backup);
 a.deepEqual(await lab.read(),end);a.equal(commits,1);
 return {revision:end.revision,restored:ticket.revision,credentials:n.credenciales};
}
async function run(t,first,second,{partial=false}={}){
 const result=await require('./f2-chain.cjs').run(t,first,second,{setup,final,partial});
 const {trace,revision}=result;
 a.deepEqual([trace.seeds,trace.commits,trace.conflicts,revision],[1,8,1,9]);
 return result;
}
module.exports={run,setup,final};

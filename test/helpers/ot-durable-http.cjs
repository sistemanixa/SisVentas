'use strict';
// Synthetic process only: no real DB, Firebase client, configurable URL or external fetch.
const a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual}=require('node:util');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const Graph=require('../../cotizador/sale-delete-target-index');
const List=require('../../cotizador/record-list-model');
const Op=require('../../cotizador/operational-read-model');
const Adapter=require('../../js/core/stock-clean-ot-adapter.v1');
const {isService}=require('../../js/core/ot-firebase-read.v1');
const path='sisventas/ordenes_trabajo/ot',sku='sisventas/inventario_operativo/product';
const mirror=sku.replace('sisventas/','sisventas/compras_resumen/');
const databaseURL='https://demo.invalid',route='/v4/ot/materials';
const file='ot-synthetic.sqlite';
async function graph(tree){
 return Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,get(tree,p)])),{generation:'test-durable'});
}
async function seed(dir,general,pair=false,large=false){
 const t={};
 if(pair){
  set(t,'sv_chat_roles/peer',{rol:'admin',activo:true});
  set(t,'sv_chat_directorio/peer',{nombre:'Otro admin'});
 }
 set(t,'sv_chat_roles/actor',{rol:'admin',activo:true});
 set(t,'sv_chat_directorio/actor',{nombre:'Admin'});
 set(t,'sv_permisos/admin',{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{entregarMateriales:true}}});
 set(t,'sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'});
 set(t,'sisventas/ventas/sale',{total:111,pagos:[{monto:5}]});
 set(t,'sisventas/productos/product',{service:false,unidad:'Unidad'});
 const ot={id:'OT-1',stockFlowRevision:2,tecnico:'Persona ficticia',estado:'en_curso',audit:[{accion:'anterior'}],
  materiales:[{productoKey:'product',vendida:3,entregada:0,instalada:0,costoUnitarioCompra:14,punit:37}],
  firma:'intacta',ventaFbKey:'sale'};
 if(large){
  const size=v=>Buffer.byteLength(JSON.stringify(v));
  ot.notasTecnico=[{foto:'data:image/jpeg;base64,'}];
  ot.notasTecnico[0].foto+='A'.repeat(1389483-size(ot.notasTecnico));
  ot.materiales[0].detalle='';
  ot.materiales[0].detalle='m'.repeat(896-size(ot.materiales));
  ot.observaciones='';
  ot.observaciones='n'.repeat(1403315-size(ot));
  a.equal(size(ot),1403315);
 }
 set(t,path,ot);set(t,'sisventas/listados_resumen/ordenes_trabajo/ot',List.summary('ordenes_trabajo',ot));
 if(general!==null){
  const stock={general,stockFlowRevision:2,_svReadRevision:5,_svReadOperation:'previous',enCompra:1};
  set(t,sku,stock);set(t,mirror,Op.summary('inventario_operativo',stock));
 }
 for(const [p,v] of Object.entries((await graph(t)).patch))set(t,p,v);
 const db=new DatabaseSync(require('node:path').join(dir,file));
 try{
  db.exec('CREATE TABLE fixture(id INTEGER PRIMARY KEY, body TEXT); CREATE TABLE commits(id TEXT PRIMARY KEY)');
  db.prepare('INSERT INTO fixture VALUES(1,?)').run(JSON.stringify(t));
 }finally{db.close();}
}
function tree(db){return JSON.parse(db.prepare('SELECT body FROM fixture WHERE id=1').get().body);}
function inspect(dir){
 const db=new DatabaseSync(require('node:path').join(dir,file),{readOnly:true});
 try{return {data:tree(db),ids:db.prepare('SELECT id FROM commits ORDER BY rowid').all().map(r=>r.id)};}
 finally{db.close();}
}
async function run(){
 a.ok(process.send&&require('node:path').basename(process.cwd()).startsWith('ot-durable-'));
 const db=new DatabaseSync(file,{open:true});
 db.exec('PRAGMA synchronous=FULL; PRAGMA journal_mode=DELETE');
 tree(db); // Also completes SQLite recovery before the parent can read.
 const readFresh=async p=>get(tree(db),p);
 const race=['winner','contender'].includes(process.argv[2]);
 async function barrier(stage,data={}){
  const waiting=require('node:events').once(process,'message');
  process.send({stage,...data});
  const [release]=await waiting;
  a.equal(release,stage);
 }
 const businessAuth=require('../../cotizador/user-access').createBusinessAuth({verifyIdToken:async token=>{
  if(token==='synthetic-peer')return {uid:'peer'};
  a.equal(token,'synthetic');return {uid:'actor'};
 }},{ref:p=>({get:async()=>({val:()=>get(tree(db),p)})})});
 const handle=require('../../cotizador/ot-joint-transport-v4').create({
  databaseURL,Adapter,isService,businessAuth,readFresh,readAsUser:readFresh,
  atomicCommit:async({operationId,patch,preconditions,actor})=>{
   if(race)await barrier('planned',{operationId,patch,preconditions,uid:actor.uid});
   if(process.argv[2]==='contender'){
    db.exec('PRAGMA busy_timeout=0');
    a.throws(()=>db.exec('BEGIN IMMEDIATE'),{errcode:5});
    await barrier('busy');
   }
   db.exec('BEGIN IMMEDIATE');
   try{
    const state=tree(db);
    for(const [p,v] of Object.entries(preconditions))if(!isDeepStrictEqual(get(state,p),v))
     throw Object.assign(Error('stale'),{code:'SV_OT_JOINT_CONFLICT'});
    for(const [p,v] of Object.entries(patch))set(state,p,v);
    db.prepare('UPDATE fixture SET body=? WHERE id=1').run(JSON.stringify(state));
    db.prepare('INSERT INTO commits VALUES(?)').run(operationId);
    if(process.argv[2]==='winner')await barrier('staged');
    if(process.argv[2]==='before')process.exit(71);
    db.exec('COMMIT');
    if(process.argv[2]==='after'||process.argv[2]==='winner')process.exit(72);
    return {committed:true,operationId};
   }finally{if(db.isTransaction)db.exec('ROLLBACK');}
  }
 });
 const server=require('node:http').createServer(async(req,res)=>{
  try{
   a.equal(req.socket.remoteAddress,'127.0.0.1');
   // Test-only GET substitute for client reads, never a database proxy.
   if(process.argv[3]==='measure'&&req.method==='GET'){
    a.equal(req.headers.authorization,'Bearer synthetic');
    const allowed=[path,sku,mirror,'sisventas/config/stockFlow','sisventas/productos/product',
     path+'/stockTransition',sku+'/stockTransition'];
    const key=allowed.find(k=>req.url==='/'+k+'.json');
    a.ok(key);
    const raw=JSON.stringify(await readFresh(key));
    res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(raw)});
    res.end(raw);return;
   }
   a.equal(req.url,route);a.equal(req.method,'POST');
   let raw='';for await(const chunk of req){raw+=chunk;a.ok(raw.length<65536);}
   const result=await handle(req,route,JSON.parse(raw));
   res.writeHead(result.status,{'Content-Type':'application/json','Connection':'close'});
   res.end(JSON.stringify(result.body));
  }catch{res.writeHead(500);res.end();}
 });
 server.listen(0,'127.0.0.1',()=>process.send(server.address().port));
 process.once('disconnect',()=>server.close(()=>db.close()));
}
if(require.main===module)run().catch(e=>{console.error(e);process.exit(1);});
module.exports={seed,inspect,path,sku,mirror,route,databaseURL,graph};

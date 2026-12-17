'use strict';
const http=require('node:http'),{randomBytes,randomUUID}=require('node:crypto');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {laboratory,namespace}=require('../../cotizador/admin-delete-emulator-v4');
const {handler}=require('../../cotizador/admin-delete-http-v4');
const Transport=require('./admin-delete-lab-transport');
const Controller=require('../../js/core/v4/admin-delete-controller');
const Provider=require('../../cotizador/local-admin-delete-plan-v4');
const {fixture}=require('./scoped-client-fixture.cjs');
async function listen(t,fn){
 const server=http.createServer(fn);
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.close();server.closeAllConnections();});
 return server.address().port;
}
async function double(t){
 const rows=new Map(),hooks={};
 let version=0;
 const port=await listen(t,async(req,res)=>{
  const name=req.url;
  const tag=()=>'"'+(rows.get(name)?.version||0)+'"';
  if(req.method==='PUT'){
   let text='';
   for await(const part of req)text+=part;
   if(name.includes('/state.json')&&hooks.beforeWrite){
    const call=hooks.beforeWrite;
    delete hooks.beforeWrite;
    await call();
   }
   if(req.headers['if-match']!==tag())res.statusCode=412;
   else rows.set(name,{version:++version,text});
  }else assert.equal(req.headers['x-firebase-etag'],'true');
  res.setHeader('etag',tag());
  res.end(rows.get(name)?.text||'null');
 });
 return {host:'127.0.0.1:'+port,rows,hooks};
}
function memory(){
 const rows=new Map();
 return {getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
}
const targets={grupo:{scope:'grupo',groupKey:'grupo1'},venta:{scope:'venta',saleKey:'s'},
 principal:{scope:'domicilio',groupKey:'grupo1',clientKey:'principal'},
 secundaria:{scope:'domicilio',groupKey:'grupo1',clientKey:'segunda'}};
async function setup(t,host,stock=false,grant={}){
 const db=host?{host}:await double(t);
 const source=fixture(),actor={...source.context.actor,canDeleteSale:true,canDeleteOT:true,...grant};
 const originals=Object.fromEntries(Provider.roots.map(k=>[k,source.context.snapshot.originals[k]||{}]));
 if(stock){
  const delivery=await require('./sealed-sale-local.cjs').setup(2,[1,2],true);
  for(const k of ['sisventas/ventas','sisventas/pagos','sisventas/ordenes_trabajo','sisventas/inventario_operativo','sv_labor_receipts'])
   originals[k]=delivery.get(k)||{};
  originals['sisventas/ventas'].s.clienteFbKey='segunda';
  originals['sisventas/ventas'].foreign.clienteFbKey='otro';
 }else{
  source.row('ventas').s={id:'V-222',total:90.85,clienteFbKey:'segunda'};
  source.row('pagos').p={ventaFbKey:'s',monto:11.05};
  source.row('ventas').other={id:'V-333',total:12.35,clienteFbKey:'otro'};
 }
 const auth=randomUUID(),databaseId=randomUUID();
 const options={mode:namespace,host:db.host,databaseId,secret:randomBytes(32),authenticate:key=>key===auth?actor:null};
 const lab=laboratory(options);
 await lab.initialize({kind:'v4-fictional',originals},actor);
 const port=await listen(t,handler(laboratory(options)));
 const send=Transport.create({port,authorization:()=>auth});
 const storage=memory();
 const connect=(wire=send)=>Controller.create({storage,send:wire,current:()=>true,databaseId,uid:actor.uid});
 return {lab,rehearse:ack=>laboratory(options).rehearse(auth,ack),send,connect,rows:db.rows,hooks:db.hooks,actor,port};
}
function suite(host){
 for(const [name,target]of Object.entries(targets))test('corte y altas posteriores '+name,async t=>{
  const {connect,lab,send,rehearse}=await setup(t,host);
  const before=await lab.inspect();
  const api=connect(),review=await api.preview(api.request(target));
  const ticket=Controller.ticket(review);
  const [ack,other]=await Promise.all([api.confirm(review),send('confirm',ticket)]);
  assert.equal(ack.status,'committed');
  assert.deepEqual(ack,other);
  assert.deepEqual(await connect().backup(ack),ack);
  const state=await lab.inspect();
  const copy=await rehearse(ack);
  assert.deepEqual(copy.raw,before.raw);
  assert.deepEqual(copy.views,before.views);
  assert.equal(copy.cutId,before.cutId);
  assert.deepEqual(await lab.inspect(),state);
  assert.equal(state.cutId,ack.cutId);
  assert.equal(state.raw['sisventas/ventas'].other.id,'V-333');
  if(name!=='principal')await assert.rejects(lab.insert('pagos','late','s',100),{reason:'scope'});
  if(name!=='venta')await assert.rejects(lab.insert('ventas','late',target.clientKey||'segunda',100),{reason:'scope'});
  if(name==='grupo')await assert.rejects(lab.insert('ventas','late','principal',100),{reason:'scope'});
  await lab.insert('ventas','new',name==='principal'?'segunda':name==='secundaria'?'principal':'otro',100);
  assert.deepEqual(await send('resolve',ticket),ack);
 });
 for(const role of ['administrativo','tecnico','distribuidora','impersonating','viewing','revision','uid'])
  test('autoridad rechazada '+role,async t=>{
   const {actor,send,lab}=await setup(t,host);
   const before=await lab.inspect();
   if(role==='revision')actor.permissionRevision++;
   else if(role==='uid')actor.uid='otro';
   else if(['impersonating','viewing'].includes(role))actor[role]=true;
   else actor.role=role;
   await assert.rejects(send('preview',{target:targets.grupo,reverseSales:[]}));
   assert.deepEqual(await lab.inspect(),before);
  });
 for(const permission of ['canDeleteOT','canDeleteSale','canDeleteClient'])
  test('administrador sin '+permission,async t=>{
   const {lab,send}=await setup(t,host,true,{[permission]:false});
   const before=await lab.inspect();
   await assert.rejects(send('preview',{target:targets.secundaria,reverseSales:['s']}));
   assert.deepEqual(await lab.inspect(),before);
  });
 for(const reverse of [true,false])test('F8 pago, OT y stock, reversión '+reverse,async t=>{
  const {connect,lab,rehearse}=await setup(t,host,true);
  const api=connect(),before=await lab.inspect();
  const review=await api.preview(api.request(targets.venta,{reverseSales:reverse?['s']:[]}));
  const ack=await api.confirm(review);
  assert.equal(ack.status,'committed');
  const after=await lab.inspect();
  assert.equal(after.raw['sisventas/pagos'].own,undefined);
  assert.deepEqual(after.raw['sisventas/pagos'].keep,before.raw['sisventas/pagos'].keep);
  assert.deepEqual(after.raw['sisventas/ventas'].foreign,before.raw['sisventas/ventas'].foreign);
  assert.equal(after.views.stock.p.general,reverse?2:0);
  assert.deepEqual(after.views.stock.p.asignaciones.foreign,before.views.stock.p.asignaciones.foreign);
  const ot=after.raw['sisventas/ordenes_trabajo'].ot;
  if(reverse)assert.equal(ot,undefined);
  else assert.deepEqual(ot,{...before.raw['sisventas/ordenes_trabajo'].ot,eliminado:true});
  await assert.rejects(rehearse({...ack,receiptHash:'0'.repeat(64)}));
  const copy=await rehearse(ack);
  assert.deepEqual(copy.raw,before.raw);
  assert.deepEqual(copy.views,before.views);
  assert.deepEqual(await lab.inspect(),after);
 });
 test('acuse perdido, relectura y stock único',async t=>{
  const {connect,lab,send}=await setup(t,host,true);
  const api=connect(async(action,input)=>{
   const value=await send(action,input);
   if(action==='confirm')throw Error();
   return value;
  });
  const review=await api.preview(api.request(targets.secundaria,{reverseSales:['s']}));
  assert.equal((await api.confirm(review)).status,'unknown');
  const ack=await connect().resolve();
  assert.equal(ack.status,'committed');
  assert.deepEqual(await send('confirm',Controller.ticket(review)),ack);
  assert.equal((await lab.inspect()).views.stock.p.general,2);
 });
 test('alta entre revisión y confirmación',async t=>{
  const {connect,lab}=await setup(t,host);
  const api=connect(),review=await api.preview(api.request(targets.grupo));
  await lab.insert('pagos','late','s',155);
  assert.equal((await api.confirm(review)).status,'stale');
  assert.equal((await lab.inspect()).raw['sisventas/pagos'].late.monto,1.55);
 });
 test('cancelación y revocación persistente',async t=>{
  const {connect,send,lab,port}=await setup(t,host);
  const api=connect(),input={target:targets.venta,reverseSales:[]};
  await assert.rejects(Transport.create({port,authorization:()=>randomUUID()})('preview',input));
  await assert.rejects(send('preview',{...input,role:'admin'}));
  const review=await api.preview(api.request(targets.venta));
  await api.cancel(review);
  assert.equal((await send('confirm',Controller.ticket(review))).status,'cancelled');
  const next=await send('preview',input);
  await lab.revoke();
  await assert.rejects(send('confirm',Controller.ticket(next)));
  assert.equal((await lab.inspect()).raw['sisventas/ventas'].s.id,'V-222');
 });
 if(!host)for(const event of ['pago','revocar','cancelar'])test('conflicto al publicar '+event,async t=>{
  const {connect,send,lab,hooks}=await setup(t);
  const api=connect(),review=await api.preview(api.request(targets.grupo));
  const ticket=Controller.ticket(review);
  hooks.beforeWrite=()=>event==='pago'?lab.insert('pagos','late','s',120):
   event==='revocar'?lab.revoke():send('cancel',ticket);
  const result=await api.confirm(review);
  assert.equal(result.status,{pago:'stale',revocar:'unknown',cancelar:'cancelled'}[event]);
  const state=await lab.inspect();
  assert.equal(state.raw['sisventas/ventas'].s.id,'V-222');
  assert.deepEqual(state.blockedClients,[]);
  assert.equal(state.reviews[review.id].receipt,undefined);
  if(event==='pago')assert.equal(state.raw['sisventas/pagos'].late.monto,1.2);
 });
 if(!host)test('respaldo alterado impide comprobar',async t=>{
  const {connect,rows}=await setup(t);
  const api=connect(),ack=await api.confirm(await api.preview(api.request(targets.grupo)));
  const row=[...rows].find(([path])=>path.includes('/vault/'))[1];
  row.text=row.text.replace('Ficha','Cambio');
  await assert.rejects(api.backup(ack));
 });
}
module.exports={suite};

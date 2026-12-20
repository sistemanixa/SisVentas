'use strict'
const test=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),make=require('node:module').createRequire
const ref=make(path.resolve(process.env.OT_REFERENCE||process.cwd(),'index.js')),ui=make(path.resolve('index.js'))
const OT=ui('./js/modules/ot-lifecycle'),R=ui('./js/core/labor-write-recovery')
const base='sisventas/ordenes_trabajo/',stock='sisventas/inventario_operativo/p'
function terminal(f){
 const mem=new Map(),events=[],root={currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},crypto:require('node:crypto').webcrypto,fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>structuredClone(f.get(p))}),SVLaborWrites:{hash:async x=>ref('./cotizador/labor-guard').digest(x)},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},notify:()=>{},sessionStorage:{getItem:k=>mem.get(k)??null,setItem:(k,x)=>mem.set(k,x),removeItem:k=>mem.delete(k)}}
 const gateway=ref('./cotizador/labor-write-gateway').createLaborWriteGateway({guard:f.guard,store:f.store,enabled:true})
 root.SVLaborWriteRecovery=R.create(root)
 let finish
 const done=new Promise(r=>finish=r)
 root.fetch=async(url,opt)=>{
  const get=opt.method==='GET',input=get?Object.fromEntries(new URL(url,'http://demo.invalid').searchParams):JSON.parse(opt.body)
  if(get){const data=await f.api.available(f.identity,input);return {ok:true,json:async()=>data}}
  if(url==='memory/laboral/operacion'){
   a.deepEqual(Object.keys(input).sort(),['digest','id']);a.equal(input.id,events[0].id)
   events.push({kind:'check'});const res=await gateway.resolve(f.identity,input);return {ok:true,json:async()=>res}
  }
  a.equal(url,'memory/ot/ciclo');events.push(input)
  try{await f.api.execute(f.identity,input)}catch(e){finish(e);throw e}
  finish(null);throw Error('Acuse perdido')
 }
 return {api:OT.create(root),root,events,done}
}
for(const same of [false,true])test('competencia misma OT '+same,async()=>{
 const f=await ref('./test/helpers/ot-material-state-fixture.cjs').fixture({estado:'en_curso'})
 const original=f.state.sisventas.inventario_operativo.p
 original.general=1;original.reservado=5;delete original.asignaciones.s
 const before=structuredClone(f.state.sisventas),clients=[terminal(f),terminal(f)]
 const keys=['ot',same?'ot':'other'],rows=keys.map(k=>({...structuredClone(f.get(base+k)),fbKey:k}))
 const tickets=clients.map(()=>Symbol()); const prepared=await Promise.all(clients.map((c,i)=>c.api.prepare(rows[i],{kind:'delivery',stockIndexes:[0],deliveryTicket:tickets[i]})))
 for(const [i,c] of clients.entries())c.api.save(rows[i],{entregas:[{index:0,cantidad:1}]},{kind:'delivery',prepared:prepared[i],deliveryTicket:tickets[i]}).catch(()=>{})
 const results=await Promise.all(clients.map(c=>c.done));await new Promise(setImmediate)
 const inv=f.get(stock)
 console.log(results.map(e=>e&&[e.code,e.statusCode,e.message]),f.commits.length,inv.general,inv.reservado,inv._svReadRevision,Object.keys(inv.regularizacionesOT||{}).length,keys.map(k=>Object.keys(f.get(base+k).remitosEntrega||{}).length))
 const n=1
 a.equal(f.commits.length,n);a.equal(results.filter(e=>e===null).length,n)
 a.deepEqual([inv.general,inv.reservado,inv._svReadRevision],[0,5+n,1+n])
 a.deepEqual(inv.asignaciones.foreign,before.inventario_operativo.p.asignaciones.foreign)
 const snap=structuredClone(f.state)
 for(const [i,c] of clients.entries()){
  if(results[i]){a.equal(results[i].statusCode,409);continue}
  const id=c.events[0].id,ot=f.get(base+keys[i])
  a.equal(ot._svListOperation,id);a.equal(ot.materiales[0].entregada,1)
  a.equal(Object.keys(ot.remitosEntrega).length,1);a.equal(ot.remitosEntrega[id].items[0].cantidad,1)
  a.equal(f.get('sv_labor_receipts/'+id).result.committed,true)
  const reopened=R.create(c.root);a.equal((await reopened.check()).status,'confirmed')
  a.equal((await reopened.check()).status,'none');a.deepEqual(c.events.map(x=>x.kind),['delivery','check'])
 }
 a.deepEqual(f.state,snap)
 for(const k of ['ventas','pagos','comisiones'])a.deepEqual(f.state.sisventas[k],before[k])
 const extra=Object.values(inv.regularizacionesOT||{});a.equal(extra.length,n-1)
  if(!same){
  const i=results.findIndex(Boolean)
  a.match(results[i].message,/Disponible general: 0/)
  a.equal(results[i].svLaborAttempted,false)
  a.equal((await clients[i].root.SVLaborWriteRecovery.check()).status,'none')
  a.equal(clients[i].events.length,1)
  const next=terminal(f),deliveryTicket=Symbol(),prepared=await next.api.prepare(rows[i],{kind:'delivery',stockIndexes:[0],deliveryTicket})
  next.api.save(rows[i],{entregas:[{index:0,cantidad:1}]},{kind:'delivery',prepared,deliveryTicket}).catch(()=>{})
  a.equal(await next.done,null)
  await new Promise(setImmediate)
  a.equal(f.commits.length,2)
  a.equal(f.get(stock)._svReadRevision,3)
  a.equal(f.get(stock).general,0)
  a.equal(f.get(stock).regularizacionesOT[next.events[0].id].r0.regularization,1)
  a.equal((await R.create(next.root).check()).status,'confirmed')
  a.equal(next.events.length,2)
  for(const k of ['ventas','pagos','comisiones'])a.deepEqual(f.state.sisventas[k],before[k])
 }
})

const fs=require('node:fs'),vm=require('node:vm')
const mod=fs.readFileSync('test/ot-note-narrow-transport.test.cjs','utf8')
const notes=new Function('require',mod.slice(0,mod.indexOf("test('")).replace('return{root,calls','return{store,root,calls')+'return fixture')(k=>k.startsWith('../cotizador/')?ref(k.slice(1)):k.startsWith('../js/')?ui(k.slice(1)):require(k))

for(const initial of [null,0,1])test('faltante original '+initial,async()=>{
 const f=await ref('./test/helpers/ot-material-state-fixture.cjs').fixture({estado:'en_curso'})
 f.state.sv_labor_config.otDeliveryStockVersion=1
 if(initial===null)f.state.sisventas.inventario_operativo.p=null
 else {const row=f.get(stock);f.state.sisventas.inventario_operativo.p={...row,general:initial,reservado:0,asignaciones:null}}
 const input=f.body(),before=await f.api.available(f.identity,{otKey:'ot',kind:'delivery'})
 await a.rejects(f.api.execute(f.identity,input),{statusCode:409})
 a.equal(f.commits.length,0)
 const body={...input,stockProof:{0:before.stockProof[0]}}
 await f.api.execute(f.identity,body);await f.api.execute(f.identity,body)
 a.equal(f.commits.length,1)
 a.equal(f.get(stock).general,0)
 a.equal(f.get(stock).regularizacionesOT[input.id].r0.regularization,2-(initial??0))
})
for(const late of [false,true])test('nota y archivo, última barrera '+late,async()=>{
 const f=notes(),path=base+'o/eliminado',read=f.store.readAsUser
 let seen=0
 if(!late)f.set(path,true)
 f.store.readAsUser=async(p,...args)=>{
  if(p===path&&++seen===2)f.set(path,true)
  return read(p,...args)
 }
 await a.rejects(f.root.SVLaborWrites.writeOTNote(f.args))
 a.equal(f.read(path),true);a.equal(f.read(base+'o/notasTecnico/new'),null)
 a.equal(f.calls.commits.length,0)
})
test('borrador conservado en interfaz al archivar',async()=>{
 const source=fs.readFileSync('test/ot-notes-pending.test.cjs','utf8')
 const f=new Function('require',source.slice(0,source.indexOf("test('"))+'return fixture')(make(path.resolve('test/index.cjs')))()
 f.ot.eliminado=true
 a.equal(await f.c.otAgregarNota(f.save),false)
 a.equal(f.input.value,'Nota ficticia');a.equal(f.writes.length,0);a.equal(f.save.disabled,false)
})
test('la revisión cambia mientras el selector está abierto, aunque el saldo sea igual',async()=>{
 const source=fs.readFileSync('test/ot-material-success-reconciliation.test.cjs','utf8')
 const runtime=new Function('require',source.slice(0,source.indexOf("for(const kind of ['delivery','custody'])test"))+'return runtime')(Object.assign(k=>k.startsWith('../cotizador/')?ref(k.slice(1)):make(path.resolve('test/index.cjs'))(k),{resolve:make(path.resolve('test/index.cjs')).resolve}))
 const {f,w,calls,run}=runtime({kind:'delivery'})
 const choose=w.SVOTDeliverySelection.choose,events=[]
 const fetch=w.fetch
 w.fetch=(url,opt)=>{events.push(opt.method);return fetch(url,opt)}
 w.SVOTDeliverySelection.choose=async args=>{
  events.push('select')
  const path='sisventas/inventario_operativo/product0'
  const row=f.get(path)
  f.set(path,{...row,_svReadRevision:(row._svReadRevision||0)+1})
  return choose(args)
 }
 await run()
 a.deepEqual(events,['GET','select','POST'])
 a.equal(calls.posts.length,1)
 a.equal(f.get(base+'ot').remitosEntrega==null,true)
 a.equal(f.get('sv_labor_receipts/'+calls.posts[0].id),null)
})
test('cliente nuevo compara el archivo con el servicio anterior',async()=>{
 const f=notes()
 f.set(base+'o/eliminado',true)
 await a.rejects(f.root.SVLaborWrites.writeOTNote({...f.args,archived:null}),{code:'SV_CAS_CONFLICT'})
 a.equal(f.calls.commits.length,0)
 a.ok(f.calls.commands[0].expectedHashes[base+'o/eliminado'])
})
test('cambio posterior al plan y anterior al compromiso sin reenvío',async()=>{
 const f=await ref('./test/helpers/ot-material-state-fixture.cjs').fixture({estado:'en_curso'})
 const ready=await f.api.available(f.identity,{otKey:'ot',kind:'delivery'})
 let count=0
 f.onRead(path=>{
  if(path===stock&&++count===2){
   const row=f.state.sisventas.inventario_operativo.p
   row.general=77;row._svReadRevision++
  }
 })
 await a.rejects(f.api.execute(f.identity,{...f.body(),stockProof:{0:ready.stockProof[0]}}),e=>e.statusCode===409&&e.svLaborAttempted===false&&e.message.includes('general: 77'))
 a.equal(f.commits.length,0);a.equal(f.get(stock).general,77)
})

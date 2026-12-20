'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto')
const port=path.resolve(process.env.OT_PORT),v3=path.resolve(process.env.OT_LEGACY_REF)
const {fixture}=require(path.join(port,'test/helpers/ot-material-state-fixture.cjs'))
const {digest}=require(path.join(port,'cotizador/labor-guard'))
const Index=require(path.join(port,'cotizador/record-list-model'))
const stock='sisventas/inventario_operativo/',base='sisventas/ordenes_trabajo/'
async function setup(extra=[]){
 const f=await fixture({estado:'en_curso'}),inv=f.state.sisventas.inventario_operativo.p
 inv.general=1;inv.reservado=5;delete inv.asignaciones.s
 for(const k of ['ot','other']){
  const row=f.state.sisventas.ordenes_trabajo[k]
  if(k==='ot')for(const id of extra)row.materiales.push({...row.materiales[0],cod:id.toUpperCase(),productoKey:id})
  row.tecnico='Técnico';row.materiales[0].productoKey='p'

  Index.index.split('/').reduce((r,key)=>r[key],f.state).ordenes_trabajo[k]=Index.summary('ordenes_trabajo',row)
}
 return f
}
function device(f,k,client){
 const dir=client===3?v3:process.cwd(),load=p=>require(path.join(dir,'js',p))
 const row={...structuredClone(f.get(base+k)),fbKey:k},mem=new Map(),events=[],notices=[]
 const dom=fs.readFileSync('test/ot-material-success-reconciliation.test.cjs','utf8')
 const {document}=new Function('const nodes={},listeners={};'+dom.slice(dom.indexOf(' function node('),dom.indexOf(' const w={document'))+'return {document}')()
 const w={document,otData:[row],otActualId:k,location:{hash:'#/ordentrabajo'},currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},crypto:crypto.webcrypto,fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>structuredClone(f.get(p))}),SVLaborWrites:{hash:async x=>digest(x)},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},notify:t=>notices.push(t),sessionStorage:{getItem:k=>mem.get(k)??null,setItem:(k,x)=>mem.set(k,x),removeItem:k=>mem.delete(k)},tienePermiso:()=>true,SVCommercialMoney:load('core/commercial-money.v1'),SVOTMaterialRows:client===3?load('modules/ot-material-rows.v1'):load('core/ot-material-rows-model'),scrollTo:()=>{}}
 w.SVLaborWriteRecovery=load('core/labor-write-recovery').create(w)
 w.SVOTLifecycle=load('modules/ot-lifecycle').create(w)
 w.SVOTDeliverySelection={choose:async()=>[{index:0,cantidad:1}]}
 w.fetch=async(url,opt)=>{
  events.push(opt.method)
  if(opt.method==='GET')return {ok:true,json:async()=>f.api.available(f.identity,{kind:'delivery',otKey:k})}
  const input=JSON.parse(opt.body)
  if(w.pause){const hook=w.pause;delete w.pause;await hook()}
  try{const r=await f.api.execute(f.identity,input);return{ok:true,json:async()=>r}}
  catch(e){return{ok:false,status:e.statusCode,json:async()=>({ok:false,mensaje:e.message,code:e.code,svLaborAttempted:e.svLaborAttempted})}}
 }
 vm.runInNewContext(fs.readFileSync(path.join(dir,'js/modules/ot-material-custody.js'),'utf8'),{window:w,document,requestAnimationFrame:()=>{}})
 w.otCustodiaRenderMateriales(row)
 return {w,events,notices,run:()=>w.otCustodiaEntregar()}
}
for(const first of [3,4])test('primero V'+first,async()=>{
 const f=await setup(),prior=structuredClone(f.state.sisventas),winner=device(f,'ot',first),second=device(f,'other',7-first)
 second.w.pause=async()=>{await second.run();await winner.run();a.equal(f.commits.length,1,winner.notices.join('|'))}
 await second.run()
 console.log(first,second.events,second.notices,f.commits.length)
 a.deepEqual(second.events,['GET','POST'])
 a.equal(f.commits.length,first===3?1:2)
 const inv=()=>f.get(stock+'p')
 a.equal(inv().general,0);a.equal(inv()._svReadRevision,1+f.commits.length)
 a.equal(inv().reservado,5+f.commits.length)
 a.equal(Object.keys(f.get(base+'ot').remitosEntrega).length,1)
 a.equal(Object.keys(f.get(base+'other').remitosEntrega||{}).length,f.commits.length-1)
 a.equal((await second.w.SVLaborWriteRecovery.check()).status,'none')
 if(first===3){
  a.match(second.notices.at(-1),/Disponible general: 0.*volvé a confirmar/)
  a.equal(Object.keys(inv().regularizacionesOT||{}).length,0)
  await second.run()
  a.deepEqual(second.events,['GET','POST','GET','POST'])
 }
 a.equal(inv()._svReadRevision,3);a.equal(inv().general,0);a.equal(inv().reservado,7)
 a.equal(f.commits.length,2)
 const extra=Object.values(inv().regularizacionesOT)
 a.equal(extra.length,1);a.equal(extra[0].r0.regularization,1)
 for(const k of ['pagos','ventas','comisiones'])a.deepEqual(f.state.sisventas[k],prior[k])
})
for(const extra of [[],['a'],['p'],['p','a']])test('consumos '+['p',...extra],async()=>{
 const f=await setup(extra)
 const body=f.body('delivery',{entregas:['p',...extra].map((_,index)=>({index,cantidad:1}))})
 const before=await f.api.available(f.identity,{kind:'delivery',otKey:'ot'})
 const split=f.requests.length
 const action=f.api.execute(f.identity,{...body,stockProof:before.stockProof})
 if(extra.includes('p'))await a.rejects(action,/identidad física.*ambigua/)
 else await action
 const reads=arr=>arr.filter(x=>x.method==='GET'&&x.path.startsWith(stock)).map(x=>x.path.slice(stock.length))
 const prep=reads(f.requests.slice(0,split)),after=reads(f.requests.slice(split))
 console.log('SKU',extra,'prepare',prep,'commit',after)
 a.deepEqual(prep.sort(),[...new Set(['p',...extra])].sort())
 if(extra.includes('p')){a.equal(f.commits.length,0);return}
 a.equal(f.commits.length,1)
 const rem=Object.values(f.get(base+'ot').remitosEntrega)
 a.equal(rem.length,1);a.equal(rem[0].items.length,extra.length+1)
 a.equal(f.get(stock+'p')._svReadRevision,2)
 a.equal(f.get(stock+'p').general,0)
 if(extra.length)a.equal(f.get(stock+'a')._svReadRevision,2)
})
for(const mode of ['legacy','no-hash','empty','invalid','not-atomic','read-error','absent','unknown-product'])test('selector '+mode,async()=>{
 const f=await setup(),d=device(f,'ot',4)
 let opened=0
 const fetch=d.w.fetch
 d.w.SVOTDeliverySelection.choose=async()=>{opened++;return null}
 d.w.fetch=async(...args)=>{
  const response=await fetch(...args),ready=await response.json()
  if(mode==='legacy')delete ready.stockProof
  if(mode==='no-hash')for(const k of ['otKey','otRevision','expectedOTHash'])delete ready[k]
  if(mode==='empty')ready.stockProof={}
  if(mode==='invalid')ready.stockProof={0:'bad'}
  if(mode==='not-atomic')ready.atomicStock=false
  return {...response,json:async()=>ready}
 }
 if(mode==='absent')f.state.sisventas.inventario_operativo.p=null
 if(mode==='unknown-product'){
  const row=f.state.sisventas.ordenes_trabajo.ot.materiales[0]
  delete row.productoKey;row.cod='DESCONOCIDO'
 }
 if(mode==='read-error')f.onRead(p=>{if(p===stock+'p')throw Error('lectura fallida')})
 await d.run()
 a.equal(opened,mode==='absent'?1:0)
 a.deepEqual(d.events,['GET'])
 a.equal(f.commits.length,0)
 if(mode!=='absent')a.ok(d.notices.length>0)
})
test('no delegar una entrega preparada a otro puerto',async()=>{
 const d=device(await setup(),'ot',4)
 let writes=0
 d.w.SVOTDeliverySelection.choose=async()=>{
  d.w.SVOTLifecycle={route:()=> 'direct',save:()=>writes++}
  return [{index:0,cantidad:1}]
 }
 await d.run()
 a.deepEqual(d.events,['GET']);a.equal(writes,0);a.match(d.notices.at(-1),/Cambió el servicio/)
})
test('módulo anterior sin ruta acreditada no abre ni escribe',async()=>{
 const d=device(await setup(),'ot',4)
 let opened=0
 d.w.SVOTLifecycle=require(path.join(v3,'js/modules/ot-lifecycle')).create(d.w)
 d.w.SVOTDeliverySelection.choose=async()=>{opened++;return null}
 await d.run()
 a.equal(opened,0);a.deepEqual(d.events,[])
})
test('sin fallback SDK al recibir una respuesta incompleta',async()=>{
 const d=device(await setup(),'ot',4)
 let sdk=0,opened=0
 d.w.fbUpdate=d.w.fbSet=d.w.fbRunTransaction=()=>{sdk++;throw Error('SDK inesperado')}
 d.w.fetch=async()=>({ok:true,json:async()=>({ok:true,version:1,ready:true,atomicStock:true})})
 d.w.SVOTDeliverySelection.choose=async()=>{opened++;return null}
 await d.run()
 a.equal(opened,0);a.equal(sdk,0);a.match(d.notices.at(-1),/versión de stock/)
})
test('clave explícita con catálogo retirado: prueba de stock no implica existencia del producto',async()=>{
 const f=await setup()
 delete f.state.sisventas.productos.p
 const d=device(f,'ot',4)
 let opened=0
 d.w.SVOTDeliverySelection.choose=async()=>{opened++;return null}
 await d.run();a.equal(opened,1)
 const proof=await f.api.available(f.identity,{kind:'delivery',otKey:'ot'})
 await a.rejects(f.api.execute(f.identity,{...f.body(),stockProof:proof.stockProof}),{code:'SV_OT_DELIVERY_PRODUCT'})
 a.equal(f.commits.length,0)
})

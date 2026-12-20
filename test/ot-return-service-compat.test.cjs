const a=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),req=require('node:module').createRequire,vm=require('node:vm')
const v=req(path.resolve('index.js')),ref=process.env.F3_REFERENCE?req(path.resolve(process.env.F3_REFERENCE,'index.js')):v
const op='sisventas/ordenes_trabajo/ot',ip='sisventas/inventario_operativo/p'
const html=fs.readFileSync('index.html','utf8').match(/<button [^>]*id="ot-btn-recibir-devolucion"[^>]+>/)[0],handler=html.match(/onclick="(\w+)\(/)[1]
async function start(newSource=false,capable=false){
 const f=await ref('./test/helpers/ot-material-state-fixture.cjs').fixture({singleOT:true,estado:'en_curso'})
 const first=newSource?await v('./test/helpers/ot-material-state-fixture.cjs').fixture({singleOT:true,estado:'en_curso'}):f
 const ot=structuredClone(first.get(op));ot.tecnico='Ficticio';first.setOT(ot)
 await first.api.execute(first.identity,first.body('delivery',{entregas:[{index:0,cantidad:3}]}))
 if(newSource){for(const k of Object.keys(f.state))delete f.state[k];Object.assign(f.state,structuredClone(first.state))}
 const calls=[],notes=[],memory=new Map(),btn={dataset:{},style:{},closest:()=>({id:'page-ordentrabajo'}),getAttribute:k=>k==='onclick'?handler+'()':null,classList:{contains:k=>k==='no-tecnico'}},table={}
 const row={dataset:{index:'0',entregada:'3'},querySelector:k=>({value:k==='.ot-ex-return'?1:0,style:{}})}
 const dom={'ot-btn-recibir-devolucion':btn,'ot-materiales':table,'ot-custodia-estado':{style:{}},'ot-btn-excepciones':{style:{}}}
 const document={body:{scrollTop:0,appendChild:e=>dom[e.id]=e},documentElement:{scrollTop:0},getElementById:k=>dom[k]||null,querySelectorAll:k=>k.includes('.no-tecnico')?[btn]:[],addEventListener(){},createElement:()=>({style:{},querySelectorAll:()=>[row],remove(){delete dom[this.id]}})}
 let failure
 const r={document,console,scrollTo(){},addEventListener(){},setTimeout(){},clearTimeout(){},notify:m=>notes.push(m),svConfirm:async()=>true,otActualId:'ot',prodData:{p:{codigo:'P',unidad:'unidades'}},currentUser:'Ficticio',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},crypto:require('node:crypto').webcrypto,fbRef:(_,p)=>p,fbGet:async p=>({val:()=>structuredClone(f.get(p))}),SVLaborWrites:{hash:async x=>ref('./cotizador/labor-guard').digest(x)},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},sessionStorage:{getItem:k=>memory.get(k)||null,setItem:(k,x)=>memory.set(k,x),removeItem:k=>memory.delete(k)}}
 if(capable)r.SISVENTAS_FUNCTIONS.otUndoDeliveryBase='memory';r.window=r;r.fetch=async(url,o)=>{
  const get=o.method==='GET',q=get?Object.fromEntries(new URL(url,'http://memory.invalid').searchParams):JSON.parse(o.body)
  calls.push(o.method+' '+q.kind)
  try{const res=await f.api[get?'available':'execute'](f.identity,q);return {ok:true,json:async()=>res}}catch(e){failure=e;return {ok:false,status:e.statusCode,json:async()=>({code:e.code,mensaje:e.message,svLaborAttempted:e.svLaborAttempted})}}
 }
 r.SVOTLifecycle=v('./js/modules/ot-lifecycle').create(r);r.SVLaborWriteRecovery=v('./js/core/labor-write-recovery').create(r)
 r.SVCommercialMoney=v('./js/core/commercial-money.v1');r.SVOTMaterialRows=v('./js/core/ot-material-rows-model')
 vm.createContext(r);for(const k of ['ot-material-custody','action-permissions'])vm.runInContext(fs.readFileSync('js/modules/'+k+'.js','utf8'),r)
 function display(role,allowed,blocked=false){
  const cfg={indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},bloqueados:blocked?['ordentrabajo']:[],acciones:{ot:{rendirMateriales:true,...(allowed===undefined?{}:{entregarMateriales:allowed})}}}
  f.state.sv_chat_roles.u.rol=role;f.state.sv_permisos[role]=cfg;r.currentRole=role;r.PERMISOS_ROLES={[role]:structuredClone(cfg)}
  r.otData=[{...structuredClone(f.get(op)),fbKey:'ot'}];r.svAplicarVisibilidadPermisos();r.otCustodiaRenderMateriales(r.otData[0])
  return btn.style.display!=='none'
 }
 display('admin')
 return {display,f,r,calls,notes,table,dom,error:()=>failure}
}
for(const [role,allowed,blocked,ok] of [['admin',undefined,false,true],['administrativo',undefined,false,true],['tecnico',undefined,false,false],['vendedor',undefined,false,false],['administrativo',false,false,false],['admin',true,true,false]])test([role,allowed,blocked].join('-'),async()=>{
 const {f,display,r,calls,notes,dom,error}=await start()
 a.equal(dom['ot-btn-excepciones'].style.display,'')
 r.otCustodiaAbrirExcepciones();a.match(dom['ot-custodia-modal'].innerHTML,/ot-ex-return/);await r.otCustodiaGuardarExcepciones()
 if(error())throw error()
 a.equal(f.get(op).materiales[0].devueltaPendiente,1,notes.join(' / '))
 a.equal(display(role,allowed,blocked),ok);r.svAplicarVisibilidadPermisos();a.equal(dom['ot-btn-recibir-devolucion'].style.display!=='none',ok)
 const before=structuredClone(f.state.sisventas);calls.length=0
 await r[handler]()
 if(!ok){a.deepEqual(calls,[]);a.deepEqual(f.state.sisventas,before);return}
 if(error())throw error()
 a.equal(f.get(op).materiales[0].devuelta,1,notes.join(' / '));a.equal(f.get(ip).general,4);a.equal(f.get(ip).consumido,2)
 a.equal(calls.filter(k=>k==='POST return').length,1);a.equal(display(role,allowed,blocked),false);r.svAplicarVisibilidadPermisos();a.equal(dom['ot-btn-recibir-devolucion'].style.display,'none')
})
for(const mode of ['unknown','known','change','switch','headers'])test('remito V4 con servicio '+mode,async t=>{
 if(mode==='known'&&process.env.F3_REFERENCE)return t.skip('El servicio de referencia no anuncia reversión')
 const {r,f,table,calls,error,dom}=await start(true,mode!=='unknown')
 a.equal(r.SVOTLifecycle.route('delivery'),'service')
 a.equal(table.innerHTML.includes('otCustodiaDeshacerEntrega('),mode!=='unknown')
 const before=structuredClone(f.state.sisventas)
 if(mode==='unknown')a.match(dom['ot-custodia-estado'].textContent,/sin instalar/)
 if(mode==='change')r.svConfirm=async()=>{r.SISVENTAS_FUNCTIONS.cotizadorProveedor='other';return true}
 if(mode==='switch')r.svConfirm=async()=>{r.SISVENTAS_FUNCTIONS={cotizadorProveedor:'other',otUndoDeliveryBase:'other'};return true}
 if(mode==='headers')r.SVServiceAuth.headers=async()=>{if(calls.length)delete r.SISVENTAS_FUNCTIONS.otUndoDeliveryBase;return {}}
 await r.otCustodiaDeshacerEntrega(0,Object.keys(f.get(op).remitosEntrega)[0],'ot')
 if(error())throw error()
 if(mode!=='known'){a.deepEqual(calls,mode==='headers'?['GET delivery']:[]);a.deepEqual(f.state.sisventas,before);return}
 a.deepEqual(calls,['GET delivery','POST delivery']);a.equal(f.get(ip).general,4);a.equal(f.get(ip).reservado,7)
})

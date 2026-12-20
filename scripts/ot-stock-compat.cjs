'use strict'
const {test}=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),crypto=require('node:crypto')
const {fixture}=require('../test/helpers/ot-material-state-fixture.cjs')
const {digest}=require('../cotizador/labor-guard')
const ref=path.resolve(process.env.OT_LEGACY_REF),be=path.resolve(process.env.OT_BE)
const clients={return17:ref,be61d27c:be,F3:process.cwd()}
const sale='sisventas/ordenes_trabajo/ot'

async function attempt(client,strict,{old=false,stale=false,ambiguous=false}={}){
 const f=await (old?require(path.join(ref,'test/helpers/ot-material-state-fixture.cjs')).fixture:fixture)({estado:'en_curso'})
 if(strict)f.state.sv_labor_config.otDeliveryStockVersion=1
 const row={...structuredClone(f.get(sale)),fbKey:'ot'},sent=[],mem=new Map()
 const root={currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},crypto:{randomUUID:()=> 'fixed-delivery-01',subtle:crypto.webcrypto.subtle},fbAuth:{currentUser:{uid:'u'}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},fbRef:(_,p)=>p,fbGet:async p=>({val:()=>structuredClone(f.get(p))}),SVLaborWrites:{hash:async x=>digest(x)},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},notify:()=>{},sessionStorage:{getItem:k=>mem.get(k)??null,setItem:(k,x)=>mem.set(k,x),removeItem:k=>mem.delete(k)}}
 root.SVLaborWriteRecovery=require(path.join(clients[client],'js/core/labor-write-recovery')).create(root)
 const api=require(path.join(clients[client],'js/modules/ot-lifecycle')).create(root)
 root.fetch=async(url,opt)=>{
  if(opt.method==='GET')return {ok:true,json:async()=>f.api.available(f.identity,{kind:'delivery',otKey:'ot'})}
  a.equal(url,'memory/ot/ciclo')
  const body=JSON.parse(opt.body);a.equal(Object.hasOwn(body,'deliveryTicket'),false);sent.push(body)
  try{const result=await f.api.execute(f.identity,body);return {ok:true,json:async()=>result}}
  catch(e){return {ok:false,status:e.statusCode,json:async()=>({ok:false,mensaje:e.message,code:e.code,svLaborAttempted:e.svLaborAttempted})}}
 }
 const local=client==='F3'?{deliveryTicket:Symbol(),stockIndexes:[0]}:{}
 const prepared=await api.prepare(row,{kind:'delivery',...local})
 if(stale)f.state.sisventas.inventario_operativo.p._svReadRevision++
 const submit=()=>api.save(row,{entregas:[{index:0,cantidad:1}]},{kind:'delivery',prepared,...(local.deliveryTicket?{deliveryTicket:local.deliveryTicket}:{})})
 if(ambiguous){
  await api.prepare(row,{kind:'delivery',deliveryTicket:Symbol(),stockIndexes:[0]})
  await a.rejects(api.save(row,{entregas:[{index:0,cantidad:1}]},{kind:'delivery'}),e=>e.svLaborAttempted===false&&/Actualizá SisVentas y volvé a abrir la entrega/.test(e.message))
  a.equal(sent.length,0);a.equal(f.commits.length,0);return
 }
 if(old&&client==='F3'){
  await a.rejects(submit(),e=>e.svLaborAttempted===false&&/Actualizá SisVentas y volvé a abrir la entrega/.test(e.message))
  a.equal(sent.length,0);a.equal(f.commits.length,0)
  a.equal((await root.SVLaborWriteRecovery.check()).status,'none')
  return
 }
 if(strict&&(client!=='F3'||stale)){
  await a.rejects(submit(),/stock|preparar/i)
  a.equal(f.commits.length,0)
  a.equal((await root.SVLaborWriteRecovery.check()).status,'none')
  await a.rejects(submit())
 }else{await submit();a.equal(f.commits.length,1)}
 a.equal(sent.length,1)
 a.equal(Object.hasOwn(sent[0],'stockProof'),client==='F3'&&!old)
 return sent[0]
}
test('ambos clientes previos son indistinguibles por contrato',async()=>{
 for(const strict of [false,true]){
  const v3=await attempt('return17',strict),v4=await attempt('be61d27c',strict)
  a.deepEqual(v3,v4)
 }
})
test('V4 F3 estricto, cambio de revisión no reenvía ni reutiliza preparación',async()=>{
 await attempt('F3',true);await attempt('F3',true,{stale:true})
})
test('F3 con servidor previo bloquea antes del POST',async()=>{await attempt('F3',false,{old:true,stale:true})})
test('dos preparaciones implícitas no eligen una revisión por el operador',async()=>attempt('F3',true,{ambiguous:true}))

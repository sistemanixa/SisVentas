'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const {create}=require('../js/modules/ot-lifecycle');
const {digest}=require('../cotizador/labor-guard');
const ui=fs.readFileSync(require.resolve('../js/modules/ot-material-custody'),'utf8');

function fixture(){
 const ot={id:'OT-ficticia',fbKey:'ot',ventaFbKey:'s',tecnico:'Técnico',estado:'en_curso',_svListRevision:2,
  materiales:[{cod:'P',productoKey:'p',vendida:1,instalada:0,desc:'Material ficticio'}]};
 const events=[],sent=[],notes=[],memory=new Map(),nodes={};
 for(const id of ['ot-materiales','ot-custodia-estado','ot-custodia-resumen','ot-btn-entregar-materiales',
  'ot-btn-todo-instalado','ot-btn-excepciones','page-ordentrabajo','ot-detalle-view']){
  nodes[id]={id,style:{},classList:{contains:()=>true,remove(){}},querySelectorAll:()=>[],parentNode:{insertBefore(){}}};
 }
 const target=new EventTarget();
 const document={body:{},documentElement:{},getElementById:id=>nodes[id]||null,createElement:()=>({style:{},querySelectorAll:()=>[]}),addEventListener:target.addEventListener.bind(target),dispatchEvent:target.dispatchEvent.bind(target)};
 const proof=digest({sku:'p',revision:1}),hash=digest(ot);
 const w={document,otData:[ot],otActualId:'ot',currentUserUid:'u',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  crypto:webcrypto,fbAuth:{currentUser:{uid:'u'}},fbDB:{},location:{hash:'#/ordentrabajo'},tienePermiso:()=>true,
  SVCommercialMoney:require('../js/core/commercial-money.v1'),SVOTMaterialRows:require('../js/core/ot-material-rows-model'),
  SVLaborWrites:{hash:digest},SVServiceAuth:{headers:async()=>({})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},
  sessionStorage:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
  notify:m=>notes.push(m),scrollTo(){},SVOTDeliverySelection:{choose:async()=>{events.push('selector');return [{index:0,cantidad:1}];}},
  fetch:async(url,{method,body})=>{
   events.push(method);
   if(method==='GET')return {ok:true,json:async()=>({ok:true,ready:true,version:1,atomicStock:true,otKey:'ot',
    otRevision:2,expectedOTHash:hash,stockProof:{0:proof}})};
   const command=JSON.parse(body);sent.push(command);
   const after=structuredClone(ot);after._svListRevision++;after.materiales[0].entregada=1;
   return {ok:true,json:async()=>({ok:true,committed:true,operationId:command.id,ot:after})};
  }};
 w.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(w);
 const api=w.SVOTLifecycle=create(w);
 vm.runInNewContext(ui,{window:w,document,requestAnimationFrame(){}});
 w.otCustodiaRenderMateriales(ot);
 return {w,ot,api,events,sent,notes,proof,hash};
}

test('entrega comercial obtiene prueba antes del selector y conserva la marca sólo en el cliente',async()=>{
 const {w,events,sent,notes,proof,hash,ot}=fixture();
 const api=w.SVOTLifecycle;
 let ticket;
 w.SVOTLifecycle={...api,prepare:async(row,options)=>{
  assert.deepEqual(events,[]);
  ticket=options.deliveryTicket;assert.equal(typeof ticket,'symbol');
  const result=await api.prepare(row,options);assert.equal(result.deliveryTicket,ticket);return result;
 },save:(row,draft,options)=>{
  assert.deepEqual(events,['GET','selector']);assert.equal(options.deliveryTicket,ticket);
  return api.save(row,draft,options);
 }};
 await w.otCustodiaEntregar(0);
 assert.deepEqual(events,['GET','selector','POST'],notes.join('|'));
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].stockProof,{0:proof});
 assert.equal(sent[0].expectedOTHash,hash);
 assert.deepEqual(Object.keys(sent[0]).sort(),['action','changes','expectedOTHash','id','kind','otKey','stockProof']);
 assert.equal(ot.materiales[0].entregada,1);
 assert.match(notes.at(-1),/Entrega registrada/);
});

for(const mode of ['omitir','sustituir','implícita','custodia anterior'])test('sin envío con preparación '+mode,async()=>{
 const {api,ot,events,sent,w}=fixture();
 const deliveryTicket=Symbol(),kind='delivery';
 const prepared=await api.prepare(ot,mode==='custodia anterior'?{kind}:{kind,deliveryTicket,stockIndexes:[0]});
 const options={kind,prepared,deliveryTicket};
 if(mode==='omitir'||mode==='custodia anterior')delete options.deliveryTicket;
 if(mode==='sustituir')options.deliveryTicket=Symbol();
 if(mode==='implícita')delete options.prepared;
 await assert.rejects(api.save(ot,{entregas:[{index:0,cantidad:1}]},options),e=>e.svLaborAttempted===false);
 assert.deepEqual(events,['GET']);assert.equal(sent.length,0);
 assert.equal((await w.SVLaborWriteRecovery.check()).status,'none');
});

test('ciclo anterior que sólo devuelve stockChecked no abre el selector',async()=>{
 const {w,api,events,notes}=fixture();
 w.SVOTLifecycle={...api,prepare:async(...args)=>{
  const {ready,version,atomicStock}=await api.prepare(...args);
  return {ready,version,atomicStock,stockChecked:true};
 }};
 await w.otCustodiaEntregar(0);
 assert.deepEqual(events,['GET']);assert.match(notes.at(-1),/versión de stock/);
});

for(const mode of ['visible','session','reopen','epoch','late','headers','permissions','database'])test('delivery preparation retirement '+mode,async()=>{
 const {api,ot,w,sent}=fixture();
 const prepare=async()=>{
  const deliveryTicket=Symbol(),kind='delivery';
  const prepared=await api.prepare({...ot},{kind,deliveryTicket,stockIndexes:[0]});
  return {kind,prepared,deliveryTicket};
 };
 const save=options=>api.save(ot,{entregas:[{index:0,cantidad:1}]},options);
 const headers=w.SVServiceAuth.headers;
 let release,entered;
 const gate=new Promise(r=>release=r),waiting=new Promise(r=>entered=r);
 w.SVServiceAuth.headers=async(...args)=>{w.SVServiceAuth.headers=headers;entered();await gate;return headers(...args);};
 if(mode!=='late')w.SVServiceAuth.headers=headers;
 const pending=prepare();
 if(mode==='late')await waiting;
 let first=mode==='late'?null:await pending;
 for(const hidden of [true,false]){
  w.document.hidden=hidden;w.document.dispatchEvent(new Event('visibilitychange'));
 }
 if(mode==='epoch')w._svOperacionesSesionEpoch=1;
 if(mode==='session'||mode==='reopen'||mode==='epoch')w.document.dispatchEvent(new Event('sisventas:session-ended'));
 if(mode==='reopen')w.document.dispatchEvent(new Event('sisventas:session-ready'));
 let oldSend;
 if(mode==='headers'){
  w.SVServiceAuth.headers=async()=>{w.SVServiceAuth.headers=headers;entered();await gate;return {};};
  oldSend=save(first);await waiting;
 }
 const revoked=mode==='permissions'||mode==='database';
 if(revoked)w.document.dispatchEvent(new Event('sisventas:'+mode+'-changed'));
 const second=revoked||mode==='session'||mode==='epoch'?null:await prepare();
 release();
 await assert.rejects(mode==='late'?pending:oldSend||save(first),/cambió|actualiz|prepar/i);
 assert.equal(sent.length,0);
 if(second){await save(second);assert.equal(sent.length,1);}
});

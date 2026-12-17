'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const { create } = require('../js/core/stock-clean-ot-adapter.v1');
const Record = require('../js/core/record-list-model');

function seed(twoOrders) {
  const product = {general:5,stockFlowRevision:2,_svReadRevision:3};
  const orders = {}, summaries = {};
  for (const key of twoOrders ? ['ot','ot2'] : ['ot']) {
    orders[key] = {
      fbKey:key, id:'OT-FICTICIA-'+key, estado:'en_proceso', stockFlowRevision:1,
      materiales:[{productoKey:'p',cod:'P-FIC',vendida:4,entregada:2,instalada:0,
        devueltaPendiente:0,devuelta:0,custodiaActiva:true,costoUnitario:37,
        enTecnico:0,danada:0,faltante:0}]
    };
    summaries[key] = Record.summary('ordenes_trabajo',orders[key]);
  }
  return {
    sv_chat_roles:{uid:{activo:true,rol:'admin'}},
    sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},
      acciones:{ot:{entregarMateriales:true,rendirMateriales:true}}}},
    sisventas:{
      config:{stockFlow:{schema:1,ready:true,cutId:'cut'}}, productos:{p:{unidad:'Unidad'}},
      inventario_operativo:{p:product},compras_resumen:{inventario_operativo:{p:structuredClone(product)}},
      ordenes_trabajo:orders,listados_resumen:{ordenes_trabajo:summaries}
    }
  };
}


const actor={uid:'uid',role:'admin',permissionRevision:1,accessVersion:null,name:'Ficticio'};
const inv='sisventas/inventario_operativo/p',mirror='sisventas/compras_resumen/inventario_operativo/p',ot='sisventas/ordenes_trabajo/ot';
const get=(t,p)=>p.split('/').reduce((v,k)=>v?.[k],t)??null;
function put(t,p,v){const keys=p.split('/'),k=keys.pop(),obj=keys.reduce((o,key)=>o[key]??={},t);if(v===null)delete obj[k];else obj[k]=structuredClone(v)}

const request={otKey:'ot',kind:'delivery',expectedRevision:1};
const lines=[{rowKey:'0',productKey:'p',quantity:1}];
function fixture(mode){
 const db=seed(false),journal=new Map(),sent=[],reads=[];
 const start=1797479852496;
 let clock=start,n=0;
 const open=()=>create({databaseId:'demo',pendingStorage:{
  getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)},
  capture:()=>actor,current:()=>true,operationId:()=> 'delivery-00'+(++n),now:()=>clock,isService:()=>false,
  readFresh:async p=>{reads.push(p);return structuredClone(get(db,p))},
  update:async patch=>{
   const c=patch[ot+'/stockTransition'];
   a.equal(JSON.parse([...journal.values()][0]).operationId,c.operationId);
   sent.push(c);
   if(sent.length===1&&mode==='expiry')clock+=20000;
   if(c.at<=clock-20000)throw Object.assign(Error('expired'),{code:'PERMISSION_DENIED'});
   if(mode!=='disconnect')for(const [p,v]of Object.entries(patch))put(db,p,v);
   if(mode!=='expiry')throw Error('ACK lost');
  }});
 return {db,journal,sent,reads,open,start,wait:()=>clock+=90000};
}
function check(db){
 for(const p of [inv,mirror]){
  a.equal(get(db,p).general,4);a.equal(get(db,p).stockFlowRevision,3);
 }
 a.equal(get(db,ot).materiales[0].entregada,3);
 a.equal(Object.keys(get(db,ot).remitosEntrega).length,1);
}
test('definitive expiry rejects with ID; explicit new preparation uses fresh ID and time',async()=>{
 const f=fixture('expiry'),client=f.open(),before=structuredClone(f.db);
 const h=await client.prepare(request);
 await a.rejects(client.save(h,lines),{code:'SV_STOCK_WRITE_REJECTED',operationId:'delivery-001'});
 a.deepEqual(f.db,before);a.equal(f.journal.size,0);
 await a.rejects(client.save(h,lines));a.equal(f.sent.length,1);
 const next=f.open();a.deepEqual(await next.resolveReceipt('ot'),{status:'none'});
 await next.save(await next.prepare(request),lines);
 a.deepEqual(f.sent.map(c=>[c.operationId,c.at]),[['delivery-001',f.start],['delivery-002',f.start+20000]]);
 check(f.db);
});
for(const mode of ['lost','disconnect','pointer','certificate'])test('restart '+mode+' never resends expired intent',async()=>{
 const f=fixture(mode),client=f.open(),before=structuredClone(f.db);
 await a.rejects(client.save(await client.prepare(request),lines),{code:'SV_STOCK_WRITE_UNCONFIRMED',operationId:'delivery-001'});
 if(mode==='disconnect')a.deepEqual(f.db,before);else check(f.db);
 f.wait();
 if(mode==='pointer')get(f.db,inv).stockTransition.operationId='later';
 if(mode==='certificate')get(f.db,ot).stockTransition.lines[0].qty++;
 const stable=structuredClone(f.db),journal=[...f.journal],next=f.open();
 await a.rejects(next.prepare(request),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 f.reads.length=0;
 const result=await next.resolveReceipt('ot');
 a.deepEqual(f.reads,[ot+'/stockTransition',inv+'/stockTransition']);
 a.equal(result.operationId,'delivery-001');
 if(mode==='lost'){
  a.equal(result.status,'committed');a.equal(result.requiresRefresh,true);
  a.equal(f.journal.size,0);a.deepEqual(await next.resolveReceipt('ot'),{status:'none'});
  await a.rejects(next.prepare(request));
 }else{
  a.equal(result.status,'unknown');a.deepEqual([...f.journal],journal);
  await a.rejects(f.open().prepare(request),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 }
 a.equal(f.sent.length,1);a.deepEqual(f.db,stable);
});

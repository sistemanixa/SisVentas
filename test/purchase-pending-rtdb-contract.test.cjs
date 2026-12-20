'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const create=require('../js/core/purchase-approved-writes');
const Policy=require('../js/core/purchase-action-policy.v1');
const {normalizeRtdb}=require('../cotizador/sale-financial-dependencies-model');
const Contract=require('../cotizador/purchase-commercial-event-contract');
const expectedHash='a'.repeat(64),list={listKey:'list1'},order={orderKey:'order1'};
const linked={providerKey:'fixture',date:'2026-12-01',items:[{productKey:'P',quantity:1,unitCost:20}]};
const shapes={
 'receipt':{...order,lines:[{index:0,quantity:1,providerKey:'fixture',unitCost:20,provider:null,expectedItem:{codigo:'P',optional:{provider:null},extras:{},children:[]}}]},
 'order-delete':order,'order-status':{...order,status:'enviada'},'order-cancel-received':order,
 'order-reconcile':{...order,changes:[{index:0,providerKey:'fixture',unitCost:20}]},
 'manual-order':linked,'edit-order':{...order,...linked},confirm:list,'apply-costs':list,
 'save-materials':{...list,decisions:[{index:0,include:false,existing:0,providerKey:'',unitCost:0}]},
 'cancel-preparation':list,'discard-preparation':list,'close-purchase':list,'prepare-sale':{saleKey:'sale1'},
 'gather-sources':{preparationKey:null,expectedPreparationHash:null,sources:[{kind:'sale',key:'sale1',sourceHash:'b'.repeat(64)}]},
 'joint-split':list,'materialize-split':{...list,sourceRevision:1,sourceOperation:'source0001'},
 'recover-journal':{target:'order',key:'order1'}
};
a.deepEqual(Object.keys(shapes).sort(),[...Object.keys(Policy.kinds),...Policy.exterior,'order-status','recover-journal'].sort());
for(const [kind,body] of Object.entries(shapes))test('Forma RTDB de solicitud y resolución · '+kind,async()=>{
 const actor={uid:'u',role:'admin',permissions:{indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}},permissionRevision:1,accessVersion:null,authorityRevision:1};
 const issued=[],reads=[],db=new Map(),original='original01',resolution='resolution01';
 let journal;
 const stop=Error('Fin de la prueba antes de la aprobación');
 function open(id){
  return create({db:{},makeId:()=>id,session:()=>actor,allowed:(person,k,input,prior)=>Policy.allowed({role:person.role,permissions:person.permissions,kind:k,input,original:prior}),
   descriptor:{get:()=>structuredClone(journal),set:(_,d)=>{journal=structuredClone(d);},remove:()=>a.fail('diario retirado')},
   sdk:{ref:(_,p='')=>p,onValue:()=>a.fail('no emitir aprobaciones'),get:async p=>{reads.push(p);return {val:()=>structuredClone(db.get(p))??null};},
    update:async(_,patch)=>{
     a.equal(Object.keys(patch).length,1);
     const [[p,value]]=Object.entries(patch);
     a.equal(p,'sv_purchase_requests/'+id);
     const stored=normalizeRtdb(value);
     Contract.validateRequest(stored,id);
     db.set(p,stored);issued.push(stored);
     throw stop;
    }}
  });
 }
 await a.rejects(open(original).execute({kind,input:{...body,expectedHash}}),{code:'SV_PURCHASE_REQUEST_UNCONFIRMED'});
 a.equal(issued.length,1);a.equal(journal.operationId,original);
 const saved=structuredClone(journal);
 if(kind==='gather-sources')a.deepEqual(issued[0].input,{sources:body.sources,expectedHash});
 if(kind==='receipt')a.deepEqual(issued[0].input.lines[0].expectedItem,{codigo:'P'});
 await a.rejects(open(resolution).resolvePending(),err=>err===stop);
 a.deepEqual(reads,['sv_purchase_requests/'+original,'sv_purchase_requests/'+resolution]);
 a.deepEqual(issued.map(v=>v.kind),[kind,'resolve']);
 a.deepEqual(issued[1].input,{targetOperationId:original});
 a.deepEqual(journal,{...saved,resolutionId:resolution});
});
